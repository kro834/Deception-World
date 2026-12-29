import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import * as jsx from "react/jsx-runtime";
import ts from "typescript";

const source = readFileSync(
  new URL("../src/components/account/login-page.tsx", import.meta.url),
  "utf8",
);
const code = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    jsx: ts.JsxEmit.ReactJSX,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;

// Keep the real login JSX and state across session updates. No sign-in client
// or credentials are needed to check whether React removes an existing input.
function mount(mode = "local") {
  const slots = [];
  const effects = [];
  let index;
  const session = {
    user: null,
    isPending: false,
    sessionError: false,
    retrySession() {
      session.isPending = true;
      session.sessionError = false;
    },
  };
  const hooks = {
    useSyncExternalStore: (_, read) => read(),
    useRef: (value) => (slots[index++] ??= { current: value }),
    useState(value) {
      const slot = hooks.useRef(value);
      return [slot.current, (next) => (slot.current = next)];
    },
    useEffect: (effect) => effects.push(effect),
  };
  const modules = {
    react: hooks,
    "react/jsx-runtime": jsx,
    "@tanstack/react-router": {
      getRouteApi: () => ({ useSearch: () => ({ returnTo: "/world" }), useLoaderData: () => mode }),
    },
    "@/lib/auth/use-current-user": { useCurrentUserState: () => session },
    "@/lib/auth/client": { GROK_PROVIDERS: [{ providerId: "fixture", label: "Fixture" }] },
    "@/lib/zeus-surface": { ZEUS_SURFACE_EVENT: "fixture" },
  };
  const exports = {};
  runInNewContext(code, {
    exports,
    Event,
    window: new EventTarget(),
    document: new EventTarget(),
    require: (name) => modules[name] ?? {},
  });
  return (update = {}) => {
    Object.assign(session, update);
    index = 0;
    const tree = exports.Login();
    for (const effect of effects.splice(0)) effect();
    const nodes = [];
    function visit(node, path) {
      if (Array.isArray(node)) return node.forEach((child, i) => visit(child, path + "/" + i));
      if (!node?.props) return;
      const key = path + ":" + String(node.type) + ":" + node.key;
      nodes.push({ type: node.type, props: node.props, key });
      visit(node.props.children, key);
    }
    visit(tree, "");
    return (type) => nodes.filter((node) => node.type === type);
  };
}

for (const registering of [false, true]) {
  test(`the ${registering ? "registration" : "login"} fields survive failed session refresh and retry`, async () => {
    const render = mount();
    const login = render();
    if (registering)
      login("button")
        .find(({ props }) => props.className === "dw-account-mode")
        .props.onClick();
    const filled = render();
    const fields = (view) => view("input").map(({ key, props }) => [key, props.name]);
    assert.deepEqual(
      fields(filled).map(([, name]) => name),
      registering ? ["displayName", "email", "password"] : ["email", "password"],
    );
    const failed = render({ sessionError: true });
    const retry = failed("button").find(
      ({ props }) => props.children[0]?.props?.children === "もう一度確認する",
    );
    assert.ok(retry);
    retry.props.onClick();
    for (const view of [failed, render()]) {
      assert.deepEqual(
        fields(view),
        fields(filled),
        "same uncontrolled inputs at the same React positions",
      );
      const form = view("form")[0];
      assert.equal(form.props.style?.display, "none");
      assert.ok(view("input").every(({ props }) => props.disabled));
      await form.props.onSubmit({ preventDefault() {} });
    }
    const recovered = render({ isPending: false });
    assert.deepEqual(fields(recovered), fields(filled));
    assert.equal(recovered("form")[0].props.style?.display, undefined);
    assert.ok(recovered("input").every(({ props }) => !props.disabled));
    assert.equal(render({ user: { isDevFallback: false } })("form").length, 0);
  });
}

test("no credentials form before the first session answer or in another login mode", () => {
  for (const mode of ["local", "broker", "unavailable"]) {
    const render = mount(mode);
    assert.equal(render({ isPending: true })("form").length, 0);
    assert.equal(render({ isPending: false, sessionError: true })("form").length, 0);
    assert.equal(render({ sessionError: false })("form").length, mode === "local" ? 1 : 0);
  }
});
