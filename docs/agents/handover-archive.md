# 引き継ぎメモ・保管庫

handover.md の保存上限（3 件）を超えて押し出された古いメモを、消さずにここへ移す。
会話開始時には読み込まれない。過去の経緯を掘り返すときだけ開く。新しいものを一番上に来るよう足す。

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

## 2026-12-06 認証をGoogleアカウントのみに統一（PR #12・#13 マージ）

**決めたこと**

- Google OAuth をメイン認証にし（PR #12）、PR #13 で右上「ログイン」ボタンとメール登録・ログイン導線を削除してGoogleのみに統一。ボタン文言は「Googleアカウントで始める（新規登録・ログイン）」
- メール登録済みの既存アカウントは画面から入れなくなる（利用者了承済み）
- 利用者側で Supabase の Google プロバイダは ENABLED 済み

**次にやること**

- Supabase の URL Configuration（Site URL / Redirect URLs に `https://aiueotv.vercel.app/**`）と、SQL `alter table public.profiles add column if not exists avatar_url text;` の実行を確認する
- 本番でGoogleログイン→マイページでGoogleアイコンが出るか確認する

**未解決の問題**

- Stripe 実決済連携は未接続

## 2026-12-06 Googleアカウント認証（Google OAuth）をメイン認証方式として実装（PR #12 作成）

**決めたこと**

- Googleアカウントのアイコン・表示名を自動取得できるよう、認証のメイン方式を **Googleアカウント認証（`supabase.auth.signInWithOAuth({ provider: "google" })`）** に切り替え、`feat/google-oauth-auth` ブランチで PR #12 を作成（本番反映は利用者確認待ち）
  - `src/context/PlatformContext.tsx`：`signInWithGoogle()` を追加（招待コード `?ref=` / `?invite=free` をリダイレクト前に保持）。`/api/crm/accounts` の並列取得時に `avatarUrl` が上書きされないようマージ処理を修正
  - `src/lib/supabase/client.ts`：`detectSessionInUrl: true` を明示設定
  - `src/app/api/auth/bootstrap/route.ts`：Google OAuth の `full_name` / `name` および `identities[].identity_data` 側の `avatar_url` / `picture` からも取得・保存するよう強化
  - `src/components/UserAvatar.tsx`：`avatarUrl` の非同期更新時に画像エラー状態をリセット
  - `src/components/AuthGateView.tsx`・`src/app/globals.css`・`src/app/login/page.tsx`：未ログインTOP・ログイン画面のメインCTAを「Googleアカウントで始める」へ切替（既存メール登録ユーザー用の「メールアドレスでログイン」導線も控えめに維持）
- `npx tsc --noEmit && npm run build` および Playwright（375×812）で表示確認済み

**次にやること**

- PR #12 を利用者確認のうえ `master` へマージする
- Supabase 管理画面（Authentication → Providers → Google）で Google OAuth を有効化し、URL Configuration に `https://aiueotv.vercel.app/**` を追加、あわせて SQL Editor で `alter table public.profiles add column if not exists avatar_url text;` を実行する

**未解決の問題**

- Stripe 実決済連携（Checkout / Webhook）は未接続

## 2026-12-06 マイページUI刷新・Googleアカウントアイコン対応・最上部3色グラデーションバナーを実装（PR #11 作成）

**決めたこと**

