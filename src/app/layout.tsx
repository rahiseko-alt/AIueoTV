import type { Metadata } from "next";
import "./globals.css";
import { PlatformProvider } from "@/context/PlatformContext";

export const metadata: Metadata = {
  title: "アイウエオTV | インディーズ番組・動画見放題",
  description:
    "みんなで盛り上げて、みんなでチャンスを作る動画・番組配信サービス。月額1,000円で見放題。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja">
      <body>
        <PlatformProvider>{children}</PlatformProvider>
      </body>
    </html>
  );
}
