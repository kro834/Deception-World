import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";

const base = process.env.BASE_URL || "http://127.0.0.1:8082";
const iframeMode = process.env.IFRAME === "true";
const engine = process.env.PW_ENGINE || "chromium";
assert.ok(["chromium", "webkit"].includes(engine), "PW_ENGINE must be chromium or webkit");
const browser = await (engine === "webkit"
  ? webkit.launch()
  : chromium.launch({ channel: "chrome" }));

async function openSelectorFromDock(page, root) {
  const dock = root.locator(".dock-current");
  if (iframeMode) {
    // The fixed dock enters separately from its containing document.
    // A 48px button can still be translated below the clip at this point.
    await dock.evaluate(async (button) => {
      let last;
      for (let i = 0; i < 60; i++) {
        await new Promise(requestAnimationFrame);
        const rect = button.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
        if (rect.top >= 0 && rect.bottom <= innerHeight && button.contains(hit) &&
            last?.x === rect.x && last?.y === rect.y) return;
        last = rect;
      }
      throw new Error("the current-form button did not settle inside the frame");
    });
    // A programmatic jump in the child can also move the parent. If that
    // happens between pointerdown and pointerup the press straddles two
    // documents. Require a stationary, exposed dock before the single click.
    await page.locator("#form-archive-frame").evaluate(async (frame) => {
      let previous = frame.getBoundingClientRect().top;
      let steady = 0;
      for (let i = 0; i < 60; i++) {
        await new Promise(requestAnimationFrame);
        const top = frame.getBoundingClientRect().top;
        steady = top === previous ? steady + 1 : 0;
        if (steady === 3) return;
        previous = top;
      }
      throw new Error("archive frame did not stop moving");
    });
    const box = await dock.boundingBox();
    assert.ok(box && box.width >= 44 && box.height >= 44);
    const hit = await page.evaluate(({ x, y, width, height }) => {
      const target = document.elementFromPoint(x + width / 2, y + height / 2);
      return target?.id || target?.tagName || "outside";
    }, box);
    assert.equal(hit, "form-archive-frame", `exposed dock at ${JSON.stringify(box)}`);
    assert.ok(await dock.evaluate((button) => {
      const rect = button.getBoundingClientRect();
      return button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
    }), "the centre of the dock must hit the current form");
  }
  await dock.click();
  await root.locator(".selector-sheet-close").waitFor({ state: "visible" });
}

async function assertSelectionMarker(root) {
  const styles = await root.locator(".form-chip.is-selected .chip-mark").evaluate((marker) => {
    const style = getComputedStyle(marker);
    const check = getComputedStyle(marker, "::after");
    return {
      display: style.display,
      width: style.width,
      height: style.height,
      background: style.backgroundColor,
      shadow: style.boxShadow,
      checkBottomBorder: check.borderBottomWidth,
      checkLeftBorder: check.borderLeftWidth,
      checkRotate: check.getPropertyValue("rotate"),
      selectedBackground: getComputedStyle(marker.closest(".form-chip")).backgroundColor,
    };
  });
  assert.deepEqual(
    styles,
    {
      display: "grid",
      width: "16px",
      height: "16px",
      background: "rgb(122, 232, 255)",
      shadow: "none",
      checkBottomBorder: "2px",
      checkLeftBorder: "2px",
      checkRotate: "-45deg",
      selectedBackground: "rgb(20, 46, 59)",
    },
    "the selected form keeps its filled check marker and selection background",
  );
}

