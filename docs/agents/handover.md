# 引き継ぎメモ

セッションをまたいで作業を再開するための記録。**新しいものを一番上に足す。**

- 1件の区切りは行頭の `## `。書式は `.claude/rules/handover.md` に従う。
- 保存の上限は `.claude/hooks/handover-trim.sh` が持つ（最新3件）。あふれた分は `docs/agents/handover-archive.md` に自動退避される。
- 追記したら `sh .claude/hooks/handover-trim.sh` を実行して件数を整える。

---

## 2026-12-07 PR #32（第6回レビュー 4-1〜4-4・管理者 MFA・依存脆弱性 0 件化＆CI 組込）本番マージ完了

### 決めたこと
- **PR #32** を `master` へマージ＆GitHub Actions CI（`npm audit` 0 vulnerabilities・実 PostgreSQL 16 全17シナリオ含む）・Vercel 本番反映完了（詳細は [`20261210_review6_checkout_recovery_deficit_atomic_resolve.sql`](../../supabase/migrations/20261210_review6_checkout_recovery_deficit_atomic_resolve.sql)・[`AdminMfaPanel.tsx`](../../src/components/AdminMfaPanel.tsx)・[`guard.ts`](../../src/lib/auth/guard.ts)・[`checkout/route.ts`](../../src/app/api/billing/checkout/route.ts)・[`payouts.ts`](../../src/lib/payouts.ts)・[`ci.yml`](../../.github/workflows/ci.yml) を参照）。
- **判断理由（Why）**: 第6回レビュー（94点）で残存していたコード面の公開前チェックリスト4項目（決済通信障害時の同一 `Idempotency-Key` 復旧、運営赤字マイナス収支の正確な算出・DB保存、返金調整解決の行ロック＋監査ログ単一トランザクション化、運営管理者の TOTP MFA / AAL2 必須化＋設定UI、依存ライブラリ脆弱性 0 件化＆CI 自動検査）をすべて解消し、コード面の商用公開準備を完了した。

### 次にやること
1. Supabase SQL Editor で未適用のマイグレーション SQL 7本を上から順に本番 DB へ適用する：
   - [`20261207_p0_billing_accounting.sql`](../../supabase/migrations/20261207_p0_billing_accounting.sql)
   - [`20261207_p1_billing_payout_controls.sql`](../../supabase/migrations/20261207_p1_billing_payout_controls.sql)
   - [`20261208_p0_chargeback_adjustments_locking.sql`](../../supabase/migrations/20261208_p0_chargeback_adjustments_locking.sql)
   - [`20261208_p1_operational_hardening.sql`](../../supabase/migrations/20261208_p1_operational_hardening.sql)
   - [`20261209_p0_billing_atomicity_disputes_carryover.sql`](../../supabase/migrations/20261209_p0_billing_atomicity_disputes_carryover.sql)
   - [`20261209_p2_watch_summary_pagination.sql`](../../supabase/migrations/20261209_p2_watch_summary_pagination.sql)
   - [`20261210_review6_checkout_recovery_deficit_atomic_resolve.sql`](../../supabase/migrations/20261210_review6_checkout_recovery_deficit_atomic_resolve.sql)
2. 本番（https://aiueotv.vercel.app ）で Bunny 実動画再生・視聴時間計測・管理者の二段階認証（MFA）登録（完了後 Vercel に `REQUIRE_ADMIN_MFA=true` を設定）を実機確認する。
3. 課金開始前に、Stripe テスト環境（または本番）で決済・解約・返金の疎通検証を行い、Vercel 本番環境変数（`STRIPE_SECRET_KEY` / `STRIPE_PRICE_ID` / `STRIPE_WEBHOOK_SECRET`）を登録して再デプロイする。
- 次回使うスキル: `dev-flow`

### 未解決の問題
- **未適用（運営操作待ち）**: 上記 20261207〜20261210 のマイグレーション SQL 7本の本番 Supabase 適用。
- **未設定（意図的に保留中）**: Stripe ダッシュボード設定（商品・Webhook）、Vercel 環境変数登録（Stripe 3種および MFA 登録後の `REQUIRE_ADMIN_MFA=true`）。
- **実機確認待ち**: Bunny 実動画再生・視聴計測、Stripe 実決済・解約・返金の受入試験。
- **運用後調整**: 実データに基づく異常視聴検知しきい値のチューニング、`promo/` 動画（31MB）のリポジトリ外退避。

