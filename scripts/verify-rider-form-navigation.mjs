// BASE_URL=http://127.0.0.1:8082 PW_ENGINE=webkit node scripts/verify-rider-form-navigation.mjs
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { localUrl } from "./harness/runtime.mjs";

const base = localUrl(process.env.BASE_URL || "http://127.0.0.1:8082");
const engine = process.env.PW_ENGINE || "chromium";
assert.ok(["chromium", "webkit"].includes(engine), `Unsupported browser: ${engine}`);
const browser = await (engine === "webkit"
  ? webkit.launch()
  : chromium.launch(
      process.env.PW_BROWSER_EXECUTABLE
        ? { executablePath: process.env.PW_BROWSER_EXECUTABLE }
        : { channel: process.env.PW_BROWSER_CHANNEL || "chrome" },
    ));

async function visit(page, path, rails) {
  const response = await page.goto(`${base}/riders/${path}`, { waitUntil: "domcontentloaded" });
  assert.ok(response?.ok(), `${path}: HTTP ${response?.status() ?? "no response"}`);
  await page.waitForFunction(() => {
    const root = document.documentElement;
    const target = document.getElementById(location.hash.slice(1))?.getBoundingClientRect();
    return (
      root.hasAttribute("data-press-ready") &&
      !root.hasAttribute("data-loading") &&
      !root.hasAttribute("data-route-scroll-settling") &&
      document.querySelector('.dossier-orbit[data-part="form-records"]') &&
      target?.width > 0 &&
      target.top < innerHeight &&
      target.bottom > 0
    );
  });
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  if (!rails) return;

  // The pill, record, launcher and modal must identify the same form, even
  // when every record shares the same rider name. Exclude the reading aid.
  const navs = page.locator("nav.dossier-form-pills");
  const names = await navs.evaluateAll((nodes) => nodes.map((nav) => nav.ariaLabel));
  assert.equal(names.length, rails.length);
  assert.ok(names.every((name) => name?.trim()));
  assert.equal(new Set(names).size, names.length, "distinct navigation landmarks");
  for (const [index, prefix] of rails.entries()) {
    const links = await navs
      .nth(index)
      .locator("a")
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("href")));
    assert.deepEqual(
      links,
      [1, 2, 3].map((number) => `#${prefix}-${number}`),
    );
  }
  const forms = await navs.locator("a[href]").evaluateAll((links) =>
    links.map((link) => {
      const target = document.querySelector(link.getAttribute("href"));
      const subtitle = target.querySelector(".form-pickup-copy > em").cloneNode(true);
      subtitle.querySelector("small")?.remove();
      return {
        id: target.id,
        pill: link.querySelector("b").textContent.trim(),
        subtitle: subtitle.textContent.trim(),
        record: target.ariaLabel,
        opener: target.querySelector(".form-pickup-plus").ariaLabel,
        dialog: target.querySelector("dialog").ariaLabel,
      };
    }),
  );
  for (const field of ["subtitle", "record", "opener", "dialog"]) {
    assert.equal(
      new Set(forms.map((form) => form[field])).size,
      forms.length,
      `${path}: unique ${field}`,
    );
  }
  for (const { id, pill, subtitle, record, opener, dialog } of forms) {
    assert.ok(subtitle && pill === subtitle, `${id}: ${pill} must identify ${subtitle}`);
    for (const name of [record, opener, dialog]) {
      assert.ok(name?.includes(subtitle), `${id}: ${name} must include ${subtitle}`);
    }
  }
}

async function currentPill(page, hash, selected = hash) {
  await page.waitForFunction(
    ({ hash, selected }) => {
      const links = document.querySelectorAll('.dossier-form-pills a[aria-current="location"]');
      if (location.hash !== hash || links.length !== 1 || links[0].hash !== selected) return false;
      // The strip may pan horizontally. Its active link must fit without
      // focusing the link or letting Playwright pan it into view for us.
      const rect = links[0].getBoundingClientRect();
      const rail = links[0].closest("nav").getBoundingClientRect();
      return (
        rect.width > 0 &&
        rect.left >= Math.max(0, rail.left) - 1 &&
        rect.right <= Math.min(innerWidth, rail.right) + 1
      );
    },
    { hash, selected },
  );
}

