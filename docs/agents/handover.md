# 引き継ぎメモ

セッションをまたいで作業を再開するための記録。**新しいものを一番上に足す。**

- 1件の区切りは行頭の `## `。書式は `.claude/rules/handover.md` に従う。
- 保存の上限は `.claude/hooks/handover-trim.sh` が持つ（最新3件）。あふれた分は `docs/agents/handover-archive.md` に自動退避される。
- 追記したら `sh .claude/hooks/handover-trim.sh` を実行して件数を整える。

---

## 2026-12-26 PR #36（無料会員の月間視聴上限：月10時間・600分）本番マージ完了

### 決めたこと
- Bunny Stream へチャージして無料テスト運用を行う方針に合わせ、**無料会員（2週間無料・無料招待・手動 comp 等）に対して月間 10 時間（600分 / 36,000秒）の視聴上限**を導入する **PR #36**（`5ff2116`）を `master` へマージ完了（GitHub Actions `security-check`・単体テスト 29/29・Live API 監査 26/26・実 PostgreSQL 16・Vercel ビルド全通過）。Stripe 有料会員と運営管理者は対象外。
  - [`watchAccess.ts`](../../src/lib/auth/watchAccess.ts)・[`guard.ts`](../../src/lib/auth/guard.ts): `isSubjectToFreeMonthlyWatchLimit`・`checkFreeMemberMonthlyWatchQuota`（`watch_logs` 当月 JST 合計をページネーション集計・DB 障害時 fail-closed 503・環境変数 `FREE_MEMBER_MONTHLY_WATCH_LIMIT_MINUTES` で後日変更可）を実装。本番 DB への追加 SQL マイグレーション不要。
  - [`playback/route.ts`](../../src/app/api/programs/%5Bid%5D/playback/route.ts)・[`watch/route.ts`](../../src/app/api/watch/route.ts): 再生開始時・視聴心拍時の二段ガードで上限到達時に `403`（`free-monthly-limit-exceeded`）または `freeLimitReached: true` を返却。
  - [`page.tsx`](../../src/app/page.tsx)・[`account/page.tsx`](../../src/app/account/page.tsx): 上限到達時に動画・Bunny iframe を即停止して翌月1日リセットの案内を表示、アカウント画面の視聴履歴にも `/ 600分（無料枠：月10時間まで）` を表示。
- **判断理由（Why）**: 無料テスト協力者を招待しつつ、1人あたりの Bunny Stream 配信コスト（最大約45円/月）を確実に上限管理するため。

### 次にやること
1. Bunny ダッシュボード（https://dash.bunny.net ）でプリペイドチャージ（例：\$10・自動チャージ OFF）してアカウントを有効化し、Player Studio から講座動画3本をアップロード＆無料招待 QR でテスト運用を開始する。
2. 課金開始前に、Stripe ダッシュボード（商品 ¥1,000/月・Webhook `https://aiueotv.vercel.app/api/webhooks/stripe`）を設定し、Vercel 本番環境変数（`STRIPE_SECRET_KEY` / `STRIPE_PRICE_ID` / `STRIPE_WEBHOOK_SECRET`）を登録して再デプロイし、決済・解約・返金の疎通確認を行う。
- 次回使うスキル: `dev-flow`

### 未解決の問題
- **作業待ち**: Bunny.net のチャージ有効化（12/30 ごろのトライアルデータ削除期限前に実施）と動画アップロード。
- **未設定（意図的に保留中）**: Vercel 環境変数（Stripe 3種）、Stripe ダッシュボード設定（商品・Webhook）。
- **疎通確認待ち**: Stripe 実決済・解約・返金の受入試験。
- **運用後調整**: 実データに基づく異常視聴検知しきい値のチューニング、`promo/` 動画（31MB）のリポジトリ外退避。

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