- 一般視聴者にも迷いにくい画面へ改善するため、以下を `fix/account-ux-avatar-and-banner-design` ブランチで実装し PR #11 を作成（本番反映は利用者確認待ち）
  1. **マイページ（`/account`）のUI整理**（`src/app/account/page.tsx`・`src/app/globals.css`）：太いピル型タブを YouTube 風のシンプルな下線タブへ変更し、緑ピルバッジや重複ピルボタン（`プロフィール編集`・`プラン・視聴権限を確認`）を撤去。視聴権限と役割（運営・紹介者など）は落ち着いたプレーンテキスト2行表示へ統一し、左上戻りリンクも「← トップへ」に整理
  2. **Googleアカウントアイコン対応**（`src/components/UserAvatar.tsx`・`src/app/api/auth/bootstrap/route.ts`・`src/lib/rbac.ts`・`src/lib/supabase/mappers.ts`・`supabase/schema.sql`）：Supabase Auth の Google `avatar_url` / `picture` を取得・保存し、ヘッダーとマイページに反映（未設定時や読込失敗時は落ち着いた丸型イニシャルへフォールバック）
  3. **トップ最上部3スライドバナーの配色刷新**（`src/app/page.tsx`）：黄色ベタ塗りから、プレイヤー向け（深いブルー系）・紹介者向け（エメラルドグリーン系）・視聴者向け（ウォームアンバー系）の3色グラデーション＋白文字へ変更し、1枚目の表記も「プレイヤー」で統一
- Playwright（375×812）でバナー3種・マイページの表示を確認し、一般人想定UXレビュアーサブエージェントから「合格」評価を取得（指摘された改行位置・表記統一・戻るリンク名も反映済み）
- `npx tsc --noEmit && npm run build` 通過済み

**次にやること**

- PR #11 を利用者確認のうえ `master` へマージする
- Googleログイン時のアイコンをDBへ永続化したい場合、Supabase SQL Editor で `alter table public.profiles add column if not exists avatar_url text;` を実行する

**未解決の問題**

- Stripe 実決済連携（Checkout / Webhook）は未接続

## 2026-12-05 登録入力順・招待QRフォント・管理画面シンプル化（詳細撤廃）・最上部3スライド日本語バナーを実装

**決めたこと**

- 4点のUI・操作性改善を実施し、PR #10 を `master` へマージ済み
  1. **登録ステップ2の入力順修正**（`AuthGateView.tsx`）：`メールアドレス → パスワード → 表示名`（表示名を3番目）へ変更
  2. **招待QRボタンの文字つぶれ解消**（`page.tsx`・`partner/page.tsx`・`admin/page.tsx`）：極太 Titillium Web による潰れを解消し、システムゴシック・`13.5px`・`fontWeight: 700`・字間調整でくっきり表示
  3. **管理画面（`/admin`）のシンプル化**：`詳細` 列とスライドドロワーを撤廃し、機能を一切削らず「アカウント / 分配 / 仕訳」の3タブ構成へ統合（名前編集・契約状態・3権限・無料枠・無料算入ON/OFF・口座・端末リセット・使い回し警告解除・招待URLコピーをすべて一覧から直接操作）
  4. **メイン最上部の3スライド自動バナー**（`page.tsx`）：英語プロモ表記を廃止し、「プレイヤー向け」「紹介者向け」「視聴者向け」の3案内を4.5秒ごとに自動スライド表示（ヘッダー `BROWSE` も `番組一覧` へ日本語化）
- `npx tsc --noEmit && npm run build` および Playwright（1280×800 / 375×812）＋スクリーンショット目視で全画面の崩れなしを確認済み

**次にやること**

- 本番サイト（`https://aiueotv.vercel.app/`）で未ログインTOP・3スライドバナー・招待QR・シンプル管理画面の動作を確認する

**未解決の問題**

- Stripe 実決済連携（Checkout / Webhook）は未接続

## 2026-12-05 未ログインTOPをNetflix公式と同じ「斜めポスター壁＋枠なしメールアドレス1欄＋今すぐ始める >」2ステップ構成に刷新

**決めたこと**

- 添付の Netflix 公式画面に合わせ、`src/components/AuthGateView.tsx` と `src/app/globals.css` を完全に同一構造へ刷新し、PR #8・PR #9 を `master` へマージ済み
  - 番組ポスター（料理/シェフ画像を除外）を斜め配置（`rotate(-10deg)`）したフルブリード背景＋透明ヘッダー（`AIueo TV`＋`ログイン`）
  - フォームを囲う黒い枠と余分な案内文を撤去し、見出し・`月額 ¥1,000。初回2週間無料。` / `いつでもキャンセルできます。` の下に **メールアドレス1欄＋「今すぐ始める >」ボタン** のみを直接配置
  - メールアドレス入力後に次ステップで表示名・パスワード設定へ遷移（右上「ログイン」押下でログインフォームへ切替）
