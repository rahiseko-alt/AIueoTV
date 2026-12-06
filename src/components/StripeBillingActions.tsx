"use client";

import React, { useState } from "react";
import { usePlatform } from "@/context/PlatformContext";

interface StripeBillingActionsProps {
  mode: "subscribe" | "portal";
}

export function StripeBillingActions({ mode }: StripeBillingActionsProps) {
  const { fetchWithAuth } = usePlatform();
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleClick = async () => {
    setErrorMsg(null);
    setLoading(true);
    try {
      const endpoint = mode === "subscribe" ? "/api/billing/checkout" : "/api/billing/portal";
      const res = await fetchWithAuth(endpoint, { method: "POST" });
      const data = (await res.json()) as {
        checkoutUrl?: string;
        portalUrl?: string;
        error?: string;
      };
      const redirectUrl = mode === "subscribe" ? data.checkoutUrl : data.portalUrl;
      if (!res.ok || !redirectUrl) {
        setErrorMsg(
          data.error ||
            (mode === "subscribe"
              ? "決済画面の起動に失敗しました"
              : "契約管理ポータルの起動に失敗しました")
        );
        return;
      }
      window.location.href = redirectUrl;
    } catch {
      setErrorMsg("通信エラーが発生しました。時間をおいて再度お試しください。");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
      <button
        type="button"
        disabled={loading}
        onClick={handleClick}
        style={{
          padding: "11px 18px",
          borderRadius: "8px",
          border: mode === "subscribe" ? "none" : "1px solid #444444",
          backgroundColor: mode === "subscribe" ? "#feea3b" : "#222222",
          color: mode === "subscribe" ? "#000000" : "#ffffff",
          fontSize: "13.5px",
          fontWeight: 800,
          cursor: loading ? "wait" : "pointer",
          opacity: loading ? 0.7 : 1,
          alignSelf: "flex-start",
        }}
      >
        {loading
          ? "Stripe画面を準備中..."
          : mode === "subscribe"
            ? "月額 ¥1,000 見放題プランを申し込む（Stripe）"
            : "お支払い方法の変更・解約（Stripeポータル）"}
      </button>
      {errorMsg && (
        <div style={{ fontSize: "12.5px", color: "#fca5a5", lineHeight: 1.5 }}>
          {errorMsg}
        </div>
      )}
    </div>
  );
}
