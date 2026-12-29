// Preloaded (--import) for the verify-*.mjs checks; see checkArgs in harness/runtime.mjs.
// Playwright's WebKit can stop drawing a visible page for seconds while its
// scripts run on. page.waitForFunction looks once per frame unless told
// otherwise, so it can miss a page that is long ready. In WebKit, look by the
// clock about as often as a frame. A check's own polling and time limit stay,
// nothing is retried, and a wait that runs out says what the page was doing.
// A check that fails in any way also prints its last presses and addresses.
import { webkit } from "playwright";
import "./webkit-outside-script.mjs";
import { createLastSteps, reportPresses } from "./last-steps.mjs";

const FRAME_MS = 16;
const patched = new WeakSet();
const isWebKit = (frame) => frame.page().context().browser()?.browserType() === webkit;

function within(promise, ms) {
  let timer;
  return Promise.race([
    promise,
    new Promise((resolve) => {
      timer = setTimeout(resolve, ms, "no answer");
    }),
  ])
    .catch((error) => String(error.message).split("\n")[0])
    .finally(() => clearTimeout(timer));
}

async function describe(frame, expression, argument) {
  const drawn = await within(
    frame.evaluate(
      () =>
        new Promise((resolve) => {
          requestAnimationFrame(() => resolve(true));
          setTimeout(() => resolve(false), 500);
        }),
    ),
    2000,
  );
  const holds = await within(frame.evaluate(expression, argument).then(Boolean), 2000);
  console.error(
    `webkit wait ran out: ${JSON.stringify({ url: frame.url(), frameIn500ms: drawn, conditionNow: holds })}`,
  );
}

function patchFrames(page) {
  const prototype = Object.getPrototypeOf(page.mainFrame());
  if (patched.has(prototype)) return;
  patched.add(prototype);
  const wait = prototype.waitForFunction;
  prototype.waitForFunction = async function (expression, argument, options = {}) {
    if (!isWebKit(this)) return wait.call(this, expression, argument, options);
    try {
      return await wait.call(this, expression, argument, {
        ...options,
        polling: options.polling ?? FRAME_MS,
      });
    } catch (error) {
      if (error.name === "TimeoutError") await describe(this, expression, argument);
      throw error;
    }
  };
}

// Playwright does not export these classes; reach them through the first WebKit page.
function patchMethod(object, method, then) {
  const prototype = Object.getPrototypeOf(object);
  if (patched.has(prototype[method])) return;
  const make = prototype[method];
  prototype[method] = async function (...args) {
    const made = await make.apply(this, args);
    then(made);
    return made;
  };
  patched.add(prototype[method]);
}

const steps = createLastSteps();
const noted = new WeakSet();
const STEP_BINDING = "__checkLastStep";

process.on("exit", (code) => {
  const line = steps.line(code || process.exitCode);
  if (line) console.error(line);
});

/** Listens only; a page that cannot be watched is checked all the same. */
async function noteSteps(page) {
  if (noted.has(page)) return;
  noted.add(page);
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) steps.note(`url ${frame.url().replace(/^https?:\/\/[^/]+/, "")}`);
  });
  page.on("load", () => steps.note("load"));
  for (const move of ["goBack", "goForward"]) {
    const go = page[move];
    page[move] = async function (...args) {
      steps.note(`${move} asked`);
      try {
        return await go.apply(this, args);
      } finally {
        steps.note(`${move} returned`);
      }
    };
  }
  await page.exposeBinding(STEP_BINDING, (_source, step) => steps.note(step)).catch(() => {});
  await page.addInitScript(reportPresses, STEP_BINDING).catch(() => {});
}

function watchNewPages(object) {
  const make = object.newPage;
  object.newPage = async function (...args) {
    const page = await make.apply(this, args);
    await noteSteps(page);
    return page;
  };
}

const launch = webkit.launch;
webkit.launch = async function (...args) {
  const browser = await launch.apply(this, args);
  patchMethod(browser, "newContext", (context) => patchMethod(context, "newPage", patchFrames));
  patchMethod(browser, "newPage", patchFrames);
  watchNewPages(browser);
  const newContext = browser.newContext;
  browser.newContext = async function (...options) {
    const context = await newContext.apply(this, options);
    watchNewPages(context);
    return context;
  };
  return browser;
};
