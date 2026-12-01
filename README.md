# :AIUEOTV（アイウエオTV）

「みんなで盛り上げて、みんなでチャンスを作る」  
まだ広く知られていないプレイヤーが番組を配信し、視聴者・紹介者とともに盛り上げる動画配信プラットフォームです。

## 画面構成・URL

ロールごとに画面・UIを完全分離しています。

| 画面 | パス | 必要権限 | 役割 |
| :--- | :--- | :--- | :--- |
| **視聴者トップ** | `/` | なし（一般公開） | サイト内検索主導の番組閲覧・動画再生・コメント投稿 |
| **プレイヤー用スタジオ** | `/studio` | `プレイヤー` | 動画アップロード（尺・サムネ自動取得、アカウント名自動連携）・自番組の視聴時間確認 |
| **紹介者用ポータル** | `/partner` | `紹介者` | 白ベースUI。招待QRコード発行・今月の収益予定・継続中招待者一覧 |
| **運営用CRM** | `/admin` | `運営` | 独立した業務SaaS型CRM。顧客管理・権限管理（RBAC）・60%/20%分配・月次仕訳・CSV出力 |
| **ログイン** | `/login` | なし | 1IDマルチロール認証・アカウント切替 |

## 収益分配モデル（月額 1,000円）

| 流入経路 | プレイヤー | 紹介者 | 運営 |
| :--- | :---: | :---: | :---: |
| **紹介経由** | 60%（600円） | 20%（200円） | 20%（200円） |
| **直接流入** | 60%（600円） | 0%（0円） | 40%（400円） |

- プレイヤー枠（60%）は番組の視聴時間シェアに応じて分配
- 紹介者報酬（20%）は継続課金中（アクティブ）の招待会員のみ対象（プレイヤー紹介報酬なし）
- プレイヤーと紹介者は同一アカウントで兼任可能

## 権限設計（RBAC）・データベース

1つのアカウント（1ID）に複数ロールフラグ（`is_player` / `is_referrer` / `is_admin`）を持たせるマルチロール構成です。

- **DBスキーマ / RLS**: [`supabase/schema.sql`](./supabase/schema.sql)
  - `profiles`（ロール管理・紹介者紐付け永久固定トリガー・契約ステータス）
  - `programs` / `watch_logs` / `comments`
  - 月次分配集計ビュー（`v_active_referrals`, `v_monthly_ledger`）
  - 全テーブルに対する Row Level Security (RLS) ポリシー
- **フロント権限ガード**: [`src/lib/rbac.ts`](./src/lib/rbac.ts), [`src/components/RoleGuard.tsx`](./src/components/RoleGuard.tsx)

## 技術スタック

- **Frontend**: Next.js 15 (App Router) / React 19 / TypeScript / `lucide-react`
- **Database / Auth（想定本番構成）**: Supabase (PostgreSQL + Auth + RLS)
- **Billing（想定本番構成）**: Stripe Billing
- **Video Delivery（想定本番構成）**: Bunny Stream / Cloudflare Stream

## 開発・起動

```bash
npm install
npm run dev
```

本番ビルド確認：

```bash
npx tsc --noEmit && npm run build
```
