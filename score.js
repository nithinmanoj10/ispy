// Highest score first; a tie goes to whoever finished first.
export function rank(players, prompts, submissions) {
  const points = new Map(prompts.map(p => [p.id, p.points]));
  const rows = new Map(players.map(p => [p.id, { id: p.id, name: p.name, score: 0, photos: 0, last: '' }]));
  for (const s of submissions) {
    const row = rows.get(s.player_id);
    if (!row) continue; // joined between the two queries
    row.score += points.get(s.prompt_id) ?? 0;
    row.photos++;
    if (s.created_at > row.last) row.last = s.created_at;
  }
  return [...rows.values()].sort((a, b) =>
    b.score - a.score || a.last.localeCompare(b.last) || a.name.localeCompare(b.name));
}
