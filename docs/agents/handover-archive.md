# 引き継ぎメモ・保管庫

handover.md の保存上限（3 件）を超えて押し出された古いメモを、消さずにここへ移す。
会話開始時には読み込まれない。過去の経緯を掘り返すときだけ開く。新しいものを一番上に来るよう足す。

---

## 2026-12-05 セッション開始（s）・終了（f）と引き継ぎメモの仕組みを整備・本番反映

**決めたこと**

- `s`（セッション開始）と `f`（セッション終了）のスキル、引き継ぎメモ（`docs/agents/handover.md`）、自動整理スクリプト（`.claude/hooks/handover-trim.sh`）、および `AGENTS.md` / `CLAUDE.md` を AIueo TV リポジトリに導入し、PR #1 を `master` へマージ完了した
- Antigravity のカスタムスキルとしても `s` と `f` を登録し、新しい会話でも `s` / `f` で動作するようにした
- これまでの AIueo TV の到達点（直近実装コミット `cdaad12`）: Supabase Auth / PostgreSQL CRM / Bunny Stream TUS 動画配信 / 紹介者リファラル計測・CSV 出力 / Remotion 紹介者プロモ動画 v8 まで実装済み

**次にやること**

- 次に進める AIueo TV の開発・運用タスクを利用者と確認して着手する

**未解決の問題**

- Google Drive に別メモがある場合は、Drive プラグインの再接続後に確認が必要
