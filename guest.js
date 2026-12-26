import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { $, el, connect, say, must, busy, loadGame, splitPrompt, photoUrl, quote, every } from './common.js';
import { prepare } from './photo.js';

const db = connect('ispy-guest');
const uploads = new Map(); // prompt id -> { text, file, failed }
// These prompts have their own frame and drawing. Any other gets the gallery frame and the next drawing.
const looks = { 'movie still': ['film'], 'album cover': ['album', 'guitar'], 'accidental art': ['hung', 'rings'] };
const drawings = ['leaf', 'dinner', 'guitar', 'cottage', 'rings'];
let state, me, chosenPrompt, shown;
let openPrompt; // id of the prompt on the big card
let shownPrompt; // id of the prompt open in the gallery
let justFound; // its photo gets a small entrance

if (location.hash.length > 1) {
  $('code').value = location.hash.slice(1);
  $('code-label').hidden = $('code-hint').hidden = true;
}

async function refresh() {
  const { session } = await must(db.auth.getSession());
  me = session?.user.id;
  if (me) state = await loadGame(db);
  const joined = Boolean(me && state.players.some(p => p.id === me));
  $('join').hidden = joined;
  $('game').hidden = !joined;
  document.body.classList.toggle('playing', joined);
  if (joined) render();
}

function render() {
  // Redrawing only on a change keeps the page still while someone is using it.
  const snapshot = JSON.stringify([state, [...uploads], openPrompt, shownPrompt]);
  if (snapshot === shown) return renderPhotos();
  shown = snapshot;

  const { game, players, prompts, submissions } = state;
  const mine = new Map(submissions.filter(s => s.player_id === me).map(s => [s.prompt_id, s]));
  $('title').textContent = game.title;
  $('summary').textContent = `${players.find(p => p.id === me).name}, ${mine.size} of ${prompts.length} found`
    + (game.is_open ? '' : '. The game is closed.');

  // Redrawing replaces the buttons, so put the keyboard focus back afterwards.
  const focused = document.activeElement?.id;
  const next = prompts.find(p => !mine.has(p.id) && p.id !== openPrompt && !uploads.has(p.id));
  if (!prompts.some(p => p.id === openPrompt)) openPrompt = (next ?? prompts[0])?.id;
  renderPrompt(prompts.findIndex(p => p.id === openPrompt), mine, next);
  $('prompt-list').replaceChildren(...prompts.map((prompt, i) => {
    const done = mine.get(prompt.id);
    const upload = uploads.get(prompt.id);
    const status = upload?.failed ? 'not sent' : upload ? 'sending' : done ? 'found' : 'not found yet';
    const badge = upload?.failed ? 'alert' : done && !upload ? 'tick' : '';
    const { name } = splitPrompt(prompt.title);
    const stage = el('span', { className: 'stage' }, framed(i, done, '_t'));
    if (badge) stage.append(el('span', { className: `badge ${badge}`, innerHTML: icon(badge) }));
    return el('li', {}, el('button', { id: `prompt-${prompt.id}`, className: upload && !upload.failed ? 'sending' : '',
      ariaLabel: `${name}, ${status}`, ariaPressed: prompt.id === openPrompt, onclick: () => open(prompt.id) },
      stage, el('span', { className: 'name', textContent: name })));
  }));

  renderPeople();
  renderGallery();
  if (focused) $(focused)?.focus({ preventScroll: true });
}

// The guest's own row first, then everyone by name. One box per prompt, filled by that person's photo.
function renderPeople() {
  const { players, prompts, submissions } = state;
  const photos = new Map(submissions.map(s => [s.path, s]));
  const people = [...players].sort((a, b) => (b.id === me) - (a.id === me) || a.name.localeCompare(b.name));
  $('joined').textContent = `${players.length} joined, ${submissions.length} ${submissions.length === 1 ? 'photo' : 'photos'}`;
  $('people').replaceChildren(...people.map(p => {
    const theirs = prompts.map(prompt => photos.get(`${p.id}/${prompt.id}`));
    const boxes = theirs.map((s, i) => s
      ? el('button', { id: `box-${s.path}`, className: 'box', ariaLabel: `${s.title}, by ${s.name}`, onclick: () => view(theirs.filter(Boolean), s) },
        el('img', { loading: 'lazy', src: photoUrl(db, s, '_t'), alt: '' }))
      : el('span', { className: 'box', role: 'img', ariaLabel: `${splitPrompt(prompts[i].title).name}, no photo yet` }));
    return el('li', { className: p.id === me ? 'me' : '' }, el('span', { className: 'by', textContent: p.name }), el('span', { className: 'boxes' }, ...boxes));
  }));
}

