import { spawnSync } from "node:child_process";

// In a release of 2026-12-27 a Back in WebKit never arrived, and the log could
// not say why: goBack() also returns when the page being left rewrites its own
// address, and WebKit draws no frame while it waits for the page it goes to.
// Follow the documents the page asks for from now on, change nothing, and tell
// them only if `work` fails. The failure stays one; nothing is retried.
//
// The first record of 2026-12-27 pointed at a browser process that had ended.
// Its own last words, the age of the processes left (one started again is
// younger than the rest) and the kernel's lines say which one ended and how.
// The CI log shows the final 4000 characters of a failed check: stay short.
const browserSaid = [];
export const browserWords = {
  isEnabled: (name) => name === "browser",
  log: (_name, _severity, message) => {
    const line = String(message).replace(/\s+/g, " ").slice(0, 200);
    if (/MESA|libEGL/.test(line)) return;
    browserSaid.push(`${new Date().toISOString().slice(11, 23)} ${line}`);
    if (browserSaid.length > 5) browserSaid.shift();
  },
};

function describeProcesses() {
  const report = [`Browser said, until ${new Date().toISOString().slice(11, 23)}:`, ...browserSaid];
  if (process.platform === "linux") {
    const run = (command, ...args) => {
      const { stdout, stderr, error, status } = spawnSync(command, args, {
        encoding: "utf8",
        timeout: 5000,
      });
      if (error || status) report.push(`${command}: ${error?.message ?? stderr.slice(0, 150)}`);
      return (stdout ?? "").split("\n").filter(Boolean);
    };
    report.push("Seconds alive, KB, process:");
    report.push(
      ...run("ps", "-eo", "etimes,rss,comm", "--sort=-rss")
        .filter((line) => /webkit|wpe|minibrowser|defunct/i.test(line))
        .slice(0, 8),
    );
    report.push(...run("free", "-m").slice(0, 2));
    if (process.env.CI) {
      // Kernel lines count seconds since the start of the machine.
      report.push(`Kernel, now at ${run("cat", "/proc/uptime")[0]?.split(" ")[0]}:`);
      const died = run("sudo", "-n", "dmesg").filter((line) =>
        /segfault|trap |general protection|oom|killed/i.test(line),
      );
      report.push(...died.slice(-3).map((line) => line.slice(0, 220)));
      if (!died.length) report.push("no line about an ended process");
    }
  }
  return report.join("\n");
}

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
    console.error(describeProcesses());
    throw error;
  } finally {
    for (const [name, listener] of Object.entries(listeners)) page.off(name, listener);
  }
}
