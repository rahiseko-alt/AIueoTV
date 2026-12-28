# 引き継ぎメモ

セッションをまたいで作業を再開するための記録。**新しいものを一番上に足す。**

- 1件の区切りは行頭の `## `。書式は `.claude/rules/handover.md` に従う。
- 保存の上限は `.claude/hooks/handover-trim.sh` が持つ（最新3件）。あふれた分は `docs/agents/handover-archive.md` に自動退避される。
- 追記したら `sh .claude/hooks/handover-trim.sh` を実行して件数を整える。

---

## 2026-12-28 PR #40（紹介者ポータル一覧に無料お試し中の招待者もステータス付き表示）本番マージ完了

### 決めたこと
- 紹介者ポータル（`/partner`）で無料テスト運用中に紹介したメンバーが「0名」と表示される問題を解消するため、**収益予定（`有料継続中 × ¥200`）は Stripe 有料継続中のみ厳密維持しつつ、招待者一覧には「無料お試し中」「未契約」のメンバーもステータスバッジ付きで表示**する **PR #40**（`f1e2f01`）を `master` へマージ完了（GitHub Actions `security-check`・単体29/29・Live API 26/26・Vercel ビルド全通過）。
  - [`partner/summary/route.ts`](../../src/app/api/partner/summary/route.ts): `referred_by_user_id` が一致する全紹介者を `paid` / `trial` / `inactive` に分類して返却（メールアドレス等の PII は引き続き非返却、`activeCount` と `monthlyScheduledRevenue` は `paid` のみ集計）。
  - [`partner/page.tsx`](../../src/app/partner/page.tsx): 招待者一覧にステータスバッジ（`有料継続中` / `無料お試し中` / `未契約`）を表示。
- なお、紹介動画「概要編」（60秒・縦長 9:16・v2 シネマティック版）は **PR #39**（`feat/overview-video-60s`）にオープン状態（独自ドメイン `aiueo.tv` 取得後に URL 差し替えや Google Drive 共有など最終調整予定）。
- **判断理由（Why）**: 無料テスト期間中でも紹介者が「ちゃんと招待が紐づいた」と即座に確認できるようにするため。

