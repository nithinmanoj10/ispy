-- Raises the limit from 60 to 90 guests in an existing database. Safe to run more than once.
-- New databases don't need it: schema.sql already includes the same lines.
create or replace function public.join_game(code text, name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if not exists (select 1 from public.event_secret s where s.code = lower(trim(join_game.code))) then
    raise exception 'That event code is not right';
  end if;
  -- One join at a time, so the limit below holds when everyone joins at once.
  perform pg_advisory_xact_lock(1);
  -- shortcut: 90 players x 3 prompts fill most of the free 1 GB, raise it only with a paid plan
  if not public.is_player() and (select count(*) from public.players) >= 90 then
    raise exception 'The game is full';
  end if;
  insert into public.players (id, name) values (auth.uid(), trim(join_game.name))
  on conflict (id) do update set name = excluded.name;
exception when unique_violation then
  raise exception 'That name is taken, try adding your last initial';
end;
$$;
