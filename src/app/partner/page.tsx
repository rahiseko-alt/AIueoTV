"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Copy, Check, ArrowLeft } from "lucide-react";
import { usePlatform } from "@/context/PlatformContext";
import { RoleGuard } from "@/components/RoleGuard";

function PartnerPortalContent() {
  const { accounts, currentUser } = usePlatform();
  const [copied, setCopied] = useState(false);

  // If operator admin previews /partner, show default referrer account
  const activeReferrer =
    currentUser?.isReferrer
      ? currentUser
      : accounts.find((a) => a.isReferrer) || accounts[0];

  if (!activeReferrer) {
    return null;
  }

  // Live sync with CRM: ONLY active ("living") referred members
  const activeInvitees = accounts.filter(
    (a) => a.referredByUserId === activeReferrer.id && a.subscriptionStatus === "継続中"
  );
  const monthlyScheduledRevenue = activeInvitees.length * 200;

  const refCode = activeReferrer.referralCode || `ref-${activeReferrer.crmCode.toLowerCase()}`;
  const inviteUrl = `https://aiueotv.vercel.app/?ref=${refCode}`;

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
            padding: "12px 14px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "8px",
            flexWrap: "wrap",
          }}
        >
          <div style={{ fontWeight: 800, fontSize: "15.5px", color: "#111827" }}>
            AIueo TV 紹介者ポータル
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
            <Link
              href="/account"
              style={{
                fontSize: "12.5px",
                fontWeight: 700,
                color: "#111827",
                padding: "6px 11px",
                borderRadius: "6px",
                border: "1px solid #e5e7eb",
                backgroundColor: "#ffffff",
                whiteSpace: "nowrap",
              }}
            >
              マイページ
            </Link>
            <Link
              href="/"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                fontSize: "12.5px",
                fontWeight: 600,
                color: "#4b5563",
                padding: "6px 11px",
                borderRadius: "6px",
                border: "1px solid #e5e7eb",
                backgroundColor: "#f9fafb",
                whiteSpace: "nowrap",
              }}
            >
              <ArrowLeft size={14} />
              <span>トップ</span>
            </Link>
          </div>
        </div>
      </header>

      <main
        style={{
          maxWidth: "760px",
          margin: "0 auto",
          padding: "24px 16px 64px",
          display: "flex",
          flexDirection: "column",
          gap: "22px",
        }}
      >
        {/* 1. 招待QR */}
        <section
          style={{
            border: "1px solid #e5e7eb",
            borderRadius: "12px",
            padding: "22px 18px",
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
            padding: "22px 18px",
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

          {activeInvitees.length === 0 ? (
            <div
              style={{
                padding: "24px",
                textAlign: "center",
                fontSize: "13px",
                color: "#9ca3af",
                border: "1px dashed #e5e7eb",
                borderRadius: "8px",
              }}
            >
              現在継続中の招待者はいません
            </div>
          ) : (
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
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "13px 16px",
                    borderTop: idx === 0 ? "none" : "1px solid #f3f4f6",
                    backgroundColor: "#ffffff",
                  }}
                >
                  <div>
                    <div style={{ fontSize: "14px", fontWeight: 700, color: "#111827" }}>
                      {rec.name}
                    </div>
                    <div style={{ fontSize: "12px", color: "#6b7280", marginTop: "2px" }}>
                      入会日: {rec.joinedDate}
                    </div>
                  </div>
                  <div style={{ fontSize: "13px", fontWeight: 700, color: "#111827" }}>
                    ¥200 / 月
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

export default function PartnerPortalPage() {
  return (
    <RoleGuard requiredRole="referrer" theme="light" nextPath="/partner">
      <PartnerPortalContent />
    </RoleGuard>
  );
}
