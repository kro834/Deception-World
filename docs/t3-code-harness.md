# T3 Code マルチハーネス & 並列 Git Worktree 運用ガイド

このドキュメントでは、`Deception-World` における **[T3 Code (`pingdotgg/t3code`)](https://github.com/pingdotgg/t3code)** を用いたマルチハーネス・並列エージェント開発環境と、リポジトリ自前の品質検証ハーネス（`scripts/harness.mjs` / [web-harness.md](web-harness.md)）を衝突なく協調させる設計および実践ワークフローを定義します。

## 1. 「ハーネス（Harness）」の概念整理と役割分担

Theo Browne 氏の解説記事 [What is a "harness"?](https://t3.gg/blog/post/what-is-a-harness) では、AI コーディング環境をレストランの厨房になぞらえて次の層で定義しています。

| 比喩 | 対応コンポーネント | 役割 |
| --- | --- | --- |
| **Chef（料理人）** | **LLM モデル**（GPT / Claude / Gemini 等） | テキスト推論とコード生成を行う知能本体。単独ではファイル操作もシェル実行も行えない。 |
| **Kitchen（厨房・調理器具）** | **エージェント実行ハーネス**（Codex App Server / Claude Agent SDK / Antigravity ACP 等） | `read_file`・`edit_file`・`bash` 等のツール構文解釈、コマンド実行、結果返却を担う実行層。 |
| **Restaurant（店舗管制面）** | **[T3 Code](https://t3.codes/docs)**（`pingdotgg/t3code`） | 複数のハーネスを 1 画面・1 サーバーに束ね、独立した **Git worktree** スレッド・4 段階権限・MCP サブエージェント委譲（`delegate_task`）・隠し Git ref チェックポイントを統括する制御プレーン。 |
| **品質・衛生検査室** | **`Deception-World` 検証ハーネス**（`scripts/harness.mjs`） | 変更ファイルから対象テスト・型検査・Lint・本番ビルド・ループバック実ブラウザ比較証拠を生成するリポジトリ固有の品質ゲート。 |

つまり、**「T3 Code が並列 worktree とマルチプロバイダの安全な作業台を用意し、`scripts/harness.mjs` が各 worktree の成果物の動作・描画・性能証拠を検証する」** 補完関係にあります。

## 2. リポジトリに適用した T3 Code 統合構成

### 2.1 `t3.json` によるプロジェクトアクション共有

リポジトリ直下の `t3.json` は [公式 `t3.json` スキーマ (`https://t3.codes/schema/t3.json`)](https://fide.work/docs/t3-json) に準拠し、以下を宣言しています。

- **`defaultThreadEnvMode: "worktree"`**: 新規スレッドの既定を独立 Git worktree とし、複数エージェント同時稼働時のファイル競合を防止します。
- **`Setup Worktree`（`runOnWorktreeCreate: true`, `async: false`）**: 新規 worktree 生成時に `node scripts/t3-worktree.mjs setup` を完了してからエージェントを開始します。
- **`Dev Server`（`previewUrl: "http://localhost:8080"`, `autoOpenPreview: true`, `stopOnSettle: true`）**: T3 Code 内蔵ブラウザパネルと連携し、スレッドが Settle した際に残留プロセスを自動停止します。
- **`Harness Plan / Static / Browser / Compare`**: 対象テスト計画、ブラウザなしの高速静的ゲート、フルブラウザ検証、`origin/main` 比較を 1 クリックで起動できます。
- **`Clean Settled Worktree`（`runOnSettle: true`）**: スレッド完了時にリンク先 worktree 内の肥大キャッシュを自動回収します。

### 2.2 `scripts/t3-worktree.mjs`（ゼロシークレット高速プロビジョニング & Settle 掃除）

- **高速・ゼロシークレット Setup（`node scripts/t3-worktree.mjs setup`）**:
  - メインチェックアウトの秘匿 `.env` は一切コピーせず（秘密漏洩防止）、`package-lock.json` がバイト一致する場合はメインの `node_modules` をシンボリックリンク共有して数ミリ秒で依存解決を完了します。
  - 続けてクリーン環境（`DATABASE_URL=""`, `APPLY_DESTRUCTIVE_MIGRATIONS="0"`）で `assemble-source --missing-only`、`build-phrase-terms.mjs`、および `.gitignore` 対象の `build-release-identity.mjs` を実行し、作成直後の worktree から即座に `npm run typecheck` や `npm test` が通る状態を整えます。
- **メイン保護付き Settle（`node scripts/t3-worktree.mjs settle`）**:
  - `.git` がファイルであるリンク先 worktree のみを対象に `.vercel/output`・`.tanstack`・`.nitro`・`dist`・`artifacts/harness` を削除し、メインチェックアウト（`.git` ディレクトリ）は自動保護します。

### 2.3 `CLAUDE.md` → `@AGENTS.md` 単一正本化

[T3 Code 実践ガイド](https://flaviocopes.com/t3-code/) および `pingdotgg/t3code` 本家の構成にならい、リポジトリ規約はすべて `AGENTS.md` に一元化し、`CLAUDE.md` は `@AGENTS.md` で参照委譲しています。スレッド途中で Codex・Claude Code・Antigravity・Cursor 等を切り替えても同一のオーナー仕様と検証契約が適用されます。

### 2.4 `acquireLock` の二層スコープ排他（静的並列 × ブラウザ直列）

`scripts/harness/runtime.mjs` の `acquireLock(root, { scope })` は実行内容に応じてロック粒度を切り替えます。

| 実行モード | 条件 | ロックスコープ | 並列 Worktree 間の挙動 |
| --- | --- | --- | --- |
| `npm run harness -- run --no-browser` | `--no-browser` かつ `--probe` / `--memory` なしの `run` | **`worktree`**（各 worktree パス単位） | **並列実行可能**。複数 worktree スレッドで同時に型検査・Lint・単体テストを回してもブロックしない。 |
| `npm run harness -- run` / `compare` / `--probe` | 実ブラウザ検証・ヒープ検証・フレーム計測を含む実行 | **`repository`**（`--git-common-dir` 単位） | **全 worktree 横断で直列排他**。CPU / GPU 競合によるフレームタイミング汚染を防止。 |

## 3. 実践運用プレイブック

1. **権限モードの使い分け**:
   - 日常の並列 worktree 実装では `Auto` または `Auto-accept edits` を基本とし、本番ブランチ操作・依存追加・デプロイに関わるスレッドでは `Supervised` を選択します。
2. **並列実装 → 直列ブラウザ証拠採取**:
   - 各 worktree スレッドでの実装ループ中は `npm run harness -- run --no-browser` を並列実行し、UI・モーション・表示確認の最終段階で `npm run harness -- run` または `npm run harness -- compare --baseline-ref origin/main` を直列実行します。
3. **隠しチェックポイント参照（`refs/t3/*`）の扱い**:
   - T3 Code はターンごとの巻き戻し用にローカル専用の隠し Git ref（`refs/t3/checkpoints/` 等）を作成します。リモートへの反映時は `git push --mirror` を使わず、常に明示的なブランチ指定（`git push origin main` 等）を使用してください。ローカル `.git` 容量を整理したい場合は、`git for-each-ref --format='delete %(refname)' refs/t3 | git update-ref --stdin && git gc --prune=now` で古いチェックポイントのみを安全に解放できます。