try {
  for (const width of [390, 1280]) {
    for (const archive of ["saga", "realm"]) {
      const page = await browser.newPage({
        viewport: { width, height: 844 },
        reducedMotion: "reduce",
      });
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
        assert.ok(archiveDocument, "the current archive iframe exists");
      } else {
        await page.goto(`${base}/${archive}-form-archive-embedded.html`);
      }
      const root = archiveDocument.locator('[id$="saga-forms-performance-v5"]').last();
      const search = root.locator('input[type="search"]');
      const initial = archive === "saga" ? "multi" : "stella";
      const chosen = archive === "saga" ? "flam" : "burst";
      const query = archive === "saga" ? "フラム" : "バースト";
      await assertSelectionMarker(root);
      await root.locator(".hero-action").first().focus();
      if (width === 390) {
        const opener = root.locator(".hero-action").first();
        await opener.focus();
        await page.keyboard.press("/");
        await search.focus();
        await search.press("Escape");
        assert.equal(
          await opener.evaluate((node) => node === document.activeElement),
          true,
          "closing keyboard search restores its original trigger",
        );
      }
      await page.keyboard.press("/");
      await search.focus();
      await search.fill(archive === "saga" ? "Ｓ－０３" : "ﾊﾞｰｽﾄ");
      assert.equal(
        await root.locator(".form-chip:not([hidden])").count(),
        1,
        "full-width codes and half-width kana find their equivalent form names",
      );
      await search.fill(archive === "saga" ? "ﾚｸｿﾅﾝｽ　ｳﾙﾄﾗ" : "ロイヤル　アビス");
      assert.equal(
        await root.locator(".form-chip:not([hidden])").count(),
        1,
        "separate search words match together after width normalization",
      );
      await search.fill("　 ");
      assert.equal(
        await root.locator(".form-chip:not([hidden])").count(),
        archive === "saga" ? 22 : 9,
        "blank and full-width spaces restore every candidate",
      );
      await search.fill(query);
      assert.equal(await root.locator(".form-chip:not([hidden])").count(), 1);
      assert.equal(
        await search.evaluate((node) => {
          const style = getComputedStyle(node);
          return (
            style.getPropertyValue("user-select") || style.getPropertyValue("-webkit-user-select")
          );
        }),
        "text",
        "archive search allows native text selection for editing",
      );
      assert.equal(
        await root
          .locator(".detail-head h3")
          .first()
          .evaluate((node) => {
            const style = getComputedStyle(node);
            return (
              style.getPropertyValue("user-select") || style.getPropertyValue("-webkit-user-select")
            );
          }),
        "none",
        "displayed archive content keeps selection protection",
      );
      assert.deepEqual(
        await search.evaluate((node) => {
          const paste = new ClipboardEvent("paste", { bubbles: true, cancelable: true });
          const shortcut = new KeyboardEvent("keydown", {
            key: "v",
            ctrlKey: true,
            bubbles: true,
            cancelable: true,
          });
          node.dispatchEvent(paste);
          node.dispatchEvent(shortcut);
          const copy = new ClipboardEvent("copy", { bubbles: true, cancelable: true });
          document.body.dispatchEvent(copy);
          return {
            paste: paste.defaultPrevented,
            shortcut: shortcut.defaultPrevented,
            copy: copy.defaultPrevented,
          };
        }),
        { paste: false, shortcut: false, copy: true },
        "search allows clipboard editing while archive content stays protected",
      );

      if (width === 390) {
        await root.locator(".selector-sheet-close").click();
        await root
          .locator(".detail-toolbar")
          .evaluate((node) => node.scrollIntoView({ block: "start" }));
        await openSelectorFromDock(page, root);
        await page.waitForTimeout(100);
        assert.equal(
          await root
            .locator(".form-chip:not([hidden])")
            .evaluate((node) => node === document.activeElement),
          true,
          "reopening a filtered selector focuses an available result",
        );
        await search.focus();
      }

      // Candidate confirmation must not also activate a form or close its
      // selector. keyCode 229 covers Safari's composition-confirmation key.
      for (const event of [
        { key: "Enter", isComposing: true },
        { key: "Enter", keyCode: 229 },
        { key: "Escape", isComposing: true },
      ]) {
        await search.dispatchEvent("keydown", event);
        assert.equal(await root.getAttribute("data-active-form"), initial);
        assert.equal(await search.inputValue(), query);
        assert.equal(
          await root.evaluate((node) => node.classList.contains("is-selector-sheet-open")),
          width === 390,
          "composition does not dismiss the selector",
        );
      }
      await search.press("Enter");
      await archiveDocument.waitForFunction(
        ({ selector, form }) => document.querySelector(selector)?.dataset.activeForm === form,
        {
          selector:
            archive === "saga" ? "#saga-forms-performance-v5" : "#realm--saga-forms-performance-v5",
          form: chosen,
        },
      );
      assert.equal(await root.getAttribute("data-active-form"), chosen);
      assert.ok(
        (await archiveDocument.title()).includes(
          archive === "saga" ? "仮面ライダーサーガ" : "仮面ライダーレルム",
        ),
        "the selected form title keeps the archive's rider identity",
      );
      assert.equal(
        await root.evaluate((node) => node.classList.contains("is-selector-sheet-open")),
        false,
      );

      // Search can focus a candidate without selecting it. Arrow navigation
      // must continue from that focused candidate, even when the active form
      // is outside the filtered results.
      await root.locator(".hero-action").first().focus();
      await page.keyboard.press("/");
      await search.focus();
      await search.fill(archive === "saga" ? "マルチ" : "ロイヤル");
      const candidates = root.locator(".form-chip:not([hidden])");
      assert.ok((await candidates.count()) >= 2);
      await search.press("ArrowDown");
      assert.equal(
        await candidates.first().evaluate((node) => node === document.activeElement),
        true,
      );
      assert.equal(await root.getAttribute("data-active-form"), chosen);
      await candidates.first().press("ArrowRight");
      assert.equal(
        await candidates.nth(1).evaluate((node) => node === document.activeElement),
        true,
        "the next result follows the focused candidate instead of the active form",
      );
      const nextForm = archive === "saga" ? "last-multi" : "royal-wrath";
      assert.equal(await root.getAttribute("data-active-form"), nextForm);
      await search.press("ArrowDown");
      assert.equal(await candidates.first().evaluate((node) => node === document.activeElement), true);
      await page.keyboard.press("ArrowRight");
      assert.equal(
        await candidates.nth(1).evaluate((node) => node === document.activeElement),
        true,
        "arrowing to the already displayed form still moves keyboard focus",
      );
      assert.equal(await root.getAttribute("data-active-form"), nextForm);
      await candidates.nth(1).press("ArrowLeft");
      assert.equal(
        await candidates.first().evaluate((node) => node === document.activeElement),
        true,
        "the previous result follows the focused candidate",
      );
      if (width === 390) {
        await root.locator(".selector-sheet-close").click();
      } else {
        // Toolbar navigation still follows the active form when search focus
        // points at another candidate.
        await root.locator('.detail-toolbar [data-step="next"]').click();
        assert.equal(await root.getAttribute("data-active-form"), nextForm);
        await search.press("ArrowDown");
        await root.locator('.detail-toolbar [data-step="next"]').click();
        const toolbarForm = archive === "saga" ? "multi" : "royal-abyss";
        assert.equal(await root.getAttribute("data-active-form"), toolbarForm);
      }
      if (width === 390) {
        await root
          .locator(".detail-toolbar")
          .evaluate((node) => node.scrollIntoView({ block: "start" }));
        await openSelectorFromDock(page, root);
        await search.fill("does-not-exist-archival-form");
        await root.locator(".selector-sheet-close").click();
        await openSelectorFromDock(page, root);
        await page.waitForTimeout(100);
        assert.equal(
          await search.evaluate((node) => node === document.activeElement),
          true,
          "a selector with no matching forms reopens at the search input",
        );
        await search.press("Escape");
        assert.equal(await search.inputValue(), "");
      }
      await root.locator(".hero-action").first().focus();
      await page.keyboard.press("/");
      await search.focus();
      const beforeReset = await root.getAttribute("data-active-form");
      await search.fill("does-not-exist-archival-form");
      assert.equal(await candidates.count(), 0);
      if (iframeMode) {
        // WebKit may scroll the containing document on focus. The footer
        // must stay below the frame even before the reset is activated.
        const clearance = await page.locator(".site-discussion").evaluate((footer) => {
          const frame = document.getElementById("form-archive-frame");
          return footer.getBoundingClientRect().top - frame.getBoundingClientRect().bottom;
        });
        assert.ok(clearance >= -0.5, `discussion intersects the archive by ${-clearance}px`);
      }
      const reset = root.locator(".selector-empty-reset");
      const ink = await reset.evaluate((button) => {
        const paint = getComputedStyle(button);
        return {
          color: paint.webkitTextFillColor || paint.color,
          background: paint.backgroundImage,
          height: button.getBoundingClientRect().height,
        };
      });
      assert.equal(ink.color, "rgb(4, 18, 28)", "the luminous reset button keeps its dark label");
      assert.match(ink.background, /linear-gradient/);
      assert.ok(ink.height >= 44);
      await reset.click();
      assert.equal(await search.inputValue(), "");
      assert.equal(await candidates.count(), archive === "saga" ? 22 : 9);
      assert.equal(await root.getAttribute("data-active-form"), beforeReset);
      assert.equal(
        await search.evaluate((node) => node === document.activeElement),
        true,
        "resetting an empty search returns focus to the input",
      );
      assert.equal(
        await root.evaluate((node) => node.classList.contains("is-selector-sheet-open")),
        width === 390,
        "resetting a search keeps the selector open",
      );
      await assertSelectionMarker(root);
      assert.deepEqual(errors, []);
      console.log(
        `PASS ${archive} ${width}px${iframeMode ? " iframe" : ""}: IME candidate confirmation, Escape, regular Enter, filtered selector focus, arrow navigation and selected markers`,
      );
      await page.close();
    }
  }
} finally {
  await browser.close();
}
