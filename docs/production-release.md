# Production publication

The canonical public address is https://deception-world.vercel.app. The former
Grok-hosted address is a separate deployment and is not modified by this workflow.

Push the reviewed changes to `main`. GitHub Actions runs **Deploy verified main to
Production** using the three existing `production` environment secrets:
`VERCEL_TOKEN`, `VERCEL_ORG_ID`, and `VERCEL_PROJECT_ID`. They must identify the
Dece team and its `deception-world` project. Never commit their values.

The workflow checks lint, tests, types and build, stages a candidate without moving
the public domain, verifies its exact main SHA and delivered image hashes, then
checks shared-gallery readiness for releases that declare `sharedGallery: true`,
then promotes it and verifies the public address. Gallery checks only read the
public configuration and feed; they never create accounts or test posts. Vercel's native Git auto-publisher is
disabled to prevent it racing the checked promotion. Initial publication is allowed
only for a verified domain already assigned to the authenticated project. Later
releases retain an attested previous deployment and can roll back on failed public
verification, before any destructive migration begins.

Promotion and rollback use the official project-scoped REST endpoints with the
existing team token. The deployment ID, immutable URL, project and commit are
attested before either switch, and the canonical domain is polled until it points
at that exact deployment. This avoids the CLI's personal-account lookup without
adding permissions or disabling deployment protection.

Ordinary publication does **not** delete data. The separate retirement cleanup is
disabled unless the production environment variable `APPLY_DESTRUCTIVE_MIGRATIONS`
is explicitly set to `1`; it also requires an existing previous deployment. Do not
enable it as a remedy for a deployment failure.

## Comments and gallery membership

The Deception World production project uses site accounts. Set `SITE_AUTH_MODE=local`,
`BETTER_AUTH_URL` to the canonical HTTPS origin, and a random `BETTER_AUTH_SECRET`
of at least 32 characters. The Supabase integration supplies `POSTGRES_URL_NON_POOLING`
for migrations and sessions. Site authentication and discussion data live in the
private `dw_site_private` schema. The public gallery continues to use its existing tables.

For the first operator, generate a random `OPS_ENROLLMENT_CODE` of 48–256 base64url
characters and save it as an encrypted Production environment variable in Vercel.
The owner signs in with their site account at `/staff-registration` and enters
the code from the project settings. Only one account can redeem it. Once claimed,
the operator role persists in the private database and the code can be removed.
Ordinary registration never assigns an operator role.

Deployments using broker sign-in instead need `DATABASE_URL`, `BETTER_AUTH_URL`,
`BETTER_AUTH_SECRET`, `GROK_AUTH_CLIENT_ID`, `GROK_AUTH_CLIENT_SECRET`, and
`DISCUSSION_MODERATOR_USER_IDS` with the authorized site account IDs.

The normal build applies the additive site database migration. Before the
membership release, apply `supabase/migrations/202612030001_gallery_membership.sql`
to the **existing gallery Supabase project** after verifying the candidate in
an isolated environment. Applying this migration ends anonymous gallery writes.
Published works stay available, and signed-in readers can claim older works
using the browser that holds their previous anonymous session.

The existing candidate check for `/api/gallery/config` now also verifies the
membership schema and persistent discussion database. Expected configuration
failures prevent promotion without disclosing credentials.

For a transient infrastructure failure, use Actions → this workflow → Run workflow
on `main`, or re-run the failed job. A code/build failure requires a reviewed fix
on `main`. A green workflow means both promotion and public verification passed;
the public `/release-identity.json` records the deployed commit and image hashes.
Expired credentials or future platform failures still require intervention and
are reported by the failing Action, not treated as a successful publication.
