// Supabase Root 2021 CA, publicly distributed via Database Settings.
// SHA-256 807025ad50d4ed219d2c9c7d299c004f824eb00cf7f65afef607d07b72e6cafa.
// See https://supabase.com/docs/guides/platform/ssl-enforcement
const SUPABASE_ROOT_CA = `-----BEGIN CERTIFICATE-----
MIIDxDCCAqygAwIBAgIUbLxMod62P2ktCiAkxnKJwtE9VPYwDQYJKoZIhvcNAQEL
BQAwazELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5l
dyBDYXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJh
c2UgUm9vdCAyMDIxIENBMB4XDTIxMDQyODEwNTY1M1oXDTMxMDQyNjEwNTY1M1ow
azELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5ldyBD
YXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJhc2Ug
Um9vdCAyMDIxIENBMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAqQXW
QyHOB+qR2GJobCq/CBmQ40G0oDmCC3mzVnn8sv4XNeWtE5XcEL0uVih7Jo4Dkx1Q
DmGHBH1zDfgs2qXiLb6xpw/CKQPypZW1JssOTMIfQppNQ87K75Ya0p25Y3ePS2t2
GtvHxNjUV6kjOZjEn2yWEcBdpOVCUYBVFBNMB4YBHkNRDa/+S4uywAoaTWnCJLUi
cvTlHmMw6xSQQn1UfRQHk50DMCEJ7Cy1RxrZJrkXXRP3LqQL2ijJ6F4yMfh+Gyb4
O4XajoVj/+R4GwywKYrrS8PrSNtwxr5StlQO8zIQUSMiq26wM8mgELFlS/32Uclt
NaQ1xBRizkzpZct9DwIDAQABo2AwXjALBgNVHQ8EBAMCAQYwHQYDVR0OBBYEFKjX
uXY32CztkhImng4yJNUtaUYsMB8GA1UdIwQYMBaAFKjXuXY32CztkhImng4yJNUt
aUYsMA8GA1UdEwEB/wQFMAMBAf8wDQYJKoZIhvcNAQELBQADggEBAB8spzNn+4VU
tVxbdMaX+39Z50sc7uATmus16jmmHjhIHz+l/9GlJ5KqAMOx26mPZgfzG7oneL2b
VW+WgYUkTT3XEPFWnTp2RJwQao8/tYPXWEJDc0WVQHrpmnWOFKU/d3MqBgBm5y+6
jB81TU/RG2rVerPDWP+1MMcNNy0491CTL5XQZ7JfDJJ9CCmXSdtTl4uUQnSuv/Qx
Cea13BX2ZgJc7Au30vihLhub52De4P/4gonKsNHYdbWjg7OWKwNv/zitGDVDB9Y2
CMTyZKG3XEu5Ghl1LEnI3QmEKsqaCLv12BnVjbkSeZsMnevJPs1Ye6TjjJwdik5P
o/bKiIz+Fq8=
-----END CERTIFICATE-----`;

export const SITE_SCHEMA = "dw_site_private";
export const SITE_RUNTIME_ROLE = "dw_site_runtime";
export const SITE_SEARCH_PATH = `SET search_path TO ${SITE_SCHEMA}, pg_temp`;

export function isSitePostgresEnabled(env = process.env) {
  return env.VERCEL_ENV === "production" && env.SITE_AUTH_MODE?.trim() === "local";
}

export function sitePostgresPoolConfig(env = process.env) {
  const input = env.POSTGRES_URL_NON_POOLING?.trim();
  if (!input) {
    throw new Error("Local production auth requires POSTGRES_URL_NON_POOLING");
  }

  let url;
  try {
    url = new URL(input);
  } catch {
    throw new Error("POSTGRES_URL_NON_POOLING must be a Postgres connection URL");
  }
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname) {
    throw new Error("POSTGRES_URL_NON_POOLING must be a Postgres connection URL");
  }
  if (url.port === "6543" || url.searchParams.get("pgbouncer") === "true") {
    throw new Error("POSTGRES_URL_NON_POOLING must use a direct or session-mode connection");
  }

  // Supply TLS via a connection option so driver-specific sslmode URL handling
  // cannot replace certificate or host verification.
  for (const key of ["sslmode", "sslcert", "sslkey", "sslrootcert", "ssl", "uselibpqcompat"]) {
    url.searchParams.delete(key);
  }
  const host = url.hostname.toLowerCase();
  const isSupabaseHost = host.endsWith(".pooler.supabase.com") || /^db\.[^.]+\.supabase\.co$/.test(host);
  const ca = env.SITE_POSTGRES_CA_CERT?.trim().replaceAll("\\n", "\n")
    || (isSupabaseHost ? SUPABASE_ROOT_CA : undefined);
  return {
    connectionString: url.toString(),
    ssl: { rejectUnauthorized: true, ca },
    connectionTimeoutMillis: 10_000,
  };
}