async function focusedRecord(page, hash) {
  await currentPill(page, hash);
  await page.locator(`${hash}:focus`).waitFor();
  await page.waitForFunction((hash) => {
    const record = document.querySelector(`${hash}:focus`);
    if (!record) return false;
    const { top, bottom } = record.getBoundingClientRect();
    return top < innerHeight && bottom > 0;
  }, hash);
}

async function checkPillBack(page, origin, prefix) {
  const hash = `#${prefix}-2`;
  const link = page.locator(`.dossier-form-pills a[href="${hash}"]`);
  await link.evaluate((node) =>
    node.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }),
  );
  await link.press("Enter");
  await focusedRecord(page, hash);
  await page.goBack();
  if (origin !== "#form-records") await currentPill(page, origin);

  // The bookmarked record and the link the reader used can be in different
  // rails. Observe focus before any locator action can move it or scroll.
  await page.waitForFunction(
    ({ origin, hash }) => {
      const active = document.activeElement;
      if (location.hash !== origin || !active.matches(`.dossier-form-pills a[href="${hash}"]`))
        return false;
      const { left, right, top, bottom } = active.getBoundingClientRect();
      return (
        top >= -1 &&
        bottom <= innerHeight + 1 &&
        left >= -1 &&
        right <= innerWidth + 1 &&
        active.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2))
      );
    },
    { origin, hash },
  );
  await page.keyboard.press(
    engine === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab",
  );
  const next = page.locator(`.dossier-form-pills a[href="#${prefix}-3"]:focus`);
  await next.waitFor();
  assert.ok(
    await next.evaluate((node) => {
      const pill = node.getBoundingClientRect();
      const rail = node.closest("nav").getBoundingClientRect();
      return (
        pill.left >= Math.max(0, rail.left) + 3 &&
        pill.right <= Math.min(innerWidth, rail.right) - 3 &&
        pill.top >= rail.top + 3 &&
        pill.bottom <= rail.bottom - 3
      );
    }),
    "Tab must reveal the complete name and its focus outline",
  );
}

async function checkCrossRailHistory(page) {
  const start = "#form-records";
  const main = "#form-record-2";
  const partner = "#partner-form-2";
  await page.setViewportSize({ width: 390, height: 844 });
  await visit(page, `leddic${start}`);

  const visiblePill = (entry, href, focused = true) =>
    page.waitForFunction(
      ({ entry, href, focused }) => {
        const pill = document.querySelector(`.dossier-form-pills a[href="${href}"]`);
        if (location.hash !== entry || !pill || (focused && pill !== document.activeElement))
          return false;
        const { left, right, top, bottom } = pill.getBoundingClientRect();
        const rail = pill.closest("nav").getBoundingClientRect();
        return (
          left >= Math.max(0, rail.left) - 1 &&
          right <= Math.min(innerWidth, rail.right) + 1 &&
          top >= -1 &&
          bottom <= innerHeight + 1 &&
          pill.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2))
        );
      },
      { entry, href, focused },
    );

  for (const [entry, href] of [
    [start, main],
    [main, partner],
  ]) {
    const link = page.locator(`.dossier-form-pills a[href="${href}"]`);
    await link.evaluate((node) =>
      node.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }),
    );
    await visiblePill(entry, href, false);
    await link.focus();
    await visiblePill(entry, href);
    await page.keyboard.press("Enter");
    // A delayed hash alignment would otherwise pull the next rail offscreen.
    await focusedRecord(page, href);
    await page.waitForFunction(
      () => !document.documentElement.hasAttribute("data-route-scroll-settling"),
    );
  }

  // The middle entry still selects the main record, but the reader left
  // from the partner link. Both directions must resume at that same link.
  await page.goBack();
  await currentPill(page, main);
  await visiblePill(main, partner);
  await page.goBack();
  await visiblePill(start, main);
  await page.goForward();
  await currentPill(page, main);
  await visiblePill(main, partner);
  await page.goForward();
  await focusedRecord(page, partner);
}

