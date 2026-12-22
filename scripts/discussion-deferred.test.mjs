import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import * as discussionAnchors from "../src/components/discussion/discussion-anchor.ts";

const source = readFileSync(new URL("../src/components/discussion/discussion-shell.tsx", import.meta.url), "utf8");
const code = ts.transpileModule(source.replaceAll("import.meta.url", JSON.stringify(import.meta.url)), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

function fixture() {
  let i = 0;
  const states = [], effects = [], scheduled = [], requests = [];
  let mounted = true;
  const events = new EventTarget();
  const account = { authEnabled: true, authClient: { useSession() {} }, getBearerToken: () => null };
  const authRequests = [];
  const hooks = {
    useRef(value) { return { current: value }; },
    useState(initial) {
      const at = i++;
      if (!(at in states)) states[at] = initial;
      return [states[at], (update) => {
        if (!mounted) throw new Error("Update after closing the discussion");
        states[at] = typeof update === "function" ? update(states[at]) : update;
      }];
    },
    useEffect(fn, deps) {
      const at = i++;
      if (!effects[at] || deps.some((dep, n) => effects[at].deps[n] !== dep)) {
        scheduled.push(() => {
          effects[at]?.clean?.();
          effects[at] = { deps, clean: fn() };
        });
      }
    },
  };
  const jsx = (type, props) => ({ type, props });
  const exports = {};
  const context = {
    exports,
    window: events,
    require(specifier) {
      if (specifier === "react") return hooks;
      if (specifier === "./discussion-anchor") return discussionAnchors;
      if (specifier === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (specifier === "@/lib/chunk-retry.js") return {
        importWithRetry(_load, options) {
          const request = Promise.withResolvers();
          if (_load.name === "loadAccount") authRequests.push({ ...request, ...options });
          else requests.push({ ...request, ...options });
          return request.promise;
        },
      };
      if (specifier === "./discussion" || specifier.includes("/auth/"))
        throw new Error("The trigger must not load the editor or account client");
      return {};
    },
  };
  runInNewContext(code + "\nexports.Thread = DeferredThread;", context);
  function render() {
    i = 0;
    const tree = exports.Thread({ target: "image:example", anchor: "art-2", returnTo: "/world" });
    scheduled.splice(0).forEach((run) => run());
    return tree;
  }
  return { render, image: exports.ImageDiscussion, requests, authRequests, account, events, unmount() {
    mounted = false;
    for (const effect of effects) effect?.clean?.();
  } };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

test("a new episode thread supersedes only a pending picture return", () => {
  const stale = "#discussion-picture-preview~1";
  for (const [placement, hash, retires] of [
    ["cover", stale, true], ["still", stale, true],
    ["cover", "#ep-gallery", false], ["still", "#discussion-ep06-cover", false],
    ["gallery-card", stale, false], ["viewer", stale, false],
  ]) {
    const ui = fixture();
    const before = "https://example.test/world/ep/06?from=search";
    const state = { position: 4 };
    const replacements = [];
    ui.events.location = new URL(before + hash);
    ui.events.history = {
      state,
      replaceState(current, _title, url) {
        assert.equal(current, state);
        replacements.push(String(url));
      },
    };
    const button = ui.image({ target: "image:ep06-cover", anchor: "discussion-ep06-cover",
      placement, title: "表紙" }).props.children[0];
    assert.equal(replacements.length, 0);
    button.props.onClick();
    assert.deepEqual(replacements, retires ? [before] : [], placement + " " + hash);
    ui.unmount();
  }
});

test("comment triggers import nothing until needed, then preserve the exact return location", async () => {
  const ui = fixture();
  assert.equal(ui.requests.length, 0);
  assert.equal(ui.authRequests.length, 0);
  assert.equal(ui.render().props["aria-busy"], true);
  const Content = () => null;
  ui.requests[0].resolve({ DiscussionContent: Content });
  ui.authRequests[0].resolve(ui.account);
  await tick();
  const view = ui.render();
  assert.equal(view.type, Content);
  assert.deepEqual({ ...view.props }, { account: ui.account, target: "image:example", anchor: "art-2", returnTo: "/world" });
  assert.equal(ui.requests.length, 1);
  ui.unmount();
});

test("a broken dependency offers a manual retry, then a reconnect restores the open thread once", async () => {
  const ui = fixture();
  ui.render();
  ui.requests[0].resolve({ default: {} });
  ui.authRequests[0].resolve(ui.account);
  await tick();
  const alert = ui.render().props.children;
  assert.equal(alert.props.role, "alert");
  alert.props.children.find((node) => node.type === "button").props.onClick();
  assert.equal(ui.render().props["aria-busy"], true);
  ui.requests[1].resolve({ DiscussionContent: () => null });
  ui.authRequests[1].reject(new Error("offline"));
  await tick();
  assert.equal(ui.render().props.children.props.role, "alert");
  ui.events.dispatchEvent(new Event("online"));
  ui.render();
  assert.equal(ui.requests.length, 3);
  const Content = () => null;
  ui.requests[2].resolve({ DiscussionContent: Content });
  ui.authRequests[2].resolve(ui.account);
  await tick();
  assert.equal(ui.render().type, Content);
  ui.events.dispatchEvent(new Event("online"));
  ui.render();
  assert.equal(ui.requests.length, 3);
  ui.unmount();
});

test("closing while loading retires the import before it can read or reopen", async () => {
  const ui = fixture();
  ui.render();
  const request = ui.requests[0];
  assert.equal(request.isCancelled(), false);
  ui.unmount();
  assert.equal(request.isCancelled(), true);
  ui.authRequests[0].resolve(ui.account);
  request.resolve({ DiscussionContent() { throw new Error("late load"); } });
  await tick();
  ui.events.dispatchEvent(new Event("online"));
  assert.equal(ui.requests.length, 1);
});
