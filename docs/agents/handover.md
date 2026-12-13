# 引き継ぎメモ

セッションをまたいで作業を再開するための記録。**新しいものを一番上に足す。**

- 1件の区切りは行頭の `## `。書式は `.claude/rules/handover.md` に従う。
- 保存の上限は `.claude/hooks/handover-trim.sh` が持つ（最新3件）。あふれた分は `docs/agents/handover-archive.md` に自動退避される。
- 追記したら `sh .claude/hooks/handover-trim.sh` を実行して件数を整える。

---

## 2026-12-13 PR #34（第7回レビュー指摘 3-1〜3-5 修正＆テスト強化）本番マージ完了

### 決めたこと
- 第7回レビュー報告書（96/100点）で指摘された残存課題5項目（3-1〜3-5）をすべて解消した **PR #34**（`676b14d`）を `master` へマージ＆GitHub Actions CI（`security-check`・実 PostgreSQL 16 全20シナリオ・Live API 25シナリオ・`npm audit` 0 vulnerabilities）および Vercel 本番反映完了。
  - **3-1 (High)**: [`guard.ts`](../../src/lib/auth/guard.ts)・[`programs/route.ts`](../../src/app/api/programs/route.ts)・[`account/route.ts`](../../src/app/api/account/route.ts) にて、共用APIにおける管理者固有権限行使（他プレイヤー番組削除・代理番組登録・動画所有権バイパス・非プレイヤー/非紹介者管理者の操作）すべてに AAL2（MFA）を必須化。
  - **3-2 (Medium)**: [`20261213_review7_hardening.sql`](../../supabase/migrations/20261213_review7_hardening.sql) で既存無料招待トークンを `max_uses = 1`・有効期限上限 24 時間へ一括補正＋DB制約強化し、`consume_free_invite_token()` 側でも二重検証。
  - **3-3 (Medium)**: [`checkout/route.ts`](../../src/app/api/billing/checkout/route.ts) で DB 保存失敗後の Stripe 失効も失敗した場合は予約スロットを解除せず保持。
  - **3-4 (Medium)**: `resolve_payout_adjustment_atomic()` で相殺済み（`applied`）レコードの変更を `already_applied`（API 409）で拒否。
  - **3-5 (Low)**: `update_monthly_payout_snapshot_state()` 内で `admin_audit_logs` 挿入を単一トランザクション化（[`admin/payouts/route.ts`](../../src/app/api/admin/payouts/route.ts)）。
- **判断理由（Why）**: 管理者 MFA の抜け道を完全に塞ぎ、旧招待トークン・決済障害復旧・返金調整会計整合性・振込監査追跡性を本番商用レベルへ引き上げるため。

### 次にやること
1. 本番 Supabase SQL Editor にて新規マイグレーション [`20261213_review7_hardening.sql`](../../supabase/migrations/20261213_review7_hardening.sql)（1本）を適用する。
2. Vercel 本番環境変数に `REQUIRE_ADMIN_MFA=true` を登録して再デプロイする（管理者本人は MFA 登録済のため即時強制可能）。
3. 課金開始前に、Stripe ダッシュボード（商品 ¥1,000/月・Webhook `https://aiueotv.vercel.app/api/webhooks/stripe`）を設定し、Vercel 本番環境変数（`STRIPE_SECRET_KEY` / `STRIPE_PRICE_ID` / `STRIPE_WEBHOOK_SECRET`）を登録して再デプロイし、決済・解約・返金の疎通確認を行う。
- 次回使うスキル: `dev-flow`

### 未解決の問題
- **未適用（運営操作待ち）**: [`20261213_review7_hardening.sql`](../../supabase/migrations/20261213_review7_hardening.sql) の本番 Supabase 適用。
- **未設定（意図的に保留中）**: Vercel 環境変数（`REQUIRE_ADMIN_MFA=true` および Stripe 3種）、Stripe ダッシュボード設定（商品・Webhook）。
- **疎通確認待ち**: Stripe 実決済・解約・返金の受入試験。
- **運用後調整**: 実データに基づく異常視聴検知しきい値のチューニング、`promo/` 動画（31MB）のリポジトリ外退避。

## 2026-12-13 本番実機確認完了＆PR #33（無料招待QR 1回限り・24時間固定）本番マージ完了

