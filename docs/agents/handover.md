# 引き継ぎメモ

セッションをまたいで作業を再開するための記録。**新しいものを一番上に足す。**

- 1件の区切りは行頭の `## `。書式は `.claude/rules/handover.md` に従う。
- 保存の上限は `.claude/hooks/handover-trim.sh` が持つ（最新3件）。あふれた分は `docs/agents/handover-archive.md` に自動退避される。
- 追記したら `sh .claude/hooks/handover-trim.sh` を実行して件数を整える。

---

## 2026-12-05 セッション開始（s）・終了（f）と引き継ぎメモの仕組みを整備

**決めたこと**

- `s`（セッション開始）と `f`（セッション終了）のスキル、引き継ぎメモ（`docs/agents/handover.md`）、自動整理スクリプト（`.claude/hooks/handover-trim.sh`）、および `AGENTS.md` / `CLAUDE.md` を AIueo TV リポジトリに導入した
- Antigravity のカスタムスキルとしても `s` と `f` を登録し、新しい会話でも `s` / `f` で動作するようにした
- これまでの AIueo TV の到達点（直近コミット `cdaad12`）: Supabase Auth / PostgreSQL CRM / Bunny Stream TUS 動画配信 / 紹介者リファラル計測・CSV 出力 / Remotion 紹介者プロモ動画 v8 まで実装済み

**次にやること**

- 本番ブランチ（`master`）へ今回の `s` / `f` 整備 PR をマージする
- 次に進める AIueo TV の開発・運用タスクを確認する

**未解決の問題**

- Google Drive に別メモがある場合は、Drive プラグインの再接続後に確認が必要
