/**
 * Reads a backup made by scripts/backup.js (after decrypting it, see DEPLOY.md) and puts things back.
 * Safe by default: without --apply it only shows what it would do and never writes.
 *
 *   node scripts/restoreFromBackup.js backup.ejson.gz                              what the backup holds
 *   node scripts/restoreFromBackup.js backup.ejson.gz --collection matches         list that collection
 *   MONGO_URI=... node scripts/restoreFromBackup.js backup.ejson.gz --collection matches --id <id> [--apply]
 *
 * Restoring one document never overwrites: if its _id already exists in the database it is skipped.
 * To try a restore first, point MONGO_URI at an empty scratch database.
 */
import mongoose from 'mongoose';
import { createReadStream } from 'fs';
import { createGunzip } from 'zlib';
import { createInterface } from 'readline';
import { decodeLine } from '../utils/backupFormat.js';

const args = process.argv.slice(2);
const file = args.find(a => !a.startsWith('--'));
const flag = (name) => { const i = args.indexOf(`--${name}`); return i === -1 ? null : (args[i + 1]?.startsWith('--') || args[i + 1] === undefined ? true : args[i + 1]); };
const collection = flag('collection');
const id = flag('id');
const apply = args.includes('--apply');
if (!file) {
    console.error('Usage: node scripts/restoreFromBackup.js <backup.ejson.gz> [--collection name] [--id <_id>] [--apply]');
    process.exit(1);
}

const lines = createInterface({ input: createReadStream(file).pipe(createGunzip()), crlfDelay: Infinity });
const counts = {};
const wanted = [];
let summary = null;
for await (const line of lines) {
    if (!line.trim()) continue;
    const row = decodeLine(line);
    if (row.summary) { summary = row.summary; continue; }
    counts[row.collection] = (counts[row.collection] || 0) + 1;
    if (collection && row.collection === collection && (!id || String(row.doc._id) === id)) wanted.push(row.doc);
}
if (!summary) { console.error('This backup is incomplete (no summary line at the end). Use another one.'); process.exit(1); }

if (!collection) {
    console.log(`Backup of "${summary.db}" made ${new Date(summary.at).toISOString()}`);
    for (const [name, n] of Object.entries(counts)) console.log(`  ${name}: ${n}`);
    process.exit(0);
}
if (!id) {
    for (const d of wanted) console.log(String(d._id), d.place || d.name || d.title || d.email || '', d.kickoff ? new Date(d.kickoff).toISOString() : '');
    process.exit(0);
}
if (wanted.length !== 1) { console.error(`Found ${wanted.length} documents with that id in "${collection}".`); process.exit(1); }
if (!apply) { console.log(`Would restore ${collection}/${id}. Add --apply to do it.`); process.exit(0); }
if (!process.env.MONGO_URI) { console.error('Set MONGO_URI to the database to restore into.'); process.exit(1); }

await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 20000 });
const target = mongoose.connection.db.collection(collection);
if (await target.findOne({ _id: wanted[0]._id }, { projection: { _id: 1 } })) {
    console.log('Already there, nothing changed.');
} else {
    await target.insertOne(wanted[0]);
    console.log(`Restored ${collection}/${id}. If it is a match, the app recalculates ratings on the next result change.`);
}
await mongoose.disconnect();
