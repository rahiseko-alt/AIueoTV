"use client";

import React, { useState, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { LogOut } from "lucide-react";
import { usePlatform } from "@/context/PlatformContext";
import { getRoleBadges } from "@/lib/rbac";

const QUICK_TEST_ACCOUNT_IDS = [
  "usr-cus-01",   // 視聴者のみ
  "usr-pl-01",    // プレイヤーのみ
  "usr-ref-01",   // 紹介者のみ
  "usr-pl-03",    // プレイヤー＋紹介者 兼任
  "usr-admin-01", // 運営（CRM）
];

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "/";

  const { accounts, currentUser, loginAs, loginByEmail, logout } = usePlatform();
  const [email, setEmail] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const quickAccounts = QUICK_TEST_ACCOUNT_IDS.map((id) =>
    accounts.find((a) => a.id === id)
  ).filter((a): a is NonNullable<typeof a> => Boolean(a));

  const handleEmailLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const user = loginByEmail(email);
    if (!user) {
      setErrorMsg("該当するメールアドレスが見つかりません");
      return;
    }
    setErrorMsg(null);
    router.push(nextPath);
  };

  const handleQuickLogin = (userId: string) => {
    loginAs(userId);
    const target = accounts.find((a) => a.id === userId);
    if (nextPath !== "/") {
      router.push(nextPath);
      return;
    }
    if (target?.isAdmin) router.push("/admin");
    else if (target?.isPlayer) router.push("/studio");
    else if (target?.isReferrer) router.push("/partner");
    else router.push("/");
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        backgroundColor: "#f8fafc",
        color: "#0f172a",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "20px",
        fontFamily:
          '-apple-system, BlinkMacSystemFont, "Segoe UI", "Hiragino Kaku Gothic ProN", "Hiragino Sans", Meiryo, sans-serif',
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: "420px",
          backgroundColor: "#ffffff",
          border: "1px solid #e2e8f0",
          borderRadius: "12px",
          padding: "26px 22px",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "18px" }}>
          <Link href="/" style={{ fontSize: "18px", fontWeight: 900, color: "#0f172a" }}>
            :AIUEOTV
          </Link>
          {currentUser && (
            <button
              type="button"
              onClick={logout}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                padding: "5px 10px",
                borderRadius: "6px",
                border: "1px solid #cbd5e1",
                backgroundColor: "#ffffff",
                color: "#475569",
                fontSize: "12px",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              <LogOut size={13} />
              <span>ログアウト</span>
            </button>
          )}
        </div>

        <h1 style={{ fontSize: "16px", fontWeight: 800, marginBottom: "14px" }}>ログイン</h1>

        <form onSubmit={handleEmailLogin} style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "22px" }}>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="メールアドレス"
            required
            style={{
              width: "100%",
              padding: "10px 12px",
              borderRadius: "6px",
              border: "1px solid #cbd5e1",
              fontSize: "14px",
              color: "#0f172a",
            }}
          />
          {errorMsg && (
            <div style={{ fontSize: "12px", color: "#dc2626", fontWeight: 700 }}>{errorMsg}</div>
          )}
          <button
            type="submit"
            style={{
              padding: "10px",
              borderRadius: "6px",
              border: "none",
              backgroundColor: "#0f172a",
              color: "#ffffff",
              fontSize: "14px",
              fontWeight: 800,
              cursor: "pointer",
            }}
          >
            ログイン
          </button>
        </form>

        {/* Role Test Switcher (1-ID Multi-Role Verification) */}
        <div style={{ borderTop: "1px solid #e2e8f0", paddingTop: "16px" }}>
          <div style={{ fontSize: "12px", fontWeight: 700, color: "#64748b", marginBottom: "10px" }}>
            ロール別アカウント切替（検証用）
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {quickAccounts.map((acc) => {
              const isCurrent = currentUser?.id === acc.id;
              return (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => handleQuickLogin(acc.id)}
                  style={{
                    width: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "8px",
                    padding: "10px 12px",
                    borderRadius: "8px",
                    border: isCurrent ? "1.5px solid #2563eb" : "1px solid #e2e8f0",
                    backgroundColor: isCurrent ? "#eff6ff" : "#f8fafc",
                    cursor: "pointer",
                    textAlign: "left",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: "13px", fontWeight: 800, color: "#0f172a" }}>
                      {acc.name}
                    </div>
                    <div style={{ fontSize: "11px", color: "#64748b" }}>{acc.email}</div>
                  </div>
                  <div style={{ display: "flex", gap: "4px", flexWrap: "wrap", justifyContent: "flex-end", flexShrink: 0 }}>
                    {getRoleBadges(acc).map((b) => (
                      <span
                        key={b}
                        style={{
                          padding: "2px 7px",
                          borderRadius: "999px",
                          fontSize: "11px",
                          fontWeight: 700,
                          backgroundColor:
                            b === "運営"
                              ? "#0f172a"
                              : b === "プレイヤー"
                              ? "#fef08a"
                              : b === "紹介者"
                              ? "#dbeafe"
                              : "#e2e8f0",
                          color: b === "運営" ? "#ffffff" : "#0f172a",
                        }}
                      >
                        {b}
                      </span>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginContent />
    </Suspense>
  );
}
