// BASE_URL=http://127.0.0.1:8087 PW_ENGINE=webkit node scripts/verify-display-typography.mjs
// Set AUDIT_OUT under /tmp for viewport screenshots. These profiles emulate CSS
// dimensions and input, not the native devices' rasterizers or Safari chrome.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium, webkit } from "playwright";
import { checkedOutputPath, checkedUrl } from "./browser-guard.mjs";

const base = checkedUrl(process.env.BASE_URL || "http://127.0.0.1:8087");
const engine = (process.env.PW_ENGINE || "chromium").toLowerCase();
assert.ok(["chromium", "webkit"].includes(engine), "PW_ENGINE must be chromium or webkit");
const group = process.env.TYPE_PROFILES || "all";
assert.ok(["all", "phone", "wide"].includes(group), "unknown TYPE_PROFILES");
const out =
  process.env.AUDIT_OUT && checkedOutputPath(process.env.AUDIT_OUT, ["/tmp", "/private/tmp"]);
if (out) await mkdir(out, { recursive: true });
const origin = new URL(base).origin;
const fontURL = new URL("/fonts/dw-parallax.woff2", base).href;
const profiles = [
  ["phone", 440, 956, 3, true],
  ["landscape", 956, 440, 3, true],
  ["pad", 1032, 1376, 2, true],
  ["mac", 1736, 1133, 2, false],
];
const display = "DW Parallax";
const title = "DW Parallax Title";
const driverLink = '[data-library-entry="ex-saga-driver"] h3 > a';
const world = [
  [".world-stage-copy h1", title, ["世界は、", "欺瞞でできている。"]],
  [".world-stage-identity .anime-work-title > b", display, ["DECEPTION WORLD"]],
];
// The narrow desktop sidebar explicitly offers a break at 資料を<wbr>見つける。
const pages = (device) => [
  ["/world", world],
  ["/search", [["#search-title", title, ["記録の先へ。"]]]],
  [
    "/library",
    [
      [
        "#library-title",
        title,
        device === "mac"
          ? ["世界を辿る、", "資料を", "見つける。"]
          : ["世界を辿る、", "資料を見つける。"],
      ],
      ...(device === "phone" ? [[driverLink, display, ["エクスサーガドライバー"]]] : []),
    ],
  ],
  ["/managers/opus", [[".manager-display-name", display, ["オパス"]]]],
  ["/world/ep/07", [["#ep-story .ep-lead"], [".ep-hero-title > span", display, ["RAGNAROK"]]]],
];

// Compare actual text runs. A heading may split over nested tags, with
// different ascent metrics even for two characters sharing the same baseline.
function measure(element, family) {
  const style = getComputedStyle(element);
  const size = parseFloat(style.fontSize);
  const leading = parseFloat(style.lineHeight) / size;
  const clean = (name) => name.replace(/["']/g, "").trim();
  const statuses = [...document.fonts]
    .filter((f) => clean(f.family) === family)
    .map((f) => f.status);
  const rows = [];
  const faces = new Set();
  const range = document.createRange();
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const box = element.getBoundingClientRect();
  let left = Math.max(0, box.left),
    right = Math.min(document.documentElement.clientWidth, box.right);
  let top = -Infinity,
    bottom = Infinity,
    above = 0,
    below = 0;
  for (let el = element; el && el !== document.body; el = el.parentElement) {
    const css = getComputedStyle(el);
    const b = el.getBoundingClientRect();
    if (!b.width || !b.height || css.display === "inline") continue;
    if (/^(clip|hidden|auto|scroll)$/.test(css.overflowX)) {
      left = Math.max(left, b.left);
      right = Math.min(right, b.right);
    }
    // The room's dialog is clipped, but its paper scrolls vertically.
    // Only glyphs beyond the reachable extent are actually cut off.
    if (/^(auto|scroll)$/.test(css.overflowY)) {
      above += el.scrollTop;
      below += el.scrollHeight - el.clientHeight - el.scrollTop;
      top = Math.max(top, b.top + el.clientTop - above);
      bottom = Math.min(bottom, b.top + el.clientTop + el.clientHeight + below);
    } else if (/^(clip|hidden)$/.test(css.overflowY)) {
      top = Math.max(top, b.top - above);
      bottom = Math.min(bottom, b.bottom + below);
    }
  }
  let clipped = "";
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.data.trim()) continue;
    const css = getComputedStyle(node.parentElement);
    faces.add(clean(css.fontFamily.split(",")[0]));
    let at = 0;
    for (const ch of node.data) {
      range.setStart(node, at);
      at += ch.length;
      range.setEnd(node, at);
      if (/\s/u.test(ch)) continue;
      const r = range.getBoundingClientRect();
      const y = (r.top + r.bottom) / 2;
      if (
        !r.width ||
        !r.height ||
        css.visibility !== "visible" ||
        r.left < left - 2 ||
        r.right > right + 2 ||
        r.top < top - 2 ||
        r.bottom > bottom + 2
      ) {
        clipped += ch;
      }
      if (!rows.length || Math.abs(rows.at(-1).y - y) > size * 0.4) rows.push({ y, text: "" });
      rows.at(-1).text += ch;
    }
  }
  return {
    statuses,
    faces: [...faces],
    size,
    leading,
    clipped,
    lines: rows.map((row) => row.text),
  };
}

