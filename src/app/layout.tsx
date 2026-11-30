import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "アイウエオTV | みんなで盛り上げて、みんなでチャンスを作る配信プラットフォーム",
  description:
    "まだ広く知られていない・売れていないプレイヤーたちが、自分たちと紹介者の力で視聴者を呼び込み、呼んだ分・見られた分がそのまま収益（60% / 20% / 20%）になる動画・番組配信プラットフォーム",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