- `npx tsc --noEmit && npm run build` および Playwright（375×812 / 1280×800）で Step 1 → Step 2 の遷移と表示を確認済み

**次にやること**

- 本番サイト（`https://aiueotv.vercel.app/`）で未ログインTOP・運営2種QR・同時接続制御・Studio有効/無料表示の動作を確認する

**未解決の問題**

- Stripe 実決済連携（Checkout / Webhook）は未接続

## 2026-12-05 未ログインTOP（AuthGateView）の説明文・箇条書きを全削除し、Netflix基準の1画面完結レイアウトに刷新

**決めたこと**

- 未ログインTOP（`src/components/AuthGateView.tsx` / `src/app/globals.css`）から説明文・箇条書き・ルール表記・注釈をすべて撤去し、大手動画サービスと同じ「ロゴ＋1行見出し＋サブ1行＋入力フォーム＋番組サムネ」のみの中央配置レイアウトへ簡素化した
- PC（1280×800）・スマホ（375×812）ともに、スクロールなしで「2週間無料で始める」ボタンと下の「配信中の番組」サムネイルまで1画面に収まることを確認し、PR #7 を `master` へマージ済み（本番 Supabase SQL 適用も完了済み）

**次にやること**

- 本番サイト（`https://aiueotv.vercel.app/`）で未ログインTOP・運営2種QR・同時接続制御・Studio有効/無料表示の動作を確認する

**未解決の問題**

- Stripe 実決済連携（Checkout / Webhook）は未接続

## 2026-12-05 支払無し権限（無し/2週間/無期限）・運営2種QR・有効/無料視聴分離・同時接続禁止・Netflix型TOPゲートを実装

**決めたこと**

- 権限と視聴アクセス制御を拡張し、未ログインTOPの会員制エントリー画面まで一貫して刷新した（PR #5・PR #6 ともに `master` へマージ済み）
  - **支払無し権限（無料視聴期間：無し / 2週間 / 無期限）**: `profiles` と `rbac.ts` に `freeAccessType`・`freeAccessExpiresAt`・`countFreeWatchForPayout`（原則 `false`）を追加。新規登録は自動で2週間無料（期限後自動ロック・無断課金なし）
  - **運営専用の2種QR**: 運営権限（`isAdmin`）のみ `/partner`（`/admin` からも導線あり）で「通常QR（2週間無料）」と「無料QR（`?ref=<code>&invite=free`・無期限無料）」を切り替え発行可能。`/api/auth/bootstrap` で紹介元が `is_admin = true` の場合のみ無期限無料を付与するサーバー検証を実装
  - **無料視聴の原則非カウント＋ON/OFF切替＋内訳表示**: `watch_logs` に `watch_type` / `is_counted_for_payout` を追加し、プレイヤー報酬（60%プール）は有効視聴時間のみで按分。`/studio` と `/admin` に「有効視聴時間（報酬対象）」と「無料視聴時間（非カウント）」の両方を表示し、CRMからアカウント単位でカウント ON/OFF を切替可能にした
  - **同時接続禁止（後勝ち）＋使い回し防止**: `/api/session`・`user_devices`（最大2台/アカウント）・`user_sessions`（1アクティブ接続＋24h切替回数による使い回し疑い検知）と `SessionGuardOverlay`（BroadcastChannel＋定期ハートビート）を実装。CRMに「使い回し疑い」警告・端末リセット機能を追加
  - **Netflix型未ログインTOP（`/`）＆ `/login` 刷新**: `AuthGateView` を新設し、未ログイン時はダーク×イエローのパスワード登録・ログイン画面＋注目番組プレビューを表示（運営無料QR時は特別招待バナーを表示）。視聴権限切れユーザーには動画モーダル内で視聴ロック画面を表示
