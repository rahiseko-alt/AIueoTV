# 引き継ぎメモ

セッションをまたいで作業を再開するための記録。**新しいものを一番上に足す。**

- 1件の区切りは行頭の `## `。書式は `.claude/rules/handover.md` に従う。
- 保存の上限は `.claude/hooks/handover-trim.sh` が持つ（最新3件）。あふれた分は `docs/agents/handover-archive.md` に自動退避される。
- 追記したら `sh .claude/hooks/handover-trim.sh` を実行して件数を整える。

---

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

