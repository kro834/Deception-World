-- Keep the schema and its objects outside API role privileges even if
-- database-wide defaults awarded privileges to roles at creation time.
do $$
declare
  api_role text;
  site_table record;
begin
  foreach api_role in array array['anon', 'authenticated', 'service_role'] loop
    if exists (select 1 from pg_roles where rolname = api_role) then
      execute format('revoke all on schema dw_site_private from %I', api_role);
      execute format('revoke all on all tables in schema dw_site_private from %I', api_role);
      execute format('revoke all on all sequences in schema dw_site_private from %I', api_role);
    end if;
  end loop;

  for site_table in
    select tablename from pg_tables
    where schemaname = 'dw_site_private' and tablename not in ('_migrations', 'site_operator_enrollment')
  loop
    execute format('alter table dw_site_private.%I enable row level security', site_table.tablename);
    if not exists (
      select 1 from pg_policies
      where schemaname = 'dw_site_private'
        and tablename = site_table.tablename
        and policyname = 'site_runtime'
    ) then
      execute format(
        'create policy site_runtime on dw_site_private.%I to dw_site_runtime using (true) with check (true)',
        site_table.tablename
      );
    end if;
    execute format(
      'grant select, insert, update, delete on dw_site_private.%I to dw_site_runtime',
      site_table.tablename
    );
  end loop;
end $$;

revoke all on all tables in schema dw_site_private from public;
revoke all on all sequences in schema dw_site_private from public;
revoke all on dw_site_private._migrations from dw_site_runtime;
grant usage on all sequences in schema dw_site_private to dw_site_runtime;