async function check(page, device, path, targets, fallback = false) {
  const label = device + path + (fallback ? " fallback" : "");
  const response = await page.goto(new URL(path, base).href, { waitUntil: "domcontentloaded" });
  assert.equal(response.status(), 200, label);
  await page.waitForFunction(() => document.documentElement.dataset.worldPageVisible === "true");
  await page.locator(targets[0][0]).scrollIntoViewIfNeeded();
  if (!fallback) {
    // fonts.ready can already be resolved when a route's final stylesheet
    // starts a new font selection. Wait for the visible text to request its
    // own faces, without loading them on behalf of the application.
    const families = targets.map(([, family]) => family).filter(Boolean);
    await page.waitForLoadState("load");
    await page.waitForFunction(
      async (names) => {
        const faces = [...document.fonts];
        const visible = names.map((name) =>
          faces.find((face) => face.family.replace(/["']/g, "").trim() === name),
        );
        if (!visible.every((face) => face?.status === "loaded")) return false;
        await document.fonts.ready;
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        // A deferred stylesheet can replace a loaded face at window.load.
        return visible.every((face) => document.fonts.has(face) && face.status === "loaded");
      },
      families,
      { timeout: 20_000, polling: 100 },
    ).catch((cause) => {
      throw new Error(label + " did not load " + families.join(", "), { cause });
    });
  }
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(overflow <= 1, label + " horizontal overflow " + overflow);
  for (const [selector, family, expected] of targets) {
    const result = await page.locator(selector).evaluate(measure, family);
    const { lines, faces, statuses, size, leading, clipped } = result;
    const id = label + " " + selector;
    console.log(id, JSON.stringify(result));
    assert.equal(clipped, "", id + " clipped characters");
    if (family) {
      assert.equal((await page.locator(selector).textContent()).trim(), expected.join(""), id);
      assert.deepEqual(faces, [family], id);
      if (fallback) {
        assert.equal(statuses.length, 1, id + " expected a registered face");
        assert.ok(["error", "unloaded"].includes(statuses[0]), id + " no downloaded face");
      } else {
        assert.ok(statuses.includes("loaded"), id + " face status");
        // A Latin label elsewhere can load the file even when a bad CSS
        // unicode-range excludes just the Japanese characters in this run.
        const uncovered = await page.locator(selector).evaluate(async (node, name) => {
          const spec = '700 32px "' + name + '"';
          const chars = [...new Set(node.textContent.trim())];
          const matches = await Promise.all(chars.map((ch) => document.fonts.load(spec, ch)));
          return chars.filter((_, i) => !matches[i].length).join("");
        }, family);
        assert.equal(uncovered, "", id + " outside face range");
      }
      assert.deepEqual(
        lines,
        expected.map((line) => line.replace(/\s/g, "")),
        id,
      );
      assert.ok(leading >= 1, id + " line height");
    } else {
      assert.ok(!faces.some((name) => name.startsWith(display)), id + " display face in prose");
      assert.ok(size >= 16 && leading >= 1.5, id + " reading size and leading");
      assert.ok(lines.length > 1 && lines.join("").startsWith("『赤い血の海』で"), id);
    }
  }
  if (out) {
    // Allow the floating control to finish moving after a scroll or font swap.
    await page.waitForTimeout(900);
    const filename = [
      engine,
      device,
      ...path.split("/").slice(1),
      fallback ? "fallback" : "loaded",
    ].join("-");
    await page.screenshot({ path: join(out, filename + ".png"), scale: "css" });
  }
}

async function setReadingSize(page, px) {
  await page.evaluate(async (size) => {
    document.documentElement.style.setProperty("font-size", size + "px", "important");
    document.body.getBoundingClientRect();
    await document.fonts.ready;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  }, px);
}

// At short landscape heights a near-collision with the poster controls
// can send Ciel two rows up, across the baseline of the English title.
async function checkLandscapeClearance(page, id) {
  const button = page.locator(".zeus-button");
  await page.waitForFunction(() => {
    const el = document.querySelector(".zeus-button");
    if (!el || el.dataset.relocating || el.dataset.parked === "true" || el.dataset.scrolling === "true")
      return false;
    const b = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
  });
  const covered = await button.evaluate((el, selectors) => {
    const b = el.getBoundingClientRect();
    const overlaps = (r, gap = 0) =>
      r.right + gap > b.left && r.left - gap < b.right &&
      r.bottom + gap > b.top && r.top - gap < b.bottom;
    const results = [];
    const range = document.createRange();
    for (const selector of selectors) {
      const walker = document.createTreeWalker(document.querySelector(selector), NodeFilter.SHOW_TEXT);
      for (let text; (text = walker.nextNode());) {
        if (!text.data.trim()) continue;
        range.selectNodeContents(text);
        if ([...range.getClientRects()].some((r) => overlaps(r))) results.push(text.data);
      }
    }
    const row = document.querySelector(".world-stage-controls");
    if (overlaps(row.getBoundingClientRect(), 9.5)) results.push("poster controls");
    // At 844 × 510 the controls can clear the poster but clip the shuffle
    // icon and the last letter inside their own overflow-hidden button.
    const shuffle = row.querySelector(".poster-shuffle");
    const bounds = shuffle.getBoundingClientRect();
    const label = shuffle.querySelector(".world-stage-state-label > span:not([data-inactive])");
    range.selectNodeContents(label);
    const ink = [...range.getClientRects()].filter((rect) => rect.width && rect.height);
    const icon = shuffle.querySelector("svg").getBoundingClientRect();
    const clipped = (r) =>
      r.left < bounds.left - 1 || r.right > bounds.right + 1 ||
      r.top < bounds.top - 1 || r.bottom > bounds.bottom + 1;
    if (!ink.length || ink.some(clipped)) results.push("shuffle label");
    if (!icon.width || !icon.height || clipped(icon)) results.push("shuffle icon");
    // A change of print must not put a title under the stationary button.
    // The widest upright art (4:5) is flush with the right edge.
    const art = document.querySelector(".world-stage-image-current").getBoundingClientRect();
    if (!art.height || b.right > art.right - art.height * 0.8) {
      results.push({ target: "poster title", buttonRight: b.right, printLeft: art.right - art.height * 0.8 });
    }
    for (const link of document.querySelectorAll(".world-stage-actions > a")) {
      if (overlaps(link.getBoundingClientRect())) results.push(link.textContent.trim());
    }
    if (localStorage.getItem("deception-world:zeus-button-position")) results.push("saved position");
    if (scrollX || scrollY) results.push("page scrolled");
    return results;
  }, [...world.map(([selector]) => selector), ".world-stage-lead"]);
  assert.deepEqual(covered, [], id + " Ciel placement");
}

async function checkMastheadScale(page, device) {
  const root = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  const initial = new Map();
  const titles = [
    [world[0][0], ["世界は、", "欺瞞で", "できて", "いる。"]],
    [world[1][0], ["DECEPTION", "WORLD"]],
  ];
  for (const scale of [1, 1.5, 2, 1]) {
    await setReadingSize(page, root * scale);
    for (const [selector, phrases] of titles) {
      const id = device + " " + scale + " " + selector;
      const { lines, clipped, size } = await page.locator(selector).evaluate(measure);
      if (!initial.has(selector)) initial.set(selector, size);
      assert.equal(lines.join(""), phrases.join(""), id);
      assert.equal(clipped, "", id + " clipped characters");
      assert.ok(Math.abs(size - initial.get(selector) * scale) < 0.5, id + " text size");
      for (const phrase of phrases)
        assert.ok(lines.some((line) => line.includes(phrase)), id + " split " + phrase);
    }
    if (device === "landscape") await checkLandscapeClearance(page, device + " " + scale);
  }
  console.log(device + " /world title and logo 100 → 150 → 200 → 100%");
}

// RevealText splits the heading into individual glyphs. Greedy wrapping
// can otherwise separate 世 from 界 even when the full phrases would fit.
async function checkStoryPhrases(page, device) {
  const selector = "#story .story-heading h2";
  const heading = page.locator(selector);
  const root = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  const title = "救うべき世界は、 現実にある。";
  assert.equal(await heading.getAttribute("aria-label"), title);
  // All four subsections are siblings of one another inside the story.
  // A second h2 in the navigation would put the cast under the lab.
  const story = page.locator("#story");
  assert.deepEqual(
    await story.getByRole("heading", { level: 2 }).evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("aria-label")),
    ),
    [title],
    device + " story outline",
  );
  for (const name of ["目次", "変身・フォーム研究室"]) {
    assert.equal(await story.getByRole("heading", { level: 3, name, exact: true }).count(), 1, name);
  }
  let initial;
  for (const scale of [1, 1.5, 2]) {
    await setReadingSize(page, root * scale);
    // WebKit can update the h2 before the individual reveal spans. Read
    // the line breaks only once the on-screen letters inherit the new size.
    await heading.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
    await page.waitForFunction((selector) => {
      const h2 = document.querySelector(selector);
      const size = getComputedStyle(h2).fontSize;
      const letters = [...h2.querySelectorAll(".tr-c")];
      return document.fonts.status === "loaded" &&
        letters.length > 0 && letters.every((el) => getComputedStyle(el).fontSize === size);
    }, selector);
    const { lines, clipped, size } = await heading.evaluate(measure);
    initial ??= size;
    const id = device + " /world#story " + scale;
    console.log(id, JSON.stringify({ lines, size, clipped }));
    assert.equal(lines.join(""), title.replace(" ", ""), id);
    assert.equal(clipped, "", id);
    assert.ok(Math.abs(size - initial * scale) < 0.5, id + " heading size");
    for (const phrase of ["救うべき", "世界は、", "現実", "ある。"]) {
      assert.ok(lines.some((line) => line.includes(phrase)), id + " split " + phrase);
    }
  }
}

async function checkSearchReadingSize(browser) {
  const viewport = { width: 320, height: 690 };
  const page = await browser.newPage({
    viewport,
    screen: viewport,
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
    locale: "ja-JP",
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
  );
  // The unfiltered index has more links than a narrow phone can show.
  // Test the visible Story target before opening the filtered search.
  await page.goto(new URL("/search", base).href, { waitUntil: "domcontentloaded" });
  const jump = page.locator('.search-results[aria-busy="false"] .search-section-nav a[href$="-story-label"]');
  await jump.waitFor();
  await page.waitForFunction(() =>
    document.documentElement.dataset.worldPageVisible === "true" &&
    !document.documentElement.matches("[data-loading], [data-route-cover], [data-route-scroll-settling]") &&
    !!document.querySelector(".zeus-button"),
  );
  // On first paint the links mount before the floating button has measured
  // the index. Require a stable, unobstructed center without scrolling it.
  const target = await jump.evaluate(async (link) => {
    await document.fonts.ready;
    const deadline = performance.now() + 4000;
    let previous;
    do {
      await new Promise(requestAnimationFrame);
      const box = link.getBoundingClientRect();
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      if (link.contains(document.elementFromPoint(x, y))) {
        if (previous?.x === x && previous.y === y) return { x, y, id: link.hash.slice(1) };
        previous = { x, y };
      } else {
        previous = undefined;
      }
    } while (performance.now() < deadline);
    throw new Error("320px Story link center stayed covered or moved");
  });
  assert.ok(target.x > 0 && target.y > 0 && target.x < viewport.width && target.y < viewport.height,
    "320px Story link in view");
  // Use the actual touch coordinate. A forced click would mask a covered link.
  await page.touchscreen.tap(target.x, target.y);
  await page.waitForFunction((id) => document.activeElement?.id === id, target.id);
  const response = await page.goto(new URL("/search?q=夜明護尊", base).href, {
    waitUntil: "domcontentloaded",
  });
  assert.equal(response.status(), 200);
  await page.waitForFunction(() => document.documentElement.dataset.worldPageVisible === "true");
  const hit = page.locator('.search-results[aria-busy="false"] a[data-record-id="dream-case-5"]');
  const mark = hit.locator(".search-result-snippet mark").first();
  await mark.waitFor();
  assert.equal(await page.locator("#record-query").inputValue(), "夜明護尊");
  assert.equal(await page.locator("h1#search-title").textContent(), "記録の先へ。");
  assert.equal(await page.locator("h2#record-results-heading").textContent(), "検索結果");

  let baseline;
  for (const scale of [1, 2]) {
    if (scale === 2) {
      await page.evaluate((px) => {
        document.documentElement.style.setProperty("font-size", px + "px", "important");
      }, baseline.root * scale);
    }
    await mark.scrollIntoViewIfNeeded();
    assert.equal(await mark.textContent(), "夜明護尊");
    assert.equal(await hit.getAttribute("href"), "/dream-chapter#dream-case-5-paragraph-46");
    const result = await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const root = document.documentElement;
      const range = document.createRange();
      const sizes = { root: parseFloat(getComputedStyle(root).fontSize) };
      const overflow = (node) => node.scrollWidth - node.clientWidth;
      const spill = { page: overflow(root) };
      // A protected phrase may cross its text column even when the page fits.
      function read(node, key) {
        const box = node.getBoundingClientRect();
        range.selectNodeContents(node);
        const runs = [...range.getClientRects()].filter((r) => r.width > 0);
        if (!runs.length || getComputedStyle(node).visibility !== "visible") throw Error(key);
        spill[key] = Math.max(overflow(node), -box.left, box.right - root.clientWidth);
        for (const r of runs)
          spill[key] = Math.max(spill[key], box.left - r.left, r.right - box.right);
        sizes[key] = parseFloat(getComputedStyle(node).fontSize);
        node.querySelectorAll("mark").forEach((m, i) => {
          sizes[key + "/mark" + i] = parseFloat(getComputedStyle(m).fontSize);
        });
        return new Set(runs.map((r) => r.top)).size;
      }
      const lines = read(document.querySelector("h1#search-title"), "h1");
      read(document.querySelector("h2#record-results-heading"), "h2");
      const cards = document.querySelectorAll(".search-groups:not([hidden]) a.search-result-card");
      const stacked = [];
      for (const card of cards) {
        const art = card.querySelector(".dxl-art").getBoundingClientRect();
        const body = card.querySelector(".search-result-body").getBoundingClientRect();
        stacked.push(body.top >= art.bottom && body.width >= card.clientWidth - 1);
        spill[card.dataset.recordId] = overflow(card);
        read(card.querySelector(".search-result-meta"), card.dataset.recordId + "/meta");
        read(card.querySelector(".search-result-title"), card.dataset.recordId + "/title");
        read(card.querySelector(".search-result-snippet"), card.dataset.recordId + "/snippet");
      }
      return { width: innerWidth, lines, spill, sizes, stacked };
    });
    const label = "320px search " + scale * 100 + "%";
    console.log(label, JSON.stringify(result));
    if (out)
      await page.screenshot({
        path: join(out, engine + "-search-320-" + scale * 100 + ".png"),
        scale: "css",
      });
    const fourth = page.locator('a[data-record-id="world-episode-04"] .search-result-title');
    const episode = await fourth.evaluate(measure);
    assert.equal(episode.clipped, "", label + " episode title");
    assert.equal(episode.lines.join(""), "EPISODE04癒えぬ傷を負った者共", label);
    for (const phrase of ["癒えぬ傷を", "負った者共"]) {
      assert.ok(episode.lines.some((line) => line.includes(phrase)), label + " split " + phrase);
    }
    assert.equal(result.width, viewport.width, label);
    assert.ok(result.stacked.length > 0, label + " missing cards");
    assert.ok(result.stacked.every((v) => v === (scale === 2)), label + " excerpt width");
    for (const [key, px] of Object.entries(result.spill)) {
      assert.ok(px <= 1.5, label + " " + key + " horizontal overflow " + px);
    }
    assert.ok(result.sizes["dream-case-5/snippet/mark0"] > 0, label + " missing highlight");
    if (!baseline) {
      assert.equal(result.lines, 1, label + " heading");
      baseline = result.sizes;
    } else {
      assert.deepEqual(Object.keys(result.sizes), Object.keys(baseline), label);
      for (const [key, size] of Object.entries(baseline)) {
        assert.ok(Math.abs(result.sizes[key] - size * 2) < 0.5, label + " " + key);
      }
    }
  }
  await checkSceneReference(page);
  await check(page, "narrow", "/library", [
    [driverLink, display, ["エクスサーガ", "ドライバー"]],
    ['[data-library-entry="world"] h3 > a', display, ["ディセプション", "ワールド"]],
  ]);
  for (const [id, phrases] of [
    ["ex-saga-driver", ["装填・"]],
    ["transformation-lab", ["再生・", "逆再生"]],
  ]) {
    const description = page.locator(`[data-library-entry="${id}"] .library-card-description`);
    const { clipped, lines } = await description.evaluate(measure);
    assert.equal(clipped, "", "320px library " + id);
    for (const phrase of phrases) {
      assert.ok(lines.some((line) => line.includes(phrase)), id + " split " + phrase);
    }
  }
  await page.close();
}

