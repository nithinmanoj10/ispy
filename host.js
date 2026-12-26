import { $, el, connect, say, must, busy, loadGame, splitPrompt, quote, every } from './common.js';
import { drawTabs, drawPhotos, view, inView } from './gallery.js';
import { zip } from './zip.js';

const db = connect('ispy-host');
let state, shown;
let shownPrompt; // id of the prompt open in the photos

async function refresh(now) {
  const { session } = await must(db.auth.getSession());
  $('login').hidden = Boolean(session);
  if (!session) { $('panel').hidden = true; return; }
  const secret = await must(db.from('event_secret').select('code').maybeSingle());
  if (!secret) {
    await db.auth.signOut();
    $('login').hidden = false;
    throw new Error('This account is not a host. See step 3 in the README.');
  }
  state = await loadGame(db);
  if (!state.revealed) for (const s of state.submissions) s.name = ''; // picking is blind, so names wait for the reveal
  $('panel').hidden = false;
  const link = `${new URL('./', location.href)}#${secret.code}`;
  $('link').href = $('link').textContent = link;
  render();
  await renderPhotos(now);
}

function render() {
  const snapshot = JSON.stringify(state);
  if (snapshot === shown) return; // don't wipe a prompt while it is being edited
  shown = snapshot;
  const { game, players, prompts, submissions, winners, revealed } = state;
  $('status').textContent = `${game.is_open ? 'Open' : 'Closed'}. ${players.length} players, ${submissions.length} photos.`;
  $('toggle').textContent = game.is_open ? 'Close the game' : 'Open the game';
  if (document.activeElement !== $('title')) $('title').value = game.title;

  if (!$('prompt-list').contains(document.activeElement)) {
    $('prompt-list').replaceChildren(...prompts.map(prompt => {
      const title = el('input', { className: 'ink', value: prompt.title, required: true, maxLength: 120, ariaLabel: 'Prompt' });
      const form = el('form', { className: 'row' }, title, el('button', { className: 'ink quiet', textContent: 'Save' }),
        el('button', { type: 'button', className: 'ink quiet', textContent: 'Delete', onclick: event => act(event.target, async () => {
          if (submissions.some(s => s.prompt_id === prompt.id)) throw new Error('Remove the photos for this prompt first.');
          if (confirm(`Delete "${prompt.title}"?`)) await must(db.from('prompts').delete().eq('id', prompt.id));
        }) }));
      form.onsubmit = event => {
        event.preventDefault();
        act(event.submitter, () => must(db.from('prompts')
          .update({ title: title.value.trim() }).eq('id', prompt.id)));
      };
      return el('li', {}, form);
    }));
  }

  $('winner-list').replaceChildren(...prompts.map(p =>
    el('li', {}, `${splitPrompt(p.title).name}: `, el('strong', { textContent: winnerOf(p.id) ? winnerOf(p.id).name || 'picked' : 'not picked yet' }))));
  $('reveal').textContent = revealed ? 'Hide the winners' : 'Show the winners to everyone';
  $('reveal').disabled = game.is_open || !winners.length;
  $('reveal-hint').hidden = !game.is_open;
}

const photosOf = id => state.submissions.filter(s => s.prompt_id === id);
const winnerOf = id => state.winners.find(s => s.prompt_id === id);

async function renderPhotos(now) {
  const { prompts, submissions, winners } = state;
  if (!prompts.some(p => p.id === shownPrompt)) shownPrompt = prompts[0]?.id;
  drawTabs(prompts, shownPrompt, id => { shownPrompt = id; renderPhotos(); });
  await drawPhotos(db, shownPrompt, photosOf(shownPrompt), el('p', { textContent: 'No photos yet.' }), now);
  for (const s of submissions) $(`photo-${s.path}`)?.parentElement.classList.toggle('won', winners.includes(s));
}

