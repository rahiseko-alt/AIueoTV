"use client";

import React from "react";
import Link from "next/link";
import { ShieldAlert, LogIn } from "lucide-react";
import { usePlatform } from "@/context/PlatformContext";
import { RequiredRole, hasRole, getRoleBadges } from "@/lib/rbac";

interface RoleGuardProps {
  requiredRole: RequiredRole;
  theme?: "dark" | "light";
  nextPath: string;
  children: React.ReactNode;
}

const ROLE_LABELS: Record<RequiredRole, string> = {
  viewer: "視聴者",
  player: "プレイヤー",
  referrer: "紹介者",
  admin: "運営（CRM）",
};

export function RoleGuard({ requiredRole, theme = "dark", nextPath, children }: RoleGuardProps) {
  const { currentUser, isAuthLoading } = usePlatform();

  if (hasRole(currentUser, requiredRole)) {
    return <>{children}</>;
  }

  const isLight = theme === "light";

  if (isAuthLoading) {
    return (
      <div
        style={{
          minHeight: "100vh",
          backgroundColor: isLight ? "#f8fafc" : "#141414",
          color: isLight ? "#475569" : "#bebebb",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: "14px",
          fontWeight: 700,
        }}
      >
        読み込み中...
      </div>
    );
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        backgroundColor: isLight ? "#f8fafc" : "#141414",
        color: isLight ? "#0f172a" : "#ffffff",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "20px",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: "420px",
          backgroundColor: isLight ? "#ffffff" : "#1c1c1c",
          border: `1px solid ${isLight ? "#e2e8f0" : "#2e2e2e"}`,
          borderRadius: "10px",
          padding: "28px 24px",
          textAlign: "center",
        }}
      >
        {!currentUser ? (
          <LogIn
            size={32}
            color={isLight ? "#0f172a" : "#feea3b"}
            style={{ margin: "0 auto 12px" }}
          />
        ) : (
          <ShieldAlert
            size={32}
            color={isLight ? "#dc2626" : "#feea3b"}
            style={{ margin: "0 auto 12px" }}
          />
        )}
        <h1 style={{ fontSize: "17px", fontWeight: 800, marginBottom: "8px" }}>
          {!currentUser ? "ログインが必要です" : "アクセス権限がありません"}
        </h1>
        <p
          style={{
            fontSize: "13px",
            color: isLight ? "#64748b" : "#bebebb",
            lineHeight: 1.6,
            marginBottom: "18px",
          }}
        >
          {!currentUser ? (
            requiredRole === "viewer" ? (
              "マイページを表示するにはログインしてください。"
            ) : (
              <>
                この画面（「<strong>{ROLE_LABELS[requiredRole]}</strong>」）を表示するにはログインしてください。
              </>
            )
          ) : (
            <>
              この画面には「<strong>{ROLE_LABELS[requiredRole]}</strong>」権限が必要です。
              <br />
              現在のアカウント：{currentUser.name}（{getRoleBadges(currentUser).join("・")}）
            </>
          )}
        </p>

        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          <Link
            href={`/login?next=${encodeURIComponent(nextPath)}`}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "6px",
              padding: "10px 16px",
              borderRadius: "6px",
              backgroundColor: isLight ? "#0f172a" : "#feea3b",
              color: isLight ? "#ffffff" : "#000000",
              fontSize: "13.5px",
              fontWeight: 800,
            }}
          >
            <LogIn size={15} />
            <span>{!currentUser ? "ログイン / 新規登録" : "別のアカウントに切り替える"}</span>
          </Link>

          <Link
            href="/"
            style={{
              display: "inline-block",
              padding: "9px 16px",
              borderRadius: "6px",
              border: `1px solid ${isLight ? "#cbd5e1" : "#323232"}`,
              color: isLight ? "#475569" : "#bebebb",
              fontSize: "13px",
              fontWeight: 700,
            }}
          >
            視聴トップへ戻る
          </Link>
        </div>
      </div>
    </div>
  );
}
