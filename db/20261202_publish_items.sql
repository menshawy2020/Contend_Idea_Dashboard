-- ccs_publish_items: publishing queue for finished videos (Ready to Publish folder -> review -> Buffer).
-- One row per video, keyed by the SHA-256 of the file's content, so a renamed copy is the same row.
-- Per-platform state lives in data.platforms.<instagram|tiktok> and can change ONLY through
-- public.ccs_publish_platform(), which checks the expected current state (compare-and-set) and the allowed transitions.

create table public.publish_items (
  id text primary key check (id ~ '^[0-9a-f]{64}$'),
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger publish_items_touch before update on public.publish_items for each row execute function public.touch_updated_at();

-- platform states may only be written by ccs_publish_platform (it sets ccs.publish_fn for its own statement)
create or replace function public.publish_items_guard()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if coalesce(current_setting('ccs.publish_fn', true), '') <> '1' then
    if tg_op = 'INSERT' then
      if exists (select 1 from jsonb_each(coalesce(new.data -> 'platforms', '{}'::jsonb)) p
                 where coalesce(p.value ->> 'state', '') <> 'review' or p.value ? 'bufferPostId') then
        raise exception 'new publish items start in review' using errcode = '22023';
      end if;
    elsif new.data -> 'platforms' is distinct from old.data -> 'platforms' then
      raise exception 'platform state changes go through ccs_publish_platform' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger publish_items_guard before insert or update on public.publish_items for each row execute function public.publish_items_guard();

alter table public.publish_items enable row level security;
revoke all on public.publish_items from anon, authenticated;
-- no DELETE: the row is the memory of what was already scheduled, so it must not disappear
grant select, insert, update on public.publish_items to authenticated;
create policy publish_member_select on public.publish_items for select to authenticated using ((select private.is_member()));
create policy publish_member_insert on public.publish_items for insert to authenticated with check ((select private.is_member()));
create policy publish_member_update on public.publish_items for update to authenticated using ((select private.is_member())) with check ((select private.is_member()));
alter publication supabase_realtime add table public.publish_items;

-- top-level fields (captions, dueAt, files, ...) — never platform states
create or replace function public.ccs_publish_merge(p_id text, p_patch jsonb)
returns jsonb language sql security invoker set search_path = ''
as $$
  update public.publish_items set data = data || (p_patch - 'platforms' - 'id') where id = p_id returning data;
$$;

-- compare-and-set for one platform. Returns the new row data, or null when the state was not one of p_from.
create or replace function public.ccs_publish_platform(p_id text, p_platform text, p_from text[], p_patch jsonb)
returns jsonb language plpgsql security invoker set search_path = ''
as $$
declare
  cur text; nxt text; out jsonb;
  ok constant text[] := array[
    'review>approved', 'approved>review', 'approved>scheduling',
    'scheduling>scheduling', 'scheduling>scheduled', 'scheduling>awaiting_mobile', 'scheduling>published', 'scheduling>failed',
    'scheduled>scheduled', 'scheduled>awaiting_mobile', 'scheduled>published', 'scheduled>failed',
    'awaiting_mobile>awaiting_mobile', 'awaiting_mobile>published', 'awaiting_mobile>failed',
    'published>published', 'failed>failed', 'failed>review'];
begin
  if p_platform not in ('instagram', 'tiktok') or p_from is null or p_patch is null then
    raise exception 'bad arguments' using errcode = '22023';
  end if;
  select coalesce(data #>> array['platforms', p_platform, 'state'], '') into cur from public.publish_items where id = p_id for update;
  if not found or not (cur = any(p_from)) then
    return null;
  end if;
  nxt := coalesce(p_patch ->> 'state', cur);
  if not ((cur || '>' || nxt) = any(ok)) then
    raise exception 'transition % -> % is not allowed', cur, nxt using errcode = '22023';
  end if;
  -- an unclear attempt may only go back to approved after Buffer was checked; the helper then schedules again
  if cur = 'scheduling' and nxt = 'scheduling' and p_patch ? 'bufferPostId' then
    raise exception 'record the Buffer post with state scheduled' using errcode = '22023';
  end if;
  perform set_config('ccs.publish_fn', '1', true);
  update public.publish_items
     set data = jsonb_set(data, array['platforms', p_platform],
                          coalesce(data #> array['platforms', p_platform], '{}'::jsonb) || p_patch, true)
   where id = p_id
  returning data into out;
  perform set_config('ccs.publish_fn', '', true);
  return out;
end $$;

-- scheduling -> approved (retry after an unclear attempt) is a separate, explicit call: it needs proof that Buffer was checked
create or replace function public.ccs_publish_release(p_id text, p_platform text, p_attempt text, p_checked_at timestamptz)
returns jsonb language plpgsql security invoker set search_path = ''
as $$
declare out jsonb;
begin
  if p_checked_at is null or p_attempt is null then raise exception 'Buffer check required' using errcode = '22023'; end if;
  perform set_config('ccs.publish_fn', '1', true);
  update public.publish_items
     set data = jsonb_set(data, array['platforms', p_platform],
                          (data #> array['platforms', p_platform]) || jsonb_build_object('state', 'approved', 'attempt', null,
                            'lastCheck', jsonb_build_object('attempt', p_attempt, 'bufferCheckedAt', p_checked_at, 'found', false)), true)
   where id = p_id and p_platform in ('instagram', 'tiktok')
     and data #>> array['platforms', p_platform, 'state'] = 'scheduling'
     and data #>> array['platforms', p_platform, 'attempt'] = p_attempt
  returning data into out;
  perform set_config('ccs.publish_fn', '', true);
  return out;
end $$;

revoke all on function public.ccs_publish_merge(text, jsonb) from public, anon;
revoke all on function public.ccs_publish_platform(text, text, text[], jsonb) from public, anon;
revoke all on function public.ccs_publish_release(text, text, text, timestamptz) from public, anon;
revoke all on function public.publish_items_guard() from public, anon, authenticated;
grant execute on function public.ccs_publish_merge(text, jsonb) to authenticated;
grant execute on function public.ccs_publish_platform(text, text, text[], jsonb) to authenticated;
grant execute on function public.ccs_publish_release(text, text, text, timestamptz) to authenticated;
