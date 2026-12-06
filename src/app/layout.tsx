import type { Metadata } from "next";
import "./globals.css";
import { PlatformProvider } from "@/context/PlatformContext";
import { SessionGuardOverlay } from "@/components/SessionGuardOverlay";

export const metadata: Metadata = {
  title: "AIueo TV | 番組・動画見放題",
  description:
    "みんなで盛り上げて、みんなでチャンスを作る動画・番組配信サービス。初回2週間無料・月額1,000円で見放題。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja">
      <body>
        <PlatformProvider>
          {children}
          <SessionGuardOverlay />
        </PlatformProvider>
      </body>
    </html>
  );
}
