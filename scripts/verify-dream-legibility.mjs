// Built-page regression: read the final cascade, not individual CSS files.
// BASE_URL=http://127.0.0.1:4262 BROWSER=chrome|webkit node scripts/verify-dream-legibility.mjs
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, webkit } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";

const base = checkedUrl(process.env.BASE_URL || "http://127.0.0.1:4262");
const engine = process.env.BROWSER || "chrome";
const forcedColors = process.env.FORCED_COLORS === "1";
assert.ok(["chrome", "webkit"].includes(engine));
const output = resolve(process.env.AUDIT_OUT || `output/playwright/dream-legibility/${engine}`);
await mkdir(output, { recursive: true });
const browser = await (engine === "webkit" ? webkit : chromium).launch(
  engine === "webkit" ? {} : { channel: "chrome" },
);
const report = {
  base,
  engine,
  forcedColors,
  browserVersion: browser.version(),
  samples: [],
  errors: [],
};
let currentPage;

async function contrast(page, foreground, surface, minimum = 4.5, minimumSize = 12) {
  const result = await page
    .locator(foreground)
    .first()
    .evaluate(
      (node, { surface, minimumSize }) => {
        const target = document.querySelector(surface);
        if (!target) throw new Error(`Missing surface: ${surface}`);
        const style = getComputedStyle(node);
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 1;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        const rgba = (color) => {
          context.clearRect(0, 0, 1, 1);
          context.fillStyle = color;
          context.fillRect(0, 0, 1, 1);
          const bytes = [...context.getImageData(0, 0, 1, 1).data];
          return [...bytes.slice(0, 3), bytes[3] / 255];
        };
        const split = (text) => {
          let depth = 0;
          let start = 0;
          const parts = [];
          for (let i = 0; i < text.length; i += 1) {
            if (text[i] === "(") depth += 1;
            if (text[i] === ")") depth -= 1;
            if (text[i] === "," && depth === 0) {
              parts.push(text.slice(start, i).trim());
              start = i + 1;
            }
          }
          return [...parts, text.slice(start).trim()];
        };
        const over = (front, back) => [
          ...front.slice(0, 3).map((v, i) => v * front[3] + back[i] * (1 - front[3])),
          1,
        ];
        // All combinations of gradient stops give a conservative contrast
        // floor for these neutral reading surfaces. Tiny border/ornament
        // backgrounds are not underneath the text and are excluded by size.
        const chain = [];
        for (let element = target; element; element = element.parentElement) chain.unshift(element);
        let backgrounds = [[0, 0, 0, 1]];
        for (const element of chain) {
          const s = getComputedStyle(element);
          const baseColor = rgba(s.backgroundColor);
          backgrounds = backgrounds.map((bg) => over(baseColor, bg));
          const layers = split(s.backgroundImage);
          const sizes = split(s.backgroundSize);
          for (let i = layers.length - 1; i >= 0; i -= 1) {
            const size = sizes[i % sizes.length];
            if (size !== "auto" && size !== "100% 100%") continue;
            if (!layers[i].includes("gradient(")) continue;
            const colors = layers[i].match(/rgba?\([^)]*\)|color\(srgb[^)]*\)/g) || [];
            if (!colors.length) continue;
            backgrounds = colors.flatMap((color) => backgrounds.map((bg) => over(rgba(color), bg)));
            backgrounds = [...new Map(backgrounds.map((bg) => [bg.join(","), bg])).values()];
          }
        }
        const luminance = (color) =>
          color.slice(0, 3).reduce((sum, value, i) => {
            const v = value / 255;
            const linear = v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
            return sum + linear * [0.2126, 0.7152, 0.0722][i];
          }, 0);
        // Chromium can expose the pre-forcing color-mix via text-fill even
        // while painting a link with the system LinkText color. Respect the
        // UA's used palette unless the element explicitly opts out of it.
        const systemInk =
          matchMedia("(forced-colors: active)").matches && style.forcedColorAdjust !== "none";
        const solidInk = rgba(systemInk ? style.color : style.webkitTextFillColor || style.color);
        // The glossary keeps main's metallic heading. Its transparent text
        // fill reveals a clipped gradient, not invisible lettering. Check
        // every stop against the same conservative surface samples.
        const clippedInk = style.backgroundClip.split(",").some((clip) => clip.trim() === "text");
        const gradientInk =
          solidInk[3] === 0 && clippedInk
            ? (style.backgroundImage.match(/rgba?\([^)]*\)|color\(srgb[^)]*\)/g) || []).map(rgba)
            : [];
        const inks = gradientInk.length ? gradientInk : [solidInk];
        let opacity = 1;
        for (let p = node; p; p = p.parentElement) opacity *= Number(getComputedStyle(p).opacity);
        const ratios = inks.flatMap((ink) => {
          ink[3] *= opacity;
          return backgrounds.map((bg) => {
            const a = luminance(over(ink, bg));
            const b = luminance(bg);
            return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
          });
        });
        return {
          text: node.textContent.trim().slice(0, 90),
          color: style.color,
          fill: style.webkitTextFillColor,
          systemInk,
          font: style.fontFamily,
          size: parseFloat(style.fontSize),
          minimumSize,
          opacity,
          contrast: Math.min(...ratios),
          backgroundSamples: backgrounds.length,
          inkSamples: inks.length,
        };
      },
      { surface, minimumSize },
    );
  assert.ok(result.opacity >= 0.99, `${foreground}: readable opacity ${result.opacity}`);
  assert.ok(result.size >= minimumSize, `${foreground}: ${result.size}px < ${minimumSize}px`);
  assert.ok(result.contrast >= minimum, `${foreground}: contrast ${result.contrast} < ${minimum}`);
  return { foreground, surface, minimum, ...result };
}