// One prompt at a time.
function renderGallery() {
  const { prompts } = state;
  if (!prompts.some(p => p.id === shownPrompt)) shownPrompt = prompts[0]?.id;
  $('gallery-tabs').replaceChildren(...prompts.map(p => el('button', { id: `show-${p.id}`, ariaPressed: p.id === shownPrompt,
    textContent: splitPrompt(p.title).name, onclick: () => { shownPrompt = p.id; render(); scrollTo(0, Math.min(scrollY, $('gallery').offsetTop)); } })));
  renderPhotos();
}

// A collage: two columns, every photo in its own shape.
let drawn = {}; // the photos on the page now
async function renderPhotos() {
  if ($('gallery').hidden) return;
  const { game, prompts, submissions } = state;
  const photos = submissions.filter(s => s.prompt_id === shownPrompt);
  const key = JSON.stringify([shownPrompt, game.is_open, photos]);
  if (key === drawn.key) return;
  const same = drawn.prompt === shownPrompt;
  // New photos would move the ones being looked at, so they wait until the guest is back at the top. A removed photo goes at once.
  if (same && scrollY > $('gallery').offsetTop && drawn.photos.every(d => photos.some(s => s.path === d.path))) return;
  drawn = { key, prompt: shownPrompt, photos };

  if (!photos.length) {
    const i = prompts.findIndex(p => p.id === shownPrompt);
    if (i < 0) return $('photos').replaceChildren();
    const empty = el('div', { className: 'waiting' }, framed(i), el('p', { textContent: 'No photos yet' }));
    if (game.is_open) empty.append(el('button', { id: 'first-photo', className: 'ink', textContent: 'Take the first photo', onclick: () => {
      open(prompts[i].id);
      document.querySelector('[data-tab=prompts]').click();
    } }));
    return $('photos').replaceChildren(empty);
  }

  if (!same) $('photos').replaceChildren(el('p', { textContent: 'Loading photos...' }));
  const ratios = await Promise.all(photos.map(ratio));
  if (drawn.key !== key) return; // something newer was drawn meanwhile
  const columns = [el('ul'), el('ul')];
  const heights = [0, 0];
  // Oldest first, each above the last in the shorter column, so a new photo never moves others across.
  for (let i = photos.length - 1; i >= 0; i--) {
    const s = photos[i];
    const column = heights[0] <= heights[1] ? 0 : 1;
    columns[column].prepend(el('li', {}, tile(s, ratios[i], () => view(photos, s)), ...words(s)));
    heights[column] += 1 / ratios[i] + .35 + s.caption.length / 150; // in column widths, the words are a guess
  }
  const focused = document.activeElement?.id;
  $('photos').replaceChildren(...columns);
  if (focused) $(focused)?.focus({ preventScroll: true });
}

function tile(s, ratio, onclick) {
  const img = el('img', { loading: 'lazy', src: photoUrl(db, s), alt: `${s.title}, by ${s.name}` });
  img.style.aspectRatio = `auto ${ratio}`;
  img.style.backgroundImage = `url("${photoUrl(db, s, '_t')}")`; // the small copy shows until the sharp one is here
  return el('button', { id: `photo-${s.path}`, onclick }, img);
}

// Width divided by height, read from the small copy. A slow or missing one counts as an upright phone photo.
const ratios = new Map();
function ratio(s) {
  const url = photoUrl(db, s, '_t');
  if (!ratios.has(url)) ratios.set(url, new Promise(resolve => {
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth / img.naturalHeight);
    img.onerror = () => resolve(3 / 4);
    setTimeout(resolve, 4000, 3 / 4);
    img.src = url;
  }));
  return ratios.get(url);
}

const words = s => [el('span', { className: 'by', textContent: s.name }), ...(s.caption ? [el('q', { textContent: s.caption })] : [])];

const icon = name => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;

const look = i => looks[splitPrompt(state.prompts[i].title).name.toLowerCase()] ?? ['hung', drawings[i % 5]];
const record = () => el('span', { className: 'record', innerHTML: '<svg viewBox="0 0 100 100" preserveAspectRatio="xMaxYMid" aria-hidden="true"><use href="#record"/></svg>' });
const string = () => el('span', { className: 'string', innerHTML: '<svg viewBox="0 0 80 26" aria-hidden="true"><path d="M8 26 40 5l32 21"/><circle cx="40" cy="4" r="3"/></svg>' });

