import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import * as jsx from "react/jsx-runtime";
import ts from "typescript";
import * as passwordLimits from "../src/lib/auth/email-password.ts";

const { SITE_PASSWORD_MIN, SITE_PASSWORD_MAX } = passwordLimits;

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

// Keep the real login JSX and state across session updates and form submissions.
function mount(mode = "local", { authClient, page = new EventTarget() } = {}) {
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
    "@/lib/auth/email-password": passwordLimits,
    "@/lib/auth/use-current-user": { useCurrentUserState: () => session },
    "@/lib/auth/client": {
      authClient,
      GROK_PROVIDERS: [{ providerId: "fixture", label: "Fixture" }],
    },
    "@/lib/zeus-surface": { ZEUS_SURFACE_EVENT: "fixture" },
  };
  const exports = {};
  runInNewContext(code, {
    exports,
    Event,
    window: page,
    document: new EventTarget(),
    HTMLElement: class {},
    FormData: function FixtureFormData(fields) {
      this.get = (name) => fields.values ? fields.values.get(name) : fields[name] ?? null;
    },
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

function credentialForm(registering = false) {
  const requests = [];
  const redirects = [];
  const page = Object.assign(new EventTarget(), {
    location: { replace: (path) => redirects.push(path) },
  });
  const render = mount("local", {
    page,
    authClient: {
      [registering ? "signUp" : "signIn"]: {
        email() {
          const reply = Promise.withResolvers();
          requests.push(reply);
          return reply.promise;
        },
      },
    },
  });
  if (registering)
    render()("button")
      .find(({ props }) => props.className === "dw-account-mode")
      .props.onClick();
  const form = () => render()("form")[0].props;
  const event = {
    currentTarget: {
      displayName: "Fixture member",
      email: "member@example.invalid",
      password: "fixture-only-password",
    },
    preventDefault() {},
  };
  return { form, event, requests, redirects, page };
}

for (const registering of [false, true]) {
  test(`the ${registering ? "registration" : "login"} form sends once before re-render and can retry after an error`, async () => {
    const { form, event, requests, redirects } = credentialForm(registering);
    const { onSubmit } = form();
    const first = onSubmit(event);
    const repeat = onSubmit(event);
    const sent = requests.length;
    assert.equal(form()["aria-busy"], true);
    for (const request of requests) {
      if (registering) request.reject(new Error("fixture network error"));
      else request.resolve({ error: { code: "INVALID_EMAIL_OR_PASSWORD", status: 401 } });
    }
    await Promise.all([first, repeat]);
    assert.equal(sent, 1);
    assert.equal(form()["aria-busy"], false);

    const retry = form().onSubmit(event);
    assert.equal(requests.length, 2);
    requests[1].resolve({ data: {} });
    await retry;
    assert.deepEqual(redirects, ["/world"]);
    assert.equal(form()["aria-busy"], true);
  });
}

test("a credential response from before a persisted pageshow cannot complete a newer attempt", async () => {
  const { form, event, requests, redirects, page } = credentialForm();
  const first = form().onSubmit(event);
  const restored = new Event("pageshow");
  Object.defineProperty(restored, "persisted", { value: true });
  page.dispatchEvent(restored);
  const afterBack = form();
  assert.equal(afterBack["aria-busy"], false);

  const retry = afterBack.onSubmit(event);
  requests[0].resolve({ data: {} });
  await first;
  assert.deepEqual(redirects, []);
  assert.equal(form()["aria-busy"], true);

  requests[1].resolve({ data: {} });
  await retry;
  assert.deepEqual(redirects, ["/world"]);
});

for (const [invalidLength, validLength] of [
  [SITE_PASSWORD_MIN - 1, SITE_PASSWORD_MIN],
  [SITE_PASSWORD_MAX + 1, SITE_PASSWORD_MAX],
]) {
  test(`registration checks a filled password of length ${invalidLength} before requesting signup`, async () => {
    const requests = [];
    const authClient = {
      signUp: {
        async email({ name, email, password }) {
          requests.push({ name, email, password });
          return { error: { status: 400 } };
        },
      },
    };
    const render = mount("local", { authClient });
    render()("button")
      .find(({ props }) => props.className === "dw-account-mode")
      .props.onClick();

    const values = new FormData();
    values.set("displayName", "　模擬会員　");
    values.set("email", "member@example.invalid");
    values.set("password", "x".repeat(invalidLength));
    let passwordFocused = false;
    const form = {
      values,
      querySelector(selector) {
        assert.equal(selector, 'input[name="password"]');
        return {
          focus() {
            passwordFocused = true;
          },
        };
      },
    };
    const submit = () =>
      render()("form")[0].props.onSubmit({ currentTarget: form, preventDefault() {} });

    await submit();
    assert.equal(requests.length, 0);
    assert.equal(passwordFocused, true);
    const rejected = render();
    assert.equal(rejected("form")[0].props["aria-busy"], false);
    const alert = rejected("p").find(({ props }) => props.role === "alert");
    assert.ok(alert?.props.id, "the action error must have an accessible name target");
    for (const field of rejected("input")) assert.equal(field.props["aria-describedby"], alert.props.id);
    const submitButton = rejected("button").find(({ props }) => props.type === "submit");
    assert.equal(submitButton?.props["aria-describedby"], alert.props.id);
    assert.match(
      alert?.props.children.props.text,
      new RegExp(`${SITE_PASSWORD_MIN}〜${SITE_PASSWORD_MAX}`),
    );

    const corrected = " " + "x".repeat(validLength - 2) + " ";
    values.set("password", corrected);
    await submit();
    assert.deepEqual(requests, [
      { name: "模擬会員", email: "member@example.invalid", password: corrected },
    ]);
  });
}
