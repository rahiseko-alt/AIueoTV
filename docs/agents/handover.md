# 引き継ぎメモ

セッションをまたいで作業を再開するための記録。**新しいものを一番上に足す。**

- 1件の区切りは行頭の `## `。書式は `.claude/rules/handover.md` に従う。
- 保存の上限は `.claude/hooks/handover-trim.sh` が持つ（最新3件）。あふれた分は `docs/agents/handover-archive.md` に自動退避される。
- 追記したら `sh .claude/hooks/handover-trim.sh` を実行して件数を整える。

---

## 2026-12-06 フェーズ1（P0セキュリティ残課題）改修・PR作成（`feat/p0-security-hardening`）

### 決めたこと
- 再レビュー指摘のうち P0 項目に絞って小分けPR化（詳細は [`20261206_p0_security_hardening.sql`](../../supabase/migrations/20261206_p0_security_hardening.sql)・[`freeInviteToken.ts`](../../src/lib/security/freeInviteToken.ts)・[`verifyVideo.ts`](../../src/lib/bunny/verifyVideo.ts)・[`watchToken.ts`](../../src/lib/security/watchToken.ts) を参照）。
- **判断理由（Why）**: 旧 `?ref=...&invite=free` は運営の通常紹介コードから誰でも無期限無料に昇格できたため廃止し、期限・回数・失効管理つきの専用トークン（SHA-256ハッシュ保存＋原子的消費RPC）へ完全分離した。本番での署名なし動画URL返却やメモリフォールバックもフェイルクローズ（503拒否）に統一。
- **検証済み**: `npm run typecheck`・`npm run build`・`npm run test:security`（11単体テスト＋静的検査）・`node scripts/live-api-audit.mjs`（14シナリオ）すべて通過。

### 次にやること
1. PR をレビュー・マージし、Supabase SQL Editor で [`20261206_p0_security_hardening.sql`](../../supabase/migrations/20261206_p0_security_hardening.sql) を本番DBへ適用する（`check_distributed_rate_limit` / `consume_free_invite_token` / `bunny_video_uploads` / 旧 `watch_logs` 隔離）。
2. フェーズ2（P1: 削除済み番組を含む月次視聴直接集計・実決済のみの報酬分離・異常視聴検知と保留フラグ・月次確定スナップショット）に着手する。
3. フェーズ3（P1: Stripe Checkout / Webhook 連携と `payment_transactions` 自動記録）を実装する。
- 次回使うスキル: `dev-flow`

### 未解決の問題
- **未適用（運営操作待ち）**: [`20261206_p0_security_hardening.sql`](../../supabase/migrations/20261206_p0_security_hardening.sql) の本番Supabase適用。
- **未着手（フェーズ2・3）**: 報酬計算からの手動会員分離、削除番組を含む直接集計、視聴不正検知・保留フロー、Stripe実決済連携。

## 2026-12-06 セキュリティ強化・本番反映・2層引き継ぎガードレール導入（PR #17・#18 マージ）

### 決めたこと
- 詳細は PR #17・#18 と [`guard.ts`](../../src/lib/auth/guard.ts)・[`20261206_security_hardening.sql`](../../supabase/migrations/20261206_security_hardening.sql)・[`MotionLoader.tsx`](../../src/components/MotionLoader.tsx) を参照。
- **判断理由（Why）**: 旧 Vercel Blob カタログ（`catalog/programs.json`）は無認証で書き換え可能かつ `videoUrl` 露出源だったため読み込みを廃止し、Supabase `programs` テーブル単独に統一した（結果として本番は登録0件になりデモ表示のみとなるが意図通り）。
- **本番反映済み**: Supabase マイグレーション適用、Bunny Embed View Token Auth 有効化、Vercel 本番環境変数（`BUNNY_STREAM_TOKEN_AUTH_KEY` / `WATCH_TOKEN_SECRET` / `INITIAL_ADMIN_EMAIL`）＋再デプロイを完了。
- **2層引き継ぎ方式**: 骨格は [`check-handover.mjs`](../../scripts/check-handover.mjs)（`npm run test:security` / CI）で機械強制し、中身はポインタ主義・Why重視・次回スキル明記で運用する。

### 次にやること
1. 本番（https://aiueotv.vercel.app ）で Bunny エンコード完了後の実動画再生とランダムローディング表示を確認する。
2. 課金開始前に Stripe Checkout / Webhook を接続し、`payment_transactions` と `billing_source = 'stripe'` の自動同期を実装する。
- 次回使うスキル: `dev-flow`

### 未解決の問題
- **未確認**: 本番で新規登録した動画が Bunny 側「Processing video」完了後に署名付きで最後まで再生・視聴計測されるかは実機確認待ち。
- **未接続**: Stripe 決済・Webhook は未実装（現在は管理者が `manual_test` / `manual_comp` のみ切替可能）。

## 2026-12-06 ログイン画面の文言とプロフィール表示を整理（PR #14・#15 マージ）

**決めたこと**

- Googleボタンは「Googleアカウントで始める／（新規登録・ログイン）」の2行表示（PR #14）
- 権利表示は「ライセンス：運営 + プレイヤー + 紹介者 + 視聴者」（視聴者は全員）、トップ右上はアイコンのみ、マイページの名前見出しは削除（PR #15）

**次にやること**

- 本番で Googleログイン→Googleアイコン表示を確認（Supabase の URL Configuration と `avatar_url` 列追加が済んでいるか）
- マイページに名前が出なくてよいか利用者に確認済みか見直す

**未解決の問題**

- Stripe 実決済連携は未接続

