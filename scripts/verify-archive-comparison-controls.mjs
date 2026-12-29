import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.BASE_URL || "http://127.0.0.1:8082";
const iframeMode = process.env.IFRAME === "true";

async function assertAbilityTable(archiveDocument, archive, nav) {
  const link = nav.getByRole("link", { name: "能力系統", exact: true });
  const hash = await link.getAttribute("href");
  await link.press("Enter");
  await archiveDocument.waitForFunction((expected) => location.hash === expected, hash);
  const region = archiveDocument.locator(`[aria-labelledby="${hash.slice(1)}"] > .table-responsive`);
  const initialStyle = await region.evaluate(() => {
    const style = document.documentElement.style;
    return [style.fontSize, style.getPropertyPriority("font-size")];
  });
  try {
    for (const scale of [100, 200]) {
      if (scale === 200) {
        await region.evaluate(async () => {
          document.documentElement.style.setProperty("font-size", "200%", "important");
          window.dispatchEvent(new Event("resize"));
          await document.fonts.ready;
        });
      }
      const nameLeft = await region.evaluate((node) => {
        node.scrollTo({ left: 0, behavior: "instant" });
        return node.querySelector("thead th").getBoundingClientRect().left;
      });
      await region.press("ArrowRight");
      await archiveDocument.waitForFunction(
        (node) => node.scrollLeft > 0,
        await region.elementHandle(),
      );
      const layout = await region.evaluate((node, nameLeft) => {
        node.scrollTo({ left: node.scrollWidth, behavior: "instant" });
        const viewport = document.documentElement;
        const left = node.getBoundingClientRect().left + node.clientLeft;
        const right = left + node.clientWidth;
        const first = node.querySelector("thead th:first-child").getBoundingClientRect();
        const last = node.querySelector("thead th:last-child").getBoundingClientRect();
        return {
          pageOverflow: viewport.scrollWidth - viewport.clientWidth,
          nameShift: Math.abs(first.left - nameLeft),
          lastWidth: last.width,
          lastVisible: Math.max(
            0,
            Math.min(last.right, right) - Math.max(last.left, first.right, left),
          ),
        };
      }, nameLeft);
      const context = `${archive} 320px ${scale}% ability table`;
      assert.ok(layout.pageOverflow <= 1, `${context}: document scrolls horizontally`);
      assert.ok(
        layout.lastWidth > 0 && layout.lastVisible >= layout.lastWidth - 1,
        `${context}: rightmost column shows ${layout.lastVisible}px of ${layout.lastWidth}px`,
      );
      if (scale === 100) assert.ok(layout.nameShift <= 2, `${context}: form name column moved`);
    }
  } finally {
    await region.evaluate((node, [size, priority]) => {
      document.documentElement.style.setProperty("font-size", size, priority);
      window.dispatchEvent(new Event("resize"));
      node.scrollTo({ left: 0, behavior: "instant" });
    }, initialStyle);
  }
  console.log(`PASS ${archive} 320px: ability table scrolls with every column reachable at 200%`);
}

async function assertRealmProfileChannels(compare) {
  const profile = compare.locator(".archive-versus-profile");
  const swap = compare.locator("#realm--saga-compare-swap-button");
  const sample = async () => {
    const names = await compare.locator(".compare-native-select").evaluateAll((inputs) =>
      inputs.map((select) =>
        select.selectedOptions[0].textContent.normalize("NFKC").replace(/\s+/g, " ").trim(),
      ),
    );
    await profile.scrollIntoViewIfNeeded();
    for (const name of names) {
      await profile.getByText(name, { exact: true }).waitFor({ state: "visible" });
    }
    return compare.evaluate(async (node) => {
      const labels = [...node.querySelectorAll(".compare-side legend b")];
      // Style reads start the channel transitions before their completion is awaited.
      labels.forEach((label) => getComputedStyle(label).color);
      await Promise.allSettled(labels.flatMap((label) => label.getAnimations().map((a) => a.finished)));
      return ["a", "b"].map((side, index) => {
        const fieldset = node.querySelector(`.compare-side-${side}`);
        const legend = node.querySelector(`.archive-versus-profile__legend [data-side="${side}"]`);
        const series = node.querySelector(`.avp-side[data-side="${side}"]`);
        const card = [...fieldset.querySelectorAll(".compare-form-card")].find(
          (element) => getComputedStyle(element).display !== "none",
        );
        return {
          form: fieldset.querySelector(".compare-native-select").value,
          card: card?.dataset.formId,
          channelColor: getComputedStyle(labels[index]).color,
          legendName: legend.querySelector("span").textContent,
          legendColor: getComputedStyle(legend.querySelector("b")).backgroundColor,
          swatchColor: getComputedStyle(legend.querySelector("i")).borderTopColor,
          solidStroke: getComputedStyle(series.querySelector(".ap-shape:not(.ap-shape--glow)")).stroke,
          markerStroke: getComputedStyle(series.querySelector(".ap-mark")).stroke,
        };
      });
    });
  };

  const initial = await sample();
  await swap.click();
  const swapped = await sample();
  await swap.click();
  const restored = await sample();
  assert.deepEqual(initial.map(({ form }) => form), ["stella", "royal"]);
  assert.notEqual(initial[0].channelColor, initial[1].channelColor, "two distinct channels");
  for (const [label, channels] of Object.entries({ initial, swapped, restored })) {
    for (const side of channels) {
      const description = `${label} ${side.form}`;
      assert.equal(side.card, side.form, `${description}: card follows the selected form`);
      assert.equal(side.solidStroke, side.channelColor, `${description}: radar stroke matches the card channel`);
      assert.equal(side.markerStroke, side.channelColor, `${description}: radar marker matches the card channel`);
      assert.equal(side.legendColor, side.channelColor, `${description}: radar legend matches the card channel`);
      assert.equal(side.swatchColor, side.channelColor, `${description}: radar swatch matches the card channel`);
    }
  }
  assert.deepEqual(swapped, [...initial].reverse(), "one swap keeps each form's original channel color");
  assert.deepEqual(restored, initial, "the second swap restores the original comparison");
}