### 次にやること
1. 紹介者のスマホで [紹介者ポータル（https://aiueotv.vercel.app/partner ）](https://aiueotv.vercel.app/partner) を再読み込みし、紹介した1名が「無料お試し中」バッジ付きで表示されることを確認する。
2. 独自ドメイン `aiueo.tv` を取得する場合は Cloudflare Registrar で購入後、Vercel・Supabase・アプリ内招待URL・紹介動画 v2（PR #39）の URL をまとめて切り替える。
3. 課金開始前に、Stripe ダッシュボード（商品 ¥1,000/月・Webhook）と Vercel 本番環境変数（Stripe 3種）を登録して再デプロイし、決済・解約・返金の疎通確認を行う。
- 次回使うスキル: `dev-flow`

### 未解決の問題
- **オープン中 PR**: PR #39（`feat/overview-video-60s` 紹介動画「概要編」v2 ソース＆アセット）。
- **未設定（意図的に保留中）**: Vercel 環境変数（Stripe 3種）、Stripe ダッシュボード設定（商品・Webhook）。
- **疎通確認待ち**: Stripe 実決済・解約・返金の受入試験。
- **運用後調整**: 実データに基づく異常視聴検知しきい値のチューニング、`promo/` 動画（31MB）のリポジトリ外退避。

## 2026-12-27 PR #38（管理画面ロール切替のDB未保存バグ修正）本番マージ完了

### 決めたこと
- 管理画面（`/admin`）で「紹介者・プレイヤー・運営」権限を ON/OFF しても見た目だけ切り替わりサーバー（DB）へ保存されないバグを修正する **PR #38**（`97fb2f9`）を `master` へマージ完了（GitHub Actions `security-check`・Vercel ビルド全通過）。
  - [`PlatformContext.tsx`](../../src/context/PlatformContext.tsx): `toggleUserRole` が `setAccounts` の updater コールバック内でローカル変数 `nextRoleVal` を書き換えていたため、React 18/19 の非同期バッチ更新により直後の `if (nextRoleVal !== null)` が常に `false` となり `PATCH /api/crm/accounts` が一度も送信されていなかった。`prevSnapshot` から同期的に `nextRoleVal` を算出して確実に `patchCrmAccount` を呼ぶよう修正。
- **判断理由（Why）**: 無料招待したユーザーへ管理画面から紹介者権限を付与した際に、相手側でも確実に「招待QR」が表示されるようにするため。

### 次にやること
1. 管理画面（https://aiueotv.vercel.app/admin ）を再読み込みし、対象ユーザーの「紹介者」を ON にしたあと、相手側で再読み込みして「招待QR」が表示されることを確認する。
2. 課金開始前に、Stripe ダッシュボード（商品 ¥1,000/月・Webhook `https://aiueotv.vercel.app/api/webhooks/stripe`）を設定し、Vercel 本番環境変数（`STRIPE_SECRET_KEY` / `STRIPE_PRICE_ID` / `STRIPE_WEBHOOK_SECRET`）を登録して再デプロイし、決済・解約・返金の疎通確認を行う。
- 次回使うスキル: `dev-flow`

### 未解決の問題
- **未設定（意図的に保留中）**: Vercel 環境変数（Stripe 3種）、Stripe ダッシュボード設定（商品・Webhook）。
- **疎通確認待ち**: Stripe 実決済・解約・返金の受入試験。
- **運用後調整**: 実データに基づく異常視聴検知しきい値のチューニング、`promo/` 動画（31MB）のリポジトリ外退避。

## 2026-12-27 PR #37（番組表示の投稿者名を「投稿者：〇〇」表記へ変更）本番マージ完了

### 決めたこと
- 視聴者が動画の投稿者名（例：「運営」）を自分の権限マークと誤認しないよう、[`page.tsx`](../../src/app/page.tsx) の再生モーダル上部（NOW PLAYING バー）・番組カード一覧・ヒーローバナーの3箇所を `投稿者：〇〇` 表記へ変更する **PR #37**（`b31d960`）を `master` へマージ完了（GitHub Actions `security-check`・Vercel ビルド全通過）。
- あわせて、招待リンク（`?ref=` / `?freeToken=`）に紹介者認証情報が含まれないこと、および `bootstrap/route.ts` が常に Supabase JWT のみで本人判定することを確認済み（テスト時のシークレットタブ連続利用では全シークレットタブを閉じてから新規確認する運用）。
- Bunny Stream の復旧・実動画（MUSE講座等）の再生およびコメント投稿・表示も本番サイトで確認済み。
- **判断理由（Why）**: テスト招待した一般視聴者が画面上の投稿者表示を運営権限と誤解しないようにするため。

### 次にやること
1. 無料招待 QR（月10時間上限付き）を使ってテスト協力者へ展開し、視聴・コメント・スマホ横画面再生のフィードバックを収集する。
2. 課金開始前に、Stripe ダッシュボード（商品 ¥1,000/月・Webhook `https://aiueotv.vercel.app/api/webhooks/stripe`）を設定し、Vercel 本番環境変数（`STRIPE_SECRET_KEY` / `STRIPE_PRICE_ID` / `STRIPE_WEBHOOK_SECRET`）を登録して再デプロイし、決済・解約・返金の疎通確認を行う。
- 次回使うスキル: `dev-flow`

### 未解決の問題
- **未設定（意図的に保留中）**: Vercel 環境変数（Stripe 3種）、Stripe ダッシュボード設定（商品・Webhook）。
- **疎通確認待ち**: Stripe 実決済・解約・返金の受入試験。
- **運用後調整**: 実データに基づく異常視聴検知しきい値のチューニング、`promo/` 動画（31MB）のリポジトリ外退避。

