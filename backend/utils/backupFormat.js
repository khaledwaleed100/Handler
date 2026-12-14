/**
 * The backup file format: one line of text per document, gzip-compressed.
 *   {"c":"matches","d":{...the document in Extended JSON...}}
 * Extended JSON keeps ObjectIds, dates and numbers exactly (a plain JSON copy would turn them into strings).
 * The last line is {"summary":{...}} with what was written, so a truncated file is easy to spot.
 */
import mongoose from 'mongoose';

const { EJSON } = mongoose.mongo.BSON;

export const encodeDoc = (collection, doc) => `${EJSON.stringify({ c: collection, d: doc }, { relaxed: false })}\n`;

export const encodeSummary = (summary) => `${EJSON.stringify({ summary }, { relaxed: false })}\n`;

/** One line back into { collection, doc } or { summary }. */
export const decodeLine = (line) => {
    const row = EJSON.parse(line, { relaxed: false });
    if (row.summary) return { summary: row.summary };
    if (typeof row.c !== 'string' || !row.d) throw new Error('Not a backup line');
    return { collection: row.c, doc: row.d };
};

/** Collections that are MongoDB's own. */
export const isSystemCollection = (name) => name.startsWith('system.');
