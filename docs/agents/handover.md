# 引き継ぎメモ

セッションをまたいで作業を再開するための記録。**新しいものを一番上に足す。**

- 1件の区切りは行頭の `## `。書式は `.claude/rules/handover.md` に従う。
- 保存の上限は `.claude/hooks/handover-trim.sh` が持つ（最新3件）。あふれた分は `docs/agents/handover-archive.md` に自動退避される。
- 追記したら `sh .claude/hooks/handover-trim.sh` を実行して件数を整える。

---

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

