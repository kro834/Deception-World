// Verify against a local production build only. The two blank pages share ephemeral
// browser storage, never the owner's notes or an authenticated browser session.
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";
const base = checkedUrl(process.env.BASE_URL ?? "http://127.0.0.1:8586");
const url = new URL("/dream-chapter#dream-research-notes", base).href;
const kind = process.env.BROWSER ?? "chrome";
const browser =
  kind === "webkit"
    ? await webkit.launch()
    : await chromium.launch({ channel: process.env.PW_BROWSER_CHANNEL || "chrome" });
const key = "dream-research-notes-v1";
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  await context.addInitScript(
    ({ key }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(
          key,
          JSON.stringify({
            version: 1,
            quotes: ["a", "b"].map((id) => ({
              id,
              caseNo: "0",
              paragraph: 1,
              text: `出典資料${id}`,
            })),
            notes: [],
          }),
        );
    },
    { key },
  );
  const [a, b] = await Promise.all([context.newPage(), context.newPage()]);
  const saveButton = (p) => p.getByRole("button", { name: "引用と考察を保存", exact: true });
  const updateButton = (p) => p.getByRole("button", { name: "考察を更新", exact: true });
  const draft = (p) => p.locator("#dream-research-thought");
  const textList = async (p) =>
    p.locator(".dream-research-note-card .dream-research-thought").allTextContents();
  const saved = async (p) =>
    p.evaluate((key) => JSON.parse(localStorage.getItem(key)).notes.map((n) => n.thought), key);
  const pair = async (p) => {
    await p.locator("#dream-research-quote-0").selectOption("a");
    await p.locator("#dream-research-quote-1").selectOption("b");
  };
  const waitNotes = (p, n) =>
    p.waitForFunction(
      (n) => document.querySelectorAll(".dream-research-note-card").length === n,
      n,
      { timeout: 6000 },
    );
  const edit = async (p, str) => {
    const card = p
      .locator(".dream-research-note-card")
      .filter({ has: p.locator(".dream-research-thought", { hasText: "一枚目で書いた考察" }) });
    await card.getByRole("link", { name: "この考察を再訪・編集" }).click();
    await draft(p).fill(str);
  };
  await Promise.all(
    [a, b].map(async (p, i) => {
      await p.goto(url, { waitUntil: "domcontentloaded" });
      await pair(p);
      await draft(p).fill(i ? "二枚目で書いた考察" : "一枚目で書いた考察");
    }),
  );
  await Promise.all([saveButton(a).click(), saveButton(b).click()]);
  await Promise.all([waitNotes(a, 2), waitNotes(b, 2)]);
  assert.deepEqual((await saved(b)).sort(), ["一枚目で書いた考察", "二枚目で書いた考察"].sort());
  await Promise.all([edit(a, "先に保存した改訂"), edit(b, "上書きしたくない下書き")]);
  await updateButton(a).click();
  await a.getByText("先に保存した改訂", { exact: true }).waitFor();
  await updateButton(b).click();
  await b.locator(".dream-research-status", { hasText: "別のタブで変更" }).waitFor();
  assert.equal(await draft(b).inputValue(), "上書きしたくない下書き");
  assert.ok((await saved(b)).includes("先に保存した改訂"));
  await saveButton(b).click();
  await Promise.all([waitNotes(a, 3), waitNotes(b, 3)]);
  assert.deepEqual(
    (await textList(a)).sort(),
    ["先に保存した改訂", "上書きしたくない下書き", "二枚目で書いた考察"].sort(),
  );
  await draft(b).fill("引用がなくなっても残す入力");
  await a.locator(".dream-research-ledger .dream-research-delete").first().click();
  await Promise.all([waitNotes(a, 0), waitNotes(b, 0)]);
  assert.equal(await draft(b).inputValue(), "引用がなくなっても残す入力");
  assert.equal(await b.locator("#dream-research-quote-0").inputValue(), "");
  assert.equal(await saveButton(b).isDisabled(), true);
  console.log(
    JSON.stringify({
      ok: true,
      browser: browser.version(),
      checks: [
        "simultaneous-independent-writes",
        "same-note-conflict-preserves-both",
        "reference-deletion-keeps-draft",
      ],
    }),
  );
  await context.close();
} finally {
  await browser.close();
}
