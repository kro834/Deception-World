-- Site accounts and legacy Supabase users have independent identity namespaces.
-- Keep existing artwork UUIDs, paths, title history, sequences and quota counters.
begin;
lock table public.gallery_posts, public.gallery_uploads, public.gallery_titles,
  public.gallery_title_history, public.gallery_rate_limits in access exclusive mode;

create table public.gallery_principals (
  id uuid primary key default gen_random_uuid(),
  member_id text unique check (length(member_id) between 1 and 256),
  claimed_by uuid references public.gallery_principals(id),
  check (claimed_by is null or (member_id is null and claimed_by <> id))
);
alter table public.gallery_principals enable row level security;
revoke all on public.gallery_principals from public, anon, authenticated, service_role;
grant select on public.gallery_principals to service_role;

-- Only referenced historical principals need to be retained.
insert into public.gallery_principals(id)
select owner_id from public.gallery_posts
union select owner_id from public.gallery_uploads
union select updated_by from public.gallery_titles where updated_by is not null
union select edited_by from public.gallery_title_history
union select user_id from public.gallery_rate_limits;

alter table public.gallery_posts
  drop constraint gallery_posts_owner_id_fkey,
  add foreign key (owner_id) references public.gallery_principals(id);
alter table public.gallery_uploads
  drop constraint gallery_uploads_owner_id_fkey,
  add foreign key (owner_id) references public.gallery_principals(id);
alter table public.gallery_titles
  drop constraint gallery_titles_updated_by_fkey,
  add foreign key (updated_by) references public.gallery_principals(id);
alter table public.gallery_title_history
  drop constraint gallery_title_history_edited_by_fkey,
  add foreign key (edited_by) references public.gallery_principals(id);
alter table public.gallery_rate_limits
  drop constraint gallery_rate_limits_user_id_fkey,
  add foreign key (user_id) references public.gallery_principals(id);

create function public.gallery_member_principal(p_member text)
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare v_id uuid;
begin
  if p_member is null or length(p_member) not between 1 and 256 then
    raise exception 'Invalid member identity';
  end if;
  select id into v_id from public.gallery_principals where member_id=p_member;
  if found then return v_id; end if;
  insert into public.gallery_principals(member_id) values(p_member)
    on conflict(member_id) do nothing returning id into v_id;
  if v_id is null then
    select id into strict v_id from public.gallery_principals where member_id=p_member;
  end if;
  return v_id;
end $$;

create function public.gallery_is_member(p_user uuid)
returns boolean language sql stable security definer set search_path=pg_catalog as $$
  select exists(select 1 from public.gallery_principals where id=p_user and member_id is not null);
$$;