async function assertSameFormAnnouncement(compare) {
  const message = "同じ形態を比較中";
  const summaries = compare.locator(".compare-advantage-summary");
  await summaries.filter({ hasText: "同一形態" }).last().waitFor();
  const notices = compare.getByRole("status").and(
    compare.locator(".compare-result-status, .compare-advantage-summary"),
  );
  assert.equal(await notices.count(), 1, "one live region for the comparison outcome");
  assert.equal(await notices.textContent(), message);
  assert.equal(await summaries.and(compare.getByRole("group", { name: message, exact: true })).count(), 2);

  const repeatedUpdates = await notices.evaluate(async (status) => {
    let updates = 0;
    const observer = new MutationObserver((records) => { updates += records.length; });
    observer.observe(status, { childList: true, characterData: true, subtree: true });
    window.ArchiveComparisonUI.refresh();
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    observer.disconnect();
    return updates;
  });
  assert.equal(repeatedUpdates, 0, "remeasuring the same pair stays quiet");
}

async function assertMobileMetrics(compare, archive) {
  const rated = compare.locator(".compare-form-card:visible .spec-item[data-compare-result]");
  const metrics = await rated.evaluateAll((items) =>
    items.map((item) => {
      const label = item.querySelector(".text-muted");
      const value = item.querySelector(".spec-value");
      const badge = item.querySelector(".spec-compare-badge");
      const range = document.createRange();
      range.selectNodeContents(label);
      const rects = [...range.getClientRects()].filter((rect) => rect.width > 1);
      return {
        name: label.textContent.trim(),
        lines: new Set(rects.map((rect) => Math.round(rect.top))).size,
        fits: [label, value, badge].every(
          (node) =>
            node.clientWidth > 0 &&
            node.clientHeight > 0 &&
            node.scrollWidth <= node.clientWidth + 1,
        ),
        stacked:
          value.textContent.trim().length > 0 &&
          value.scrollHeight <= value.clientHeight + 1 &&
          badge.getBoundingClientRect().top >= value.getBoundingClientRect().bottom &&
          badge.getBoundingClientRect().bottom <= item.getBoundingClientRect().bottom + 1,
      };
    }),
  );
  const target = archive === "saga" ? "マルチ比 P / K / 速 / 演" : "パンチ力";
  assert.equal(metrics.filter(({ name }) => name === target).length, 2, target);
  for (const metric of metrics) {
    assert.ok(
      metric.lines > 0 && metric.lines <= 2 && metric.fits && metric.stacked,
      JSON.stringify(metric),
    );
  }
}

