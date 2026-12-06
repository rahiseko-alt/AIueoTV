"use client";

import React, { useState } from "react";
import { ShieldAlert, Smartphone, RefreshCw, LogOut } from "lucide-react";
import { usePlatform } from "@/context/PlatformContext";

export function SessionGuardOverlay() {
  const {
    currentUser,
    sessionConflict,
    deviceLimitError,
    claimCurrentSession,
    logout,
  } = usePlatform();
  const [isReclaiming, setIsReclaiming] = useState(false);

  if (!currentUser || (!sessionConflict && !deviceLimitError)) {
    return null;
  }

  const handleReclaim = async () => {
    setIsReclaiming(true);
    try {
      await claimCurrentSession();
    } finally {
      setIsReclaiming(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        backgroundColor: "rgba(0, 0, 0, 0.86)",
        backdropFilter: "blur(6px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "20px",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: "430px",
          backgroundColor: "#1b1b1b",
          border: "1px solid #333333",
          borderRadius: "14px",
          padding: "26px 22px",
          color: "#ffffff",
          boxShadow: "0 24px 64px rgba(0, 0, 0, 0.7)",
        }}
      >
        {deviceLimitError ? (
          <>
            <div
              style={{
                width: "48px",
                height: "48px",
                borderRadius: "50%",
                backgroundColor: "rgba(239, 68, 68, 0.16)",
                color: "#f87171",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                margin: "0 auto 14px",
              }}
            >
              <Smartphone size={24} />
            </div>
            <h2
              style={{
                fontSize: "18px",
                fontWeight: 800,
                textAlign: "center",
                marginBottom: "8px",
              }}
            >
              登録端末の上限（{deviceLimitError.maxDevices}台）に達しています
            </h2>
            <p
              style={{
                fontSize: "13px",
                color: "#bebebb",
                lineHeight: 1.65,
                textAlign: "center",
                marginBottom: "16px",
              }}
            >
              アカウント使い回し防止のため、1アカウントにつき最大 {deviceLimitError.maxDevices} 台までご利用いただけます。既存の登録端末からご利用いただくか、運営管理者へ端末リセットをご依頼ください。
            </p>

            {deviceLimitError.devices.length > 0 && (
              <div
                style={{
                  backgroundColor: "#141414",
                  border: "1px solid #2e2e2e",
                  borderRadius: "8px",
                  padding: "10px 12px",
                  marginBottom: "18px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "8px",
                }}
              >
                <div style={{ fontSize: "11px", fontWeight: 700, color: "#8c8c8c" }}>
                  登録済み端末
                </div>
                {deviceLimitError.devices.map((d) => (
                  <div
                    key={d.deviceId}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "8px",
                      fontSize: "12.5px",
                    }}
                  >
                    <span style={{ fontWeight: 700, color: "#f3f4f6" }}>{d.deviceLabel}</span>
                    <span style={{ fontSize: "11px", color: "#8c8c8c" }}>
                      {d.lastSeenAt.slice(0, 10)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              <button
                type="button"
                disabled={isReclaiming}
                onClick={handleReclaim}
                style={{
                  width: "100%",
                  padding: "11px 16px",
                  borderRadius: "8px",
                  border: "none",
                  backgroundColor: "#feea3b",
                  color: "#000000",
                  fontSize: "14px",
                  fontWeight: 800,
                  cursor: isReclaiming ? "wait" : "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "6px",
                }}
              >
                <RefreshCw size={15} />
                <span>{isReclaiming ? "確認中..." : "再確認する"}</span>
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
                <span>ログアウト</span>
              </button>
            </div>
          </>
        ) : (
          <>
            <div
              style={{
                width: "48px",
                height: "48px",
                borderRadius: "50%",
                backgroundColor: "rgba(254, 234, 59, 0.16)",
                color: "#feea3b",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                margin: "0 auto 14px",
              }}
            >
              <ShieldAlert size={24} />
            </div>
            <h2
              style={{
                fontSize: "18px",
                fontWeight: 800,
                textAlign: "center",
                marginBottom: "8px",
              }}
            >
              別の端末で接続されました
            </h2>
            <p
              style={{
                fontSize: "13px",
                color: "#bebebb",
                lineHeight: 1.65,
                textAlign: "center",
                marginBottom: "18px",
              }}
            >
              1アカウントにつき同時接続は1台までです。
              <br />
              <strong style={{ color: "#ffffff" }}>
                {sessionConflict?.activeDeviceLabel || "別の端末"}
              </strong>{" "}
              での接続を検知したため、この端末での視聴を停止しました。
            </p>

            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              <button
                type="button"
                disabled={isReclaiming}
                onClick={handleReclaim}
                style={{
                  width: "100%",
                  padding: "11px 16px",
                  borderRadius: "8px",
                  border: "none",
                  backgroundColor: "#feea3b",
                  color: "#000000",
                  fontSize: "14px",
                  fontWeight: 800,
                  cursor: isReclaiming ? "wait" : "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "6px",
                }}
              >
                <RefreshCw size={15} />
                <span>
                  {isReclaiming ? "切り替え中..." : "この端末で視聴を再開する"}
                </span>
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
                <span>ログアウト</span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
