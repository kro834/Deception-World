create table site_operator_enrollment (
  singleton boolean primary key default true check (singleton),
  user_id text references "user"(id) on delete set null,
  claimed_at timestamptz not null default now()
);

-- Even a deleted member leaves the singleton occupied. The runtime can claim
-- it once and read it back, but cannot reassign it or reset consumption.
alter table site_operator_enrollment enable row level security;
revoke all on site_operator_enrollment from public;

do $$
declare
  api_role text;
begin
  foreach api_role in array array['anon', 'authenticated', 'service_role'] loop
    if exists (select 1 from pg_roles where rolname = api_role) then
      execute format('revoke all on site_operator_enrollment from %I', api_role);
    end if;
  end loop;

  if current_schema() = 'dw_site_private' then
    grant select, insert on site_operator_enrollment to dw_site_runtime;
    create policy operator_read on site_operator_enrollment
      for select to dw_site_runtime using (true);
    create policy operator_claim on site_operator_enrollment
      for insert to dw_site_runtime with check (user_id is not null);
  end if;
end $$;
