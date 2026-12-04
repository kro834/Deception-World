import { createHash, timingSafeEqual } from "node:crypto";
import { auth, authConfigured, localSiteAuth } from "@/lib/auth/server";
import { dbSource, getSql, type Sql } from "@/lib/db";

const maxCodeLength = 256;
const outsideCodeAlphabet = /[^A-Za-z0-9_-]/;

function operatorOrigin(): string | null {
  if (!localSiteAuth || !authConfigured || dbSource !== "supabase") return null;
  try {
    const url = new URL(process.env.BETTER_AUTH_URL ?? "");
    return url.protocol === "https:" ? url.origin : null;
  } catch {
    return null;
  }
}

async function authenticatedMember(request: Request) {
  const session = await auth.api.getSession({
    headers: request.headers,
    query: { disableCookieCache: true },
  });
  const user = session?.user;
  return user && !("isAnonymous" in user && user.isAnonymous) ? user : null;
}

function configuredCode(): string | null {
  // Configure a CSPRNG-generated base64url value through the server environment.
  const code = process.env.OPS_ENROLLMENT_CODE;
  return code &&
    code.length >= 48 &&
    code.length <= maxCodeLength &&
    !outsideCodeAlphabet.test(code)
    ? code
    : null;
}

export async function isSiteOperator(userId: string): Promise<boolean> {
  if (!userId || !authConfigured) return false;
  if (!localSiteAuth) {
    return (process.env.DISCUSSION_MODERATOR_USER_IDS ?? "")
      .split(",")
      .some((item) => item.trim() === userId);
  }
  if (!operatorOrigin()) return false;
  try {
    const sql = await getSql();
    const [operator] = await sql<{ user_id: string }>`
      select enrollment.user_id
      from dw_site_private.site_operator_enrollment as enrollment
      join dw_site_private."user" as member on member.id = enrollment.user_id
      where current_user = 'dw_site_runtime' and enrollment.user_id = ${userId}
    `;
    return Boolean(operator);
  } catch {
    return false;
  }
}

async function readEnrollmentState(runtime: EnrollmentRuntime) {
  if (!runtime.origin()) return null;
  try {
    const sql = await runtime.sql();
    const [state] = await sql<{ claimed: boolean; operator_id: string | null; ready: boolean }>`
      select
        enrollment.singleton is true as claimed,
        member.id as operator_id,
        current_user = 'dw_site_runtime'
          and row_security_active('dw_site_private.site_operator_enrollment'::regclass)
          and has_table_privilege('dw_site_private.site_operator_enrollment', 'SELECT')
          and has_table_privilege('dw_site_private.site_operator_enrollment', 'INSERT')
          and not has_table_privilege('dw_site_private.site_operator_enrollment', 'UPDATE, DELETE, TRUNCATE')
          and (
            select count(*) = 2 from pg_policies
            where schemaname = 'dw_site_private' and tablename = 'site_operator_enrollment'
              and roles = array['dw_site_runtime']::name[]
              and ((policyname = 'operator_read' and cmd = 'SELECT')
                or (policyname = 'operator_claim' and cmd = 'INSERT'))
          ) as ready
      from (values (true)) as slot(singleton)
      left join dw_site_private.site_operator_enrollment as enrollment using (singleton)
      left join dw_site_private."user" as member on member.id = enrollment.user_id
    `;
    return state?.ready === true ? state : null;
  } catch {
    return null;
  }
}

export async function operatorEnrollmentReady(runtime = enrollmentRuntime): Promise<boolean> {
  const state = await readEnrollmentState(runtime);
  return Boolean(state && (state.operator_id || (!state.claimed && runtime.code() !== null)));
}

type RegistrationState =
  { status: "unavailable" | "signed-out" | "registered" } | { status: "signed-in"; email: string };

export async function operatorRegistrationState(request: Request): Promise<RegistrationState> {
  if (!operatorOrigin()) return { status: "unavailable" };
  try {
    const member = await authenticatedMember(request);
    if (!member) return { status: "signed-out" };
    const state = await readEnrollmentState(enrollmentRuntime);
    if (state?.operator_id === member.id) return { status: "registered" };
    return state && !state.claimed && configuredCode() !== null
      ? { status: "signed-in", email: member.email }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

function digest(code: string) {
  return createHash("sha256").update(code).digest();
}

async function readCode(request: Request): Promise<string | null> {
  const declaredLength = request.headers.get("content-length");
  if (
    declaredLength !== null &&
    (!/^\d+$/.test(declaredLength) || Number(declaredLength) > maxCodeLength)
  ) {
    return null;
  }
  if (!request.body) return null;
  const reader = request.body.getReader();
  const bytes = new Uint8Array(maxCodeLength);
  let written = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.length > bytes.length - written) {
        void reader.cancel().catch(() => undefined);
        return null;
      }
      bytes.set(value, written);
      written += value.length;
    }
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      bytes.subarray(0, written),
    );
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

type EnrollmentRuntime = {
  origin: () => string | null;
  code: () => string | null;
  sql: () => Promise<Sql>;
};

const enrollmentRuntime: EnrollmentRuntime = {
  origin: operatorOrigin,
  code: configuredCode,
  sql: getSql,
};

function enrollmentResponse(status: number) {
  return new Response(null, { status, headers: { "Cache-Control": "no-store" } });
}

export async function redeemOperatorEnrollment(
  request: Request,
  runtime = enrollmentRuntime,
): Promise<Response> {
  if (request.method !== "POST") return enrollmentResponse(405);
  const origin = runtime.origin();
  if (!origin) return enrollmentResponse(503);
  const fetchSite = request.headers.get("sec-fetch-site");
  if (request.headers.get("origin") !== origin || (fetchSite && fetchSite !== "same-origin")) {
    return enrollmentResponse(403);
  }
  if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "text/plain") {
    return enrollmentResponse(415);
  }

  try {
    const member = await authenticatedMember(request);
    if (!member) return enrollmentResponse(401);
    const expected = runtime.code();
    if (!expected) return enrollmentResponse(503);
    const submitted = await readCode(request);
    if (submitted === null) return enrollmentResponse(400);
    if (!timingSafeEqual(digest(expected), digest(submitted))) return enrollmentResponse(403);

    const sql = await runtime.sql();
    const [claim] = await sql<{ singleton: boolean }>`
      insert into dw_site_private.site_operator_enrollment (user_id)
      select id from dw_site_private."user"
      where id = ${member.id} and current_user = 'dw_site_runtime'
      on conflict (singleton) do nothing
      returning singleton
    `;
    return enrollmentResponse(claim?.singleton === true ? 204 : 409);
  } catch {
    return enrollmentResponse(503);
  }
}
