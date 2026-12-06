# 引き継ぎメモ

セッションをまたいで作業を再開するための記録。**新しいものを一番上に足す。**

- 1件の区切りは行頭の `## `。書式は `.claude/rules/handover.md` に従う。
- 保存の上限は `.claude/hooks/handover-trim.sh` が持つ（最新3件）。あふれた分は `docs/agents/handover-archive.md` に自動退避される。
- 追記したら `sh .claude/hooks/handover-trim.sh` を実行して件数を整える。

---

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

