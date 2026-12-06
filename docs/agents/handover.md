# 引き継ぎメモ

セッションをまたいで作業を再開するための記録。**新しいものを一番上に足す。**

- 1件の区切りは行頭の `## `。書式は `.claude/rules/handover.md` に従う。
- 保存の上限は `.claude/hooks/handover-trim.sh` が持つ（最新3件）。あふれた分は `docs/agents/handover-archive.md` に自動退避される。
- 追記したら `sh .claude/hooks/handover-trim.sh` を実行して件数を整える。

---

## 2026-12-06 セキュリティ監査の全致命・重大項目を修正し自動検査とCIを整備

### 決めたこと
- サーバー側信頼境界（`src/lib/auth/guard.ts`）を全APIに導入し、CRM・アカウント活動・紹介集計・セッション・番組・アップロード・コメントの権限確認とIDOR・自己課金有効化・動画URL露出を遮断（ブランチ `fix/security-hardening-p0`）。
- 再生認可（`/api/programs/[id]/playback` の署名付き視聴トークン + Bunny Embed Token Auth）と PostgreSQL 排他ロック付き `record_verified_watch_heartbeat` RPC による視聴ログ検証・自作自演 `self` 除外を実装。
- 分配計算を純粋関数（`src/lib/payouts.ts`）へ分離し、UUID厳密照合・最大剰余法（BigInt）・Stripe実決済と手動テストの分離を実装。
- PostgREST 直接バイパスを防ぐため `profiles` の紹介先直読取 RLS・`programs` のクライアント直編集 RLS・`comments` 直INSERT RLS を撤廃（`supabase/migrations/20261206_security_hardening.sql`）。
- 静的方針検査・単体テスト・擬似DB貫通テスト・ビルドを一括実行する `npm run check:security` と `.github/workflows/ci.yml` を整備。

### 次にやること
1. PRをレビュー後 `master` へマージする。
2. Supabase 本番SQLエディタで `supabase/migrations/20261206_security_hardening.sql` を適用する。
3. Vercel 本番環境変数へ `WATCH_TOKEN_SECRET`、`BUNNY_STREAM_TOKEN_AUTH_KEY`（Bunny側 Embed Token Auth も有効化）、`INITIAL_ADMIN_EMAIL` を設定し再デプロイする。
4. Stripe Checkout / Webhook を接続し、`payment_transactions` 記録および `billing_source = 'stripe'` の自動同期を本実装する。

### 未解決の問題
- Stripe 決済・Webhook 連携は未実装（現在は管理者が `manual_test` / `manual_comp` のみ切替可能）。
- Supabase 本番マイグレーション適用および Bunny / Vercel 本番環境変数の反映は運営者側の本番操作が必要。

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

