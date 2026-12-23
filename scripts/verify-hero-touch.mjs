import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";

// Chrome supplies native touch swipes through CDP. WebKit checks the same
// geometry and scroll surfaces with wheel input; it is not an iOS device test.
const engine = process.env.PW_ENGINE || "chromium";
const origin = process.env.BASE_URL || "http://localhost:8080";
const browser = await (engine === "webkit" ? webkit : chromium).launch(
  engine === "webkit" ? {} : { channel: "chrome" },
);
const surfaces = [
  ".world-artwork-hero h1", ".world-stage-lead", ".world-stage-actions .primary-action", ".world-stage-actions .text-action",
  // Owner (2026-10-23): 不要なセカンダリラベルを削除（レイアウトで説明） — the metadata strip and
  // the KEY VISUAL caption are gone from the title stage.
  ".world-poster-media", ".poster-shuffle",
  // 2026-12-23: the copy is grouped without a box of its own; its title and
  // actions are listed above, and the work's name stands for the group here.
  ".poster-lock", ".world-stage-identity", ".topbar .brand",
  ".side-panel-trigger", ".zeus-button",
];

async function swipe(page, cdp, x, y) {
  const before = await page.evaluate(() => scrollY);
  // At the fixed brand's y=31.5, an upward swipe has only 23.5px before
  // leaving the viewport. Chrome consumes ~12px as touch slop: comparing
  // that gesture to >12px of scroll tests rounding, not scroll ownership.
  // Start at the same actual control, but travel into the viewport instead.
  const downward = y < 96 && before > 48;
  const distance = downward ? Math.min(160, before) : Math.min(160, y - 8);
  const direction = downward ? 1 : -1;
  if (cdp) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let i = 1; i <= 10; i++) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove", touchPoints: [{ x, y: y + direction * distance * i / 10 }],
      });
      await page.waitForTimeout(16);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else {
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, downward ? -180 : 180);
  }
  await page.waitForTimeout(200);
  const after = await page.evaluate(() => scrollY);
  const moved = downward ? before - after : after - before;
  assert.ok(moved > 12, `scroll blocked at ${x}, ${y}; before=${before}, after=${after}, distance=${distance}`);
}

async function geometry(rail) {
  return rail.evaluate(e => {
    const box = node => {
      const { x, y, width, height } = node.getBoundingClientRect();
      return { x, y, width, height };
    };
    const lens = e.querySelector(".rail-indicator");
    return {
      shell: box(e), lens: box(lens), visual: box(lens.querySelector('.rail-indicator-fill')),
      tabs: [...e.querySelectorAll("button[role=tab]")].map(box),
      held: e.dataset.liquidHeld,
      duration: getComputedStyle(lens).transitionDuration,
    };
  });
}

function inside(lens, shell) {
  return lens.x >= shell.x - 1 && lens.y >= shell.y - 1 &&
    lens.x + lens.width <= shell.x + shell.width + 1 &&
    lens.y + lens.height <= shell.y + shell.height + 1;
}

