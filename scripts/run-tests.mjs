import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const testFiles = readdirSync(new URL("./", import.meta.url), { withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name.endsWith(".test.mjs"))
  .map((entry) => fileURLToPath(new URL(entry.name, import.meta.url)))
  .sort();
const forwardedArgs = process.argv.slice(2);
if (forwardedArgs[0] === "--") forwardedArgs.shift();

if (testFiles.length === 0) {
  console.error("No repository test files were discovered under scripts/");
  process.exitCode = 1;
} else {
  // Vercel builds run these unit tests before the real database migration.
  // Fixtures supply their own credentials and deployment flags.
  const testEnv = { ...process.env };
  for (const key of Object.keys(testEnv)) {
    if (
      /^(?:DATABASE_URL$|POSTGRES_|SUPABASE_|NEXT_PUBLIC_SUPABASE_|BETTER_AUTH_|GROK_AUTH_|OPS_ENROLLMENT_CODE$|DISCUSSION_MODERATOR_USER_IDS$|SITE_(?:AUTH_MODE|POSTGRES_CA_CERT)$|VITE_AUTH_ENABLED$|VERCEL(?:$|_)|APPLY_DESTRUCTIVE_MIGRATIONS$)/.test(
        key,
      )
    )
      delete testEnv[key];
  }
  // Passing an explicitly discovered list is portable across cmd.exe,
  // PowerShell and POSIX shells, and prevents generated build output from
  // being rediscovered as a second, stale copy of the same test suite.
  const result = spawnSync(process.execPath, ["--test", ...forwardedArgs, ...testFiles], {
    stdio: "inherit",
    env: testEnv,
  });
  process.exitCode = result.status ?? 1;
}