create function public.gallery_claim_legacy(p_user uuid, p_legacy uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare v_bound uuid; v_count integer;
begin
  if not public.gallery_is_member(p_user) or not exists(
    select 1 from auth.users where id=p_legacy and is_anonymous is true
  ) then return jsonb_build_object('error','auth'); end if;
  -- Serializes the transfer with image count/bytes admission for the new owner.
  perform pg_advisory_xact_lock(623409210);
  select claimed_by into v_bound from public.gallery_principals
    where id=p_legacy and member_id is null for update;
  if not found then return jsonb_build_object('claimed',0); end if;
  if v_bound is not null and v_bound <> p_user then
    return jsonb_build_object('error','already_claimed');
  end if;
  update public.gallery_principals set claimed_by=p_user where id=p_legacy and claimed_by is null;
  -- Pending or staged uploads signed by anonymous sessions must never be adopted.
  update public.gallery_posts set owner_id=p_user where owner_id=p_legacy and state='ready';
  get diagnostics v_count = row_count;
  return jsonb_build_object('claimed',v_count);
end $$;

revoke all on function public.gallery_member_principal(text), public.gallery_is_member(uuid),
  public.gallery_claim_legacy(uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function public.gallery_member_principal(text), public.gallery_claim_legacy(uuid,uuid)
  to service_role;

-- Guard the existing protocol at its database entry points as well as in HTTP.
-- Older running server versions still carrying an anonymous UUID fail closed.
create or replace function public.gallery_begin_upload(p_user uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
begin
  if not public.gallery_is_member(p_user) then return jsonb_build_object('error','auth'); end if;
  if not public.gallery_take_rate(p_user, 'upload', 10, 86400) then return jsonb_build_object('error', 'rate'); end if;
  if not public.gallery_take_global_rate('upload', 100, 86400) then return jsonb_build_object('error', 'rate'); end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.gallery_reserve_upload(p_user uuid,p_id text,p_width integer,p_height integer,p_bytes integer,p_format text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare v_row public.gallery_posts; v_count bigint; v_bytes bigint;
begin
  if not public.gallery_is_member(p_user) then return jsonb_build_object('error','auth'); end if;
  if p_format is null or p_format not in ('jpeg','png','webp') or p_width is null or p_height is null or p_bytes is null
    or p_width<=0 or p_height<=0 or p_width::bigint*p_height::bigint>40000000 or p_bytes not between 1 and 19922944
    then return jsonb_build_object('error','input'); end if;
  perform pg_advisory_xact_lock(623409210);
  select count(*),coalesce(sum(bytes),0) into v_count,v_bytes from public.gallery_posts;
  if v_count>=1000 or v_bytes+p_bytes+(select coalesce(sum(reserved_bytes),0) from public.gallery_uploads)>524288000
    then return jsonb_build_object('error','global_quota'); end if;
  select count(*),coalesce(sum(bytes),0) into v_count,v_bytes from public.gallery_posts where owner_id=p_user;
  if v_count>=50 or v_bytes+p_bytes>104857600 then return jsonb_build_object('error','user_quota'); end if;
  insert into public.gallery_posts(id,owner_id,object_path,width,height,bytes)
  values(p_id,p_user,p_id||'.'||p_format,p_width,p_height,p_bytes) returning * into v_row;
  return jsonb_build_object('post',to_jsonb(v_row));
end $$;

create or replace function public.gallery_complete_upload(p_user uuid, p_id text, p_abort boolean default false)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare v_row public.gallery_posts;
begin
  if not public.gallery_is_member(p_user) then return jsonb_build_object('error','auth'); end if;
  select * into v_row from public.gallery_posts where id = p_id and owner_id = p_user and state = 'pending' for update;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if p_abort then
    delete from public.gallery_posts where id = p_id;
    return jsonb_build_object('ok', true);
  end if;
  update public.gallery_posts set state = 'ready' where id = p_id returning * into v_row;
  return jsonb_build_object('post', to_jsonb(v_row));
end $$;

create or replace function public.gallery_set_deleted(p_user uuid, p_id text, p_deleted boolean)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare v_row public.gallery_posts;
begin
  if not public.gallery_is_member(p_user) then return jsonb_build_object('error','auth'); end if;
  select * into v_row from public.gallery_posts where id = p_id and state = 'ready' for update;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if v_row.owner_id <> p_user then return jsonb_build_object('error', 'forbidden'); end if;
  if (v_row.deleted_at is not null) = p_deleted then return jsonb_build_object('ok', true); end if;
  if not public.gallery_take_rate(p_user, case when p_deleted then 'delete' else 'restore' end, 30, 3600) then return jsonb_build_object('error', 'rate'); end if;
  update public.gallery_posts set deleted_at = case when p_deleted then now() else null end where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.gallery_upload_claim(p_user uuid,p_id text,p_lease uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare v_row public.gallery_uploads; v_post public.gallery_posts;
begin
  if not public.gallery_is_member(p_user) then return jsonb_build_object('error','auth'); end if;
  select * into v_row from public.gallery_uploads where id=p_id and owner_id=p_user for update;
  if not found then return jsonb_build_object('error','not_found'); end if;
  if v_row.state='ready' then
    select * into v_post from public.gallery_posts where id=v_row.post_id;
    return jsonb_build_object('post',to_jsonb(v_post),'ready',true);
  end if;
  if v_row.expires_at<=now() or v_row.state='failed' or v_row.reserved_bytes=0 then return jsonb_build_object('error','expired'); end if;
  if v_row.lease_until>now() then return jsonb_build_object('error','busy'); end if;
  if v_row.attempts>=5 then return jsonb_build_object('error','rate'); end if;
  update public.gallery_uploads set state='processing',attempts=attempts+1,lease_id=p_lease,lease_until=now()+interval '3 minutes'
    where id=p_id returning * into v_row;
  return jsonb_build_object('upload',to_jsonb(v_row));
end $$;

create or replace function public.gallery_upload_prepare(p_user uuid,p_id text,p_lease uuid,p_width integer,p_height integer,p_bytes integer,p_format text,p_digest text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare v_row public.gallery_uploads; v_post public.gallery_posts; v_result jsonb;
begin
  if not public.gallery_is_member(p_user) then return jsonb_build_object('error','auth'); end if;
  perform pg_advisory_xact_lock(623409210);
  select * into v_row from public.gallery_uploads where id=p_id and owner_id=p_user for update;
  if not found then return jsonb_build_object('error','not_found'); end if;
  if v_row.state<>'processing' or v_row.lease_id is distinct from p_lease or v_row.lease_until<=now() or v_row.expires_at<=now()
    then return jsonb_build_object('error','busy'); end if;
  if p_digest is null or p_digest !~ '^[0-9a-f]{64}$' then return jsonb_build_object('error','input'); end if;
  if v_row.post_id is not null then
    select * into v_post from public.gallery_posts where id=v_row.post_id;
    if v_row.digest<>p_digest or v_post.bytes<>p_bytes or v_post.width<>p_width or v_post.height<>p_height or v_post.object_path<>p_id||'.'||p_format
      then return jsonb_build_object('error','upload_conflict'); end if;
    return jsonb_build_object('post',to_jsonb(v_post));
  end if;
  v_result:=public.gallery_reserve_upload(p_user,p_id,p_width,p_height,p_bytes,p_format);
  if v_result ? 'error' then return v_result; end if;
  update public.gallery_uploads set post_id=p_id,digest=p_digest where id=p_id;
  return v_result;
end $$;

create or replace function public.gallery_upload_finish(p_user uuid,p_id text,p_lease uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare v_row public.gallery_uploads; v_post public.gallery_posts;
begin
  if not public.gallery_is_member(p_user) then return jsonb_build_object('error','auth'); end if;
  select * into v_row from public.gallery_uploads where id=p_id and owner_id=p_user for update;
  if not found then return jsonb_build_object('error','not_found'); end if;
  if v_row.state='ready' then
    select * into v_post from public.gallery_posts where id=v_row.post_id;
    return jsonb_build_object('post',to_jsonb(v_post),'ready',true);
  end if;
  if v_row.state<>'processing' or v_row.lease_id is distinct from p_lease or v_row.lease_until<=now() or v_row.post_id is null
    then return jsonb_build_object('error','busy'); end if;
  update public.gallery_posts set state='ready' where id=v_row.post_id returning * into v_post;
  update public.gallery_uploads set state='ready',lease_id=null,lease_until=null where id=p_id;
  return jsonb_build_object('post',to_jsonb(v_post));
end $$;

create or replace function public.gallery_upload_release(p_user uuid,p_id text,p_lease uuid,p_failed boolean)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
begin
  if not public.gallery_is_member(p_user) then return jsonb_build_object('error','auth'); end if;
  update public.gallery_uploads set state=case when p_failed then 'failed' else 'waiting' end,lease_id=null,lease_until=null
  where id=p_id and owner_id=p_user and state='processing' and lease_id=p_lease;
  return jsonb_build_object('ok',true);
end $$;

create or replace function public.gallery_member_set_title(p_user uuid,p_artwork text,p_title text,p_expected integer,p_official boolean)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare v_row public.gallery_titles; v_previous text; v_wait integer; v_owner uuid;
begin
  if not public.gallery_is_member(p_user) then return jsonb_build_object('error','auth'); end if;
  perform pg_advisory_xact_lock(623409211);
  if p_artwork is null then return jsonb_build_object('error','input'); end if;
  if p_artwork ~ '^g(0[1-9]|[1-9][0-9]|10[0-9]|11[0-3])$' then
    if p_official is not true then return jsonb_build_object('error','forbidden'); end if;
  else
    select owner_id into v_owner from public.gallery_posts where id=p_artwork and state='ready' and deleted_at is null for share;
    if not found then return jsonb_build_object('error','not_found'); end if;
    if v_owner <> p_user then return jsonb_build_object('error','forbidden'); end if;
  end if;
  if p_title is null or char_length(p_title)>120 or p_title ~ '[[:cntrl:]]' or p_expected is null or p_expected<0
    then return jsonb_build_object('error','input'); end if;
  insert into public.gallery_titles(artwork_id) values(p_artwork) on conflict do nothing;
  select * into v_row from public.gallery_titles where artwork_id=p_artwork for update;
  if v_row.title=btrim(p_title) then return jsonb_build_object('title',v_row.title,'version',v_row.version); end if;
  if v_row.version<>p_expected then
    return jsonb_build_object('error','conflict','current',jsonb_build_object('title',v_row.title,'version',v_row.version));
  end if;
  v_wait:=public.gallery_take_title_rate(p_user);
  if v_wait>0 then return jsonb_build_object('error','title_rate','retry_after',v_wait); end if;
  with cutoff as (select id from public.gallery_title_history order by id desc offset 19999 limit 1),
  expired as (
    select id from public.gallery_title_history
    where edited_at<now()-interval '30 days' or id<=(select id from cutoff)
    order by id limit 500 for update skip locked
  ) delete from public.gallery_title_history h using expired e where h.id=e.id;
  if (select count(*) from public.gallery_title_history)>=20000 then return jsonb_build_object('error','history_quota'); end if;
  v_previous:=v_row.title;
  update public.gallery_titles set title=btrim(p_title),version=version+1,updated_by=p_user,updated_at=now()
    where artwork_id=p_artwork returning * into v_row;
  insert into public.gallery_title_history(artwork_id,title,previous_title,version,edited_by)
    values(p_artwork,v_row.title,v_previous,v_row.version,p_user);
  return jsonb_build_object('title',v_row.title,'version',v_row.version);
end $$;

-- Leave no service-accessible route to the legacy unrestricted title writer.
create or replace function public.gallery_set_title(p_user uuid,p_artwork text,p_title text,p_expected integer)
returns jsonb language sql security definer set search_path=pg_catalog as $$
  select public.gallery_member_set_title(p_user,p_artwork,p_title,p_expected,false);
$$;
revoke all on function public.gallery_member_set_title(uuid,text,text,integer,boolean)
  from public,anon,authenticated;
grant execute on function public.gallery_member_set_title(uuid,text,text,integer,boolean) to service_role;

create or replace function public.gallery_membership_ready()
returns boolean language sql stable set search_path = '' as $$
  select to_regclass('public.gallery_principals') is not null
    and to_regprocedure('public.gallery_claim_legacy(uuid,uuid)') is not null
    and to_regprocedure('public.gallery_member_set_title(uuid,text,text,integer,boolean)') is not null;
$$;
revoke all on function public.gallery_membership_ready() from public, anon, authenticated;
grant execute on function public.gallery_membership_ready() to service_role;

notify pgrst, 'reload schema';
commit;
