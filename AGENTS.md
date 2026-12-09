# Agent guidance

- Read the applicable owner specifications before changing behavior or visuals; preserve approved copy, art, interaction, and motion decisions.
- Keep all repository instructions canonical in `AGENTS.md`; `CLAUDE.md` delegates here via `@AGENTS.md` so Codex, Claude Code, Antigravity, and T3 Code threads share one source of truth.
- Keep generated `src/` files synchronized with `source-parts/`; after edits run `node scripts/sync-source-parts.mjs` and verify with `node scripts/sync-source-parts.mjs --check`.
- Use the common verification entry point, `npm run harness -- plan|run|compare`. Treat required but unknown test coverage as unverified; do not weaken tests to obtain a pass.
- For T3 Code (`t3.json`) and parallel Git worktrees, initialize linked worktrees via `node scripts/t3-worktree.mjs setup` (zero-secret `node_modules` symlink + source/identity bootstrap) and reclaim transient caches on settle via `node scripts/t3-worktree.mjs settle` (see `docs/t3-code-harness.md`). Static `--no-browser` runs lock per worktree, whereas browser/performance runs lock across `--git-common-dir` sequentially.
- When the owner requests いつメン, work as the team `Carbon` (the hardest parts), `neon` (the middle), and `hydrogen` (the lightest). Choose headcount, and whether to delegate at all, from what the task needs; give each member the goal, the reasons, and the completion criteria rather than fixed steps. Do not cap effort, tokens, or time by role: set effort from the work itself and tell members the real time and resources available. Report headcount and each member's effort at each step. Apply any later explicit assignment.
- Follow `docs/production-release.md` for production publication. Local verification, Git publication, deployment, public behavior, and physical-device coverage are separate evidence.
- Do not confuse browser frame timing with GPU performance or measurements on a physical device.
- Report pass, failure, skipped, partial, and unverified coverage distinctly. Keep the commands, target, revision, and artifacts needed to reproduce each result.
- Do not change or delete user work, publish, or commit unless explicitly requested. Keep secrets out of logs and reports.
