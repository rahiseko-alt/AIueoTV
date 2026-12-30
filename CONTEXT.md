# CONTEXT.md — AIueo TV 前提・制約

## プロジェクト概要

- **目的**: AIueo TV（動画配信・紹介者ポータル・会員管理プラットフォーム）の開発・保守
- **利用者**: 視聴会員・紹介者・運営管理者
- **実行環境**: Next.js 15 / Vercel / Supabase (PostgreSQL 16) + 複数AI共同開発（Claude Code / Codex / Antigravity）

## 技術スタック

- Next.js 15.3 / React 19 / TypeScript 5.8
- Supabase (`@supabase/supabase-js`) / PostgreSQL 16 / Vercel Blob / Stripe Webhook

## 推奨モデル指針

- **設計・独立レビュー・採点**: 最上位推論モデル
- **日常の実装・調査**: 標準上位〜バランス型モデル
- **読み取り専用の絞り込み検索**: 軽量モデル

## _Avoid_

- （API ルートで認証ガード `require*` を欠落させること、および生の `(error as Error).message` をレスポンスへ露出させることを禁止）
