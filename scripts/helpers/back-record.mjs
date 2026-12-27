// In a release of 2026-12-27 a Back in WebKit never arrived, and the log could
// not say why: goBack() also returns when the page being left rewrites its own
// address, and WebKit draws no frame while it waits for the page it goes to.
// Follow the documents the page asks for from now on, change nothing, and tell
// them only if `work` fails. The failure stays one; nothing is retried.
export async function recordBack(page, target, work) {
  const started = Date.now();
  const seen = [];
  const add = (what, url, more = {}) =>
    seen.push({ ms: Date.now() - started, what, url: decodeURI(url), ...more });
  const listeners = {
    request: (request) => request.isNavigationRequest() && add("asked", request.url()),
    response: (response) =>
      response.request().isNavigationRequest() &&
      add("answered", response.url(), { status: response.status() }),
    requestfinished: (request) => request.isNavigationRequest() && add("finished", request.url()),
    requestfailed: (request) =>
      request.isNavigationRequest() &&
      add("failed", request.url(), { why: request.failure()?.errorText }),
    framenavigated: (frame) => frame === page.mainFrame() && add("address", frame.url()),
  };
  for (const [name, listener] of Object.entries(listeners)) page.on(name, listener);
  try {
    return await work((value) =>
      add(value ? "goBack gave a response" : "goBack gave null", page.url()),
    );
  } catch (error) {
    const before = [...seen];
    // Whether the server still gives that page to somebody else.
    const server = await fetch(target, { signal: AbortSignal.timeout(3000) }).then(
      (reply) => reply.status,
      (failure) => `failed: ${failure.message}`,
    );
    console.error("Back did not arrive:", JSON.stringify({ seen: before, server }));
    throw error;
  } finally {
    for (const [name, listener] of Object.entries(listeners)) page.off(name, listener);
  }
}