async function assertScaledRealmCards(compare, selects, assertPair) {
  const initial = await compare.evaluate(() => {
    const style = document.documentElement.style;
    return [style.fontSize, style.getPropertyPriority("font-size")];
  });
  const setFont = (size, priority) =>
    compare.evaluate(async (_, [value, weight]) => {
      document.documentElement.style.setProperty("font-size", value, weight);
      window.dispatchEvent(new Event("resize"));
      await document.fonts.ready;
    }, [size, priority]);
  try {
    for (const scale of [125, 150, 200]) {
      await setFont(`${scale}%`, "important");
      for (const [a, b] of [["stella", "burst"], ["burst", "stella"]]) {
        await selects.nth(0).selectOption(a);
        await selects.nth(1).selectOption(b);
        await assertPair(a, b);
        const sizes = await compare.locator(".compare-form-card:visible").evaluateAll((cards) =>
          cards.map((card) => {
            const copy = [...card.querySelectorAll(".ability-cards > li > span")];
            const specs = [...card.querySelectorAll(".spec-item")];
            const rated = specs.filter((item) => item.hasAttribute("data-compare-result"));
            const bounds = card.getBoundingClientRect();
            const range = document.createRange();
            return {
              form: card.dataset.formId,
              hasCopy: copy.length > 0 && specs.length > 0,
              announced: rated.length > 0 && rated.every((item) => {
                const note = item.querySelector(".sr-only.compare-result-a11y");
                return note?.textContent.includes(item.dataset.compareNote) &&
                  note.textContent.includes(item.querySelector(".spec-value").textContent.trim()) &&
                  item.querySelector('.spec-compare-badge[aria-hidden="true"]') !== null;
              }),
              fits: [...copy, ...specs].every((item) => {
                if (item.scrollWidth > item.clientWidth + 1) return false;
                // Range includes the deliberately clipped screen-reader description
                // even though it is not painted. Check it separately above.
                const text = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
                while (text.nextNode()) {
                  const node = text.currentNode;
                  if (!node.data.trim() || node.parentElement.closest(".sr-only.compare-result-a11y"))
                    continue;
                  range.selectNodeContents(node);
                  for (const rect of range.getClientRects()) {
                    if (rect.width && (rect.left < bounds.left - 1 || rect.right > bounds.right + 1))
                      return false;
                  }
                }
                return true;
              }),
            };
          }),
        );
        assert.deepEqual(
          sizes,
          [a, b].map((form) => ({ form, hasCopy: true, announced: true, fits: true })),
          `Realm 320px ${scale}%: ${a} and ${b}`,
        );
      }
    }
  } finally {
    await setFont(...initial);
  }
}