## 2026-12-07 PR #29・#30・#31（第5回レビュー 4-1〜4-6 ＋ サイドレビュー画面高5件・N1〜N3・D03 全件修正）本番マージ完了

### 決めたこと
- **PR #29（画面側高5件）**、**PR #30（決済・会計 P0/P1＋N1〜N3）**、**PR #31（1,000件上限ページネーション残存解消＋`schema.sql` 4時間上限同期）** をすべて `master` へマージ＆GitHub Actions CI（実 PostgreSQL 16 全14シナリオ含む）・Vercel 本番反映完了（詳細は [`LocalQrCode.tsx`](../../src/components/LocalQrCode.tsx)・[`redirect.ts`](../../src/lib/security/redirect.ts)・[`20261209_p0_billing_atomicity_disputes_carryover.sql`](../../supabase/migrations/20261209_p0_billing_atomicity_disputes_carryover.sql)・[`20261209_p2_watch_summary_pagination.sql`](../../supabase/migrations/20261209_p2_watch_summary_pagination.sql)・[`pg-real-db-audit.mjs`](../../scripts/pg-real-db-audit.mjs) を参照）。
- **判断理由（Why）**: 第5回レビュー（92点）で残存していた商用公開ブロッカー（Checkout 作成競合・DB保存失敗時未失効、監査ログ失敗による返金調整消失、確定後遅延入金未調整、未回収残高の翌月繰越欠如、チャージバック通知順逆転での過大復元、1,000件上限残存）とサイドレビュー指摘（外部QR API への無料招待トークン送信、制御文字オープンリダイレクト、`past_due` 二重課金、管理操作の確認なし実行、Stripe Basil `payment_intent` 突合、過去月返金での今月分誤停止、異常通知200返却、`schema.sql` 8時間退行）をすべて単一トランザクション SQL・状態機械・クライアント防御へ落とし込み、実 PostgreSQL 16 上で14シナリオ自動検証した。

### 次にやること
1. Supabase SQL Editor で未適用のマイグレーション SQL 6本を上から順に本番 DB へ適用する：
   - [`20261207_p0_billing_accounting.sql`](../../supabase/migrations/20261207_p0_billing_accounting.sql)
   - [`20261207_p1_billing_payout_controls.sql`](../../supabase/migrations/20261207_p1_billing_payout_controls.sql)
   - [`20261208_p0_chargeback_adjustments_locking.sql`](../../supabase/migrations/20261208_p0_chargeback_adjustments_locking.sql)
   - [`20261208_p1_operational_hardening.sql`](../../supabase/migrations/20261208_p1_operational_hardening.sql)
   - [`20261209_p0_billing_atomicity_disputes_carryover.sql`](../../supabase/migrations/20261209_p0_billing_atomicity_disputes_carryover.sql)
   - [`20261209_p2_watch_summary_pagination.sql`](../../supabase/migrations/20261209_p2_watch_summary_pagination.sql)
2. 本番（https://aiueotv.vercel.app ）で Bunny 実動画再生・視聴計測・ローカル QR 招待トークン発行・管理画面の月次締めパネル（確認ダイアログ含む）を実機確認する。
3. 課金開始の準備ができたら、Stripe ダッシュボード（商品 ¥1,000/月・Webhook `https://aiueotv.vercel.app/api/webhooks/stripe`）と Vercel 本番環境変数（`STRIPE_SECRET_KEY` / `STRIPE_PRICE_ID` / `STRIPE_WEBHOOK_SECRET`）を登録して再デプロイする。
- 次回使うスキル: `dev-flow`

### 未解決の問題
- **未適用（運営操作待ち）**: 上記 20261207〜20261209 のマイグレーション SQL 6本の本番 Supabase 適用。
- **未設定（意図的に保留中）**: Stripe ダッシュボード設定（商品・Webhook）および Vercel 環境変数登録。
- **P2（運用後調整／要方針判断）**: 管理者 MFA（二段階認証）必須化、実データに基づく異常視聴検知しきい値のチューニング、`promo/` 動画（31MB）のリポジトリ外退避。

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

