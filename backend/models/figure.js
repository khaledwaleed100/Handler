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
    pose: ['stand', 'arms', 'ball', 'thumbs', 'celebrate', 'hips', 'point', 'keeper']
};
export const FIGURE_FIELDS = Object.keys(FIGURE_OPTIONS);

export const figureSchema = new mongoose.Schema({
    v: { type: Number, default: FIGURE_VERSION },
    ...Object.fromEntries(FIGURE_FIELDS.map(k => [k, { type: String, enum: FIGURE_OPTIONS[k], required: true }]))
}, { _id: false });

/** Only the known fields, in a fixed order, so equal choices always give the same object. */
export const cleanFigure = (f) => (f ? { v: f.v || FIGURE_VERSION, ...Object.fromEntries(FIGURE_FIELDS.map(k => [k, f[k]])) } : null);
