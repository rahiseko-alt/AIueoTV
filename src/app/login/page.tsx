"use client";

import React, { Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { LogOut, ArrowRight } from "lucide-react";
import { usePlatform } from "@/context/PlatformContext";
import { getAccountAccessSummary, getRoleBadges } from "@/lib/rbac";
import { AuthGateView } from "@/components/AuthGateView";

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "/";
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
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: "18px",
            }}
          >
            <Link href="/" className="dropout-logo-text" style={{ fontSize: "20px" }}>
              AIueo TV
            </Link>
            <span
              style={{
                fontSize: "11px",
                fontWeight: 800,
                padding: "3px 9px",
                borderRadius: "999px",
                backgroundColor:
                  access.tone === "paid"
                    ? "rgba(34, 197, 94, 0.16)"
                    : access.tone === "free"
                      ? "rgba(254, 234, 59, 0.16)"
                      : "rgba(255, 255, 255, 0.1)",
                color:
                  access.tone === "paid"
                    ? "#4ade80"
                    : access.tone === "free"
                      ? "#feea3b"
                      : "#aaaaaa",
              }}
            >
              {access.shortLabel}
            </span>
          </div>

          <div
            style={{
              padding: "14px",
              borderRadius: "10px",
              backgroundColor: "#141414",
              border: "1px solid #2c2c2c",
              marginBottom: "18px",
            }}
          >
            <div style={{ fontSize: "11px", color: "#9ca3af", marginBottom: "4px" }}>
              ログイン中のアカウント
            </div>
            <div style={{ fontSize: "16px", fontWeight: 800, color: "#ffffff" }}>
              {currentUser.name}
            </div>
            <div style={{ fontSize: "12.5px", color: "#9ca3af", marginTop: "2px" }}>
              {currentUser.email}
            </div>
            <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginTop: "8px" }}>
              {getRoleBadges(currentUser).map((b) => (
                <span
                  key={b}
                  style={{
                    fontSize: "11px",
                    fontWeight: 700,
                    padding: "2px 8px",
                    borderRadius: "999px",
                    backgroundColor: "#262626",
                    color: "#e5e5e5",
                  }}
                >
                  {b}
                </span>
              ))}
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
