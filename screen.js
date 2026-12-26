import { $, el, connect, say, must, loadGame, splitPrompt, photoUrl, quote, every } from './common.js';
import { look, drawn, record, string } from './frames.js';

const db = connect('ispy-host'); // uses the login from host.html
let state, mode;
let step = -1; // where the ceremony is: the title card, two steps for each winner, then all of them. -1 before it starts
let presented; // the step on the screen now
let winners = [];
const last = () => winners.length * 2 + 1;
let wake;
const wait = ms => new Promise(resolve => { wake = resolve; setTimeout(resolve, ms); });

async function refresh() {
  const { session } = await must(db.auth.getSession());
  const secret = session && await must(db.from('event_secret').select('code').maybeSingle());
  if (!secret) {
    $('message').replaceChildren('Please ', el('a', { href: 'host.html', textContent: 'log in as the host' }), ' first, then come back.');
    return;
  }
  say('');
  if (!$('qr').hasChildNodes()) {
    const qr = qrcode(0, 'M');
    qr.addData(`${new URL('./', location.href)}#${secret.code}`);
    qr.make();
    $('code').replaceChildren('Event code: ', el('strong', { textContent: secret.code }));
    $('qr').innerHTML = qr.createSvgTag({ scalable: true, margin: 4, alt: 'QR code to join the game' });
  }
  const before = state;
  state = await loadGame(db);
  if (state.game.is_open || (before?.revealed && !state.revealed)) step = -1;
  if (state.revealed && step < 0) { winners = state.winners; step = last(); }
  // The ceremony is over, so everyone's phone may show the winners now.
  if (step >= 0 && step === last() && !state.revealed) {
    await must(db.from('game').update({ winners_shown: true }).eq('id', true));
    state.revealed = true;
  }

  const photos = state.submissions.length;
  $('title').textContent = state.game.title;
  $('join').hidden = !state.game.is_open;
  $('count').textContent = state.game.is_open ? `${state.players.length} joined, ${photos} ${photos === 1 ? 'photo' : 'photos'} so far`
    : "Time's up! The winners are being chosen.";
  setMode();
  if (!before) run();
}

function setMode() {
  const now = step >= 0 ? 'winners' : state.submissions.length ? 'photos' : 'empty';
  if (now === mode) return;
  mode = now;
  document.body.className = mode;
  wake?.();
}

async function run() {
  for (;;) {
    try {
      if (mode !== 'winners') { $('full').hidden = true; presented = undefined; }
      if (mode === 'winners') { await present(); await wait(60_000); }
      else if (mode === 'photos') { await next(); await wait(9000); }
      else { invite(); await wait(60_000); }
    } catch (error) {
      console.error(error);
      await wait(3000);
    }
  }
}

// Space, the arrows, a click or a presentation clicker move the ceremony along.
function move(by) {
  if (!state || state.game.is_open || !state.winners.length) return;
  if (step < 0) {
    if (by < 0) return;
    winners = state.winners;
    winners.forEach(photo); // fetched now, so each one appears at once
  }
  step = Math.min(Math.max(step + by, 0), last());
  setMode();
  wake?.();
  if (step === last()) refresh().catch(console.error);
}
const keys = { ' ': 1, Enter: 1, ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1 };
addEventListener('keydown', event => {
  if (!keys[event.key] || event.target.closest('a')) return;
  event.preventDefault();
  if (!event.repeat) move(keys[event.key]);
});
addEventListener('click', event => { if (!event.target.closest('a')) move(1); });

// Before the first photo: what to look for.
function invite() {
  const pieces = state.prompts.map(framed);
  put(el('ul', { className: 'row' }, ...state.prompts.map((p, i) =>
    el('li', {}, el('div', { className: 'stage' }, pieces[i]), el('h2', { textContent: splitPrompt(p.title).name })))),
  el('p', { className: 'quote', textContent: 'The first photo will appear here' }));
}

// Random order, each photo once before any comes back. A photo that has just arrived goes next.
// Tall photos go in pairs, to fill the screen.
const known = new Set();
let queue = [];
let lastUp = [];
async function next() {
  const photos = new Map(state.submissions.map(s => [`${s.path} ${s.created_at}`, s]));
  const fresh = [...photos.keys()].filter(key => !known.has(key));
  fresh.forEach(key => known.add(key));
  queue = [...shuffle(fresh), ...queue.filter(key => photos.has(key))];
  if (!queue.length) {
    const round = shuffle([...photos.keys()]);
    queue = [...round.filter(key => !lastUp.includes(key)), ...round.filter(key => lastUp.includes(key))];
  }
  const keys = [queue[0]];
  const up = [[photos.get(queue[0]), await photo(photos.get(queue[0]))]];
  if (shape(up[0][1]) < 1) {
    for (const key of queue.slice(1, 8)) {
      const img = await photo(photos.get(key));
      if (shape(img) < 1) { keys.push(key); up.push([photos.get(key), img]); break; }
    }
  }
  if (mode !== 'photos') return;
  queue = queue.filter(key => !keys.includes(key));
  lastUp = keys;
  // No names before the ceremony, because the couple can see this screen.
  const slide = el('div', { className: 'slide' }, ...up.map(([s, img]) => {
    const figure = el('figure', {}, el('span', { className: 'whole' }, img, doodle(s)), el('figcaption', { textContent: s.caption && quote(s.caption) }));
    figure.style.setProperty('--r', shape(img));
    return figure;
  }));
  slide.style.setProperty('--sum', up.reduce((sum, [, img]) => sum + shape(img), 0));
  slide.style.setProperty('--gaps', up.length - 1);
  put(slide);
}