async function view(page, selector) {
  await page
    .locator(selector)
    .first()
    .evaluate((element) => {
      element.scrollIntoView({ block: "center", behavior: "instant" });
    });
  await page.waitForFunction((selector) => {
    const element = document.querySelector(selector);
    let opacity = 1;
    for (let p = element; p; p = p.parentElement) opacity *= Number(getComputedStyle(p).opacity);
    return opacity >= 0.99;
  }, selector);
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
}

async function checkCastRoster(page, width) {
  await page.locator("#cast-roster > .dream-section-fold > summary").press("Enter");
  await view(page, ".dream-roster-toolbar");
  const tools = page.locator(".dream-roster-toolbar");
  const sizes = await tools.locator("button:visible, select:visible").evaluateAll((items) =>
    items.map((item) => {
      const box = item.getBoundingClientRect();
      return Math.min(box.height, box.width);
    }),
  );
  assert.ok(sizes.length >= 2 && sizes.every((size) => size >= 44), `${width}: roster targets ${sizes}`);
  const select = tools.locator("select");
  const choose = async (value, text) => {
    if (await select.isVisible()) await select.selectOption(value);
    else await tools.getByRole("button", { name: text, exact: true }).click();
  };
  const bulk = tools.locator(".dream-roster-bulk");
  const cards = page.locator(".dream-roster > li:not([hidden])");
  const count = await cards.count();
  const expanded = await bulk.getAttribute("aria-expanded");
  for (const key of ["Enter", "Space"]) {
    await bulk.press(key);
    const shown = key === "Enter" ? expanded !== "true" : expanded === "true";
    assert.equal(await bulk.getAttribute("aria-expanded"), String(shown));
    assert.equal(await cards.locator(".dream-roster-body:visible").count(), shown ? count : 0);
  }
  await choose("nether", "冥界・紅魔・地底");
  assert.ok((await cards.count()) < count, "the filter removes unrelated profiles from layout");
  await view(page, "#dream-roster-remilia");
  const name = await page.locator("#dream-roster-remilia").evaluate((heading) => {
    const bounds = heading.getBoundingClientRect();
    const text = document.createRange();
    text.selectNodeContents(heading);
    const lines = [...text.getClientRects()];
    return {
      width: bounds.width,
      inside: lines.length > 0 && lines.every((r) =>
        r.left >= bounds.left - 1 && r.right <= bounds.right + 1 &&
        r.top >= bounds.top - 1 && r.bottom <= bounds.bottom + 1),
    };
  });
  assert.ok(name.width > 0 && name.inside, `${width}: the whole roster name must fit`);
  await page.screenshot({ path: `${output}/${width}-roster-filtered.png` });
  if (width === 390) {
    const toggles = cards.locator(".dream-roster-switch");
    const pair = () => cards.evaluateAll((visible) => {
      const list = visible[0].parentElement.getBoundingClientRect();
      return visible.slice(0, 2).map((card) => {
        const control = card.querySelector(".dream-roster-switch");
        const button = control.getBoundingClientRect();
        const panel = card.querySelector(".dream-roster-body").getBoundingClientRect();
        return {
          button: button.top - list.top,
          offset: control.offsetTop,
          left: panel.left - list.left,
          right: list.right - panel.right,
          width: panel.width,
        };
      });
    });
    const resting = await pair();
    for (const [index, single] of [[0, 0], [1, null], [0, 1], [1, null]]) {
      await toggles.nth(index).tap();
      // Kinema depresses just the tapped cap by 1px. WebKit can still be
      // returning it to rest after :active cleared. Check grid positions
      // immediately and the painted positions after that transition.
      const pressed = await pair();
      assert.deepEqual(pressed.map((slot) => slot.offset), resting.map((slot) => slot.offset));
      assert.ok(Math.abs(pressed[1 - index].button - resting[1 - index].button) < 1);
      await page.waitForFunction(() => {
        const controls = document.querySelectorAll(".dream-roster-switch");
        return [...controls].every((button) =>
          !button.matches(":active") &&
          !button.getAnimations().some((animation) => animation.transitionProperty === "translate"),
        );
      }, null, { timeout: 2000 });
      const current = await pair();
      assert.ok(current.every((slot, side) => Math.abs(slot.button - resting[side].button) < 1),
        `opening a profile must keep both switches in place: ${JSON.stringify({ resting, current })}`);
      if (single !== null) {
        const expanded = current[single];
        assert.ok(Math.abs(expanded.left) < 1 && Math.abs(expanded.right) < 1,
          "a single profile uses the width below both people");
        assert.equal(current[1 - single].width, 0);
      } else if (index === 1 && current[0].width > 0) {
        assert.ok(current[0].right > current[1].width && current[1].width > 0,
          "two open profiles remain in separate columns");
      }
    }
  }
  await choose("all", "全て");
  assert.equal(await cards.count(), count);
}

