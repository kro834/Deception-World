// Preloaded (--import) for the verify-*.mjs checks; see checkArgs in harness/runtime.mjs.
// Playwright's WebKit can stop drawing a visible page for seconds while its
// scripts run on. page.waitForFunction looks once per frame unless told
// otherwise, so it can miss a page that is long ready. In WebKit, look by the
// clock about as often as a frame. A check's own polling and time limit stay,
// nothing is retried, and a wait that runs out says what the page was doing.
import { webkit } from "playwright";
import "./webkit-outside-script.mjs";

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

const launch = webkit.launch;
webkit.launch = async function (...args) {
  const browser = await launch.apply(this, args);
  patchMethod(browser, "newContext", (context) => patchMethod(context, "newPage", patchFrames));
  patchMethod(browser, "newPage", patchFrames);
  return browser;
};
