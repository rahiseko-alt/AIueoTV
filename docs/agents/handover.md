# 引き継ぎメモ

セッションをまたいで作業を再開するための記録。**新しいものを一番上に足す。**

- 1件の区切りは行頭の `## `。書式は `.claude/rules/handover.md` に従う。
- 保存の上限は `.claude/hooks/handover-trim.sh` が持つ（最新3件）。あふれた分は `docs/agents/handover-archive.md` に自動退避される。
- 追記したら `sh .claude/hooks/handover-trim.sh` を実行して件数を整える。

---

## 2026-12-05 スマホ（375px〜390px）での個人ページ（/account）・トップメニュー・CRM個人詳細の表示崩れを修正

**決めたこと**

- スマホ閲覧時に横はみ出しや見切れが起きないよう、`globals.css`・トップ画面（`/`）・会員マイページ（`/account`）・運営CRM（`/admin`・`AdminUserDetailView`・`/admin/users/[id]`）を全面的にモバイル最適化した
  - `html, body` を `overflow-x: clip` にして `position: sticky` の崩れを防止し、トップ画面ヘッダーをスマホで2段構成（1段目: ロゴ＋招待QR＋アバター、2段目: 検索バー全幅）にし、アカウントメニューを画面内に収まる固定ドロップダウン化
  - 会員マイページ（`/account`）のモバイルタブを横スクロール不要の4列均等タブにし、権限ユーザー向けのポータル導線（`/partner`・`/studio`・`/admin`）をホーム画面に追加、視聴履歴カードを左136pxサムネイル横並びへ整理、表示名入力を 16px にして iOS 自動ズームを防止
  - 運営 CRM（`/admin`）一覧に `<= 768px` 用カード一覧（`.crm-mobile-list`）を追加し、個人詳細ドロワーに `← 一覧へ戻る` スティッキーバー・背面スクロールロック・1列/2列レスポンシブグリッド・`isAccountsLoading` 待機を実装
- 375×812 モバイルビューポートの Playwright 検証で全画面 `scrollWidth <= 375` および崩れなしを確認したうえで、ブランチ `fix/mobile-personal-pages` から PR を提出

**次にやること**

- `fix/mobile-personal-pages` の PR を確認して `master` へマージし、スマホ実機で `https://aiueotv.vercel.app/`・`/account`・`/admin` の表示を確認する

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

