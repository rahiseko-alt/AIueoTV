# 引き継ぎメモ

セッションをまたいで作業を再開するための記録。**新しいものを一番上に足す。**

- 1件の区切りは行頭の `## `。書式は `.claude/rules/handover.md` に従う。
- 保存の上限は `.claude/hooks/handover-trim.sh` が持つ（最新3件）。あふれた分は `docs/agents/handover-archive.md` に自動退避される。
- 追記したら `sh .claude/hooks/handover-trim.sh` を実行して件数を整える。

---

## 2026-12-06 フェーズ3（Stripe連携）＋20シナリオ二面ブラインドテスト検出P0/P1修正（PR #23）

### 決めたこと
- PR #21（P0）・PR #22（P1報酬厳密化）を `master` へマージ後、フェーズ3（Stripe Checkout・Portal・Webhook）を PR #23（`feat/p1-stripe-billing`）で実装。
- 致命的バッドシナリオ20件の二面ブラインドテスト（コードのみ監査 × ブラウザ操作のみ検証）を実施し、検出された **P0（BS-06）＋P1（BS-05/07/09/12/14/16/20）** をすべて PR #23 に追加修正した：
  - **BS-06/BS-05**: `stripe_webhook_events` 全イベント冪等テーブル追加、`charge.refunded` での元請求月紐づけ＋全額返金自動解約、`admin/payouts` での `paid - refunded` 純額計算＆実決済0件時の架空売上フォールバック廃止。
  - **BS-07**: [`watchAccess.ts`](../../src/lib/auth/watchAccess.ts) と紹介者系API（`partner/summary`・`account`・`bootstrap`）を `billing_source === 'stripe'` 限定に統一。
  - **BS-09/BS-12**: 異常検知を DB 側全件集計 RPC `get_monthly_viewer_player_watch_summary` へ変更し、`PATCH /api/admin/payouts` に未解除 `payoutHold` の409拒否・未来月確定400拒否を追加。
  - **BS-14/BS-16/BS-20**: 未エンコード動画の仮尺上限600秒クランプ、本番での Bunny 設定欠損・`/api/session` RPC欠損時503フェイルクローズ、[`PlatformContext.tsx`](../../src/context/PlatformContext.tsx) の本番モックフォールバック禁止。
- **検証済み**: `npm run typecheck`・`npm run build`・`npm run test:security`（20 APIルート静的検査＋16単体テスト）・`node scripts/live-api-audit.mjs`（16シナリオ＋返金自動解約/純額除外）すべて通過。

### 次にやること
1. PR #23 をレビュー・マージする。
2. Supabase SQL Editor で3本の冪等マイグレーションを順に適用する：
   - [`20261206_p0_security_hardening.sql`](../../supabase/migrations/20261206_p0_security_hardening.sql)
   - [`20261206_p1_payout_integrity.sql`](../../supabase/migrations/20261206_p1_payout_integrity.sql)
   - [`20261206_p1_stripe_billing.sql`](../../supabase/migrations/20261206_p1_stripe_billing.sql)
3. Vercel 本番環境変数へ Stripe 本番キー（`STRIPE_SECRET_KEY` / `STRIPE_PRICE_ID` / `STRIPE_WEBHOOK_SECRET`）を設定し、Stripe Dashboard に Webhook URL（`https://aiueotv.vercel.app/api/webhooks/stripe`）を登録する。
- 次回使うスキル: `dev-flow`

### 未解決の問題
- **未適用（運営操作待ち）**: 上記3本の SQL マイグレーション本番適用、および Stripe 本番キー・Webhook 登録。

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

