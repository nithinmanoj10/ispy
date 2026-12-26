import { $, el, connect, say, must, loadGame, photoUrl, every } from './common.js';

const db = connect('ispy-host'); // uses the login from host.html
let state, current;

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
  const first = !state;
  state = await loadGame(db);
  $('title').textContent = state.game.title;
  $('join').hidden = state.revealed;
  const photos = state.submissions.length;
  $('count').textContent = state.revealed ? 'The winners' : `${state.players.length} joined, ${photos} ${photos === 1 ? 'photo' : 'photos'} so far`;
  if (first) next();
}

// Newest first, then round again. Only the winners once they are shown.
function next() {
  if (!state) return;
  const list = state.revealed ? state.winners : state.submissions;
  $('photo').hidden = !list.length;
  if (!list.length) { $('caption').textContent = 'The first photo will appear here'; return; }
  const s = list[(list.findIndex(x => x.path === current) + 1) % list.length];
  current = s.path;
  $('photo').onload = () => $('photo').animate([{ opacity: 0 }, { opacity: 1 }], 600);
  $('photo').src = photoUrl(db, s);
  $('photo').alt = s.title;
  $('caption').replaceChildren(...(s.caption ? [el('q', { textContent: s.caption })] : []), state.revealed ? `${s.title} winner: ${s.name}` : s.title); // no name before the reveal, the couple can see this screen
}

refresh().catch(error => say(error.message, true));
every(20_000, refresh);
setInterval(next, 7000);
