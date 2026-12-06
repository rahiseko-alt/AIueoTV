"use client";

import React, { Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { LogOut, ArrowRight } from "lucide-react";
import { usePlatform } from "@/context/PlatformContext";
import { getAccountAccessSummary, getLicenseText } from "@/lib/rbac";
import { AuthGateView } from "@/components/AuthGateView";
import { UserAvatar } from "@/components/UserAvatar";

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawNext = searchParams.get("next") || "/";
  const nextPath =
    rawNext.startsWith("/") && !rawNext.startsWith("//") && !rawNext.startsWith("/\\")
      ? rawNext
      : "/";
  const refCode = searchParams.get("ref") || undefined;
  const inviteMode = searchParams.get("invite") === "free" ? "free" : undefined;
  const modeParam = searchParams.get("mode");

  const { currentUser, programs, logout } = usePlatform();

  if (currentUser) {
    const access = getAccountAccessSummary(currentUser);
    return (
      <div
        style={{
          minHeight: "100vh",
          backgroundColor: "#0e0e0e",
          color: "#ffffff",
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
            backgroundColor: "#1b1b1b",
            border: "1px solid #303030",
            borderRadius: "14px",
            padding: "26px 22px",
            boxShadow: "0 20px 50px rgba(0, 0, 0, 0.55)",
          }}
        >
          <div style={{ marginBottom: "18px" }}>
            <Link href="/" className="dropout-logo-text" style={{ fontSize: "20px" }}>
              AIueo TV
            </Link>
          </div>

          <div
            style={{
              padding: "14px",
              borderRadius: "10px",
              backgroundColor: "#141414",
              border: "1px solid #2c2c2c",
              marginBottom: "18px",
              display: "flex",
              alignItems: "center",
              gap: "12px",
            }}
          >
            <UserAvatar
              name={currentUser.name}
              email={currentUser.email}
              avatarUrl={currentUser.avatarUrl}
              size={44}
            />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: "15.5px", fontWeight: 700, color: "#ffffff" }}>
                {currentUser.name}
              </div>
              <div style={{ fontSize: "12.5px", color: "#9ca3af", marginTop: "2px", overflowWrap: "anywhere" }}>
                {currentUser.email}
              </div>
              <div style={{ fontSize: "12px", color: "#8c8c8c", marginTop: "4px" }}>
                {access.label}
              </div>
              <div style={{ fontSize: "12px", color: "#737373", marginTop: "1px" }}>
                {getLicenseText(currentUser)}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            <button
              type="button"
              onClick={() => router.push(nextPath)}
              style={{
                width: "100%",
                padding: "12px 16px",
                borderRadius: "8px",
                border: "none",
                backgroundColor: "#feea3b",
                color: "#000000",
                fontSize: "14px",
                fontWeight: 900,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "6px",
              }}
            >
              <span>このまま進む</span>
              <ArrowRight size={15} />
            </button>

            <button
              type="button"
              onClick={logout}
              style={{
                width: "100%",
                padding: "10px 16px",
                borderRadius: "8px",
                border: "1px solid #3a3a3a",
                backgroundColor: "transparent",
                color: "#d4d4d4",
                fontSize: "13px",
                fontWeight: 700,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "6px",
              }}
            >
              <LogOut size={14} />
              <span>ログアウトして別のアカウントへ切替</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <AuthGateView
      variant="login"
      initialMode={modeParam === "signup" || Boolean(refCode) || inviteMode === "free" ? "signup" : "login"}
      nextPath={nextPath}
      refCodeParam={refCode}
      inviteModeParam={inviteMode}
      programs={programs}
    />
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginContent />
    </Suspense>
  );
}
