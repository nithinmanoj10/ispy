import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const $ = id => document.getElementById(id);

export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

// Guest and host logins are stored separately, so one phone can be both.
export function connect(storageKey) {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    say('This app is not connected yet. Add your Supabase details to config.js.', true);
    throw new Error('config.js is empty');
  }
  return supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { storageKey } });
}

export function say(message, isError = false) {
  $('message').textContent = message;
  $('message').className = isError ? 'error' : '';
}

export async function must(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

// Runs a button's action once at a time and shows any error.
export async function busy(button, action) {
  button.disabled = true;
  say('');
  try {
    await action();
  } catch (error) {
    console.error(error);
    say(navigator.onLine ? error.message : 'No connection. Please try again.', true);
  } finally {
    button.disabled = false;
  }
}

// "Movie Still: A photo that..." is a short name and a description. Without a colon it is all name.
export function splitPrompt(title) {
  const [, name, detail] = title.match(/^(.+?)\s*:\s+(.+)$/s) ?? [, title, ''];
  return { name, detail };
}

export async function loadGame(db) {
  const [game, players, prompts, submissions, picks] = await Promise.all([
    must(db.from('game').select('title,is_open,winners_shown').single()),
    must(db.from('players').select('id,name')),
    must(db.from('prompts').select('id,title').order('id')),
    must(db.from('submissions').select('player_id,prompt_id,created_at,caption').order('created_at', { ascending: false })),
    must(db.from('winners').select('player_id,prompt_id')), // guests get none until the host shows them
  ]);
  document.title = game.title;
  const names = new Map(players.map(p => [p.id, p.name]));
  const titles = new Map(prompts.map(p => [p.id, splitPrompt(p.title).name]));
  for (const s of submissions) {
    s.path = `${s.player_id}/${s.prompt_id}`;
    s.name = names.get(s.player_id) ?? 'Guest';
    s.title = titles.get(s.prompt_id) ?? '';
  }
  const winners = prompts.map(p => submissions.find(s => s.prompt_id === p.id
    && picks.some(w => w.prompt_id === p.id && w.player_id === s.player_id))).filter(Boolean);
  const revealed = game.winners_shown && !game.is_open && winners.length > 0;
  return { game, players, prompts, submissions, winners, revealed };
}

// The time in the link makes browsers fetch a retaken photo instead of the old one.
export const photoUrl = (db, s, suffix = '') =>
  `${db.storage.from('gallery').getPublicUrl(s.path + suffix).data.publicUrl}?v=${Date.parse(s.created_at)}`;

export const quote = text => `“${text}”`;

export function every(ms, action) {
  const tick = () => { if (!document.hidden) action().catch(console.error); };
  setInterval(tick, ms);
  document.addEventListener('visibilitychange', tick);
}
