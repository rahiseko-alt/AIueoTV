# 引き継ぎメモ

セッションをまたいで作業を再開するための記録。**新しいものを一番上に足す。**

- 1件の区切りは行頭の `## `。書式は `.claude/rules/handover.md` に従う。
- 保存の上限は `.claude/hooks/handover-trim.sh` が持つ（最新3件）。あふれた分は `docs/agents/handover-archive.md` に自動退避される。
- 追記したら `sh .claude/hooks/handover-trim.sh` を実行して件数を整える。

---

## 2026-12-07 PR #26・#28（第4回レビュー P0/P1 全件修正＋実 PostgreSQL 16 CI テスト）本番マージ完了

### 決めたこと
- **PR #26（P0）** と **PR #28（P1）** をすべて `master` へマージ＆GitHub Actions CI（実 PostgreSQL 16 サービス含む）・Vercel 本番反映完了（詳細は [`20261208_p0_chargeback_adjustments_locking.sql`](../../supabase/migrations/20261208_p0_chargeback_adjustments_locking.sql)・[`20261208_p1_operational_hardening.sql`](../../supabase/migrations/20261208_p1_operational_hardening.sql)・[`pg-real-db-audit.mjs`](../../scripts/pg-real-db-audit.mjs)・[`webhooks/stripe/route.ts`](../../src/app/api/webhooks/stripe/route.ts)・[`admin/payouts/route.ts`](../../src/app/api/admin/payouts/route.ts)・[`billing/checkout/route.ts`](../../src/app/api/billing/checkout/route.ts) を参照）。
- **判断理由（Why）**: 第4回独立レビュー（89点）および追加レビューで指摘された P0/P1 全件（リアル Dispute からの `provider_charge_id` 会員特定・未特定時500再送・勝訴復元、確定後返金調整の受取人別翌月相殺＋外部回収／運営負担確定、`pg_advisory_xact_lock` による月次締め×返金排他、古い通知の契約ID上書き防止＋`trialing`/`incomplete` フェイルクローズ、未完了 Checkout Session 永続管理、SQL 集計 RPC ページネーション、振込更新の行ロック RPC、招待トークン消費＋権限付与の単一トランザクション化、`watch/route.ts` 旧インメモリフォールバック削除）を解消し、実 PostgreSQL 16 上の2接続並列競合テスト8シナリオを含む全自動検査を CI 化した。

### 次にやること
1. Supabase SQL Editor で未適用のマイグレーション SQL 4本を順に本番 DB へ適用する：[`20261207_p0_billing_accounting.sql`](../../supabase/migrations/20261207_p0_billing_accounting.sql) → [`20261207_p1_billing_payout_controls.sql`](../../supabase/migrations/20261207_p1_billing_payout_controls.sql) → [`20261208_p0_chargeback_adjustments_locking.sql`](../../supabase/migrations/20261208_p0_chargeback_adjustments_locking.sql) → [`20261208_p1_operational_hardening.sql`](../../supabase/migrations/20261208_p1_operational_hardening.sql)。
2. 本番（https://aiueotv.vercel.app ）で Bunny 実動画再生・視聴計測・専用無料招待トークン発行・管理画面の月次締めパネルを実機確認する。
3. 課金開始の準備ができたら、Stripe ダッシュボード（商品 ¥1,000/月・Webhook `https://aiueotv.vercel.app/api/webhooks/stripe`）と Vercel 本番環境変数（`STRIPE_SECRET_KEY` / `STRIPE_PRICE_ID` / `STRIPE_WEBHOOK_SECRET`）を登録して再デプロイする。
- 次回使うスキル: `dev-flow`

### 未解決の問題
- **未適用（運営操作待ち）**: 上記 20261207〜20261208 のマイグレーション SQL 4本の本番 Supabase 適用。
- **未設定（意図的に保留中）**: Stripe ダッシュボード設定（商品・Webhook）および Vercel 環境変数登録。
- **P2（運用後調整／要方針判断）**: 実データに基づく異常視聴検知しきい値のチューニング、管理者 MFA（二段階認証）必須化、`promo/` 動画（31MB）のリポジトリ外退避。

## 2026-12-07 PR #24・#25（第3回レビュー P0/P1 決済・会計整合性修正）本番マージ完了

