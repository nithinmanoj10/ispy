-- Adds photo captions to a database made before captions existed. Safe to run more than once.
-- New databases don't need it: schema.sql already includes the same lines.
alter table public.submissions add column if not exists caption text not null default '' check (char_length(caption) <= 80);

create or replace function public.save_caption(prompt_id bigint, caption text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (select is_open from public.game) then raise exception 'The game is closed'; end if;
  update public.submissions s set caption = trim(coalesce(save_caption.caption, ''))
  where s.player_id = auth.uid() and s.prompt_id = save_caption.prompt_id;
  if not found then raise exception 'Add a photo first'; end if;
end;
$$;
revoke execute on function public.save_caption from public, anon;
grant execute on function public.save_caption to authenticated;

grant update (caption) on public.submissions to authenticated;
drop policy if exists "host edits captions" on public.submissions;
create policy "host edits captions" on public.submissions for update to authenticated
  using ((select public.is_host())) with check ((select public.is_host()));
