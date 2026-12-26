// The object each prompt is about, shared by the guest pages and the big screen.
import { el, splitPrompt } from './common.js';

// These prompts have their own frame and drawing. Any other gets the picture frame and the next drawing.
const looks = { 'movie still': ['film'], 'album cover': ['album', 'guitar'], 'accidental art': ['hung', 'rings'] };
const drawings = ['leaf', 'dinner', 'guitar', 'cottage', 'rings'];
export const look = (prompts, i) => looks[splitPrompt(prompts[i].title).name.toLowerCase()] ?? ['hung', drawings[i % 5]];
export const drawn = drawing => drawing ? el('img', { src: `assets/art/${drawing}.webp`, alt: '' }) : el('span', { className: 'still' });
export const record = () => el('span', { className: 'record', innerHTML: '<svg viewBox="0 0 100 100" preserveAspectRatio="xMaxYMid" aria-hidden="true"><use href="#record"/></svg>' });
export const string = () => el('span', { className: 'string', innerHTML: '<svg viewBox="0 0 80 26" aria-hidden="true"><path d="M8 26 40 5l32 21"/><circle cx="40" cy="4" r="3"/></svg>' });
