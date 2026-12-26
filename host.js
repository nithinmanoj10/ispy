import { $, el, connect, say, must, busy, loadGame, photoUrl, quote, every } from './common.js';
import { zip } from './zip.js';

const db = connect('ispy-host');
let state, shown;

async function refresh() {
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
  $('panel').hidden = false;
  const link = `${new URL('./', location.href)}#${secret.code}`;
  $('link').href = $('link').textContent = link;
  render();
}

function render() {
  const snapshot = JSON.stringify(state);
  if (snapshot === shown) return; // don't wipe a prompt while it is being edited
  shown = snapshot;
  const { game, players, prompts, submissions } = state;
  $('status').textContent = `${game.is_open ? 'Open' : 'Closed'}. ${players.length} players, ${submissions.length} photos.`;
  $('toggle').textContent = game.is_open ? 'Close the game' : 'Open the game';
  if (document.activeElement !== $('title')) $('title').value = game.title;

  if (!$('prompt-list').contains(document.activeElement)) {
    $('prompt-list').replaceChildren(...prompts.map(prompt => {
      const title = el('input', { className: 'ink', value: prompt.title, required: true, maxLength: 120, ariaLabel: 'Prompt' });
      const points = el('input', { className: 'ink points', type: 'number', min: 1, max: 1000, required: true, value: prompt.points, ariaLabel: 'Points' });
      const form = el('form', { className: 'row' }, title, points, el('button', { className: 'ink quiet', textContent: 'Save' }),
        el('button', { type: 'button', className: 'ink quiet', textContent: 'Delete', onclick: event => act(event.target, async () => {
          if (submissions.some(s => s.prompt_id === prompt.id)) throw new Error('Remove the photos for this prompt first.');
          if (confirm(`Delete "${prompt.title}"?`)) await must(db.from('prompts').delete().eq('id', prompt.id));
        }) }));
      form.onsubmit = event => {
        event.preventDefault();
        act(event.submitter, () => must(db.from('prompts')
          .update({ title: title.value.trim(), points: Number(points.value) }).eq('id', prompt.id)));
      };
      return el('li', {}, form);
    }));
  }

  $('photos').replaceChildren(...(submissions.length ? submissions.map(s => el('figure', {},
    el('a', { href: photoUrl(db, s), target: '_blank' },
      el('img', { loading: 'lazy', src: photoUrl(db, s, '_t'), alt: s.title })),
    el('figcaption', { textContent: `${s.title}, by ${s.name}${s.caption ? `: ${quote(s.caption)}` : ''}` }),
    ...(s.caption ? [el('button', { className: 'ink quiet', textContent: 'Remove caption', onclick: event => act(event.target, async () => {
      if (!confirm(`Remove the caption ${quote(s.caption)}?`)) return;
      await must(db.from('submissions').update({ caption: '' }).match({ player_id: s.player_id, prompt_id: s.prompt_id }));
    }) })] : []),
    el('button', { className: 'ink quiet', textContent: 'Remove photo', onclick: event => act(event.target, async () => {
      if (!confirm(`Remove this photo by ${s.name}? This can't be undone.`)) return;
      // Files first: if that fails, the photo is still listed here to try again.
      await must(db.storage.from('gallery').remove([s.path, `${s.path}_t`]));
      await must(db.storage.from('originals').remove([s.path]));
      await must(db.from('submissions').delete().match({ player_id: s.player_id, prompt_id: s.prompt_id }));
    }) }))) : ['No photos yet.']));
}

const act = (button, action) => busy(button, async () => {
  await action();
  button.blur(); // so the prompt list redraws
  await refresh();
});

function onSubmit(form, action) {
  $(form).onsubmit = event => { event.preventDefault(); act(event.submitter, action); };
}

onSubmit('login', () => must(db.auth.signInWithPassword({ email: $('email').value, password: $('password').value })));
onSubmit('rename', () => must(db.from('game').update({ title: $('title').value.trim() }).eq('id', true)));
onSubmit('add', async () => {
  await must(db.from('prompts').insert({ title: $('new-title').value.trim(), points: Number($('new-points').value) }));
  $('add').reset();
});
$('toggle').onclick = event => act(event.target, () =>
  must(db.from('game').update({ is_open: !state.game.is_open }).eq('id', true)));
$('logout').onclick = event => act(event.target, () => must(db.auth.signOut()));

$('download').onclick = event => busy(event.target, async () => {
  await refresh();
  const { submissions } = state;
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
every(20_000, refresh);
