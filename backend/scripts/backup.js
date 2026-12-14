/**
 * Writes the whole database to one gzip file, one document per line (see utils/backupFormat.js).
 * Only ever reads from the database, so it can run with a read-only database user.
 *
 *   MONGO_URI=... node scripts/backup.js backup.ejson.gz
 *
 * The nightly GitHub workflow (.github/workflows/backup.yml) runs this and encrypts the result.
 */
import mongoose from 'mongoose';
import { createWriteStream } from 'fs';
import { createGzip } from 'zlib';
import { once } from 'events';
import { encodeDoc, encodeSummary, isSystemCollection } from '../utils/backupFormat.js';

const out = process.argv[2];
if (!out || !process.env.MONGO_URI) {
    console.error('Usage: MONGO_URI=... node scripts/backup.js <file.ejson.gz>');
    process.exit(1);
}

await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 20000 });
const db = mongoose.connection.db;
const gzip = createGzip({ level: 9 });
const file = createWriteStream(out);
gzip.pipe(file);
const write = async (text) => { if (!gzip.write(text)) await once(gzip, 'drain'); };

const counts = {};
const names = (await db.listCollections({}, { nameOnly: true }).toArray()).map(c => c.name).filter(n => !isSystemCollection(n)).sort();
for (const name of names) {
    counts[name] = 0;
    for await (const doc of db.collection(name).find({})) {
        await write(encodeDoc(name, doc));
        counts[name] += 1;
    }
}
await write(encodeSummary({ db: db.databaseName, at: new Date(), collections: counts }));
gzip.end();
await once(file, 'finish');
await mongoose.disconnect();
console.log('Backed up:', Object.entries(counts).map(([n, c]) => `${n}=${c}`).join(' '));