- `npx tsc --noEmit && npm run build` および Playwright（デスクトップ 1280×800・モバイル 375×812、2タブ同時接続切断/再取得・無料QR登録・期限切れロック・運営/非運営QR分離・Studio有効/無料表示・CRM権限/警告）で全項目パスとスクリーンショット目視を確認

**次にやること**

- 本番 Supabase の SQL Editor で最新の `supabase/schema.sql`（`profiles` / `watch_logs` カラム追加・`user_devices` / `user_sessions` テーブル作成）を実行する
- 本番サイト（`https://aiueotv.vercel.app/`）で未ログインTOP・運営2種QR・同時接続制御・Studio有効/無料表示の動作を確認する

**未解決の問題**

- Stripe 実決済連携（Checkout / Webhook）は未接続

## 2026-12-05 実ブラウザ検証を反映し、スマホ（375px〜390px）の個人ページ・トップ・ログイン・紹介者ポータル・CRM詳細を修正

**決めたこと**

- 本番サイトのモバイル（375×812）実ブラウザ確認で見つかった重なり・見切れ・未ログイン導線の問題を含め、関連ページを一括でモバイル最適化した
  - `globals.css`・トップ画面（`/`）：プロモバナー圧縮、急上昇キーワードバーのスクロールバー非表示、ヒーローカルーセルのモバイル280px最適化（文字と矢印・`:A`表記・ドットの重なり解消）、`Trending` タイトル折り返し表示、フッターへの `/account` リンク追加と整理
  - トップ右上アカウントメニュー：モバイル（`<= 640px`）でプロモバナー・ヘッダーと重ならない YouTube 風ボトムシート化（ハンドルバー・閉じるボタン・背面スクロールロック追加）
  - 会員マイページ（`/account`）・認証導線（`RoleGuard`・`/login`）・紹介者ポータル（`/partner`）：未ログイン時は「ログインが必要です」＋「ログイン / 新規登録」を表示、`/login` の入力欄を 16px 化して「← 視聴トップへ戻る」リンク追加、`/partner` ヘッダーのモバイル折り返し対応、`/account` の4列均等タブ・ポータル導線・136px横並び視聴履歴・16px名前入力
  - 運営 CRM（`/admin`・`AdminUserDetailView`・`/admin/users/[id]`）：`<= 768px` カード一覧、個人詳細ドロワーのスティッキー戻るバー・背面ロック・レスポンシブグリッド・`isAccountsLoading` 待機
- `npx tsc --noEmit` / `npm run build` および本番ビルドに対する Playwright（375×812、未ログイン／ログイン済み）＋スクリーンショット目視で全画面 `scrollWidth <= 375` と重なり・見切れなしを確認し、`fix/mobile-personal-pages`（PR #5）へ反映

**次にやること**

- 利用者の確認後に `fix/mobile-personal-pages`（PR #5）を `master` へマージし、スマホ実機で `https://aiueotv.vercel.app/`・`/account`・`/partner`・`/admin` の表示を確認する

**未解決の問題**

- Stripe 実決済連携（Checkout / Webhook）は未接続

## 2026-12-05 YouTube/Netflix 基準でヘッダー・会員マイページ（/account）・運営CRM個人詳細を全面リデザイン

**決めたこと**

- 会員向け画面（`/account`・`/` ヘッダー）から運営専門用語（UCPS・1-IDマルチロール・CRMコード等）を撤廃し、YouTube・Netflix 基準の直感的な導線へ刷新した
  - トップ画面（`/`）右上をアバター付きドロップダウンメニュー化（マイページ・視聴履歴・プラン・招待QR・スタジオ・運営CRM・ログアウトを整理）
  - 会員マイページ（`/account`）を左サイドバー（モバイルは横タブ）の4画面構成（ホーム／視聴履歴／プラン・お支払い／アカウント設定）にし、視聴履歴を 16:9 サムネイルカード化