async function checkSceneReference(page) {
  const response = await page.goto(new URL("/dream-chapter#dream-reading-room-entry", base).href, {
    waitUntil: "domcontentloaded",
  });
  assert.equal(response.status(), 200);
  await page.locator(".dream-reading-entry > button").click();
  const room = page.locator(".dream-reading-room[open]");
  await room.getByRole("button", { name: "シエルの人物原画を開く" }).click();
  const intro = room.locator("#dream-room-ciel-overview-1");
  await intro.waitFor();
  const root = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  const text = (await intro.textContent()).replace(/\s/g, "");
  for (const scale of [1, 1.5, 2]) {
    await page.evaluate(async (px) => {
      document.documentElement.style.setProperty("font-size", px + "px", "important");
      document.body.getBoundingClientRect();
      await document.fonts.ready;
      // ResizeObserver reads on resize and writes outside its callback.
      for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
    }, root * scale);
    const { lines, clipped, size } = await intro.evaluate(measure);
    const label = "320px scene reference " + scale;
    console.log(label, JSON.stringify({ opening: lines.slice(0, 3), size, clipped }));
    assert.equal(lines.join(""), text, label);
    assert.equal(clipped, "", label);
    assert.ok(Math.abs(size - root * scale) < 0.5, label + " text size");
    assert.ok(lines[0].startsWith("『マキャベル"), label + " opening quote");
    assert.ok(lines.some((line) => line.includes("ナイトメア』")), label + " closing quote");
    assert.ok(lines.every((line) => !/『$|^[』、。ー]/u.test(line)), label + " punctuation");
  }
  // Verify the two ends can actually be brought into the visible pane.
  for (const edge of ["start", "end"]) {
    const readable = await intro.evaluate(async (el, block) => {
      el.scrollIntoView({ block, behavior: "instant" });
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const range = document.createRange();
      range.selectNodeContents(el);
      const lines = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
      const line = block === "start" ? lines[0] : lines.at(-1);
      const pane = el.closest(".dream-reading-scroll").getBoundingClientRect();
      const point = document.elementFromPoint(line.left + line.width / 2, line.top + line.height / 2);
      return line.top >= pane.top - 1 && line.bottom <= pane.bottom + 1 && el.contains(point);
    }, edge);
    assert.ok(readable, "320px portrait text " + edge + " reachable at double size");
  }
}

