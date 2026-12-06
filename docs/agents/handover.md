# 引き継ぎメモ

セッションをまたいで作業を再開するための記録。**新しいものを一番上に足す。**

- 1件の区切りは行頭の `## `。書式は `.claude/rules/handover.md` に従う。
- 保存の上限は `.claude/hooks/handover-trim.sh` が持つ（最新3件）。あふれた分は `docs/agents/handover-archive.md` に自動退避される。
- 追記したら `sh .claude/hooks/handover-trim.sh` を実行して件数を整える。

---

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

## 2026-12-06 フェーズ2（P1報酬集計厳密化・異常視聴検知・月次締め確定）PR作成（`feat/p1-payout-integrity`）

### 決めたこと
- PR #21（フェーズ1: P0）を `master` へマージ済み。続いてフェーズ2（P1）を小分けPR化（詳細は [`payouts.ts`](../../src/lib/payouts.ts)・[`watchAnomaly.ts`](../../src/lib/security/watchAnomaly.ts)・[`admin/payouts/route.ts`](../../src/app/api/admin/payouts/route.ts)・[`AdminMonthlyClosePanel.tsx`](../../src/components/AdminMonthlyClosePanel.tsx)・[`20261206_p1_payout_integrity.sql`](../../supabase/migrations/20261206_p1_payout_integrity.sql) を参照）。
- **判断理由（Why）**: 手動・テスト会員が売上・報酬原資に混在していた問題と、月途中の番組削除で視聴実績が消える問題を根本解消するため、本番計算は Stripe 検証済会員（または `payment_transactions` の `paid` 実績）のみ・対象月の `watch_logs` 直接集計へ統一。さらに1日有効視聴上限を8時間→4時間へ引き締め、異常視聴パターンを検知して支払い前保留（`payoutHold`）に回す仕組みと、イミュータブルな月次確定スナップショット／振込管理を実装した。
- **検証済み**: `npm run typecheck`・`npm run build`・`npm run test:security`（17 APIルート静的検査＋14単体テスト）・`node scripts/live-api-audit.mjs`（15シナリオ）すべて通過。

### 次にやること
1. フェーズ2 PR をレビュー・マージし、Supabase SQL Editor で [`20261206_p0_security_hardening.sql`](../../supabase/migrations/20261206_p0_security_hardening.sql) と [`20261206_p1_payout_integrity.sql`](../../supabase/migrations/20261206_p1_payout_integrity.sql) を本番DBへ適用する。
2. フェーズ3（P1: Stripe Checkout / Webhook 連携、`payment_transactions` 自動記録・返金/解約同期）に着手する。
3. 本番（https://aiueotv.vercel.app ）で Bunny 実動画再生・ランダムローディング・専用無料招待トークン・月次締め画面を実機確認する。
- 次回使うスキル: `dev-flow`

### 未解決の問題
- **未適用（運営操作待ち）**: `20261206_p0_security_hardening.sql` および `20261206_p1_payout_integrity.sql` の本番Supabase適用。
- **未着手（フェーズ3）**: Stripe Checkout / Webhook の実決済連携。