### 決めたこと
- **PR #24（フェーズA: P0）** と **PR #25（フェーズB: P1）** をすべて `master` へマージ＆Vercel 本番反映完了（詳細は [`20261207_p0_billing_accounting.sql`](../../supabase/migrations/20261207_p0_billing_accounting.sql)・[`20261207_p1_billing_payout_controls.sql`](../../supabase/migrations/20261207_p1_billing_payout_controls.sql)・[`webhooks/stripe/route.ts`](../../src/app/api/webhooks/stripe/route.ts)・[`admin/payouts/route.ts`](../../src/app/api/admin/payouts/route.ts)・[`payouts.ts`](../../src/lib/payouts.ts) を参照）。
- **判断理由（Why）**: 第3回独立レビューで指摘された P0/P1 決済・会計欠陥（Webhook 非トランザクション、部分返金二重計上、純額未反映、解約後過去売上消失、DB障害時サイレント通過、当月確定許可、未振込残存での完了許可、確定後返金・チャージバック未記録、`past_due`未定義、多重Checkout）をすべて解消し、21シナリオのライブ API 監査＋19単体テストで検証した。

### 次にやること
1. Supabase SQL Editor で [`20261207_p0_billing_accounting.sql`](../../supabase/migrations/20261207_p0_billing_accounting.sql) と [`20261207_p1_billing_payout_controls.sql`](../../supabase/migrations/20261207_p1_billing_payout_controls.sql) の2本を順に本番 DB へ適用する。
2. 本番（https://aiueotv.vercel.app ）で Bunny 実動画再生・視聴計測・専用無料招待トークン発行・管理画面の月次締めパネルを実機確認する。
3. 課金開始の準備ができたら、Stripe ダッシュボード（商品 ¥1,000/月・Webhook `https://aiueotv.vercel.app/api/webhooks/stripe`）と Vercel 本番環境変数（`STRIPE_SECRET_KEY` / `STRIPE_PRICE_ID` / `STRIPE_WEBHOOK_SECRET`）を登録して再デプロイする。
- 次回使うスキル: `dev-flow`

### 未解決の問題
- **未適用（運営操作待ち）**: [`20261207_p0_billing_accounting.sql`](../../supabase/migrations/20261207_p0_billing_accounting.sql) および [`20261207_p1_billing_payout_controls.sql`](../../supabase/migrations/20261207_p1_billing_payout_controls.sql) の本番 Supabase 適用。
- **未設定（意図的に保留中）**: Stripe ダッシュボード設定（商品・Webhook）および Vercel 環境変数登録。
- **P2（運用後調整）**: 実データに基づく異常視聴検知しきい値のチューニング。

## 2026-12-07 フェーズA（P0決済・会計整合性修正）PR作成（`fix/p0-billing-accounting-integrity`）

### 決めたこと
- 第3回独立レビューの P0（Critical）指摘5件を修正する小分け PR を作成（詳細は [`20261207_p0_billing_accounting.sql`](../../supabase/migrations/20261207_p0_billing_accounting.sql)・[`webhooks/stripe/route.ts`](../../src/app/api/webhooks/stripe/route.ts)・[`payouts.ts`](../../src/lib/payouts.ts)・[`pagination.ts`](../../src/lib/supabase/pagination.ts)・[`admin/payouts/route.ts`](../../src/app/api/admin/payouts/route.ts) を参照）。
- **判断理由（Why）**: 旧 Stripe Webhook は処理済み記録を先行登録していたため DB 障害時に再送が捨てられ、部分返金は累積額を二重計上し、報酬計算は実純額ではなく一律 ¥1,000 かつ現在継続中会員のみを対象にしていた。これらを単一トランザクション RPC・返金差分計上・ユーザー別純額ベース計算・過去月売上と現契約状態の分離・DB取得失敗時フェイルクローズ＆SQL集計化で根本解消した。
- **検証済み**: `npm run typecheck`・`npm run build`・`npm run test:security`（20 API ルート静的検査＋19単体テスト）・`node scripts/live-api-audit.mjs`（19シナリオ、DB障害再送復旧・複数部分返金・解約後過去売上維持・DB障害500拒否を含む）すべて通過。

### 次にやること
1. フェーズA PR（`fix/p0-billing-accounting-integrity`）をレビュー・マージし、Supabase SQL Editor で [`20261207_p0_billing_accounting.sql`](../../supabase/migrations/20261207_p0_billing_accounting.sql) を本番 DB へ適用する。
2. フェーズB（P1 運用整合性：当月確定禁止・全受取人振込確認・確定後返金調整・Webhook `past_due`/多重Checkout対策・異常系テスト拡充）の PR を作成する。
3. 本番（https://aiueotv.vercel.app ）で実機確認後、課金開始直前に Stripe ダッシュボード設定と Vercel 環境変数登録を実施する。
- 次回使うスキル: `dev-flow`

### 未解決の問題
- **未適用（マージ後）**: [`20261207_p0_billing_accounting.sql`](../../supabase/migrations/20261207_p0_billing_accounting.sql) の本番 Supabase 適用。
- **未着手（フェーズB: P1）**: 当月途中確定禁止、全受取人振込完了確認、確定後返金・チャージバック調整、多重 Checkout 防止。
- **未設定（意図的に保留中）**: Stripe ダッシュボード設定および Vercel 環境変数登録。

