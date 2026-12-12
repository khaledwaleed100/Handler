/**
 * Erases the stored votes of finished rating rounds, keeping only summaries that name nobody.
 * Ratings stay exactly as they are. This cannot be undone: back up the database first.
 *
 * Usage (from the backend folder, with MONGO_URI in .env or the environment):
 *   node scripts/eraseVotes.js          → shows what would happen, changes nothing
 *   node scripts/eraseVotes.js --yes    → erases the votes
 */
import 'dotenv/config.js';
import mongoose from 'mongoose';
import { eraseVotes } from '../services/standingsService.js';

const apply = process.argv.includes('--yes');
if (!process.env.MONGO_URI) {
    console.error('MONGO_URI is not set.');
    process.exit(1);
}
await mongoose.connect(process.env.MONGO_URI);
console.log(`Database: ${mongoose.connection.db.databaseName}`);
const report = await eraseVotes({ apply });
console.log(`Votes: ${report.votes} from ${report.matches} matches. Players whose rating ${apply ? 'changed' : 'would change'}: ${report.changed}.`);
if (!apply) console.log('Nothing changed. Back up the database, then run again with --yes.');
await mongoose.disconnect();
