# 引き継ぎメモ

セッションをまたいで作業を再開するための記録。**新しいものを一番上に足す。**

- 1件の区切りは行頭の `## `。書式は `.claude/rules/handover.md` に従う。
- 保存の上限は `.claude/hooks/handover-trim.sh` が持つ（最新3件）。あふれた分は `docs/agents/handover-archive.md` に自動退避される。
- 追記したら `sh .claude/hooks/handover-trim.sh` を実行して件数を整える。

---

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
