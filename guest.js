import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { $, el, connect, say, must, busy, loadGame, splitPrompt, photoUrl, every } from './common.js';
import { prepare } from './photo.js';
import { rank } from './score.js';

const db = connect('ispy-guest');
const uploads = new Map(); // prompt id -> { text, file, failed }
// These prompts have their own frame and drawing. Any other gets the gallery frame and the next drawing.
const looks = { 'movie still': ['film'], 'album cover': ['album', 'guitar'], 'accidental art': ['hung', 'rings'] };
const drawings = ['leaf', 'dinner', 'guitar', 'cottage', 'rings'];
let state, me, chosenPrompt, shown;
let openPrompt; // id of the prompt on the big card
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
  const snapshot = JSON.stringify([state, [...uploads], openPrompt]);
  if (snapshot === shown) return;
  shown = snapshot;

  const { game, players, prompts, submissions } = state;
  const mine = new Map(submissions.filter(s => s.player_id === me).map(s => [s.prompt_id, s]));
  const ranking = rank(players, prompts, submissions);
  const row = ranking.find(r => r.id === me);
  $('title').textContent = game.title;
  $('points').hidden = false;
  $('points').replaceChildren(el('strong', { textContent: row.score }), ' points');
  $('summary').textContent = `${row.name}, ${mine.size} of ${prompts.length} found`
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
  if (focused) $(focused)?.focus({ preventScroll: true });

  $('ranking').replaceChildren(...ranking.map(r =>
    el('li', { className: r.id === me ? 'me' : '' }, el('span', { textContent: r.name }), el('strong', { textContent: r.score }))));
  $('ranking').querySelector('.me')?.setAttribute('aria-current', 'true');

  $('photos').replaceChildren(...(submissions.length ? submissions.map(s =>
    el('button', { onclick: () => view(s) },
      el('img', { loading: 'lazy', src: photoUrl(db, s, '_t'), alt: `${s.title}, by ${s.name}` })))
    : ['No photos yet. Be the first!']));
}

const icon = name => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;

// The photo, or a drawing until there is one, inside the object the prompt is about.
function framed(i, done, suffix, onclick) {
  const [kind, drawing] = looks[splitPrompt(state.prompts[i].title).name.toLowerCase()] ?? ['hung', drawings[i % 5]];
  const image = done ? el('img', { className: 'photo', src: photoUrl(db, done, suffix), alt: '' })
    : drawing ? el('img', { src: `assets/art/${drawing}.webp`, alt: '' }) : el('span', { className: 'still' });
  const art = onclick
    ? el('button', { id: 'my-photo', className: 'art', ariaLabel: 'See your photo larger', onclick }, image)
    : el('span', { className: 'art' }, image);
  const piece = el('span', { className: `piece ${kind}` }, art);
  if (kind === 'film') { art.before(el('i')); art.after(el('i')); }
  if (kind === 'album') art.before(el('span', { className: 'record', innerHTML: '<svg viewBox="0 0 100 100" aria-hidden="true"><use href="#record"/></svg>' }));
  if (kind === 'hung') art.before(el('span', { className: 'string', innerHTML: '<svg viewBox="0 0 80 26" aria-hidden="true"><path d="M8 26 40 5l32 21"/><circle cx="40" cy="4" r="3"/></svg>' }));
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
  const piece = framed(i, done, '', done && (() => view(done)));
  if (piece.matches('.hung')) piece.append(el('span', { className: 'plaque ink', textContent: done ? `by ${done.name}` : 'Your name here' }));
  card.replaceChildren(el('div', { className: 'wall' }, el('div', { className: 'stage' }, piece)),
    el('div', { className: 'heading' },
      el('h2', { className: name.length > 45 ? 'long' : '', textContent: name }),
      el('p', { className: done ? 'found' : '', innerHTML: done ? icon('tick') : '' }, done ? 'Found' : `${prompt.points} points`)));
  if (detail) card.append(el('p', { textContent: detail }));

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

function view(s) {
  $('viewer-photo').src = photoUrl(db, s);
  $('viewer-photo').alt = s.title;
  $('viewer-caption').textContent = `${s.title}, by ${s.name}`;
  $('viewer').showModal();
}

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
  };
}

addEventListener('beforeunload', event => {
  if ([...uploads.values()].some(u => !u.failed)) event.preventDefault();
});

refresh().catch(error => { console.error(error); say("Can't reach the game. Retrying...", true); });
every(20_000, async () => { await refresh(); if ($('message').textContent.startsWith("Can't reach")) say(''); });