// The photo, or a drawing until there is one, inside the object the prompt is about.
function framed(i, done, suffix, onclick) {
  const [kind, drawing] = look(i);
  const image = done ? el('img', { className: 'photo', loading: 'lazy', src: photoUrl(db, done, suffix), alt: '' })
    : drawing ? el('img', { src: `assets/art/${drawing}.webp`, alt: '' }) : el('span', { className: 'still' });
  const art = onclick
    ? el('button', { id: 'my-photo', className: 'art', ariaLabel: 'See your photo larger', onclick }, image)
    : el('span', { className: 'art' }, image);
  const piece = el('span', { className: `piece ${kind}` }, art);
  if (kind === 'film') { art.before(el('i')); art.after(el('i')); }
  if (kind === 'album') art.before(record());
  if (kind === 'hung') art.before(string());
  return piece;
}

function open(promptId) {
  openPrompt = promptId;
  justFound = undefined;
  render();
}

function renderPrompt(i, mine, next) {
  const card = $('prompt');
  const prompt = state.prompts[i];
  if (!prompt) {
    card.className = 'empty';
    card.replaceChildren(el('h2', { textContent: 'The prompts are on their way' }), el('p', { textContent: 'They will appear here by themselves.' }));
    return;
  }
  const done = mine.get(prompt.id);
  const upload = uploads.get(prompt.id);
  const sending = upload && !upload.failed;
  const { name, detail } = splitPrompt(prompt.title);
  card.className = done && prompt.id === justFound ? 'fresh' : '';
  if (done) justFound = undefined;
  const piece = framed(i, done, '', done && (() => view([done], done)));
  if (piece.matches('.hung')) piece.append(el('span', { className: 'plaque ink', textContent: done ? `by ${done.name}` : 'Your name here' }));
  card.replaceChildren(el('div', { className: 'wall' }, el('div', { className: 'stage' }, piece)),
    el('div', { className: 'heading' },
      el('h2', { className: name.length > 45 ? 'long' : '', textContent: name }),
      ...(done ? [el('p', { className: 'found', innerHTML: icon('tick') }, 'Found')] : [])));
  if (done && !upload && (done.caption || state.game.is_open)) card.append(captionLine(done));
  else if (detail) card.append(el('p', { textContent: detail }));

  if (upload) card.append(el('p', { className: upload.failed ? 'error' : 'progress', role: 'status', textContent: upload.text }));
  const actions = el('div', { className: 'actions' });
  card.append(actions);
  const action = (id, label, onclick, quiet, camera) => actions.append(
    el('button', { id, className: `ink${quiet ? ' quiet' : ''}`, onclick, innerHTML: camera ? icon('camera') : '' }, label));
  if (upload?.failed) action('retry', 'Try again', () => send(prompt.id, upload.file));
  else if ((done || sending) && next) action('next', 'Next prompt', () => open(next.id));
  if (state.game.is_open && !sending) {
    const quiet = Boolean(upload || done);
    action('add', done ? 'Change photo' : upload ? 'Choose another photo' : 'Add photo', () => pick(prompt.id), quiet, !quiet);
  }
}

function captionLine(s) {
  const line = el('div', { className: 'my-caption' },
    el('p', { textContent: s.caption ? quote(s.caption) : 'Add a short caption. A good one could help you win.' }));
  if (state.game.is_open) line.append(el('button', { id: 'edit-caption', className: 'link', textContent: s.caption ? 'Edit caption' : 'Add a caption', onclick: () => {
    chosenPrompt = s.prompt_id;
    $('caption').value = s.caption;
    $('caption-error').textContent = '';
    $('captioner').showModal();
  } }));
  return line;
}
$('caption-form').onsubmit = async event => {
  event.preventDefault();
  $('save-caption').disabled = true;
  $('caption-error').textContent = '';
  try {
    await must(db.rpc('save_caption', { prompt_id: chosenPrompt, caption: $('caption').value }));
    await refresh().catch(console.error); // the caption is safe, the next refresh will show it
    $('captioner').close();
    $('edit-caption')?.focus(); // saving redrew the button
  } catch (error) {
    console.error(error);
    $('caption-error').textContent = navigator.onLine ? error.message : 'No connection. Please try again.';
  } finally {
    $('save-caption').disabled = false;
  }
};
$('cancel-caption').onclick = () => $('captioner').close();