### 決めたこと
- 本番サイト（`https://aiueotv.vercel.app`）での実機確認全項目（運営管理者 TOTP MFA / AAL2 登録・Bunny 実動画再生＆視聴時間計測＆同時接続制御・自己視聴の報酬除外・ローカル QR 発行・管理画面の月次締めパネル＆当月途中確定ロック）を完了。
- 実機確認を踏まえ、運営専用の無料招待 QR を **1回限り（使い回し不可）・24時間有効** に完全固定した **PR #33** を `master` へマージ＆Vercel 本番反映完了（[`route.ts`](../../src/app/api/admin/invite-tokens/route.ts)・[`page.tsx`](../../src/app/partner/page.tsx)・[`system-security-check.mjs`](../../scripts/system-security-check.mjs)・[`live-api-audit.mjs`](../../scripts/live-api-audit.mjs)）。
- **判断理由（Why）**: 無料招待リンクの回数・期限の誤設定による使い回しリスクを UI・サーバー双方でゼロにするため。

### 次にやること
1. 課金開始前に、Stripe ダッシュボード（商品 ¥1,000/月・Webhook `https://aiueotv.vercel.app/api/webhooks/stripe`）を設定し、Vercel 本番環境変数（`STRIPE_SECRET_KEY` / `STRIPE_PRICE_ID` / `STRIPE_WEBHOOK_SECRET` および `REQUIRE_ADMIN_MFA=true`）を登録して再デプロイし、決済・解約・返金の疎通確認を行う。
- 次回使うスキル: `dev-flow`

### 未解決の問題
- **未設定（意図的に保留中）**: Vercel 環境変数（Stripe 3種および `REQUIRE_ADMIN_MFA=true` ※現在の管理者本人は MFA 登録済のため既に自動有効）、Stripe ダッシュボード設定（商品・Webhook）。
- **疎通確認待ち**: Stripe 実決済・解約・返金の受入試験。
- **運用後調整**: 実データに基づく異常視聴検知しきい値のチューニング、`promo/` 動画（31MB）のリポジトリ外退避。

## 2026-12-13 本番 Supabase DB への未適用マイグレーション SQL 7本適用完了

### 決めたこと
- 本番 Supabase SQL Editor にて、`20261207_p0_billing_accounting.sql` 〜 `20261210_review6_checkout_recovery_deficit_atomic_resolve.sql` の **未適用マイグレーション SQL 7本をすべて順に適用完了**。
- **判断理由（Why）**: PR #24〜#32 で実装した決済・会計・チャージバック状態管理・月次確定トランザクション・ページネーション・Checkout 原子化・運営赤字管理・返金調整原子解決の SQL 定義をすべて本番 DB へ同期し、コードと本番 DB の乖離を完全に解消した。

### 次にやること
1. 本番（https://aiueotv.vercel.app ）で実機確認を行う：Bunny 実動画再生・視聴時間計測・ローカル QR 招待トークン発行・管理画面の月次締めパネル（確認ダイアログ含む）、および `/account` のアカウント設定から運営管理者の二段階認証（MFA / TOTP）を登録（登録後に Vercel 環境変数 `REQUIRE_ADMIN_MFA=true` を設定）。
2. 課金開始前に、Stripe テスト環境（または本番）で決済・解約・返金の疎通検証を行い、Stripe ダッシュボード（商品 ¥1,000/月・Webhook `https://aiueotv.vercel.app/api/webhooks/stripe`）と Vercel 本番環境変数（`STRIPE_SECRET_KEY` / `STRIPE_PRICE_ID` / `STRIPE_WEBHOOK_SECRET`）を登録して再デプロイする。
- 次回使うスキル: `dev-flow`

### 未解決の問題
- **未設定（意図的に保留中）**: Stripe ダッシュボード設定（商品・Webhook）、Vercel 環境変数登録（Stripe 3種および MFA 登録後の `REQUIRE_ADMIN_MFA=true`）。
- **実機確認待ち**: Bunny 実動画再生・視聴計測、Stripe 実決済・解約・返金の受入試験。
- **運用後調整**: 実データに基づく異常視聴検知しきい値のチューニング、`promo/` 動画（31MB）のリポジトリ外退避。