// The dossier clips horizontal overflow, so even a completely offscreen
// launcher can leave the document width unchanged. Inspect the cards directly.
async function checkNarrowForms(page, path, forms, links) {
  await visit(page, path);
  for (const [selector, count] of [
    [".form-pickup-copy", forms],
    [".form-pickup-plus", forms],
    [".dossier-form-archive a[href]", links],
  ]) {
    const elements = page.locator(selector);
    assert.equal(await elements.count(), count, `${path}: ${selector}`);
    const clipped = await elements.evaluateAll((nodes) =>
      nodes.flatMap((node, index) => {
        const { left, right, width, height } = node.getBoundingClientRect();
        return width > 0 && height > 0 && left >= -1 && right <= innerWidth + 1
          ? []
          : [{ index, left, right, height }];
      }),
    );
    assert.deepEqual(clipped, [], `${path}: ${selector} outside the viewport`);
  }
}

async function checkEnlargedControls(page) {
  await page.setViewportSize({ width: 320, height: 568 });
  await visit(page, "cipher#form-record-2");
  await currentPill(page, "#form-record-2");
  // Snapshot computed sizes first so descendants only scale once.
  await page.evaluate(async () => {
    const sizes = [...document.querySelectorAll("body *")].map((el) => [
      el,
      getComputedStyle(el).fontSize,
    ]);
    sizes.forEach(([el, size]) =>
      el.style.setProperty("font-size", `${parseFloat(size) * 2}px`, "important"),
    );
    await document.fonts.ready;
    // Center the rail vertically without panning it to the selected link.
    document
      .querySelector(".dossier-form-pills")
      .scrollIntoView({ block: "center", behavior: "instant" });
  });
  await currentPill(page, "#form-record-2");
  assert.ok(
    await page.locator('.dossier-form-pills a[aria-current="location"]').evaluate((link) => {
      const { top, bottom, height } = link.getBoundingClientRect();
      return (
        height > 0 &&
        top >= -1 &&
        bottom <= innerHeight + 1 &&
        link.scrollWidth <= link.clientWidth + 1 &&
        link.scrollHeight <= link.clientHeight + 1
      );
    }),
    "Cipher: selected pill clipped at 200% text",
  );

  const opener = page.locator("#form-record-2 .form-pickup-plus");
  assert.ok(
    await opener.evaluate((button) => {
      button.scrollIntoView({ block: "center", behavior: "instant" });
      const box = button.getBoundingClientRect();
      // Exclude the decorative copy inside the lens.
      const label = button.querySelector(":scope > .ios-slide-open-label > b");
      const range = document.createRange();
      range.selectNodeContents(label);
      const text = range.getBoundingClientRect();
      return (
        text.width > 0 &&
        text.height > 0 &&
        label.scrollWidth <= label.clientWidth + 1 &&
        label.scrollHeight <= label.clientHeight + 1 &&
        text.left >= box.left - 1 &&
        text.right <= box.right + 1 &&
        text.top >= box.top - 1 &&
        text.bottom <= box.bottom + 1
      );
    }),
    "Cipher: form detail label clipped at 200% text",
  );
  await opener.tap();
  const modal = page.locator("#form-record-2 dialog[open]");
  await modal.waitFor();
  await page.keyboard.press("Escape");
  await modal.waitFor({ state: "hidden" });
}

async function openAndReturn(page, id) {
  const opener = page.locator(`#${id} .form-pickup-plus`);
  await opener.press("Enter");
  await page.locator(`#${id} dialog[open]:focus`).waitFor();
  assert.equal(await page.locator("dialog[open]").count(), 1);
  await page.keyboard.press("Escape");
  await page.locator("dialog[open]").waitFor({ state: "hidden" });
  await page.locator(`#${id} .form-pickup-plus:focus`).waitFor();
}

