// The photo collage and the open photo, shared by the guest and host pages.
import { $, el, splitPrompt, photoUrl } from './common.js';

export function drawTabs(prompts, shownPrompt, choose) {
  $('gallery-tabs').replaceChildren(...prompts.map(p => el('button', { id: `show-${p.id}`, ariaPressed: p.id === shownPrompt,
    textContent: splitPrompt(p.title).name, onclick: () => { choose(p.id); scrollTo(0, Math.min(scrollY, $('gallery').offsetTop)); } })));
}

// Two columns, every photo in its own shape. `empty` is what to show without photos, `now` redraws even while scrolled down.
let drawn = {}; // the photos on the page now
export async function drawPhotos(db, prompt, photos, empty, now) {
  if (!$('photos').offsetParent) return; // the page is hidden
  const key = JSON.stringify([prompt, photos, empty?.textContent]);
  if (key === drawn.key) return;
  const same = drawn.prompt === prompt;
  // New photos would move the ones being looked at, so they wait until the person is back at the top. A removed photo goes at once.
  if (!now && same && scrollY > $('gallery').offsetTop && drawn.photos.every(d => photos.some(s => s.path === d.path))) return;
  drawn = { key, prompt, photos };
  if (!photos.length) return $('photos').replaceChildren(empty ?? '');

  if (!same) $('photos').replaceChildren(el('p', { textContent: 'Loading photos...' }));
  const ratios = await Promise.all(photos.map(s => ratio(photoUrl(db, s, '_t'))));
  if (drawn.key !== key) return; // something newer was drawn meanwhile
  const columns = [el('ul'), el('ul')];
  const heights = [0, 0];
  // Oldest first, each above the last in the shorter column, so a new photo never moves others across.
  for (let i = photos.length - 1; i >= 0; i--) {
    const s = photos[i];
    const column = heights[0] <= heights[1] ? 0 : 1;
    columns[column].prepend(el('li', {}, tile(db, s, ratios[i], () => view(db, photos, s)), ...words(s)));
    heights[column] += 1 / ratios[i] + .35 + s.caption.length / 150; // in column widths, the words are a guess
  }
  const focused = document.activeElement?.id;
  $('photos').replaceChildren(...columns);
  if (focused) $(focused)?.focus({ preventScroll: true });
}

function tile(db, s, ratio, onclick) {
  const img = el('img', { loading: 'lazy', src: photoUrl(db, s, '_t'), alt: describe(s) }); // the sharp one loads when it is opened
  img.style.aspectRatio = `auto ${ratio}`;
  return el('button', { id: `photo-${s.path}`, onclick }, img);
}

// Width divided by height, read from the small copy. A slow or missing one counts as an upright phone photo.
const ratios = new Map();
function ratio(url) {
  if (!ratios.has(url)) ratios.set(url, new Promise(resolve => {
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth / img.naturalHeight);
    img.onerror = () => resolve(3 / 4);
    setTimeout(resolve, 4000, 3 / 4);
    img.src = url;
  }));
  return ratios.get(url);
}

const describe = s => s.name ? `${s.title}, by ${s.name}` : s.title;
// The host page leaves the name out while the winners are being picked.
const words = s => [...(s.name ? [el('span', { className: 'by', textContent: s.name })] : []), ...(s.caption ? [el('q', { textContent: s.caption })] : [])];

// Photos side by side, so the phone's own scrolling does the swiping.
const strip = $('viewer-photos');
let viewing = [];
const place = () => Math.round(strip.scrollLeft / strip.clientWidth);
export const inView = () => viewing[place()];
export function view(db, photos, s) {
  viewing = photos;
  strip.replaceChildren(...photos.map(p => {
    const img = el('img', { alt: describe(p) });
    img.style.backgroundImage = `url("${photoUrl(db, p, '_t')}")`; // the small copy shows until the sharp one is here
    img.dataset.src = photoUrl(db, p);
    return el('figure', {}, img, el('figcaption', {}, ...words(p)));
  }));
  if (!$('viewer').open) $('viewer').showModal();
  strip.scrollLeft = photos.findIndex(p => p.path === s.path) * strip.clientWidth;
  showPlace();
}
function showPlace() {
  const count = viewing.length;
  // Only the open photo and its neighbours, to save data.
  for (const figure of [...strip.children].slice(Math.max(0, place() - 1), place() + 2)) {
    const img = figure.firstChild;
    if (!img.src) img.src = img.dataset.src;
  }
  $('viewer-title').textContent = inView()?.title ?? '';
  $('viewer-count').textContent = count > 1 ? `${place() + 1} of ${count}` : '';
  $('previous').hidden = $('following').hidden = count < 2;
  $('previous').disabled = place() === 0;
  $('following').disabled = place() === count - 1;
  $('viewer').dispatchEvent(new Event('place'));
}
const turn = step => strip.scrollTo({ left: (place() + step) * strip.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
strip.onscroll = showPlace;
$('previous').onclick = () => turn(-1);
$('following').onclick = () => turn(1);
$('viewer').onkeydown = event => {
  const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  if (step) { event.preventDefault(); turn(step); }
};