const browser =
  engine === "webkit"
    ? await webkit.launch()
    : await chromium.launch({ channel: process.env.PW_BROWSER_CHANNEL });
try {
  for (const [device, width, height, deviceScaleFactor, isMobile] of profiles) {
    const phone = device === "phone" || device === "landscape";
    if (group !== "all" && (phone ? "phone" : "wide") !== group) continue;
    const viewport = { width, height };
    const page = await browser.newPage({
      viewport,
      screen: viewport,
      isMobile,
      hasTouch: isMobile,
      deviceScaleFactor,
      locale: "ja-JP",
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    // Exercise the local font set even if external fallback styles are unavailable.
    await page.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
    );
    // A fresh context per device prevents a previous font cache from hiding the outage.
    await page.route(fontURL, (route) => route.abort("failed"));
    await Promise.all([
      page.waitForEvent("requestfailed", (request) => request.url() === fontURL),
      check(page, device, "/world", world, true),
    ]);
    // WebKit can leave a second alias of an aborted WOFF2 "unloaded".
    // Prove both sources fail after measuring the natural fallback layout.
    const denied = await page.evaluate(async (families) => {
      const faces = [...document.fonts].filter((face) =>
        families.includes(face.family.replace(/["']/g, "").trim()),
      );
      const loads = await Promise.allSettled(faces.map((face) => face.load()));
      return faces.map((face, i) => [loads[i].status, face.status]);
    }, [display, title]);
    assert.deepEqual(denied, [["rejected", "error"], ["rejected", "error"]], device + " failed faces");
    assert.deepEqual(
      await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]),
      [width, height, deviceScaleFactor],
      device,
    );
    await page.unroute(fontURL);
    const delivered = page.waitForResponse((r) => r.url() === fontURL && r.ok());
    await Promise.all([delivered, check(page, device, ...pages(device)[0])]);
    await checkMastheadScale(page, device);
    if (device === "landscape") {
      // Above 500px the button grows and can align with the lead below the controls.
      await page.setViewportSize({ width: 844, height: 510 });
      await page.waitForFunction(() => {
        const button = document.querySelector(".zeus-button").getBoundingClientRect();
        return innerWidth === 844 && innerHeight === 510 && button.width >= 72;
      });
      // The CSS width changes before the resize handler repositions Ciel.
      // Wait for the first resize's scroll-settle path and two paints. Test
      // the resulting position once, even if a collision remains.
      await page.evaluate(async () => {
        await new Promise((done) => setTimeout(done, 200));
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      });
      await checkLandscapeClearance(page, "844 × 510");
    } else {
      await checkStoryPhrases(page, device);
      for (const [path, targets] of pages(device).slice(1)) await check(page, device, path, targets);
    }
    await page.close();
  }
  if (group !== "wide") await checkSearchReadingSize(browser);
} finally {
  await browser.close();
}
