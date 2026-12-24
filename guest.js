import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { $, el, connect, say, must, busy, loadGame, photoUrl, every } from './common.js';
import { prepare } from './photo.js';
import { rank } from './score.js';

const db = connect('ispy-guest');
const uploads = new Map(); // prompt id -> { text, file, failed }
let state, me, chosenPrompt, shown;

if (location.hash.length > 1) {
  $('code').value = location.hash.slice(1);
  $('code-label').hidden = true;
}

async function refresh() {
  const { session } = await must(db.auth.getSession());
  me = session?.user.id;
  if (me) state = await loadGame(db);
  const joined = Boolean(me && state.players.some(p => p.id === me));
  $('join').hidden = joined;
  $('game').hidden = !joined;
  if (joined) render();
}

function render() {
  // Redrawing only on a change keeps the page still while someone is using it.
  const snapshot = JSON.stringify([state, [...uploads]]);
  if (snapshot === shown) return;
  shown = snapshot;

  const { game, players, prompts, submissions } = state;
  const mine = new Map(submissions.filter(s => s.player_id === me).map(s => [s.prompt_id, s]));
  const ranking = rank(players, prompts, submissions);
  const row = ranking.find(r => r.id === me);
  $('title').textContent = game.title;
  $('summary').textContent = `${row.name}: ${row.score} points, ${mine.size} of ${prompts.length} found`
    + (game.is_open ? '' : '. The game is closed.');

  $('prompt-list').replaceChildren(...prompts.map(prompt => {
    const done = mine.get(prompt.id);
    const upload = uploads.get(prompt.id);
    const item = el('li', { className: done ? 'done' : '' },
      el('h2', { textContent: prompt.title }),
      el('p', { textContent: `${prompt.points} points${done ? ' ✓' : ''}` }));
    if (done) item.append(el('img', { src: photoUrl(db, done, '_t'), alt: 'Your photo' }));
    if (upload) item.append(el('p', { className: upload.failed ? 'error' : '', textContent: upload.text }));
    if (upload?.failed) item.append(el('button', { textContent: 'Try again', onclick: () => send(prompt.id, upload.file) }));
    if (game.is_open && (!upload || upload.failed)) {
      item.append(el('button', { textContent: done ? 'Change photo' : 'Add photo', onclick: () => pick(prompt.id) }));
    }
    return item;
  }));

  $('ranking').replaceChildren(...ranking.map(r =>
    el('li', { className: r.id === me ? 'me' : '' }, el('span', { textContent: r.name }), el('strong', { textContent: r.score }))));

  $('photos').replaceChildren(...(submissions.length ? submissions.map(s =>
    el('button', { onclick: () => view(s) },
      el('img', { loading: 'lazy', src: photoUrl(db, s, '_t'), alt: `${s.title}, by ${s.name}` })))
    : ['No photos yet. Be the first!']));
}

function view(s) {
  $('viewer-photo').src = photoUrl(db, s);
  $('viewer-photo').alt = s.title;
  $('viewer-caption').textContent = `${s.title}, by ${s.name}`;
  $('viewer').showModal();
}

function pick(promptId) {
  chosenPrompt = promptId;
  $('photo-file').value = '';
  $('photo-file').click();
}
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
  };
}

addEventListener('beforeunload', event => {
  if ([...uploads.values()].some(u => !u.failed)) event.preventDefault();
});

refresh().catch(error => { console.error(error); say("Can't reach the game. Retrying...", true); });
every(20_000, async () => { await refresh(); if ($('message').textContent.startsWith("Can't reach")) say(''); });