const browser = await chromium.launch({ channel: process.env.PW_BROWSER_CHANNEL || "chrome" });
try {
  for (const width of [320, 390, 393, 1280]) {
    for (const archive of ["saga", "realm"]) {
      const page = await browser.newPage({
        viewport: { width, height: width === 320 ? 568 : 844 },
        reducedMotion: width === 320 ? "no-preference" : "reduce",
      });
      if (width === 320) {
        const session = await page.context().newCDPSession(page);
        await session.send("Network.enable");
        await session.send("Network.setCacheDisabled", { cacheDisabled: true });
      }
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      let archiveDocument = page;
      if (iframeMode) {
        await page.goto(`${base}/form-archive`);
        await page.locator('#archive-switcher[aria-busy="false"]').waitFor();
        if (archive === "realm") {
          await page.locator('button[data-archive="realm"]').click();
          await page.locator('#archive-switcher[aria-busy="false"]').waitFor();
        }
        const handle = await page.locator(`iframe[data-archive-kind="${archive}"]`).elementHandle();
        archiveDocument = await handle.contentFrame();
        assert.ok(archiveDocument);
      } else {
        await page.goto(`${base}/${archive}-form-archive-embedded.html`);
      }
      const compare = archiveDocument.locator('[id$="saga-form-compare-ios"]').last();
      if (width === 320) {
        const nav = archiveDocument.locator(".archive-nav:visible").last();
        const linkLayout = await nav.evaluate((element) => {
          const linksFit = () => {
            const bounds = element.getBoundingClientRect();
            const links = [...element.querySelectorAll("a")].filter((link) =>
              link.getClientRects().length > 0,
            );
            return (
              links.length === 4 &&
              getComputedStyle(element).maskImage === "none" &&
              links.every((link) => {
                const box = link.getBoundingClientRect();
                return (
                  box.left >= bounds.left && box.right <= bounds.right &&
                  box.width >= 44 && box.height >= 44
                );
              })
            );
          };
          const initial = linksFit();
          // A fast load can reach this check before the original hero entrance
          // is finished. Probe its fractional translation deterministically,
          // not by waiting out the animation or rounding a touch target.
          const header = element.closest(".hero-topline");
          const animation = header.animate([
            { opacity: 0, transform: "translate3d(0,-12px,0)" },
            { opacity: 1, transform: "translate3d(0,0,0)" },
          ], { duration: 620, easing: "cubic-bezier(.16,.82,.22,1)", fill: "backwards" });
          animation.pause();
          try {
            return {
              initial,
              animated: [1, 5, 6, 310].map((time) => {
                animation.currentTime = time;
                return { time, fits: linksFit() };
              }),
            };
          } finally {
            animation.cancel();
          }
        });
        assert.ok(linkLayout.initial, `${archive} ${width}px: all section links are visible without panning`);
        assert.deepEqual(linkLayout.animated.filter(({ fits }) => !fits), [],
          `${archive} ${width}px: all section links retain 44px targets without panning during the entrance`);
        await nav.getByRole("link", { name: "2形態比較", exact: true }).press("Enter");
        await archiveDocument.waitForFunction(
          (id) => decodeURIComponent(location.hash) === `#${id}`,
          await compare.getAttribute("id"),
        );
        const headingTop = await compare.locator(".compare-header").evaluate(
          async (heading) => {
            await new Promise((resolve) => setTimeout(resolve, 1200));
            return heading.getBoundingClientRect().top;
          },
        );
        assert.ok(
          headingTop >= 0 && headingTop <= 100,
          `${archive} ${width}px: comparison heading landed ${headingTop}px from the frame top`,
        );
        console.log(
          `PASS ${archive} ${width}px: comparison heading settled at ${headingTop.toFixed(1)}px`,
        );
        await page.emulateMedia({ reducedMotion: "reduce" });
        await assertAbilityTable(archiveDocument, archive, nav);
      }
      const selects = compare.locator(".compare-native-select");
      const ranges = compare.locator(".compare-range");
      // selectOption need not scroll. Below the fold, content-visibility:auto can
      // skip the analyzer's layout observers even when a forced rect read succeeds.
      const firstSelect = selects.first();
      await firstSelect.scrollIntoViewIfNeeded();
      await archiveDocument.waitForFunction(
        (control) => {
          const box = control.getBoundingClientRect();
          return (
            control.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true }) &&
            box.width > 0 && box.height > 0 &&
            box.top < innerHeight && box.bottom > 0 &&
            box.left < innerWidth && box.right > 0
          );
        },
        await firstSelect.elementHandle(),
      );
      const values = await selects
        .first()
        .locator("option")
        .evaluateAll((nodes) => nodes.map((node) => node.value));
      const first = values[0];
      const last = values.at(-1);
      const beforeLast = values.at(-2);
      if (archive === "realm" && width === 390) {
        await assertRealmProfileChannels(compare);
      }
      const assertPair = async (a, b) => {
        await archiveDocument.waitForFunction(
          ({ selector, values }) => {
            const root = document.querySelector(selector);
            return [...root.querySelectorAll(".compare-side")].every(
              (side, index) =>
                side.querySelector(".compare-native-select")?.value === values[index] &&
                side.querySelector(".compare-radio:checked")?.value === values[index],
            );
          },
          {
            selector:
              archive === "saga" ? "#saga-form-compare-ios" : "#realm--saga-form-compare-ios",
            values: [a, b],
          },
        );
        await archiveDocument.evaluate(
          () =>
            new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
        );
        assert.equal(await selects.nth(0).inputValue(), a);
        assert.equal(await selects.nth(1).inputValue(), b);
        assert.equal(await ranges.nth(0).inputValue(), String(values.indexOf(a) + 1));
        assert.equal(await ranges.nth(1).inputValue(), String(values.indexOf(b) + 1));
        if (archive === "saga") {
          const outputs = compare.locator(".compare-range-head output");
          const total = String(values.length).padStart(2, "0");
          for (const [side, form] of [a, b].entries()) {
            const number = String(values.indexOf(form) + 1).padStart(2, "0");
            const position = `${number} / ${total}`;
            const name = await selects.nth(side).locator("option:checked").textContent();
            assert.equal(await outputs.nth(side).textContent(), position, `${form}: visible position`);
            assert.equal(
              await ranges.nth(side).getAttribute("aria-valuetext"),
              `${position} · ${name.trim()}`,
              `${form}: the slider exposes its visible position and form name`,
            );
          }
        }
        const measureAlignment = () =>
          compare.evaluate((node) => {
            const sides = [...node.querySelectorAll(".compare-side")];
            const cards = sides.map((side) =>
              [...side.querySelectorAll(".compare-form-card")].find(
                (card) => getComputedStyle(card).display !== "none",
              ),
            );
            const rows = cards.map((card) =>
              [...card.querySelectorAll("[data-compare-row]")].sort(
                (a, b) => Number(a.dataset.compareRow) - Number(b.dataset.compareRow),
              ),
            );
            return {
              visiblePair: cards.map((card) =>
                card.checkVisibility({ contentVisibilityAuto: true }) ? card.dataset.formId : null,
              ),
              counts: rows.map((entries) => entries.length),
              maxDelta: Math.max(
                0,
                ...rows[0].map((row, index) =>
                  Math.abs(
                    row.getBoundingClientRect().top - rows[1][index].getBoundingClientRect().top,
                  ),
                ),
              ),
            };
          });
        // The phrase-fit pass wraps units a few frames after a pair is chosen and the analyzer
        // measures its rows again when it does (12-01), so the rows are given up to 1.5s to agree.
        let alignment = await measureAlignment();
        for (let waited = 0; alignment.maxDelta > 1 && waited < 1500; waited += 100) {
          await archiveDocument.waitForTimeout(100);
          alignment = await measureAlignment();
        }
        const context = `${archive} ${width}px: ${a} vs ${b}`;
        assert.deepEqual(alignment.visiblePair, [a, b], context);
        assert.ok(alignment.counts[0] > 0, `${context}: no comparison rows`);
        assert.equal(alignment.counts[0], alignment.counts[1], context);
        assert.ok(alignment.maxDelta <= 1, `${context}: comparison row delta is ${alignment.maxDelta}px`);
      };
      await selects.nth(0).selectOption(last);
      await selects.nth(1).selectOption(first);
      await assertPair(last, first);
      const specRows = compare.locator(".compare-diff-row");
      await specRows.first().waitFor({ state: "attached" });
      const specAlignment = await specRows.first().evaluate((row) => {
        const [a, b] = [...row.querySelectorAll(".compare-diff-side-cell")].map((cell) =>
          cell.getBoundingClientRect(),
        );
        const delta = row.querySelector(".compare-diff-delta").getBoundingClientRect();
        return a.right < b.left && Math.abs(a.width - b.width) <= 1 && delta.top >= a.bottom;
      });
      assert.ok(specAlignment, `${archive} ${width}px: A/B share a row with the delta below`);
      const names = await selects.evaluateAll((nodes) =>
        nodes.map((select) => select.selectedOptions[0].textContent.trim()),
      );
      const headers = await compare.locator("[data-compare-form]").allTextContents();
      assert.deepEqual(headers, [`A・${names[0]}`, `B・${names[1]}`]);
      await compare.locator('[id$="saga-compare-swap-button"]').click();
      await assertPair(first, last);
      await ranges.nth(0).focus();
      await ranges.nth(0).press("End");
      await assertPair(last, last);
      assert.equal(await compare.locator('[id$="saga-compare-same-note"]').isVisible(), true);
      await assertSameFormAnnouncement(compare);
      await ranges.nth(0).press("ArrowLeft");
      await assertPair(beforeLast, last);
      assert.equal(await compare.locator('[id$="saga-compare-same-note"]').isVisible(), false);
      assert.equal(
        await compare.evaluate((node) => node.classList.contains("is-range-scrubbing")),
        false,
      );
      if (width === 320 && archive === "realm") {
        await assertScaledRealmCards(compare, selects, assertPair);
      }
      if (width === 393) {
        // With 相手優位 beside it, マルチ比 had only 37px and wrapped to six lines.
        await selects.nth(0).selectOption(first);
        await selects.nth(1).selectOption(values[1]);
        await archiveDocument.evaluate(async () => {
          await document.fonts.ready;
        });
        await assertPair(first, values[1]);
        await assertMobileMetrics(compare, archive);
        if (archive === "saga") {
          await selects.nth(0).selectOption("extreme");
          await selects.nth(1).selectOption("meta-unitas");
          const sprint = specRows.filter({
            has: archiveDocument.getByRole("rowheader", { name: "100m", exact: true }),
          });
          const delta = sprint.locator(".compare-diff-delta");
          const assertSprint = async (leader) => {
            assert.equal(await sprint.locator(".compare-diff-bar:visible").count(), 2);
            assert.equal(
              await delta.locator('[aria-hidden="true"]:visible').innerText(),
              `${leader} ×3.33`,
            );
            assert.ok((await delta.ariaSnapshot()).includes(`フォーム${leader}が優位、3.33倍`));
          };
          await assertPair("extreme", "meta-unitas");
          await assertSprint("B");
          await compare.locator('[id$="saga-compare-swap-button"]').click();
          await assertPair("meta-unitas", "extreme");
          await assertSprint("A");
        }
      }
      assert.deepEqual(errors, []);
      console.log(
        `PASS ${archive} ${width}px${iframeMode ? " iframe" : ""}: native select, swap, keyboard range, same-form note, aligned rows`,
      );
      await page.close();
    }
  }
} finally {
  await browser.close();
}