try {
  const widths = (process.env.PW_WIDTHS || "320,390,1024,1440").split(",").map(Number);
  for (const width of widths) {
    const context = await browser.newContext({
      viewport: { width, height: width === 320 ? 640 : width === 1024 ? 768 : 900 },
      hasTouch: width <= 1024,
      reducedMotion: "reduce",
      forcedColors: forcedColors ? "active" : "none",
    });
    if (process.env.OFFLINE_FONTS === "1") {
      await context.route(/^https:\/\/fonts\.(?:googleapis|gstatic)\.com\//, (route) =>
        route.abort(),
      );
    }
    const page = await context.newPage();
    currentPage = page;
    if (forcedColors) {
      assert.ok(
        await page.evaluate(() => matchMedia("(forced-colors: active)").matches),
        "Forced colors requested but not active",
      );
    }
    page.setDefaultTimeout(20000);
    page.on("pageerror", (error) => report.errors.push(error.message));
    await page.goto(new URL("/dream-chapter", base).href, { waitUntil: "load" });
    await page.waitForFunction(() => {
      const button = document.querySelector(".dream-stage-lantern");
      return button && Object.keys(button).some((key) => key.startsWith("__reactProps"));
    });
    await page.evaluate(() => document.fonts.ready);
    const checks = [];
    report.current = { width, checks };
    const annexes = await page.locator("details[data-dream-section-fold]").evaluateAll((folds) =>
      folds.map((fold) => ({
        id: fold.dataset.dreamSectionFold,
        open: fold.open,
        height: fold.querySelector(":scope > summary").getBoundingClientRect().height,
        total: fold.parentElement.getBoundingClientRect().height,
      })),
    );
    assert.equal(annexes.length, 9);
    for (const { id, open, height, total } of annexes) {
      assert.ok(!open && height >= 44 && total <= 112, `${width}px: compact, usable ${id} (${height}/${total})`);
    }
    await view(page, ".dream-prologue-card");
    // Owner (2026-10-23): 不要なセカンダリラベルを削除（レイアウトで説明） — the sign is gone.
    for (const selector of ["h2", "> p"]) {
      checks.push(await contrast(page, `.dream-prologue-card ${selector}`, ".dream-prologue-card"));
    }
    await page.screenshot({ path: `${output}/${width}-prologue.png` });

    await view(page, ".dream-karakuri-chapter-heading");
    checks.push(await contrast(page, ".dream-karakuri-chapter-heading p", ".dream-karakuri-paper"));
    checks.push(await contrast(page, ".dream-karakuri-excerpt", ".dream-karakuri-paper", 4.5, 16));
    await page.screenshot({ path: `${output}/${width}-cabinet.png` });
    const chips = page.locator(".dream-programme-dossier-chip");
    for (let i = 0; i < (await chips.count()); i += 1) {
      const selector = `.dream-programme-dossier-strip > li:nth-child(${i + 1}) > .dream-programme-dossier-chip`;
      await view(page, selector);
      // Owner (2026-10-23): 不要なセカンダリラベルを削除（レイアウトで説明） — the chip is its name.
      checks.push(await contrast(page, `${selector} strong`, selector));
    }

    for (let i = 0; i < 6; i += 1) {
      const selector = `#dream-case-${i}`;
      // The cabinet's direct row is gone; the chapter index opens each fold the same way.
      await page.locator(`.dream-reader-index a[href="${selector}"]`).click();
      await page.waitForFunction((selector) => document.querySelector(selector)?.open, selector);
      await view(page, `${selector} > summary`);
      // Owner (2026-10-23): 不要なセカンダリラベルを削除（レイアウトで説明） — the English reading
      // under the title is gone.
      for (const child of [
        ".dream-story-case-heading > span",
        ".dream-story-case-number",
        ".dream-story-case-toggle",
      ]) {
        checks.push(await contrast(page, `${selector} ${child}`, `${selector} > summary`));
      }
      checks.push(
        await contrast(
          page,
          `${selector} .dream-story-case-number b`,
          `${selector} .dream-story-case-number b`,
        ),
      );
      await page.screenshot({ path: `${output}/${width}-case-${i}.png` });
      // The opened reading sheet itself: epigraph, prose and the chapter's own
      // links are read on the sheet's final surface, not only its summary.
      const sheet = `${selector} .dream-story-case-body`;
      for (const child of ["> h3", "> p"]) {
        checks.push(await contrast(page, `${sheet} ${child}`, sheet));
      }
      await view(page, `${selector} .dream-reader-footer`);
      for (const child of [
        ".dream-reader-related > a:nth-child(1)",
        ".dream-reader-related > a:nth-child(2)",
        ".dream-reader-return",
      ]) {
        checks.push(await contrast(page, `${sheet} ${child}`, sheet));
      }
      const step = `${sheet} .dream-reader-pagination > a:not(.dream-reader-return)`;
      checks.push(await contrast(page, `${step} > span`, step));
      await page.screenshot({ path: `${output}/${width}-case-${i}-footer.png` });
    }
    // Exercise the scroll timeline too. Expanding a long chapter must not
    // dim its identifying number until a distant scroll position is reached.
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await view(page, "#dream-case-5 > summary");
    const numeralMotion = await page
      .locator("#dream-case-5 .dream-story-case-number b")
      .evaluate((node) => {
        const style = getComputedStyle(node);
        return {
          opacity: Number(style.opacity),
          name: style.animationName,
          timeline: style.animationTimeline,
          supported:
            CSS.supports("animation-timeline", "--ts-rise") &&
            CSS.supports("animation-range", "entry 0% entry 100%"),
          gated: document.documentElement.matches(
            '[data-world-effects="economy"], [data-side-menu-open], [data-loading], [data-dialog-open]',
          ),
        };
      });
    assert.ok(numeralMotion.opacity >= 0.99, `chapter number opacity: ${numeralMotion.opacity}`);
    assert.equal(
      numeralMotion.gated,
      false,
      "normal-motion check must not silently use a static gate",
    );
    if (numeralMotion.supported && !forcedColors) {
      assert.equal(numeralMotion.name, "kn-case-press");
      assert.equal(numeralMotion.timeline, "--ts-rise");
    } else if (!numeralMotion.supported) {
      assert.equal(
        numeralMotion.name,
        "none",
        "unsupported timelines retain a readable static seal",
      );
    }
    await page.emulateMedia({ reducedMotion: "reduce" });

    await checkCastRoster(page, width);
    await page.locator("#glossary > .dream-section-fold > summary").press("Enter");
    await view(page, "#glossary .dream-annex-heading");
    // Main's large gilt title keeps its metallic stops: enforce the 3:1
    // large-text floor AND >=24px. Normal-sized labels still require 4.5:1.
    checks.push(await contrast(page, "#glossary .dream-annex-heading h2", "#glossary", 3, 24));
    await page.screenshot({ path: `${output}/${width}-glossary.png` });
    await view(page, "#glossary .dream-glossary-index");
    checks.push(
      await contrast(
        page,
        "#glossary .dream-archive-fold-mark",
        "#glossary .dream-archive-fold > summary",
      ),
    );
    // Owner (2026-10-23): 不要なセカンダリラベルを削除（レイアウトで説明） — the fold has no tally;
    // its name is checked again in the open state instead.
    await page.locator("#glossary .dream-archive-fold > summary").click();
    checks.push(
      await contrast(
        page,
        "#glossary .dream-archive-fold-mark",
        "#glossary .dream-archive-fold > summary",
      ),
    );
    // 引用と思索 sits on the chapter's dark lacquer, so its notebook palette must be
    // cast for that surface (it once kept navy and 海老茶 ink on paper: 1.8-1.9:1).
    // Every normal-size heading, hint, label and field is held to 4.5:1 on what is
    // painted under it, including the empty-state boxes and the form fields.
    await view(page, "#dream-research-notes .dream-research-header");
    const notes = "#dream-research-notes";
    for (const [foreground, surface] of [
      [`${notes} h2`, notes],
      [`${notes} .dream-research-lead`, notes],
      [`${notes} .dream-research-guide`, notes],
      [`${notes} > button`, `${notes} > button`],
      [`${notes} .dream-research-ledger > summary`, `${notes} .dream-research-ledger > summary`],
      [`${notes} .dream-research-empty`, `${notes} .dream-research-empty`],
      [`${notes} h3`, notes],
      [`${notes} .dream-research-slot > label`, `${notes} .dream-research-slot`],
      [`${notes} .dream-research-slot select`, `${notes} .dream-research-slot select`],
      [`${notes} .dream-research-thought-label`, notes],
      [`${notes} #dream-research-thought`, `${notes} #dream-research-thought`],
      [`${notes} .dream-research-submit`, `${notes} .dream-research-submit`],
    ]) {
      checks.push(await contrast(page, foreground, surface));
    }
    await page.screenshot({ path: `${output}/${width}-research-notes.png` });

    // The same surface with saved work in it: the cards, their source line, the
    // note that no longer resolves, the saved thought and the links and buttons
    // beside it. Two stored quotes that match no current text, and a note pairing them.
    await page.evaluate(
      (record) => {
        localStorage.setItem("dream-research-notes-v1", JSON.stringify(record));
      },
      {
        version: 1,
        quotes: [
          { id: "legibility-a", caseNo: "0", paragraph: 1, text: "保存した一節の写し" },
          { id: "legibility-b", caseNo: "1", paragraph: 2, text: "もう一つの一節の写し" },
        ],
        notes: [
          {
            id: "legibility-n",
            quoteIds: ["legibility-a", "legibility-b"],
            thought: "二つを読み比べた覚え書き",
          },
        ],
      },
    );
    await page.reload({ waitUntil: "load" });
    await page.waitForFunction(() => {
      const button = document.querySelector(".dream-stage-lantern");
      return button && Object.keys(button).some((key) => key.startsWith("__reactProps"));
    });
    await view(page, "#dream-research-notes .dream-research-quotes");
    for (const [foreground, surface] of [
      [`${notes} .dream-research-ledger > summary`, `${notes} .dream-research-ledger > summary`],
      [`${notes} .dream-research-quotes blockquote`, `${notes} .dream-research-quotes blockquote`],
      [
        `${notes} .dream-research-quotes .dream-research-source`,
        `${notes} .dream-research-quotes > li`,
      ],
      [
        `${notes} .dream-research-quotes .dream-research-unresolved`,
        `${notes} .dream-research-quotes .dream-research-unresolved`,
      ],
      [
        `${notes} .dream-research-quotes .dream-research-delete`,
        `${notes} .dream-research-quotes .dream-research-delete`,
      ],
      [
        `${notes} .dream-research-paired-quote blockquote`,
        `${notes} .dream-research-paired-quote blockquote`,
      ],
      [`${notes} .dream-research-thought`, `${notes} .dream-research-thought`],
      [`${notes} .dream-research-note-actions a`, `${notes} .dream-research-note-actions a`],
      [
        `${notes} .dream-research-note-actions .dream-research-delete`,
        `${notes} .dream-research-note-actions .dream-research-delete`,
      ],
    ]) {
      checks.push(await contrast(page, foreground, surface));
    }
    await page.screenshot({ path: `${output}/${width}-research-notes-saved.png` });

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(overflow <= 1, `${width}: page overflow ${overflow}`);
    const fonts = await page.evaluate(() => [
      ...new Set(
        [...document.fonts].filter((face) => face.status === "loaded").map((face) => face.family),
      ),
    ]);
    report.samples.push({
      width,
      offlineFonts: process.env.OFFLINE_FONTS === "1",
      fonts,
      overflow,
      numeralMotion,
      checks,
    });
    await context.close();
    currentPage = null;
    delete report.current;
    console.log(`${engine} ${width}: ${checks.length} contrast / type checks passed`);
  }
  assert.deepEqual(report.errors, []);
} catch (error) {
  report.failure = error.stack || String(error);
  if (currentPage) await currentPage.screenshot({ path: `${output}/failure.png` }).catch(() => {});
  process.exitCode = 1;
} finally {
  await writeFile(`${output}/report.json`, JSON.stringify(report, null, 2) + "\n");
  await browser.close();
}
if (report.failure) console.error(report.failure);