async function cancelSlide(page, id, key) {
  const opener = page.locator(`#${id} .form-pickup-plus`);
  await opener.focus();
  // Observe the real key events without a separate probe between the two
  // presses. A key sent during the later cover would test another path.
  const input = await opener.evaluateHandle((button) => {
    const result = {};
    button.addEventListener(
      "click",
      () => {
        result.start = performance.now();
      },
      { once: true },
    );
    window.addEventListener(
      "keydown",
      function observe(event) {
        if (event.key === "Enter") return;
        window.removeEventListener("keydown", observe, true);
        result.elapsed = performance.now() - result.start;
        result.pending = button.dataset.completing === "true";
      },
      true,
    );
    return result;
  });
  await page.keyboard.press("Enter");
  await page.keyboard.press(key);
  const { pending, elapsed } = await input.jsonValue();
  await input.dispose();
  assert.ok(pending && elapsed >= 0 && elapsed < 260, `${key} missed slide window: ${elapsed}ms`);
  const stayed = () => opener.evaluate((button) => button === document.activeElement);
  assert.equal(await stayed(), key === "Escape", `${key}: keyboard focus`);
  // An uncancelled slide starts its cover or opens the record at 260ms.
  // Watch both outcomes past that deadline so a slow cover cannot mask it.
  const stale = page.locator('.form-pickup[aria-busy="true"], dialog[open]');
  await assert.rejects(stale.first().waitFor({ state: "attached", timeout: 600 }), {
    name: "TimeoutError",
  });
  assert.equal(await stayed(), key === "Escape", `${key}: focus after cancellation`);
  assert.equal(await opener.getAttribute("data-completing"), "false");
  await openAndReturn(page, id);
}

try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    locale: "ja-JP",
    reducedMotion: "no-preference",
  });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await visit(page, "leddic#partner-form-3", ["form-record", "partner-form"]);
  await currentPill(page, "#partner-form-3");
  await checkPillBack(page, "#partner-form-3", "form-record");
  await openAndReturn(page, "partner-form-3");
  assert.deepEqual(errors, []);
  console.log(`PASS ${engine} Leddic: six form labels, native links, Back, modal focus return`);

  await visit(page, "over-zeztz#form-record-2", ["form-record"]);
  await currentPill(page, "#form-record-2");
  await cancelSlide(page, "form-record-2", "Tab");
  await cancelSlide(page, "form-record-2", "Escape");
  await cancelSlide(page, "form-record-3", "Tab"); // Custom has no cover.
  assert.deepEqual(errors, []);
  console.log(`PASS ${engine} Over Zeztz: three form labels, early cancellation and retry`);

  await visit(page, "leddic#form-records");
  await checkPillBack(page, "#form-records", "partner-form");
  await page.goForward();
  await focusedRecord(page, "#partner-form-2");
  assert.deepEqual(errors, []);
  console.log(`PASS ${engine} Leddic: Back to both pill rails, Tab order and Forward to partner`);

  await page.setViewportSize({ width: 320, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await visit(page, "cipher#form-record-sealed");
  await currentPill(page, "#form-record-sealed", "#form-record-3");
  const bookmark = page.locator('[id="form-record-sealed"]');
  assert.equal(await bookmark.count(), 1);
  assert.ok(
    await bookmark.evaluate((node) => {
      const { top } = node.getBoundingClientRect();
      return node.closest(".form-pickup")?.id === "form-record-3" && top >= 0 && top < innerHeight;
    }),
    "the former Cipher bookmark lands on the third record",
  );

  await checkNarrowForms(page, "saga#form-record-2", 2, 3);
  await checkNarrowForms(page, "realm#form-record-1", 1, 2);
  await checkNarrowForms(page, "leddic#partner-form-3", 6, 0);
  assert.deepEqual(errors, []);
  console.log(
    `PASS ${engine} 320px: Cipher bookmark, rider form copy, launchers and archive links`,
  );

  await checkEnlargedControls(page);
  assert.deepEqual(errors, []);
  console.log(`PASS ${engine} Cipher 320px: selected pill, detail label and tap at 200% text`);

  await checkCrossRailHistory(page);
  assert.deepEqual(errors, []);
  console.log(
    `PASS ${engine} Leddic: keyboard focus and position across two Back and Forward steps`,
  );
} finally {
  await browser.close();
}
