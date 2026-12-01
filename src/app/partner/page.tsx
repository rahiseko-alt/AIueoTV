"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Copy, Check, ArrowLeft } from "lucide-react";
import { usePlatform } from "@/context/PlatformContext";

export default function PartnerPortalPage() {
  const { referralRecords } = usePlatform();
  const [copied, setCopied] = useState(false);

  // 生きてる人（現在継続中・アクティブな会員）のみ
  const activeInvitees = referralRecords.filter(
    (r) => r.status === "継続課金中" || r.status === "今月新規"
  );
  const monthlyScheduledRevenue = activeInvitees.length * 200;

  const inviteUrl = "https://site-1120.vercel.app/?ref=intro-suzuki";

  const handleCopy = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(inviteUrl).catch(() => {});
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        backgroundColor: "#ffffff",
        color: "#111827",
        fontFamily:
          '-apple-system, BlinkMacSystemFont, "Segoe UI", "Hiragino Kaku Gothic ProN", "Hiragino Sans", Meiryo, sans-serif',
      }}
    >
      {/* Simple White Header */}
      <header
        style={{
          borderBottom: "1px solid #e5e7eb",
          backgroundColor: "#ffffff",
          position: "sticky",
          top: 0,
          zIndex: 20,
        }}
      >
        <div
          style={{
            maxWidth: "760px",
            margin: "0 auto",
            padding: "14px 20px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ fontWeight: 800, fontSize: "16px", color: "#111827" }}>
            アイウエオTV 紹介者ポータル
          </div>
          <Link
            href="/"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              fontSize: "13px",
              fontWeight: 600,
              color: "#4b5563",
              padding: "6px 12px",
              borderRadius: "6px",
              border: "1px solid #e5e7eb",
              backgroundColor: "#f9fafb",
            }}
          >
            <ArrowLeft size={14} />
            <span>トップへ戻る</span>
          </Link>
        </div>
      </header>

      <main
        style={{
          maxWidth: "760px",
          margin: "0 auto",
          padding: "28px 20px 64px",
          display: "flex",
          flexDirection: "column",
          gap: "24px",
        }}
      >
        {/* 1. 招待QR */}
        <section
          style={{
            border: "1px solid #e5e7eb",
            borderRadius: "12px",
            padding: "24px",
            backgroundColor: "#ffffff",
            textAlign: "center",
          }}
        >
          <h2
            style={{
              fontSize: "15px",
              fontWeight: 800,
              color: "#111827",
              marginBottom: "16px",
            }}
          >
            招待QR
          </h2>

          {/* Clean Scannable QR Code */}
          <div
            style={{
              width: "180px",
              height: "180px",
              margin: "0 auto 16px",
              padding: "12px",
              border: "1px solid #e5e7eb",
              borderRadius: "10px",
              backgroundColor: "#ffffff",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <img
              src={`https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(
                inviteUrl
              )}`}
              alt="招待QRコード"
              width={156}
              height={156}
              style={{ display: "block" }}
            />
          </div>

          <div
            style={{
              maxWidth: "420px",
              margin: "0 auto",
              display: "flex",
              alignItems: "center",
              gap: "8px",
              backgroundColor: "#f9fafb",
              border: "1px solid #e5e7eb",
              borderRadius: "8px",
              padding: "8px 12px",
            }}
          >
            <span
              style={{
                flex: 1,
                fontSize: "12.5px",
                color: "#374151",
                fontFamily: "monospace",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                textAlign: "left",
              }}
            >
              {inviteUrl}
            </span>
            <button
              type="button"
              onClick={handleCopy}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                padding: "6px 12px",
                borderRadius: "6px",
                border: "none",
                backgroundColor: "#111827",
                color: "#ffffff",
                fontSize: "12px",
                fontWeight: 700,
                cursor: "pointer",
                flexShrink: 0,
              }}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              <span>{copied ? "コピー済" : "URLコピー"}</span>
            </button>
          </div>
        </section>

        {/* 2. 紹介実績（今月の収益予定 ＋ 招待者一覧［生きてる人のみ］） */}
        <section
          style={{
            border: "1px solid #e5e7eb",
            borderRadius: "12px",
            padding: "24px",
            backgroundColor: "#ffffff",
          }}
        >
          <h2
            style={{
              fontSize: "15px",
              fontWeight: 800,
              color: "#111827",
              marginBottom: "16px",
            }}
          >
            紹介実績
          </h2>

          {/* 今月の収益予定 */}
          <div
            style={{
              backgroundColor: "#f9fafb",
              border: "1px solid #e5e7eb",
              borderRadius: "10px",
              padding: "16px 18px",
              display: "flex",
              alignItems: "baseline",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: "6px",
              marginBottom: "22px",
            }}
          >
            <span style={{ fontSize: "14px", fontWeight: 700, color: "#4b5563" }}>
              今月の収益予定
            </span>
            <div>
              <span style={{ fontSize: "26px", fontWeight: 900, color: "#111827" }}>
                ¥{monthlyScheduledRevenue.toLocaleString()}
              </span>
              <span style={{ fontSize: "12px", color: "#6b7280", marginLeft: "6px", fontWeight: 600 }}>
                （継続中 {activeInvitees.length}名 × ¥200）
              </span>
            </div>
          </div>

          {/* 招待者一覧（生きてる人のみ） */}
          <div
            style={{
              fontSize: "13px",
              fontWeight: 700,
              color: "#4b5563",
              marginBottom: "10px",
              display: "flex",
              justifyContent: "space-between",
            }}
          >
            <span>招待者一覧（継続中のみ）</span>
            <span>{activeInvitees.length}名</span>
          </div>

          <div
            style={{
              border: "1px solid #e5e7eb",
              borderRadius: "8px",
              overflow: "hidden",
            }}
          >
            {activeInvitees.map((rec, idx) => (
              <div
                key={rec.id}
                style={{
                  padding: "12px 16px",
                  backgroundColor: "#ffffff",
                  borderTop: idx === 0 ? "none" : "1px solid #e5e7eb",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  fontSize: "14px",
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, color: "#111827" }}>
                    {rec.viewerName.replace(/（.*）/, "")}
                  </div>
                  <div style={{ fontSize: "12px", color: "#6b7280", marginTop: "2px" }}>
                    入会日: {rec.joinedDate}
                  </div>
                </div>
                <div style={{ fontWeight: 800, color: "#111827" }}>¥200 / 月</div>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