// The photos of one prompt or one person side by side, so the phone's own scrolling does the swiping.
const strip = $('viewer-photos');
let viewing = [];
const place = () => Math.round(strip.scrollLeft / strip.clientWidth);
function view(photos, s) {
  viewing = photos;
  strip.replaceChildren(...photos.map(p => el('figure', {},
    el('img', { loading: 'lazy', src: photoUrl(db, p), alt: `${p.title}, by ${p.name}` }), el('figcaption', {}, ...words(p)))));
  $('viewer').showModal();
  strip.scrollLeft = photos.indexOf(s) * strip.clientWidth;
  showPlace();
}
function showPlace() {
  const count = viewing.length;
  $('viewer-title').textContent = viewing[place()]?.title ?? '';
  $('viewer-count').textContent = count > 1 ? `${place() + 1} of ${count}` : '';
  $('previous').hidden = $('following').hidden = count < 2;
  $('previous').disabled = place() === 0;
  $('following').disabled = place() === count - 1;
}
const turn = step => strip.scrollTo({ left: (place() + step) * strip.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
strip.onscroll = showPlace;
$('previous').onclick = () => turn(-1);
$('following').onclick = () => turn(1);
$('viewer').onkeydown = event => {
  const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  if (step) { event.preventDefault(); turn(step); }
};

function pick(promptId) {
  chosenPrompt = promptId;
  if (localStorage.getItem('ispy-tips-seen')) choose();
  else $('tips').showModal();
}
function choose() {
  localStorage.setItem('ispy-tips-seen', '1');
  $('photo-file').value = '';
  $('photo-file').click();
}
$('choose').onclick = choose;
$('photo-file').onchange = () => { if ($('photo-file').files[0]) send(chosenPrompt, $('photo-file').files[0]); };

// XMLHttpRequest because fetch can't report upload progress.
async function put(bucket, path, blob, onProgress) {
  const { session } = await must(db.auth.getSession());
  await new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', `${SUPABASE_URL}/storage/v1/object/${bucket}/${path}`);
    request.setRequestHeader('apikey', SUPABASE_KEY);
    request.setRequestHeader('Authorization', `Bearer ${session.access_token}`);
    request.setRequestHeader('Content-Type', blob.type);
    request.setRequestHeader('Cache-Control', 'max-age=604800');
    request.setRequestHeader('x-upsert', 'true'); // a retake replaces the old photo
    request.timeout = 5 * 60 * 1000;
    if (onProgress) request.upload.onprogress = e => onProgress(e.loaded / e.total);
    request.onload = () => request.status < 300 ? resolve() : reject(new Error('The upload was refused. Is the game still open?'));
    request.onerror = request.ontimeout = () => reject(new Error('The connection dropped.'));
    request.send(blob);
  });
}

async function send(promptId, file) {
  const show = text => { uploads.set(promptId, { text }); render(); };
  try {
    show('Preparing photo...');
    const { original, gallery, thumb, pixels } = await prepare(file);
    if (pixels < 4_000_000 && !confirm('This photo is low resolution. For a sharper one, take it with your normal camera app. Send this one anyway?')) {
      uploads.delete(promptId);
      render();
      return;
    }
    const path = `${me}/${promptId}`;
    await put('originals', path, original, done => show(`Uploading ${Math.round(done * 100)}%`));
    show('Finishing...');
    await Promise.all([put('gallery', path, gallery), put('gallery', `${path}_t`, thumb)]);
    await must(db.rpc('submit_photo', { prompt_id: promptId }));
    uploads.delete(promptId);
    justFound = promptId;
    render();
    await refresh().catch(console.error); // the photo is safe, the next refresh will show it
  } catch (error) {
    console.error(error);
    uploads.set(promptId, { text: `Not sent. ${error.message}`, file, failed: true });
    render();
  }
}

$('join').onsubmit = event => {
  event.preventDefault();
  busy(event.submitter, async () => {
    const { session } = await must(db.auth.getSession());
    if (!session) await must(db.auth.signInAnonymously());
    await must(db.rpc('join_game', { code: $('code').value, name: $('name').value }));
    await refresh();
  });
};

for (const button of document.querySelectorAll('[data-tab]')) {
  button.onclick = () => {
    for (const other of document.querySelectorAll('[data-tab]')) {
      other.setAttribute('aria-pressed', other === button);
      $(other.dataset.tab).hidden = other !== button;
    }
    scrollTo(0, 0);
    if (state) renderPhotos();
  };
}

addEventListener('beforeunload', event => {
  if ([...uploads.values()].some(u => !u.failed)) event.preventDefault();
});

refresh().catch(error => { console.error(error); say("Can't reach the game. Retrying...", true); });
every(20_000, async () => { await refresh(); if ($('message').textContent.startsWith("Can't reach")) say(''); });
