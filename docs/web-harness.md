# Web development harness

The harness plans and runs focused checks against a local Deception World build, and compares a candidate with a baseline. It gives developers and existing agents reproducible browser evidence; it does not implement UI changes or call a new paid AI API.

## Commands

```sh
npm run harness -- plan [options]
npm run harness -- run [options]
npm run harness -- compare [options]
```

Options:

| Option | Purpose |
| --- | --- |
| `--base-ref REF` | Reference used to find candidate changes; defaults to `origin/main`. |
| `--files a,b` | Plan checks for the specified comma-separated files instead of the detected changes. |
| `--full` | Include the full planned check set. |
| `--output PATH` | Artifact directory; defaults to a timestamped directory under `artifacts/harness/`. |
| `--base-url URL` | Use an already-running loopback preview. Without it, the harness builds and starts a local preview automatically. |
| `--baseline-url URL` | Use an existing loopback baseline preview for comparison. |
| `--baseline-ref REF` | Build an isolated baseline worktree from this reference for comparison; defaults to `origin/main`. |
| `--profiles phone,desktop` | Browser viewport profiles for measurements. Additional supported profiles include `320`, `phone-landscape`, `ipad-portrait`, `ipad-landscape`, and reduced-motion variants. |
| `--engines chromium,webkit` | Browser engines for measurements. Existing mapped verification scripts use their declared engines. |
| `--samples N` | Repeated samples for measurement; defaults to `3`. |
| `--routes /world,/rexonance-saga` | Routes to inspect. |
| `--scene hero\|transformation` | Scene to include in visual/performance probes. |
| `--probe` | Include browser performance measurements during `run`. |
| `--memory` | Add the Chrome heap regression: two preparation returns followed by five measured SPA returns with forced garbage collection. Every return checks page DOM and native retaining paths; preparation may release canvas storage but cannot grow other resources, and the five measured cohorts must match. Rexonance changes select it automatically. GPU resource release remains unverified. |
| `--reuse-build` | Explicitly reuse an existing build and skip building. |
| `--no-browser` | Run static checks only; the report is marked partial because browser checks were not run. |

`plan` prints the proposed changes and checks as JSON. `run` builds a local production preview when needed, executes the selected checks, and writes JSON/HTML reports. `compare` builds or uses baseline and candidate previews, alternates their measurement order, and records screenshots and metric reports to help control ordering effects. `--base-ref` selects candidate changes; the comparison baseline is selected independently by `--baseline-ref` or defaults to `origin/main`. Review the report's target, revision, selected checks, and status before using it as evidence.

## Gallery entry measurements

Build the baseline and candidate in separate checkouts. Serve each with `scripts/preview-production.mjs` and its own `PREVIEW_PORT`. For each preview, start a separate loopback HTTP/2 fixture with a temporary local TLS key and certificate. For example, this connects HTTPS port 8853 to a preview on port 8851.

```sh
node scripts/gallery-entry-network.mjs 8851 8853 /path/to/local-key.pem /path/to/local-cert.pem
```

Run each build separately. The fixture shares 5 Mbps among all responses, adds an 80 ms request-to-response delay and allows normal HTTP caching. Each WebKit sample starts in a fresh 390 × 844 touch context. The revisit sets a different top work using the viewer. The internal route enters through the World menu.

```sh
BASE_URL=https://127.0.0.1:8853 OUTPUT=/tmp/gallery-before-paint COUNT=5 TAP_DELAY=650 node scripts/verify-gallery-entry-performance.mjs
node scripts/analyze-gallery-entry-performance.mjs /tmp/gallery-before-paint
BASE_URL=https://127.0.0.1:8853 OUTPUT=/tmp/gallery-before-touch COUNT=5 TAP_DELAY=0 node scripts/verify-gallery-entry-performance.mjs
BASE_URL=https://127.0.0.1:8853 OUTPUT=/tmp/gallery-before-decode COUNT=5 TAP_DELAY=650 DECODE_CONFIRM=1 node scripts/verify-gallery-entry-performance.mjs
node scripts/summarize-gallery-entry-assets.mjs /tmp/gallery-before-decode
```

Use distinct directories for the candidate. Report the first matching pre-input video frame, the correct viewer after a single touch, and the resource order from the trial JSON. Keep missing frames in the record. The additional decode run calls `img.decode()` after load and can affect scheduling. For a passive native Chrome trace across both builds, run `scripts/gallery-entry-trace.mjs` with local comma-separated `BASE_URLS` and an `OUTPUT` directory. `scripts/verify-gallery-entry-regression.mjs` exercises the four layout widths, JavaScript-free artwork and browser Back.

## Automatic runs

Run the harness locally before publication. The separate GitHub Actions integration adds PR comparisons and comparisons against the currently published commit. Check the workflow files in your checkout for activation. The production release follows [production-release.md](production-release.md).

A missing required verifier fails before execution. Comparison runs record the application's observable rendering settings, DPR, and reduced-motion setting before and after each observation. Missing, changing, or different conditions fail the required comparison and preserve the evidence. Equal observed settings do not establish identical renderer implementation or GPU quality. Unsupported individual browser metrics, such as WebKit long-task entries, remain explicitly unverified without failing unrelated checks.

## Safety and interpretation

Automatic previews and browser targets are loopback-only. The harness does not write to shared production galleries. Do not point arbitrary verification scripts at a public service: their network and persistence behavior varies. Production publication and public read-only checks remain governed by [production-release.md](production-release.md).

Browser timing, frame samples, page resource timing, and screenshots are diagnostic evidence. Frame timing is not a GPU measurement, and a browser profile that emulates a phone is not physical iPhone/iPad testing. Cross-origin resource timing may hide transfer sizes. For device-specific claims, record the actual device and OS separately.

Reports are intended to be read by a developer or an existing agent to choose a repair and then rerun the same checks. A pass applies only to the checks and target recorded in that report; partial, skipped, failed, or unverified checks must not be represented as a complete pass. Preserve the artifacts needed to reproduce a comparison.

For visual work, connect the reference, approved copy/art, intended interaction, and specific states to the comparison screenshots. Pixel differences do not rate design quality. The research notes cover [design references and production tools](design-tools-research-20261113.md) and [design integration and diagnostic tools](design-integrations-research-20261113.md).

Keep credentials, cookies, authorization headers, and secret environment values out of command output, logs, screenshots, and reports. Inspect artifacts before sharing them.

## Parallel Git worktrees and T3 Code

- Static-only runs (`npm run harness -- run --no-browser` without `--probe` or `--memory`) acquire a worktree-scoped lock (`scope: "worktree"`), allowing independent Git worktree threads in [T3 Code](https://github.com/pingdotgg/t3code) to validate static gates concurrently.
- Browser, memory, and performance comparison runs (`npm run harness -- run`, `compare`, `--probe`, `--memory`) acquire a repository-wide lock across `--git-common-dir` (`scope: "repository"`) so concurrent browser sessions never skew frame timing.
- Checked-in project actions (`t3.json`), zero-secret worktree provisioning (`scripts/t3-worktree.mjs`), and multi-harness conventions are documented in [t3-code-harness.md](t3-code-harness.md).
