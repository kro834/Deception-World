import assert from "node:assert/strict";
import { X509Certificate } from "node:crypto";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { migrateSitePostgres } from "./migrate.mjs";
import {
  SITE_RUNTIME_ROLE,
  SITE_SEARCH_PATH,
  sitePostgresPoolConfig,
  isSitePostgresEnabled,
} from "../src/lib/site-postgres-config.mjs";

test("production local auth requires private session PostgreSQL while other targets keep their own DB", () => {
  const localProduction = { VERCEL_ENV: "production", SITE_AUTH_MODE: "local" };
  assert.equal(isSitePostgresEnabled(localProduction), true);
  assert.equal(isSitePostgresEnabled({ ...localProduction, VERCEL_ENV: "preview" }), false);
  assert.equal(isSitePostgresEnabled({ ...localProduction, SITE_AUTH_MODE: "broker" }), false);
  assert.throws(() => sitePostgresPoolConfig({}), /POSTGRES_URL_NON_POOLING/);
  assert.throws(() => sitePostgresPoolConfig({
    POSTGRES_URL_NON_POOLING: "postgres://user@pooler.example:6543/postgres",
  }), /session-mode/);
  const config = sitePostgresPoolConfig({
    POSTGRES_URL_NON_POOLING: "postgres://user@pooler.example:5432/postgres?sslmode=no-verify",
  });
  assert.equal(new URL(config.connectionString).search, "");
  assert.equal(config.ssl.rejectUnauthorized, true);
  const supabaseConfig = sitePostgresPoolConfig({
    POSTGRES_URL_NON_POOLING: "postgres://user@aws-0-us-east-1.pooler.supabase.com:5432/postgres",
  });
  assert.equal(new X509Certificate(supabaseConfig.ssl.ca).fingerprint256,
    "80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA");

});

function migrationClient(database) {
  return {
    async query(text, values) {
      if (values) return database.query(text, values);
      const results = await database.exec(text);
      return results.at(-1);
    },
  };
}

test("a non-superuser PostgreSQL 17 provisioner can assume the runtime role", async () => {
  const database = await PGlite.create();
  try {
    await database.exec(`
      create role site_provisioner login createrole;
      grant create on database postgres to site_provisioner;
      set session authorization site_provisioner;
    `);
    await migrateSitePostgres(migrationClient(database));
    await database.exec(`set role ${SITE_RUNTIME_ROLE}; ${SITE_SEARCH_PATH}`);
    const result = await database.query("select current_user as role, current_schema() as schema");
    assert.deepEqual(result.rows, [{ role: SITE_RUNTIME_ROLE, schema: "dw_site_private" }]);
  } finally {
    await database.close();
  }
});

test("private auth and discussion migrations leave gallery tables and API role privileges isolated", async () => {
  const database = new PGlite();
  try {
    await database.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create table public.gallery_sentinel (id integer primary key);
      insert into public.gallery_sentinel values (1);
      grant select on public.gallery_sentinel to service_role;
      alter default privileges grant all on tables to anon, authenticated, service_role;
      alter default privileges grant all on sequences to anon, authenticated, service_role;
    `);
    // Inject a failure after bootstrap and confirm neither role, schema nor
    // migration ledger becomes visible before a successful deployment.
    const client = migrationClient(database);
    await assert.rejects(migrateSitePostgres({
      query(text, values) {
        if (values?.[0] === "0005_discussion.sql") throw new Error("injected ledger failure");
        return client.query(text, values);
      },
    }), /injected ledger failure/);
    assert.deepEqual((await database.query(`
      select to_regnamespace('dw_site_private') as schema,
             (select rolname from pg_roles where rolname = 'dw_site_runtime') as runtime
    `)).rows, [{ schema: null, runtime: null }]);

    await migrateSitePostgres(client);
    await migrateSitePostgres(client);
    assert.deepEqual(
      (await database.query("select name from dw_site_private._migrations order by name")).rows,
      [{ name: "0001_auth.sql" }, { name: "0005_discussion.sql" }, { name: "0006_site_operator.sql" }],
    );
    assert.deepEqual(
      (await database.query("select id from public.gallery_sentinel")).rows,
      [{ id: 1 }],
    );
    assert.deepEqual(
      (await database.query(`select tablename from pg_tables where schemaname = 'public'`)).rows,
      [{ tablename: "gallery_sentinel" }],
    );

    for (const role of ["anon", "authenticated", "service_role"]) {
      const result = await database.query(`
        select has_schema_privilege($1, 'dw_site_private', 'USAGE') as schema,
               has_table_privilege($1, 'dw_site_private.user', 'SELECT') as account,
               has_sequence_privilege(
                 $1, 'dw_site_private.discussion_moderation_history_id_seq', 'USAGE'
               ) as sequence
      `, [role]);
      assert.deepEqual(result.rows, [{ schema: false, account: false, sequence: false }]);
    }

    await database.exec(`SET ROLE ${SITE_RUNTIME_ROLE}; ${SITE_SEARCH_PATH}`);
    await database.exec(`
      insert into "user" (id, name, email, "emailVerified")
        values ('example-user', 'Example', 'example@example.com', true);
      insert into discussion_comments (id, target, author_id, request_id, body)
        values ('00000000-0000-0000-0000-000000000001', 'example', 'example-user',
                '00000000-0000-0000-0000-000000000002', 'example comment');
      insert into discussion_moderation_history (comment_id, moderator_id, hidden)
        values ('00000000-0000-0000-0000-000000000001', 'example-user', false);
    `);
    assert.deepEqual(
      (await database.query("select body from discussion_comments")).rows,
      [{ body: "example comment" }],
    );
    await assert.rejects(database.query("select * from _migrations"), { code: "42501" });
    await database.query("insert into site_operator_enrollment (user_id) values ('example-user')");
    assert.deepEqual(
      (await database.query("select user_id from site_operator_enrollment")).rows,
      [{ user_id: "example-user" }],
    );
    await assert.rejects(database.query("update site_operator_enrollment set claimed_at = now()"),
      { code: "42501" });
    await assert.rejects(database.query("delete from site_operator_enrollment"), { code: "42501" });
    await assert.rejects(database.exec("create table forbidden (id integer)"), { code: "42501" });
    await assert.rejects(database.query("select * from public.gallery_sentinel"), { code: "42501" });
  } finally {
    await database.close();
  }
});