// What the host can do with the open photo.
$('viewer').addEventListener('place', () => {
  const s = inView();
  if (!s) return;
  const winner = winnerOf(s.prompt_id);
  const won = winner?.path === s.path;
  if (won) $('viewer-title').textContent = `${s.title} winner`;
  $('pick').textContent = won ? 'Undo pick' : winner ? 'Pick this one instead' : 'Pick as winner';
  $('pick').classList.toggle('quiet', won);
  $('remove-caption').hidden = !s.caption;
});
const onPhoto = (id, action) => $(id).onclick = async () => {
  const s = inView();
  $('viewer-error').textContent = '';
  await act($(id), () => action(s));
  if ($('message').className === 'error') $('viewer-error').textContent = $('message').textContent; // the page's own message is behind the photo
  const photos = photosOf(s.prompt_id);
  if (photos.some(p => p.path === s.path)) view(db, photos, s);
  else $('viewer').close();
};
onPhoto('pick', s => must(winnerOf(s.prompt_id)?.path === s.path ? db.from('winners').delete().eq('prompt_id', s.prompt_id)
  : db.from('winners').upsert({ prompt_id: s.prompt_id, player_id: s.player_id })));
onPhoto('remove-caption', async s => {
  if (!confirm(`Remove the caption ${quote(s.caption)}?`)) return;
  await must(db.from('submissions').update({ caption: '' }).match({ player_id: s.player_id, prompt_id: s.prompt_id }));
});
onPhoto('remove-photo', async s => {
  if (!confirm("Remove this photo? This can't be undone.")) return;
  // Files first: if that fails, the photo is still listed here to try again.
  await must(db.storage.from('gallery').remove([s.path, `${s.path}_t`]));
  await must(db.storage.from('originals').remove([s.path]));
  await must(db.from('submissions').delete().match({ player_id: s.player_id, prompt_id: s.prompt_id }));
});

const act = (button, action) => busy(button, async () => {
  await action();
  button.blur(); // so the prompt list redraws
  await refresh(true);
});

function onSubmit(form, action) {
  $(form).onsubmit = event => { event.preventDefault(); act(event.submitter, action); };
}

onSubmit('login', () => must(db.auth.signInWithPassword({ email: $('email').value, password: $('password').value })));
onSubmit('rename', () => must(db.from('game').update({ title: $('title').value.trim() }).eq('id', true)));
onSubmit('add', async () => {
  await must(db.from('prompts').insert({ title: $('new-title').value.trim() }));
  $('add').reset();
});
$('toggle').onclick = event => act(event.target, () =>
  must(db.from('game').update({ is_open: !state.game.is_open, winners_shown: false }).eq('id', true)));
$('reveal').onclick = event => act(event.target, async () => {
  const missing = state.prompts.length - state.winners.length;
  if (!state.revealed && !confirm(missing ? `${missing} of ${state.prompts.length} prompts have no winner yet. Show the others on every phone now?` : 'Show the winners on every phone now? If you want to present them on the big screen, do that first.')) return;
  await must(db.from('game').update({ winners_shown: !state.revealed }).eq('id', true));
});
$('logout').onclick = event => act(event.target, () => must(db.auth.signOut()));

$('download').onclick = event => busy(event.target, async () => {
  const { submissions } = await loadGame(db); // with names, for the file names
  if (!submissions.length) throw new Error('There are no photos to download yet.');
  const clean = text => text.replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 60);
  const files = [], failed = [];
  for (const [i, s] of submissions.entries()) {
    say(`Downloading ${i + 1} of ${submissions.length}. Keep this page open.`);
    try {
      const blob = await must(db.storage.from('originals').download(s.path));
      const type = blob.type.split('/')[1].replace('jpeg', 'jpg');
      // The id keeps names unique when two guests' names clean up to the same text.
      files.push({ name: `${s.prompt_id} ${clean(s.title)} - ${clean(s.name)} ${s.player_id.slice(0, 4)}.${type}`, blob });
    } catch (error) {
      console.error(error);
      failed.push(`${s.title} by ${s.name}`);
    }
  }
  if (files.length) {
    const href = URL.createObjectURL(await zip(files));
    el('a', { href, download: `${clean(state.game.title) || 'photos'}.zip` }).click();
    setTimeout(() => URL.revokeObjectURL(href), 60_000);
  }
  if (failed.length) throw new Error(`${failed.length} photos are missing from the ZIP, please try again: ${failed.join('; ')}`);
  say(`All ${files.length} photos are in the ZIP file in your downloads.`);
});

refresh().catch(error => say(error.message, true));
every(20_000, () => refresh());
