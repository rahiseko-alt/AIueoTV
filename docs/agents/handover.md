# 引き継ぎメモ

セッションをまたいで作業を再開するための記録。**新しいものを一番上に足す。**

- 1件の区切りは行頭の `## `。書式は `.claude/rules/handover.md` に従う。
- 保存の上限は `.claude/hooks/handover-trim.sh` が持つ（最新3件）。あふれた分は `docs/agents/handover-archive.md` に自動退避される。
- 追記したら `sh .claude/hooks/handover-trim.sh` を実行して件数を整える。

---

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

