-- Through Your Lens: paste this whole file into the Supabase SQL editor and run it once.

-- ---------- Tables ----------

create table public.game (
  id boolean primary key default true check (id), -- only one row can exist
  title text not null default 'Through Your Lens' check (char_length(title) between 1 and 60),
  is_open boolean not null default true,
  winners_shown boolean not null default false
);

-- Kept apart from game so that guests can never read the code.
create table public.event_secret (
  id boolean primary key default true check (id),
  code text not null default substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)
);

create table public.hosts (
  user_id uuid primary key references auth.users on delete cascade
);

create table public.players (
  id uuid primary key references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 30),
  created_at timestamptz not null default now()
);
create unique index players_name_unique on public.players (lower(name));

create table public.prompts (
  id bigint generated always as identity primary key,
  title text not null check (char_length(title) between 1 and 120),
  points int not null default 10 -- no longer used
    check (points between 1 and 1000)
);

create table public.submissions (
  player_id uuid not null references public.players on delete cascade,
  prompt_id bigint not null references public.prompts, -- no cascade: a prompt with photos can't be deleted
  created_at timestamptz not null default now(),
  caption text not null default '' check (char_length(caption) <= 80),
  primary key (player_id, prompt_id)
);

create table public.winners (
  prompt_id bigint primary key, -- one winner per prompt
  player_id uuid not null,
  foreign key (player_id, prompt_id) references public.submissions on delete cascade
);

insert into public.game default values;
insert into public.event_secret default values;
insert into public.prompts (title) values
  ('Someone laughing mid-bite'),
  ('A photo with someone you just met'),
  ('The best dance move of the day'),
  ('Three generations in one photo'),
  ('A sneaky candid of the couple');

-- ---------- Helpers ----------

create function public.is_host() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.hosts where user_id = auth.uid());
$$;

create function public.is_player() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.players where id = auth.uid());
$$;

-- Files have fixed names (<player>/<prompt>), so a retake replaces the old photo
-- and nobody can store more than one photo per prompt.
create function public.can_upload(bucket text, path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select is_open from public.game)
    and public.is_player()
    and exists (
      select 1 from public.prompts p
      where path = auth.uid() || '/' || p.id
         or (bucket = 'gallery' and path = auth.uid() || '/' || p.id || '_t')
    );
$$;

-- ---------- Actions guests can take ----------

create function public.join_game(code text, name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if not exists (select 1 from public.event_secret s where s.code = lower(trim(join_game.code))) then
    raise exception 'That event code is not right';
  end if;
  -- One join at a time, so the limit below holds when everyone joins at once.
  perform pg_advisory_xact_lock(1);
  -- shortcut: 60 players x 5 prompts fills most of the free 1 GB, raise it only with fewer prompts or a paid plan
  if not public.is_player() and (select count(*) from public.players) >= 60 then
    raise exception 'The game is full';
  end if;
  insert into public.players (id, name) values (auth.uid(), trim(join_game.name))
  on conflict (id) do update set name = excluded.name;
exception when unique_violation then
  raise exception 'That name is taken, try adding your last initial';
end;
$$;

-- A photo only counts once it has really been stored.
create function public.submit_photo(prompt_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare base text := auth.uid() || '/' || submit_photo.prompt_id;
begin
  if not public.can_upload('originals', base) then
    raise exception 'The game is closed';
  end if;
  if (select count(*) from storage.objects
      where (bucket_id = 'originals' and objects.name = base)
         or (bucket_id = 'gallery' and objects.name in (base, base || '_t'))) < 3 then
    raise exception 'The photo did not finish uploading';
  end if;
  insert into public.submissions (player_id, prompt_id)
  values (auth.uid(), submit_photo.prompt_id)
  on conflict on constraint submissions_pkey do update set created_at = now();
  -- The host picked the old photo, not this one.
  delete from public.winners w where w.player_id = auth.uid() and w.prompt_id = submit_photo.prompt_id;
end;
$$;

create function public.save_caption(prompt_id bigint, caption text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (select is_open from public.game) then raise exception 'The game is closed'; end if;
  update public.submissions s set caption = trim(coalesce(save_caption.caption, ''))
  where s.player_id = auth.uid() and s.prompt_id = save_caption.prompt_id;
  if not found then raise exception 'Add a photo first'; end if;
end;
$$;

revoke execute on function public.join_game, public.submit_photo, public.save_caption, public.can_upload,
  public.is_host, public.is_player from public, anon;
grant execute on function public.join_game, public.submit_photo, public.save_caption, public.can_upload,
  public.is_host, public.is_player to authenticated;

-- ---------- Who can see and change what ----------

alter table public.game enable row level security;
alter table public.event_secret enable row level security;
alter table public.hosts enable row level security; -- no policies: only the SQL editor can add hosts
alter table public.players enable row level security;
alter table public.prompts enable row level security;
alter table public.submissions enable row level security;
alter table public.winners enable row level security;

revoke all on public.game, public.event_secret, public.hosts, public.players,
  public.prompts, public.submissions, public.winners from anon, authenticated;
grant select, update on public.game to authenticated;
grant select on public.event_secret, public.players to authenticated;
grant select, insert, update, delete on public.prompts to authenticated;
grant select, delete, update (caption) on public.submissions to authenticated;
grant select, insert, update, delete on public.winners to authenticated;

create policy "read game" on public.game for select to authenticated using (true);
create policy "host edits game" on public.game for update to authenticated using ((select public.is_host()));
create policy "host reads code" on public.event_secret for select to authenticated using ((select public.is_host()));
create policy "read players" on public.players for select to authenticated
  using ((select public.is_player()) or (select public.is_host()));
create policy "read prompts" on public.prompts for select to authenticated
  using ((select public.is_player()) or (select public.is_host()));
create policy "host edits prompts" on public.prompts for all to authenticated
  using ((select public.is_host())) with check ((select public.is_host()));
create policy "read submissions" on public.submissions for select to authenticated
  using ((select public.is_player()) or (select public.is_host()));
create policy "host edits captions" on public.submissions for update to authenticated
  using ((select public.is_host())) with check ((select public.is_host()));
create policy "host removes submissions" on public.submissions for delete to authenticated
  using ((select public.is_host()));
-- Guests can't read the winners until the game is closed and the host shows them.
create policy "read shown winners" on public.winners for select to authenticated
  using ((select public.is_player()) and (select winners_shown and not is_open from public.game));
create policy "host picks winners" on public.winners for all to authenticated
  using ((select public.is_host())) with check ((select public.is_host()));

-- ---------- Photo storage ----------

-- originals: private, host only (they can contain location data).
-- gallery: small copies without that data, viewable by anyone who has the photo's link.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('originals', 'originals', false, 3145728, array['image/jpeg', 'image/png', 'image/webp']),
  ('gallery', 'gallery', true, 307200, array['image/jpeg']);

create policy "players upload" on storage.objects for insert to authenticated
  with check (bucket_id in ('originals', 'gallery') and public.can_upload(bucket_id, name));
create policy "players replace" on storage.objects for update to authenticated
  using (bucket_id in ('originals', 'gallery') and public.can_upload(bucket_id, name))
  with check (bucket_id in ('originals', 'gallery') and public.can_upload(bucket_id, name));
create policy "own files or host" on storage.objects for select to authenticated
  using (bucket_id in ('originals', 'gallery')
    and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_host())));
create policy "host deletes files" on storage.objects for delete to authenticated
  using (bucket_id in ('originals', 'gallery') and (select public.is_host()));
