import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { git, localEnvironment } from "./harness/runtime.mjs";
import { prepareWorkspace } from "./harness/workspace.mjs";

const links = {
  skip: process.platform === "win32" ? "Requires POSIX symlink semantics" : false,
};
const privateName = ".env.fixture.local";
const privateValue = "fixture-only-value";
function noPrivateData(text) {
  assert.equal(text.includes(privateName), false);
  assert.equal(text.includes(privateValue), false);
}

function fixture(t, { seed, nested = false } = {}) {
  const temp = mkdtempSync(join(tmpdir(), "dw-overlay-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const root = join(temp, "source");
  const directory = join(nested ? root : temp, "candidate");
  mkdirSync(join(root, "src"), { recursive: true });
  writeFileSync(join(root, "src/shared"), "original");
  writeFileSync(join(root, "flat"), "file");
  writeFileSync(join(root, ".gitignore"), "node_modules\n");
  writeFileSync(join(root, ".env.example"), "public template");
  seed?.(root);
  git(root, ["init", "-q"]);
  git(root, ["add", "."]);
  git(root, [
    "-c",
    "user.name=Harness test",
    "-c",
    "user.email=harness@example.invalid",
    "commit",
    "--no-gpg-sign",
    "-qm",
    "fixture",
  ]);
  const sha = git(root, ["rev-parse", "HEAD"]);
  git(root, ["worktree", "add", "-q", "--detach", directory, sha]);
  const copy = (overlay = true) => prepareWorkspace({ root, directory, sha, overlay });
  return { root, directory, temp, copy };
}

test("relative links stay inside the candidate, including a dangling link", links, async (t) => {
  const { root, directory, copy } = fixture(t);
  symlinkSync("src/shared", join(root, "alias"));
  symlinkSync("later", join(root, "future"));
  await copy();
  assert.equal(readlinkSync(join(directory, "alias")), "src/shared");
  assert.equal(readlinkSync(join(directory, "future")), "later");
  writeFileSync(join(directory, "alias"), "candidate");
  assert.equal(readFileSync(join(directory, "src/shared"), "utf8"), "candidate");
  assert.equal(readFileSync(join(root, "src/shared"), "utf8"), "original");
});

test("escaping and private link targets fail without revealing the target", links, async (t) => {
  const { root, copy } = fixture(t);
  symlinkSync("..", join(root, "src/up"), "dir");
  const alias = join(root, "alias");
  for (const target of [
    "../outside",
    "src/up/../outside",
    join(root, "flat"),
    privateName,
    "alias",
  ]) {
    rmSync(alias, { force: true });
    symlinkSync(target, alias);
    await assert.rejects(copy(), (error) => {
      noPrivateData(error.message);
      return /unsafe/.test(error.message);
    });
  }
});

test("both baseline and candidate validate committed links", links, async (t) => {
  const { copy } = fixture(t, { seed: (root) => symlinkSync("../external", join(root, "alias")) });
  await assert.rejects(copy(false), /unsafe/);
  await assert.rejects(copy(), /unsafe/);
});

test("a candidate cannot overwrite the source checkout through an alias", async (t) => {
  const { root, temp } = fixture(t);
  const directory = join(temp, "alias");
  symlinkSync(root, directory, "junction");
  writeFileSync(join(root, "flat"), "keep");
  await assert.rejects(
    prepareWorkspace({ root, directory, sha: "HEAD", overlay: true }),
    /separate Git worktree/,
  );
  assert.equal(readFileSync(join(root, "flat"), "utf8"), "keep");
});

test("tracked private configuration blocks isolated builds without disclosure", async (t) => {
  const { copy } = fixture(t, {
    seed: (root) => writeFileSync(join(root, privateName), privateValue),
  });
  for (const overlay of [false, true]) {
    await assert.rejects(copy(overlay), (error) => {
      noPrivateData(error.message);
      return /environment configuration/.test(error.message);
    });
  }
});

test("file and directory replacements exclude nested worktrees and local configuration", async (t) => {
  const { root, directory, copy } = fixture(t, { nested: true });
  rmSync(join(root, "src"), { recursive: true });
  writeFileSync(join(root, "src"), "replacement");
  rmSync(join(root, "flat"));
  mkdirSync(join(root, "flat"));
  writeFileSync(join(root, "flat/leaf"), "nested");
  writeFileSync(join(root, "flat", privateName), privateValue);
  writeFileSync(join(root, privateName), privateValue);
  const workspace = await copy();
  noPrivateData(JSON.stringify(workspace));
  assert.deepEqual(workspace.dirtyFiles, ["flat", "flat/leaf", "src", "src/shared"]);
  assert.equal(readFileSync(join(directory, "src"), "utf8"), "replacement");
  assert.equal(readFileSync(join(directory, "flat/leaf"), "utf8"), "nested");
  assert.equal(existsSync(join(directory, privateName)), false);
  assert.equal(existsSync(join(directory, "flat", privateName)), false);
  assert.equal(existsSync(join(directory, ".env.example")), true);
});

test("neither automatic discovery nor explicit CLI options disclose local configuration", (t) => {
  const { root, temp } = fixture(t, {
    seed: (path) => {
      mkdirSync(join(path, "scripts"));
      cpSync("scripts/harness.mjs", join(path, "scripts/harness.mjs"));
      cpSync("scripts/harness", join(path, "scripts/harness"), { recursive: true });
      symlinkSync(resolve("node_modules"), join(path, "node_modules"), "junction");
    },
  });
  writeFileSync(join(root, privateName), privateValue);
  writeFileSync(join(root, "visible.md"), "visible");
  const output = join(temp, "evidence");
  for (const args of [
    ["plan"],
    ["run", "--no-browser", "--files", `${privateName},visible.md`, "--output", output],
  ]) {
    const result = spawnSync(
      process.execPath,
      ["scripts/harness.mjs", ...args, "--base-ref", "HEAD"],
      {
        cwd: root,
        env: localEnvironment(),
        encoding: "utf8",
        timeout: 15_000,
      },
    );
    noPrivateData(result.stdout + result.stderr);
    assert.equal(result.status, 0);
    if (args[0] === "plan") assert.deepEqual(JSON.parse(result.stdout).files, ["visible.md"]);
  }
  const json = readFileSync(join(output, "report.json"), "utf8");
  noPrivateData(json + readFileSync(join(output, "report.html"), "utf8"));
  assert.equal(JSON.parse(json).options.files, "visible.md");
});
