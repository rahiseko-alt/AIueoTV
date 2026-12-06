# 引き継ぎメモ

セッションをまたいで作業を再開するための記録。**新しいものを一番上に足す。**

- 1件の区切りは行頭の `## `。書式は `.claude/rules/handover.md` に従う。
- 保存の上限は `.claude/hooks/handover-trim.sh` が持つ（最新3件）。あふれた分は `docs/agents/handover-archive.md` に自動退避される。
- 追記したら `sh .claude/hooks/handover-trim.sh` を実行して件数を整える。

---

## 2026-12-07 フェーズB（P1運用整合性・異常系テスト拡充）PR作成（`fix/p1-billing-payout-controls`）

### 決めたこと
- PR #24（フェーズA: P0 決済・会計整合性修正）を `master` へマージ完了。続いて第3回レビューの P1 指摘をすべて解消するフェーズB PR を作成（詳細は [`20261207_p1_billing_payout_controls.sql`](../../supabase/migrations/20261207_p1_billing_payout_controls.sql)・[`admin/payouts/route.ts`](../../src/app/api/admin/payouts/route.ts)・[`webhooks/stripe/route.ts`](../../src/app/api/webhooks/stripe/route.ts)・[`stripe/server.ts`](../../src/lib/stripe/server.ts)・[`checkout/route.ts`](../../src/app/api/billing/checkout/route.ts)・[`AdminMonthlyClosePanel.tsx`](../../src/components/AdminMonthlyClosePanel.tsx) を参照）。
- **判断理由（Why）**: 当月途中での不可逆な確定、未振込残存での振込完了登録、確定後の返金・チャージバックの記録漏れ、`past_due` の無課金視聴抜け道、および複数タブ同時 Checkout による重複契約をすべて防ぐため。`past_due` はフェイルクローズ（即時停止・Stripe 自動リトライ成功で自動復帰）を明示仕様とした。
- **検証済み**: `npm run typecheck`・`npm run build`・`npm run test:security`（20 API ルート静的検査＋19単体テスト）・`node scripts/live-api-audit.mjs`（21シナリオ：当月確定拒否・未振込完了拒否・順序逆転防止・`past_due`停止・確定後返金＆チャージバック調整記録を含む）すべて通過。

### 次にやること
1. フェーズB PR（`fix/p1-billing-payout-controls`）をレビュー・マージする。
2. Supabase SQL Editor で [`20261207_p0_billing_accounting.sql`](../../supabase/migrations/20261207_p0_billing_accounting.sql) と [`20261207_p1_billing_payout_controls.sql`](../../supabase/migrations/20261207_p1_billing_payout_controls.sql) の2本を本番 DB へ適用する。
3. 本番（https://aiueotv.vercel.app ）で実機確認後、課金開始直前に Stripe ダッシュボード設定・Vercel 環境変数登録を実施する。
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

## 2026-12-06 PR #21〜#23 本番マージ・Supabase SQL 3本適用完了（Stripe設定は保留方針）

### 決めたこと
- PR #21（P0セキュリティ）・PR #22（P1報酬厳密化・月次締め）・PR #23（Stripe連携コード＋20シナリオ二面ブラインドテストP0/P1修正）をすべて `master` へマージ＆Vercel 本番反映完了。
- **本番DB適用済み**: Supabase SQL Editor で [`20261206_p0_security_hardening.sql`](../../supabase/migrations/20261206_p0_security_hardening.sql)・[`20261206_p1_payout_integrity.sql`](../../supabase/migrations/20261206_p1_payout_integrity.sql)・[`20261206_p1_stripe_billing.sql`](../../supabase/migrations/20261206_p1_stripe_billing.sql) の3本を実行完了。
- **方針（Why）**: 利用者指示により、**Stripe のダッシュボード設定（商品・Webhook登録）と Vercel 環境変数登録はまだ行わない**（課金開始直前に実施する。コードは未設定時に503フェイルクローズするため試験運用には支障なし）。

### 次にやること
1. 本番（https://aiueotv.vercel.app ）で Bunny 実動画再生・視聴計測・専用無料招待トークン発行・管理画面の月次締めパネルを実機確認する。
2. 課金開始の準備ができたら、Stripe ダッシュボード（商品 ¥1,000/月・Webhook `https://aiueotv.vercel.app/api/webhooks/stripe`）を作成し、Vercel 本番環境変数へ `STRIPE_SECRET_KEY` / `STRIPE_PRICE_ID` / `STRIPE_WEBHOOK_SECRET` を登録して再デプロイする。
- 次回使うスキル: `dev-flow`

### 未解決の問題
- **未設定（意図的に保留中）**: Stripe ダッシュボード設定（商品・Webhook）および Vercel 環境変数（`STRIPE_SECRET_KEY` / `STRIPE_PRICE_ID` / `STRIPE_WEBHOOK_SECRET`）はまだ未登録。
- **未確認**: 本番での実動画再生・視聴計測・専用無料招待トークンの実機動作確認。

