# AGENTS.md

AIueo TV（`rahiseko-alt/AIueoTV`）のリポジトリ用エージェント運用ルール（Claude Code / OpenAI Codex / Google Antigravity 共通正本）。

## 会話の始めと終わり（`s` と `f`）

利用者が「どこから再開すればいいか」「もう閉じてよいか」を迷わず判断できるよう、セッション開始と終了の儀式を標準化する。

- **セッション開始 (`s`)**: 利用者が `s` / `S` / `/s` / `開始` / `はじめ` / `始め` / `start` と送ったとき、および各セッション最初の返事の冒頭で `.agents/skills/s/SKILL.md` と `python3 scripts/check_setup.py` に従って **前回の続き・いまの状態・最初の一手** の3点を報告する（`WARN` があれば `⚠️ セットアップ要対応` を1行添える）。
- **一時停止 (`pause`)**: 作業途中の会話切り替えは `.agents/skills/pause/SKILL.md` に従う。
- **セッション終了 (`f`)**: 利用者が `f` / `F` / `/f` / `終了` / `おわり` / `終わり` と送ったとき、`.agents/skills/f/SKILL.md` に従って未保存・未送信・引き継ぎメモ・本番ブランチ反映・提出中PR・教訓DBを確認し、根拠つきで終了可否を宣言する。
- 一文字の `s` や `f` が文脈上あきらかに別の意味（コード片や選択肢など）でない限り、セッション儀式として扱う。

## 制作フロー（`dev-flow`）と共通安全ガード

- 新規機能・仕組み作り・要件定義は作業前に必ず `.agents/skills/dev-flow/SKILL.md` を開いてゲート（`flow_gate.py`）を通す。
- 共通スキル正本は `.agents/skills/` に集約し、`.claude/skills` から相対シンボリックリンクで共有する。
- 保護対象ファイル（`AGENTS.md`・フック設定・`scripts/hooks/guard.py`・`flow_gate.py`・セキュリティ検査スクリプト・`.github/`）の無断編集や、`master` への直接 push・`--force`・`--no-verify`・秘密情報混入は `scripts/hooks/guard.py` と `.githooks/pre-push` と CI でブロックする。

## 引き継ぎメモ

会話をまたいで残る作業記録は `docs/agents/handover.md` を正とする。

- 成果を提出したとき（コミット・PR 作成・マージ）や方針を決めたときに、`.claude/rules/handover.md` の書式で一番上へ追記する（最新3件以内、あふれた古い分は `docs/agents/handover-archive.md` へ移動）。
- `f` の実行時には、引き継ぎメモが本番ブランチ（デフォルトブランチ: `master`）に反映されているところまで完了させる。

## 保存と提出

- 作業は作業用の枝（フィーチャーブランチ）で行い、プッシュしたら PR を作る。本番ブランチ（`master`）への取り込みは、引き継ぎメモ単独の反映を除き、利用者の確認を得てから行う。
- コミットメッセージは日本語または明確な1行で、何を変えたかがわかるように書く。

@docs/agents/handover.md
