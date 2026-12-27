// The host puts one script of another site into every page (its editor, on
// grok.com). When that server refuses cross-site use, WebKit alone reports a
// page error, without a URL; every check that counts page errors then fails,
// although the page is whole. The site's own scripts are same-origin and can
// never cause this error. Even so, it is kept from a check only after the
// failed request has named the outside script; otherwise the check hears of it
// as before, and the run fails even if the check no longer listens.
import { webkit } from "playwright";

const REFUSED = "Cross-origin script load denied by Cross-Origin Resource Sharing policy.";
const NAMED_WITHIN_MS = 1000;
const pages = new WeakMap();
const patched = new WeakSet();

function stateOf(page) {
  let state = pages.get(page);
  if (!state) {
    state = { outside: 0, waiting: [] };
    pages.set(page, state);
    page.on("requestfailed", (request) => {
      const url = request.url();
      if (request.resourceType() !== "script" || !/^https?:/.test(url)) return;
      // A document that never loaded has no site to compare with.
      const own = URL.canParse(page.url()) ? new URL(page.url()).origin : "null";
      if (own === "null" || new URL(url).origin === own) return;
      const held = state.waiting.shift();
      if (held) held.explain(url);
      else state.outside++;
    });
    page.on("close", () => {
      for (const held of state.waiting.splice(0)) held.release();
    });
  }
  return state;
}

/** Watch every page of the class this page belongs to. */
export function patchPageErrors(page) {
  const prototype = Object.getPrototypeOf(page);
  if (patched.has(prototype)) return stateOf(page);
  patched.add(prototype);
  const emit = prototype.emit;
  prototype.emit = function (event, ...args) {
    if (event !== "pageerror" || args[0]?.message !== REFUSED) return emit.call(this, event, ...args);
    if (this.context().browser()?.browserType() !== webkit) return emit.call(this, event, ...args);
    const state = stateOf(this);
    if (state.outside > 0) {
      state.outside--;
      return true;
    }
    const held = {
      explain(url) {
        clearTimeout(held.timer);
        console.log(`webkit: another site refused its script: ${url}`);
      },
      release: () => {
        clearTimeout(held.timer);
        process.exitCode = 1;
        console.error(`webkit: ${REFUSED} No failed request of another site explains it.`);
        emit.call(this, event, ...args);
      },
    };
    held.timer = setTimeout(() => {
      state.waiting.splice(state.waiting.indexOf(held), 1);
      held.release();
    }, NAMED_WITHIN_MS);
    state.waiting.push(held);
    return true;
  };
  return stateOf(page);
}

const launch = webkit.launch;
webkit.launch = async function (...args) {
  const browser = await launch.apply(this, args);
  const watch = (object, method) => {
    const make = object[method];
    object[method] = async function (...options) {
      const made = await make.apply(this, options);
      if (method === "newContext") made.on("page", patchPageErrors);
      else patchPageErrors(made);
      return made;
    };
  };
  watch(browser, "newContext");
  watch(browser, "newPage");
  return browser;
};
