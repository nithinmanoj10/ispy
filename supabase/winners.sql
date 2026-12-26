-- Adds winners to a database made before they existed. Safe to run more than once.
-- New databases don't need it: schema.sql already includes the same lines.
alter table public.game add column if not exists winners_shown boolean not null default false;

create table if not exists public.winners (
  prompt_id bigint primary key, -- one winner per prompt
  player_id uuid not null,
  foreign key (player_id, prompt_id) references public.submissions on delete cascade
);

-- A photo only counts once it has really been stored.
create or replace function public.submit_photo(prompt_id bigint) returns void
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

alter table public.winners enable row level security;
revoke all on public.winners from anon, authenticated;
grant select, insert, update, delete on public.winners to authenticated;

-- Guests can't read the winners until the game is closed and the host shows them.
drop policy if exists "read shown winners" on public.winners;
create policy "read shown winners" on public.winners for select to authenticated
  using ((select public.is_player()) and (select winners_shown and not is_open from public.game));
drop policy if exists "host picks winners" on public.winners;
create policy "host picks winners" on public.winners for all to authenticated
  using ((select public.is_host())) with check ((select public.is_host()));
