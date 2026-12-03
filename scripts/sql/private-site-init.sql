-- This schema is intentionally excluded from Supabase's exposed Data API schemas.
create schema if not exists dw_site_private;
revoke all on schema dw_site_private from public;
set local search_path to dw_site_private, pg_temp;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'dw_site_runtime') then
    create role dw_site_runtime nologin noinherit nosuperuser nocreatedb nocreaterole nobypassrls;
  end if;
  if exists (
    select 1 from pg_roles
    where rolname = 'dw_site_runtime'
      and (rolcanlogin or rolinherit or rolsuper or rolcreatedb or rolcreaterole or rolbypassrls or rolreplication)
  ) then
    raise exception 'dw_site_runtime has unexpected role attributes';
  end if;
  -- On PostgreSQL 16+ a non-superuser role creator has ADMIN but does not
  -- automatically have SET. A MEMBER check alone accepts that unusable grant.
  if current_setting('server_version_num')::integer >= 160000 then
    if not pg_has_role(current_user, 'dw_site_runtime', 'SET') then
      execute format('grant dw_site_runtime to %I with set true, inherit false', current_user);
    end if;
  elsif not pg_has_role(current_user, 'dw_site_runtime', 'MEMBER') then
    execute format('grant dw_site_runtime to %I', current_user);
  end if;
  -- Fail before recording a migration if the integration role cannot assume
  -- the runtime role. This also catches memberships without SET permission.
  execute 'set local role dw_site_runtime';
  execute 'reset role';
end $$;

grant usage on schema dw_site_private to dw_site_runtime;
create table if not exists _migrations (
  name text primary key,
  applied_at timestamptz not null default now()
);
alter table _migrations enable row level security;
