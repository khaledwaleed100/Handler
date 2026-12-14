import { describe, it, expect } from '@jest/globals';
import mongoose from 'mongoose';
import { decodeLine, encodeDoc, encodeSummary, isSystemCollection } from '../utils/backupFormat.js';

describe('Backup file format', () => {
    it('keeps ids, dates and numbers exactly', () => {
        const doc = { _id: new mongoose.Types.ObjectId(), at: new Date('2026-12-05T10:00:00Z'), score: 3, avg: 1.5, nested: { who: new mongoose.Types.ObjectId() }, list: [1, 'a'] };
        const line = encodeDoc('matches', doc);
        const back = decodeLine(line);
        expect(back.collection).toBe('matches');
        // Types are kept (a whole-number double stays a double), so writing it again gives the same line.
        expect(encodeDoc('matches', back.doc)).toBe(line);
        expect(String(back.doc._id)).toBe(String(doc._id));
        expect(back.doc._id).toBeInstanceOf(mongoose.Types.ObjectId);
        expect(back.doc.at).toBeInstanceOf(Date);
    });

    it('is one line per document, so a damaged file loses one document, not everything', () => {
        expect(encodeDoc('players', { _id: 1, name: 'a\nb' }).trim().split('\n')).toHaveLength(1);
    });

    it('ends with a summary, and refuses lines that are not backup lines', () => {
        expect(decodeLine(encodeSummary({ db: 'x', collections: { a: 1 } })).summary).toMatchObject({ db: 'x' });
        expect(() => decodeLine('{"hello":1}')).toThrow();
    });

    it('skips the database\'s own collections', () => {
        expect(isSystemCollection('system.views')).toBe(true);
        expect(isSystemCollection('matches')).toBe(false);
    });
});
