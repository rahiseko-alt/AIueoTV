# 引き継ぎメモ

セッションをまたいで作業を再開するための記録。**新しいものを一番上に足す。**

- 1件の区切りは行頭の `## `。書式は `.claude/rules/handover.md` に従う。
- 保存の上限は `.claude/hooks/handover-trim.sh` が持つ（最新3件）。あふれた分は `docs/agents/handover-archive.md` に自動退避される。
- 追記したら `sh .claude/hooks/handover-trim.sh` を実行して件数を整える。

---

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

