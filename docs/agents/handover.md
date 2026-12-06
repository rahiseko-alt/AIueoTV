# 引き継ぎメモ

セッションをまたいで作業を再開するための記録。**新しいものを一番上に足す。**

- 1件の区切りは行頭の `## `。書式は `.claude/rules/handover.md` に従う。
- 保存の上限は `.claude/hooks/handover-trim.sh` が持つ（最新3件）。あふれた分は `docs/agents/handover-archive.md` に自動退避される。
- 追記したら `sh .claude/hooks/handover-trim.sh` を実行して件数を整える。

---

## 2026-12-05 支払無し権限（無し/2週間/無期限）・運営2種QR・有効/無料視聴分離・同時接続禁止・Netflix型TOPゲートを実装

**決めたこと**

- 権限と視聴アクセス制御を拡張し、未ログインTOPの会員制エントリー画面まで一貫して刷新した（ブランチ `feat/access-control-and-netflix-gate`、先に PR #5 を `master` へマージ済み）
  - **支払無し権限（無料視聴期間：無し / 2週間 / 無期限）**: `profiles` と `rbac.ts` に `freeAccessType`・`freeAccessExpiresAt`・`countFreeWatchForPayout`（原則 `false`）を追加。新規登録は自動で2週間無料（期限後自動ロック・無断課金なし）
  - **運営専用の2種QR**: 運営権限（`isAdmin`）のみ `/partner`（`/admin` からも導線あり）で「通常QR（2週間無料）」と「無料QR（`?ref=<code>&invite=free`・無期限無料）」を切り替え発行可能。`/api/auth/bootstrap` で紹介元が `is_admin = true` の場合のみ無期限無料を付与するサーバー検証を実装
  - **無料視聴の原則非カウント＋ON/OFF切替＋内訳表示**: `watch_logs` に `watch_type` / `is_counted_for_payout` を追加し、プレイヤー報酬（60%プール）は有効視聴時間のみで按分。`/studio` と `/admin` に「有効視聴時間（報酬対象）」と「無料視聴時間（非カウント）」の両方を表示し、CRMからアカウント単位でカウント ON/OFF を切替可能にした
  - **同時接続禁止（後勝ち）＋使い回し防止**: `/api/session`・`user_devices`（最大2台/アカウント）・`user_sessions`（1アクティブ接続＋24h切替回数による使い回し疑い検知）と `SessionGuardOverlay`（BroadcastChannel＋定期ハートビート）を実装。CRMに「使い回し疑い」警告・端末リセット機能を追加
  - **Netflix型未ログインTOP（`/`）＆ `/login` 刷新**: `AuthGateView` を新設し、未ログイン時はダーク×イエローのパスワード登録・ログイン画面＋注目番組プレビューを表示（運営無料QR時は特別招待バナーを表示）。視聴権限切れユーザーには動画モーダル内で視聴ロック画面を表示
- `npx tsc --noEmit && npm run build` および Playwright（デスクトップ 1280×800・モバイル 375×812、2タブ同時接続切断/再取得・無料QR登録・期限切れロック・運営/非運営QR分離・Studio有効/無料表示・CRM権限/警告）で全項目パスとスクリーンショット目視を確認

**次にやること**

- 利用者の確認後に `feat/access-control-and-netflix-gate` の PR を `master` へマージする
- 本番 Supabase の SQL Editor で最新の `supabase/schema.sql`（`profiles` / `watch_logs` カラム追加・`user_devices` / `user_sessions` テーブル作成）を適用する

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

