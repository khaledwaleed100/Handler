import mongoose from 'mongoose';

/**
 * A player's 3D avatar ("figure"), as a few choices. The app draws it from these (see the frontend's
 * core/avatar), so only the choices are stored, never a picture. Keep this list the same as
 * frontend/src/app/core/avatar/figure-options.ts.
 */
export const FIGURE_VERSION = 1;
export const FIGURE_OPTIONS = {
    skin: ['s1', 's2', 's3', 's4', 's5', 's6'],
    hair: ['none', 'buzz', 'crew', 'fade', 'quiff', 'sidepart', 'slick', 'curly', 'afro', 'mohawk'],
    hairColour: ['black', 'darkbrown', 'brown', 'blonde', 'ginger', 'grey'],
    beard: ['none', 'stubble', 'short', 'full', 'goatee'],
    brows: ['thin', 'normal', 'thick'],
    boots: ['black', 'white', 'red', 'blue', 'gold', 'neon'],
    pose: ['stand', 'ball', 'celebrate', 'keeper', 'airplane', 'kneeslide', 'siu', 'flex'],
    shirt: ['green', 'red', 'blue', 'sky', 'white', 'black', 'yellow', 'orange', 'purple', 'maroon']
};
export const FIGURE_FIELDS = Object.keys(FIGURE_OPTIONS);
/** Choices added after the first avatars were saved: an avatar without them gets these. */
export const FIGURE_DEFAULTS = { shirt: 'green' };
/** Choices that were removed, and what an avatar saved with one of them shows instead. */
export const FIGURE_RETIRED = { pose: { thumbs: 'celebrate', point: 'stand', arms: 'stand', hips: 'stand' } };
const current = (k, value) => FIGURE_RETIRED[k]?.[value] ?? value ?? FIGURE_DEFAULTS[k];

export const figureSchema = new mongoose.Schema({
    v: { type: Number, default: FIGURE_VERSION },
    // Retired values stay allowed in stored avatars, so saving anything else on the player still works.
    ...Object.fromEntries(FIGURE_FIELDS.map(k => {
        const values = [...FIGURE_OPTIONS[k], ...Object.keys(FIGURE_RETIRED[k] ?? {})];
        return [k, k in FIGURE_DEFAULTS
            ? { type: String, enum: values, default: FIGURE_DEFAULTS[k] }
            : { type: String, enum: values, required: true }];
    }))
}, { _id: false });

/** Only the known fields, in a fixed order, so equal choices always give the same object. */
export const cleanFigure = (f) => (f ? { v: f.v || FIGURE_VERSION, ...Object.fromEntries(FIGURE_FIELDS.map(k => [k, current(k, f[k])])) } : null);
