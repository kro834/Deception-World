import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const source = readFileSync(
  new URL("../src/components/discussion/discussion.tsx", import.meta.url),
  "utf8",
);
const implementation = ts.transpileModule(
  source.slice(source.indexOf("class DiscussionApiError"), source.indexOf("function loginHref")),
  { compilerOptions: { target: ts.ScriptTarget.ES2022 } },
).outputText;

function responseWithStalledBody(status = 200) {
  let controller;
  let request;
  let settled = false;
  let jsonStarted;
  const reading = new Promise((resolve) => { jsonStarted = resolve; });
  const timers = new Map();
  let nextTimer = 0;
  const encode = (text) => new TextEncoder().encode(text);
  const api = vm.runInNewContext(implementation + "\napi.bind(null, { getBearerToken })", {
    URLSearchParams,
    Headers,
    AbortController,
    getBearerToken: () => null,
    window: {
      setTimeout(callback, delay) {
        assert.equal(delay, 20_000);
        timers.set(++nextTimer, callback);
        return nextTimer;
      },
      clearTimeout: (id) => timers.delete(id),
    },
    async fetch(url, options) {
      assert.ok(url.startsWith("/api/discussion?"));
      request = options;
      const response = new Response(new ReadableStream({
        start(stream) {
          controller = stream;
          stream.enqueue(encode('{"comments":'));
          options.signal.addEventListener("abort", () => {
            if (settled) return;
            settled = true;
            stream.error(options.signal.reason);
          }, { once: true });
        },
      }), { status });
      const parse = response.json.bind(response);
      response.json = () => {
        jsonStarted();
        return parse();
      };
      return response;
    },
  });
  function finishBody() {
    if (settled) return;
    settled = true;
    controller.enqueue(encode("[]}"));
    controller.close();
  }
  return { api, reading, timers, request: () => request, finishBody };
}

test("the discussion read deadline remains active while a successful body stalls", async () => {
  const fixture = responseWithStalledBody();
  const read = fixture.api("page:world-ep-06", { cursor: "fixture-cursor" });
  try {
    await fixture.reading;
    assert.equal(fixture.timers.size, 1, "headers are not a complete read");
    fixture.timers.values().next().value();
    await assert.rejects(read, { status: 408, message: "通信に失敗しました。" });
    assert.equal(fixture.timers.size, 0);
  } finally {
    fixture.finishBody();
  }
});

test("caller abort is forwarded during a stalled body without becoming a timeout", async () => {
  const fixture = responseWithStalledBody();
  const owner = new AbortController();
  const read = fixture.api("page:world-ep-06", { view: "viewer" }, undefined, owner.signal);
  try {
    await fixture.reading;
    owner.abort();
    assert.ok(fixture.request().signal.aborted);
    await assert.rejects(read, { name: "AbortError" });
    assert.equal(fixture.timers.size, 0);
  } finally {
    fixture.finishBody();
  }
});

test("a write still has no deadline after its response headers arrive", async () => {
  const fixture = responseWithStalledBody();
  const write = fixture.api("page:world-ep-06", {}, { action: "toggle-like" });
  try {
    await fixture.reading;
    assert.equal(fixture.request().method, "POST");
    assert.equal(fixture.timers.size, 0);
  } finally {
    fixture.finishBody();
  }
  assert.deepEqual(await write, { comments: [] });
});

test("an HTTP error remains distinct and does not wait for an error body", async () => {
  const fixture = responseWithStalledBody(503);
  try {
    await assert.rejects(fixture.api("page:world-ep-06"), {
      status: 503, message: "コメント欄は現在利用できません。",
    });
    assert.equal(fixture.timers.size, 0);
  } finally {
    fixture.finishBody();
  }
});