try {
  for (const [width, height] of [[390, 844], [1024, 768], [1280, 960]]) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: engine === "chromium", ...(process.env.PW_IOS18 ? { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7_7 like Mac OS X) AppleWebKit/605.1.15 Version/18.7 Mobile/15E148 Safari/604.1" } : {}) });
    await page.goto(new URL("/world", origin).href);
    await page.locator('.rider-tabs[data-liquid-initialized="true"]').waitFor({ state: "attached" });
    if (process.env.PW_IOS18) {
      assert.equal(await page.evaluate(() => document.documentElement.dataset.ios18Renderer), "true");
      assert.equal(await page.locator('.topbar').evaluate(el => getComputedStyle(el).backdropFilter), "none");
      assert.equal(await page.evaluate(() => document.documentElement.dataset.worldEffects), "economy");
    }
    // Programmatic test positioning is not user input. Wait for the router's
    // initial restoration before scrollIntoView; native input cancellation is
    // covered separately by verify-anime-ui's destination-reveal test.
    await page.waitForFunction(() => !document.documentElement.hasAttribute('data-route-scroll-settling'));
    const cdp = engine === "chromium" ? await page.context().newCDPSession(page) : null;
    let checkedSurfaces = 0;
    for (const selector of surfaces) {
      const target = page.locator(selector).first();
      await target.evaluate(e => e.scrollIntoView({ block: "center", behavior: "instant" }));
      await page.waitForTimeout(160);
      // Phone reading scrolls deliberately hide Zeus until scrolling settles.
      // Test its real hit target once it returns, not the hidden placeholder.
      if (selector === ".zeus-button") {
        await page.waitForFunction(() => {
          const button = document.querySelector(".zeus-button");
          return button && getComputedStyle(button).visibility === "visible" &&
            getComputedStyle(button).pointerEvents !== "none";
        });
      }
      if (await target.evaluate(e => e.getBoundingClientRect().bottom < 96)) {
        await page.evaluate(() => window.scrollTo({ top: Math.max(240, scrollY), behavior: "instant" }));
        await page.waitForTimeout(160);
      }
      const point = await target.evaluate(e => {
        const r = e.getBoundingClientRect();
        const y = Math.min(innerHeight - 20, Math.max(20, r.y + r.height / 2));
        for (const fraction of [0.5, 0.25, 0.75]) {
          const x = Math.max(2, Math.min(innerWidth - 2, r.x + r.width * fraction));
          const hit = document.elementFromPoint(x, y);
          if (e.contains(hit) || (getComputedStyle(e).pointerEvents === "none" && hit?.contains(e))) return { x, y };
        }
        return null;
      });
      assert.ok(point, `${width} ${selector}: target is covered ${await target.evaluate(e => {const r=e.getBoundingClientRect();return JSON.stringify({rect:r.toJSON(),hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.outerHTML.slice(0,220),pointerEvents:getComputedStyle(e).pointerEvents});})}`);
      try { await swipe(page, cdp, point.x, point.y); }
      catch (error) { throw new Error(`${width} ${selector}: ${error.message}`); }
      checkedSurfaces++;
      assert.notEqual(await page.locator('.side-panel').getAttribute('data-open'), 'true');
    }
    // Empty left/right gutters are scroll surfaces too, not just named nodes.
    for (const x of [3, width - 3]) {
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await page.waitForTimeout(150);
      await swipe(page, cdp, x, height * 0.7);
    }
    const rail = page.locator(".rider-tabs");
    await rail.scrollIntoViewIfNeeded();
    await page.waitForTimeout(180);
    if (cdp) {
      // Centre the tab: scrollIntoViewIfNeeded can leave it under the topbar.
      const centreFirst = async () => {
        await rail.locator('button').first().evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
        await page.waitForTimeout(180);
        const box = await rail.locator('button').first().boundingBox();
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      };
      const { x, y } = await centreFirst();
      // Long-press-to-select: a swipe that starts on the rider grid scrolls
      // the page, and only a held touch (350 ms) keeps it still.
      await cdp.send('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[{x,y}]});
      assert.equal(await page.evaluate(() => document.documentElement.hasAttribute('data-rail-lock')), false, 'contact alone locked the page');
      await cdp.send('Input.dispatchTouchEvent', {type:'touchEnd',touchPoints:[]});
      await page.waitForTimeout(120);
      await swipe(page, cdp, x, y);
      const { x: hx, y: hy } = await centreFirst();
      await cdp.send('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[{x:hx,y:hy}]});
      await page.waitForTimeout(450);
      assert.equal(await page.evaluate(() => document.documentElement.hasAttribute('data-rail-lock')), true, 'the hold did not engage');
      // Scroll anchoring may still settle a pixel after the centring scroll.
      const before = await page.evaluate(() => scrollY);
      await cdp.send('Input.dispatchTouchEvent', {type:'touchMove',touchPoints:[{x:hx,y:hy+35}]});
      await page.waitForTimeout(60);
      assert.ok(Math.abs(await page.evaluate(() => scrollY) - before) < 2, 'held slider touch scrolled the page');
      await cdp.send('Input.dispatchTouchEvent', {type:'touchEnd',touchPoints:[]});
      assert.equal(await page.evaluate(() => document.documentElement.hasAttribute('data-rail-lock')), false);
      await page.waitForTimeout(120);
    }
    const baseline = await geometry(rail);
    // The first portrait is below the fold and deliberately starts lazy.
    // Change away first so that all eight taps test a real selection.
    const lastRider = rail.locator("button").last();
    await lastRider.tap();
    await page.waitForFunction(id =>
      document.querySelector("#rider-active-panel").getAttribute("aria-labelledby") === id,
      await lastRider.getAttribute("id"),
    );
    let heldGrowth;
    for (let i = 0; i < 8; i++) {
      const tab = rail.locator("button").nth(i);
      await tab.tap();
      const tabId = await tab.getAttribute("id");
      await page.waitForFunction(id => document.querySelector('#rider-active-panel').getAttribute('aria-labelledby') === id, tabId);
      // Read at selection, while the previous print is still mounted.
      assert.equal(await page.locator(".rider-visual img.is-on").getAttribute("loading"), "eager");
      await page.waitForTimeout(140);
      const state = await geometry(rail);
      assert.ok(Math.abs(state.shell.height - baseline.shell.height) < 1, `shell resized for rider ${i}`);
      assert.ok(Math.abs(state.shell.width - baseline.shell.width) < 1, `shell width changed for rider ${i}`);
      assert.ok(Math.abs(state.lens.height - 74) < 1, `indicator resized for rider ${i}: ${JSON.stringify(state)}`);
      assert.ok(state.tabs.every(t => Math.abs(t.height - 74) < 1));
      assert.ok(parseFloat(state.duration) <= 0.08, `slow lens ${state.duration}`);
      const portrait = await page.locator('.rider-visual img.is-on').evaluate(e => ({
        animation: parseFloat(getComputedStyle(e).animationDuration),
        opacity: Number(getComputedStyle(e).opacity),
      }));
      assert.ok(portrait.animation <= 0.1, `slow portrait: ${JSON.stringify(portrait)}`);
      assert.equal(portrait.opacity, 1);
      // Check hold size/bounds on every item, including OVER ZEZTZ and edges.
      await tab.scrollIntoViewIfNeeded();
      const rect = await tab.boundingBox();
      await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
      await page.mouse.down();
      assert.equal(await page.evaluate(() => document.documentElement.hasAttribute('data-rail-lock')), true);
      await page.waitForTimeout(280);
      const held = await geometry(rail);
      assert.equal(held.held, "true");
      assert.ok(parseFloat(held.duration) <= 0.08, `held state restored old slow transition ${held.duration}`);
      assert.ok(held.visual.height >= 88, `hold too small ${JSON.stringify(held)}`);
      assert.ok(held.visual.width >= state.lens.width + 17, `hold width too small`);
      assert.ok(inside(held.visual, held.shell), `held lens crosses shell ${JSON.stringify(held)}`);
      assert.ok(Math.abs(held.lens.height - 74) < 1, 'holding must not resize the positioning layer');
      assert.equal(await page.evaluate(() => document.documentElement.hasAttribute('data-rail-lock')), true);
      const heldScroll = await page.evaluate(() => scrollY);
      await page.mouse.wheel(0, 160);
      await page.waitForTimeout(50);
      assert.equal(await page.evaluate(() => scrollY), heldScroll, 'page moved while slider was held');
      heldGrowth = { width: Math.round(held.visual.width - state.lens.width), height: Math.round(held.visual.height - 74) };
      await page.mouse.up();
      assert.equal(await page.evaluate(() => document.documentElement.hasAttribute('data-rail-lock')), false);
      await page.waitForTimeout(150);
    }
    // Exercise the originally reported path: drag into OVER ZEZTZ, not only tap.
    const tabs = rail.locator('button');
    await tabs.nth(6).evaluate(e => e.scrollIntoView({block:'center',behavior:'instant'}));
    const positions = (await geometry(rail)).tabs;
    const fromIndex = positions.slice(0,6).findLastIndex(t => Math.abs(t.x-positions[6].x)<1);
    assert.ok(fromIndex >= 0);
    await tabs.nth(fromIndex).tap();
    await page.waitForTimeout(150);
    const from = await tabs.nth(fromIndex).boundingBox();
    const to = await tabs.nth(6).boundingBox();
    const x = from.x + from.width/2, y = from.y + from.height/2;
    const tx = to.x + to.width/2, ty = to.y + to.height/2;
    if (cdp) await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
    else { await page.mouse.move(x,y); await page.mouse.down(); }
    await page.waitForTimeout(450); // past the touch hold (350 ms)
    for(let step=1;step<=12;step++) {
      const point={x:x+(tx-x)*step/12,y:y+(ty-y)*step/12};
      if(cdp) await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[point]});
      else await page.mouse.move(point.x,point.y);
      await page.waitForTimeout(20);
    }
    const dragged = await geometry(rail);
    assert.ok(Math.abs(dragged.visual.height-90)<1, 'OVER ZEZTZ changes held height');
    if(cdp) await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    else await page.mouse.up();
    await page.waitForTimeout(160);
    assert.equal(await tabs.nth(6).getAttribute('aria-selected'),'true','drag did not select OVER ZEZTZ');
    assert.ok(Math.abs((await geometry(rail)).lens.height-74)<1);
    assert.equal(await page.evaluate(()=>document.documentElement.hasAttribute('data-rail-lock')),false);
    await swipe(page, cdp, 3, height * 0.7);
    // A resized/rotated viewport must cancel a captured press even if its
    // pointerup is lost. Height-only Safari toolbar changes keep contact intact.
    await tabs.first().evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await page.waitForTimeout(120);
    const recoveryTarget = await tabs.first().boundingBox();
    await page.mouse.move(recoveryTarget.x + recoveryTarget.width / 2, recoveryTarget.y + recoveryTarget.height / 2);
    await page.mouse.down();
    assert.equal(await page.evaluate(()=>document.documentElement.hasAttribute('data-rail-lock')),true);
    await page.setViewportSize({width, height:height-24});
    await page.waitForTimeout(100);
    assert.equal(await page.evaluate(()=>document.documentElement.hasAttribute('data-rail-lock')),true,'toolbar resize cancelled contact');
    await page.setViewportSize({width:width+12, height});
    try {
      await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-rail-lock'),null,{timeout:3000});
    } catch (error) {
      console.log('RESIZE LOCK',await page.evaluate(()=>({width:innerWidth,height:innerHeight,html:document.documentElement.style.cssText,rails:[...document.querySelectorAll('.liquid-swipe-tabs')].map(e=>({class:e.className,held:e.dataset.liquidHeld,pressed:e.dataset.liquidPressed,bound:e.dataset.liquidBound}))})));
      throw error;
    }
    assert.equal(await rail.getAttribute('data-liquid-held'),'false');
    await page.mouse.up();
    await page.setViewportSize({width,height});
    await page.waitForTimeout(150);
    await swipe(page, cdp, 3, height * 0.7);
    console.log(JSON.stringify({ engine, viewport: `${width}x${height}`, scrollSurfaces: checkedSurfaces + 2, allEightRiders: "stable", heldGrowth, lensMs: 80, portraitMs: 100 }));
    if (process.env.SAVE_SCREENSHOTS) {
      await rail.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `/tmp/rider-final-${engine}-${width}.png` });
    }
    await page.close();
  }
} finally { await browser.close(); }