- 運営 CRM（`/admin`）一覧テーブルを行全体クリック可能にし、個人詳細画面（`AdminUserDetailView`）を「固定3KPIヘッダー＋3タブ（契約・基本情報／権限・紹介・配信／視聴・コメント）」構成へ整理した
- PR #4 を `master`（`87d481f`）へマージ完了し、作業ブランチ `feat/ux-redesign-account-crm` を削除した

**次にやること**

- 実サイト（`https://aiueotv.vercel.app/`・`https://aiueotv.vercel.app/account`・`https://aiueotv.vercel.app/admin`）で見た目と使いやすさを確認する

**未解決の問題**

- Stripe 実決済連携（Checkout / Webhook）は未接続

## 2026-12-05 紹介者プロモ動画 v9（BGM 127 BPM 同期）と会員マイページ（/account）・運営CRM個人詳細画面を本番反映

**決めたこと**

- Google Drive から音源 `bgm_source.m4a` を抽出して `promo/referrer-video/public/media/` に配置し、127 BPM・`startFrom=569`・サビ（34.07s）を Beat 6（フレーム 453）に同期した `AiueoReferrerPromo.tsx` / `Root.tsx`（822 フレーム）から `aiueo_tv_referrer_v9.mp4` をレンダリングし、`master`（`a6e4834`）へ反映完了した
- 会員マイページ（`/account`）を新設し、表示名編集・月額 ¥1,000 サブスク契約／解約切替・紹介元ロック表示・1-ID マルチロール導線・振込先口座ステータス切替・当月視聴時間と UCPS 600円応援内訳・コメント履歴を実装した
- 運営 CRM（`/admin`）に個人詳細スライドオーバー（`?user=` URL 同期）および専用ページ（`/admin/users/[id]`）を追加し、顧客管理・権限管理・分配管理の各一覧から個人の契約状態・権限・口座・紹介ネットワーク（紹介元／招待会員相互遷移）・プレイヤー実績・視聴／コメント履歴の確認と即時更新を行えるようにした
- PR #3 を `master`（`b8478bc`）へマージ完了し、作業ブランチ `feat/account-and-crm-detail` を削除した

**次にやること**

- 本番反映後（Vercel デプロイ完了後）に `https://aiueotv.vercel.app/account` と `https://aiueotv.vercel.app/admin` の個人詳細画面の動作を確認する
- 必要に応じて Stripe 実決済（Checkout / Webhook による `subscription_status` 自動同期）の実装に進む

**未解決の問題**

- `/account` のプラン開始／解約は現時点では `profiles.subscription_status` の即時切替（Stripe Checkout 未接続）


## 2026-12-05 セッション開始（s）・終了（f）と引き継ぎメモの仕組みを整備・本番反映

**決めたこと**

- `s`（セッション開始）と `f`（セッション終了）のスキル、引き継ぎメモ（`docs/agents/handover.md`）、自動整理スクリプト（`.claude/hooks/handover-trim.sh`）、および `AGENTS.md` / `CLAUDE.md` を AIueo TV リポジトリに導入し、PR #1 を `master` へマージ完了した
- Antigravity のカスタムスキルとしても `s` と `f` を登録し、新しい会話でも `s` / `f` で動作するようにした
- これまでの AIueo TV の到達点（直近実装コミット `cdaad12`）: Supabase Auth / PostgreSQL CRM / Bunny Stream TUS 動画配信 / 紹介者リファラル計測・CSV 出力 / Remotion 紹介者プロモ動画 v8 まで実装済み

**次にやること**

- 次に進める AIueo TV の開発・運用タスクを利用者と確認して着手する

**未解決の問題**

- Google Drive に別メモがある場合は、Drive プラグインの再接続後に確認が必要
