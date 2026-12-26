# 引き継ぎメモ

セッションをまたいで作業を再開するための記録。**新しいものを一番上に足す。**

- 1件の区切りは行頭の `## `。書式は `.claude/rules/handover.md` に従う。
- 保存の上限は `.claude/hooks/handover-trim.sh` が持つ（最新3件）。あふれた分は `docs/agents/handover-archive.md` に自動退避される。
- 追記したら `sh .claude/hooks/handover-trim.sh` を実行して件数を整える。

---

## 2026-12-26 PR #35（端末2台登録ロック撤廃・同時接続1台制限のみへ変更）本番マージ完了

### 決めたこと
- iPhone Safari の ITP（7日間未訪問による `localStorage` 自動消去）や別ブラウザ利用で同一利用者が「3台目」と誤判定されてログイン不能になる問題を解消するため、**2台登録上限ロックを撤廃し、同時接続1台制限（先接続端末の自動停止＋異常切替検知）のみ**で運用する方針へ変更し、**PR #35**（`81f653a`）を `master` へマージ完了（GitHub Actions `security-check`・実 PostgreSQL 16・Live API 監査 25 シナリオ・Vercel ビルド全通過）。
  - [`session/route.ts`](../../src/app/api/session/route.ts): 既存の本番 DB 関数 `claim_or_heartbeat_session` の `p_max_devices` に `UNLIMITED_DEVICE_CAP`（`1_000_000`）を渡すことで、本番 Supabase への追加 SQL 実行なしで即時反映。開発フォールバック側の 2 台ブロックも撤廃。
  - [`account/page.tsx`](../../src/app/account/page.tsx)・[`admin/page.tsx`](../../src/app/admin/page.tsx)・[`AdminUserDetailView.tsx`](../../src/components/AdminUserDetailView.tsx): 「最大2台」「/2台」表記を「ログイン端末履歴」「接続端末履歴」「〇台」へ更新。
  - [`live-api-audit.mjs`](../../scripts/live-api-audit.mjs): 複数端末での切替成功（200）と先接続端末 heartbeat の `kicked`（同時接続1台制限）を検証するよう更新。
- **判断理由（Why）**: 1人が PC・スマホ・タブレット間でストレスなく続きを視聴できるようにしつつ、同時共有の抑止は同時接続1台制限と切替監視で担保するため。

### 次にやること
1. iPhone から本番サイト（https://aiueotv.vercel.app ）へログインし、端末上限エラーが出ずにそのまま入れることを確認する。
2. 課金開始前に、Stripe ダッシュボード（商品 ¥1,000/月・Webhook `https://aiueotv.vercel.app/api/webhooks/stripe`）を設定し、Vercel 本番環境変数（`STRIPE_SECRET_KEY` / `STRIPE_PRICE_ID` / `STRIPE_WEBHOOK_SECRET`）を登録して再デプロイし、決済・解約・返金の疎通確認を行う。
- 次回使うスキル: `dev-flow`

### 未解決の問題
- **未設定（意図的に保留中）**: Vercel 環境変数（Stripe 3種）、Stripe ダッシュボード設定（商品・Webhook）。
- **疎通確認待ち**: Stripe 実決済・解約・返金の受入試験。
- **運用後調整**: 実データに基づく異常視聴検知しきい値のチューニング、`promo/` 動画（31MB）のリポジトリ外退避。

## 2026-12-13 PR #34（第7回レビュー指摘 3-1〜3-5 修正＆テスト強化）本番マージ＆本番 DB・MFA 強制設定完了

### 決めたこと
- 第7回レビュー報告書（96/100点）で指摘された残存課題5項目（3-1〜3-5）をすべて解消した **PR #34**（`676b14d`）を `master` へマージ＆GitHub Actions CI（`security-check`・実 PostgreSQL 16 全20シナリオ・Live API 25シナリオ・`npm audit` 0 vulnerabilities）および Vercel 本番反映完了。さらに本番 Supabase SQL Editor にて [`20261213_review7_hardening.sql`](../../supabase/migrations/20261213_review7_hardening.sql) 適用完了（`Success. No rows returned`）、および Vercel 本番環境変数 `REQUIRE_ADMIN_MFA=true` 設定確認完了。
  - **3-1 (High)**: [`guard.ts`](../../src/lib/auth/guard.ts)・[`programs/route.ts`](../../src/app/api/programs/route.ts)・[`account/route.ts`](../../src/app/api/account/route.ts) にて、共用APIにおける管理者固有権限行使（他プレイヤー番組削除・代理番組登録・動画所有権バイパス・非プレイヤー/非紹介者管理者の操作）すべてに AAL2（MFA）を必須化。
  - **3-2 (Medium)**: [`20261213_review7_hardening.sql`](../../supabase/migrations/20261213_review7_hardening.sql) で既存無料招待トークンを `max_uses = 1`・有効期限上限 24 時間へ一括補正＋DB制約強化し、`consume_free_invite_token()` 側でも二重検証。
  - **3-3 (Medium)**: [`checkout/route.ts`](../../src/app/api/billing/checkout/route.ts) で DB 保存失敗後の Stripe 失効も失敗した場合は予約スロットを解除せず保持。
  - **3-4 (Medium)**: `resolve_payout_adjustment_atomic()` で相殺済み（`applied`）レコードの変更を `already_applied`（API 409）で拒否。
  - **3-5 (Low)**: `update_monthly_payout_snapshot_state()` 内で `admin_audit_logs` 挿入を単一トランザクション化（[`admin/payouts/route.ts`](../../src/app/api/admin/payouts/route.ts)）。
- **判断理由（Why）**: 管理者 MFA の抜け道を完全に塞ぎ、旧招待トークン・決済障害復旧・返金調整会計整合性・振込監査追跡性を本番商用レベルへ引き上げるため。

### 次にやること
1. 課金開始前に、Stripe ダッシュボード（商品 ¥1,000/月・Webhook `https://aiueotv.vercel.app/api/webhooks/stripe`）を設定し、Vercel 本番環境変数（`STRIPE_SECRET_KEY` / `STRIPE_PRICE_ID` / `STRIPE_WEBHOOK_SECRET`）を登録して再デプロイし、決済・解約・返金の疎通確認を行う。
- 次回使うスキル: `dev-flow`

### 未解決の問題
- **未設定（意図的に保留中）**: Vercel 環境変数（Stripe 3種）、Stripe ダッシュボード設定（商品・Webhook）。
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