async function present() {
  const now = step;
  if (now === presented) return;
  const s = winners[Math.floor((now - 1) / 2)];
  if (now === 0) {
    put('');
    full(el('img', { className: 'names', src: 'assets/art/names.svg', alt: 'Gayathri & Nithin' }), el('h1', { textContent: 'The winners' }), el('p', { textContent: 'Chosen without knowing who took them' }));
  } else if (now === last()) {
    const photos = await Promise.all(winners.map(photo));
    if (now !== step) return;
    full(el('h1', { textContent: 'The winners' }), el('ul', { className: 'row' }, ...winners.map((s, i) =>
      el('li', {}, el('div', { className: 'stage' }, photos[i]), el('h2', { textContent: s.title }), winner(s)))));
    confetti();
  } else if (now % 2) {
    put('');
    full(el('h1', { textContent: s.title }), el('p', { textContent: 'And the winner is...' }));
  } else {
    const img = await photo(s);
    if (now !== step) return;
    img.style.setProperty('--r', shape(img));
    $('full').hidden = true;
    put(img, el('h2', { textContent: s.title }), winner(s), ...(s.caption ? [el('p', { className: 'quote', textContent: quote(s.caption) })] : []));
    confetti();
  }
  presented = now;
}

function winner(s) {
  const name = el('p', { className: 'winner', textContent: s.name });
  name.style.setProperty('--long', Math.max(6, ...s.name.split(/\s+/).map(word => word.length))); // the longest word sets the size
  return name;
}

function full(...content) {
  $('full').replaceChildren(...content);
  $('full').hidden = false;
  $('full').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 600, easing: 'ease-out' });
}

function put(piece, ...words) {
  for (const old of $('stage').children) old.animate({ opacity: 0 }, { duration: 500, fill: 'forwards' }).onfinish = () => old.remove();
  $('stage').append(piece);
  if (piece) piece.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 900, easing: 'ease-out' });
  $('words').replaceChildren(...words);
  $('words').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 900, easing: 'ease-out' });
}

// Tells which prompt a photo is for.
function doodle(s) {
  const i = state.prompts.findIndex(p => p.id === s.prompt_id);
  return el('span', { className: 'stage doodle', role: 'img', ariaLabel: s.title }, framed(state.prompts[i], i));
}

// The drawing in its prompt's object.
function framed(prompt, i) {
  const [kind, drawing] = look(state.prompts, i);
  const art = el('span', { className: 'art' }, drawn(drawing));
  const piece = el('span', { className: `piece ${kind}` }, art);
  if (kind === 'album') art.before(record());
  if (kind === 'hung') art.before(string());
  if (kind === 'film') { art.before(el('i')); art.after(el('i')); }
  return piece;
}

function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

const shape = img => img.naturalWidth / img.naturalHeight || .75;
async function photo(s) {
  const img = el('img', { className: 'photo', src: photoUrl(db, s), alt: s.title });
  await img.decode().catch(console.error); // a photo that won't load must not stop the show
  return img;
}

function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const colours = ['#edc56d', '#f0a88f', '#a9c98a', '#8fb9c4', '#1f5a40'];
  for (let i = 0; i < 90; i++) {
    const petal = el('i');
    petal.style.cssText = `left: ${Math.random() * 100}vw; background: ${colours[i % 5]}`;
    $('confetti').append(petal);
    const turn = Math.random() * 720 - 360;
    petal.animate([{ translate: '0 -5vh', rotate: '0deg' }, { translate: `${Math.random() * 20 - 10}vw 108vh`, rotate: `${turn}deg` }],
      { duration: 4000 + Math.random() * 3500, delay: Math.random() * 1200, easing: 'cubic-bezier(.3, .2, .7, .9)', fill: 'backwards' }).onfinish = () => petal.remove();
  }
}

refresh().catch(error => say(error.message, true));
every(5000, refresh); // one screen, so it can ask often: new photos and the winners appear quickly
