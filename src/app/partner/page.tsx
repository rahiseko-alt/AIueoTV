"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { Copy, Check, ArrowLeft, Sparkles, ShieldCheck } from "lucide-react";
import { usePlatform } from "@/context/PlatformContext";
import { RoleGuard } from "@/components/RoleGuard";
import { isUuid } from "@/lib/supabase/mappers";

interface PartnerInvitee {
  id: string;
  name: string;
  joinedDate: string;
}

interface PartnerSummary {
  referralCode: string | null;
  activeCount: number;
  monthlyScheduledRevenue: number;
  invitees: PartnerInvitee[];
}

function PartnerPortalContent() {
  const { currentUser, fetchWithAuth } = usePlatform();
  const [copied, setCopied] = useState(false);
  const [qrMode, setQrMode] = useState<"standard" | "free">("standard");
  const [summary, setSummary] = useState<PartnerSummary | null>(null);
  const [isLoadingSummary, setIsLoadingSummary] = useState(true);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  useEffect(() => {
    if (!currentUser?.id) return;

    if (!isUuid(currentUser.id)) {
      setSummary({
        referralCode: currentUser.referralCode ?? null,
        activeCount: 0,
        monthlyScheduledRevenue: 0,
        invitees: [],
      });
      setIsLoadingSummary(false);
      setSummaryError(null);
      return;
    }

    let cancelled = false;
    setIsLoadingSummary(true);
    setSummaryError(null);

    fetchWithAuth("/api/partner/summary", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error("紹介実績の取得に失敗しました");
        }
        return (await res.json()) as PartnerSummary;
      })
      .then((data) => {
        if (!cancelled && data) {
          setSummary({
            referralCode: data.referralCode ?? null,
            activeCount: Number(data.activeCount || 0),
            monthlyScheduledRevenue: Number(data.monthlyScheduledRevenue || 0),
            invitees: Array.isArray(data.invitees) ? data.invitees : [],
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSummaryError("紹介実績の取得に失敗しました");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingSummary(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [currentUser?.id, currentUser?.referralCode, fetchWithAuth]);

  if (!currentUser) {
    return null;
  }

  const isAdminUser = Boolean(currentUser.isAdmin);
  const activeInvitees = summary?.invitees || [];
  const activeCount = summary?.activeCount ?? 0;
  const monthlyScheduledRevenue = summary?.monthlyScheduledRevenue ?? 0;

  const refCode =
    summary?.referralCode ||
    currentUser.referralCode ||
    `ref-${currentUser.crmCode.toLowerCase()}`;
  const effectiveQrMode = isAdminUser ? qrMode : "standard";
  const inviteUrl =
    effectiveQrMode === "free"
      ? `https://aiueotv.vercel.app/?ref=${encodeURIComponent(refCode)}&invite=free`
      : `https://aiueotv.vercel.app/?ref=${encodeURIComponent(refCode)}`;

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
        {/* 1. 招待QR（運営のみ 通常QR / 無料QR の2種類発行） */}
        <section
          style={{
            border:
              effectiveQrMode === "free" ? "2px solid #eab308" : "1px solid #e5e7eb",
            borderRadius: "12px",
            padding: "22px 18px",
            backgroundColor: effectiveQrMode === "free" ? "#fffbeb" : "#ffffff",
            textAlign: "center",
          }}
        >
          <h2
            style={{
              fontSize: "17px",
              fontWeight: 700,
              letterSpacing: "0.02em",
              color: "#111827",
              marginBottom: isAdminUser ? "14px" : "16px",
            }}
          >
            {effectiveQrMode === "free" ? "運営専用：無料招待QR" : "招待QR"}
          </h2>

          {isAdminUser && (
            <div
              style={{
                maxWidth: "400px",
                margin: "0 auto 14px",
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "6px",
                padding: "4px",
                borderRadius: "9px",
                backgroundColor: "#f3f4f6",
                border: "1px solid #e5e7eb",
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setQrMode("standard");
                  setCopied(false);
                }}
                style={{
                  padding: "9px 10px",
                  borderRadius: "6px",
                  border: "none",
                  backgroundColor: effectiveQrMode === "standard" ? "#111827" : "transparent",
                  color: effectiveQrMode === "standard" ? "#ffffff" : "#4b5563",
                  fontSize: "13px",
                  fontWeight: 700,
                  letterSpacing: "0.02em",
                  cursor: "pointer",
                }}
              >
                通常QR（2週間無料）
              </button>
              <button
                type="button"
                onClick={() => {
                  setQrMode("free");
                  setCopied(false);
                }}
                style={{
                  padding: "9px 10px",
                  borderRadius: "6px",
                  border: "none",
                  backgroundColor: effectiveQrMode === "free" ? "#eab308" : "transparent",
                  color: effectiveQrMode === "free" ? "#111827" : "#4b5563",
                  fontSize: "13px",
                  fontWeight: 700,
                  letterSpacing: "0.02em",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "5px",
                }}
              >
                <Sparkles size={14} />
                <span>無料QR（無期限）</span>
              </button>
            </div>
          )}

          <p
            style={{
              fontSize: "12.5px",
              color: effectiveQrMode === "free" ? "#92400e" : "#6b7280",
              margin: "0 auto 16px",
              maxWidth: "460px",
              lineHeight: 1.55,
              fontWeight: effectiveQrMode === "free" ? 700 : 500,
            }}
          >
            {effectiveQrMode === "free" ? (
              <span style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
                <ShieldCheck size={14} />
                運営限定：このQRから登録すると「支払無し・無期限無料（原則プレイヤー非カウント）」が自動付与されます。
              </span>
            ) : (
              "このQRから登録すると自動で2週間無料視聴が付与されます。有料プラン（月額¥1,000）継続で毎月¥200の紹介報酬が発生します。"
            )}
          </p>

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
              alt={effectiveQrMode === "free" ? "運営専用 無料招待QRコード" : "通常招待QRコード"}
              width={156}
              height={156}
              style={{ display: "block" }}
            />
          </div>

          <div
            style={{
              maxWidth: "440px",
              margin: "0 auto",
              display: "flex",
              alignItems: "center",
              gap: "8px",
              backgroundColor: "#ffffff",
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
                backgroundColor: effectiveQrMode === "free" ? "#b45309" : "#111827",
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
            {isLoadingSummary ? (
              <span style={{ fontSize: "14px", fontWeight: 700, color: "#6b7280" }}>
                読み込み中...
              </span>
            ) : (
              <div>
                <span style={{ fontSize: "26px", fontWeight: 900, color: "#111827" }}>
                  ¥{monthlyScheduledRevenue.toLocaleString()}
                </span>
                <span style={{ fontSize: "12px", color: "#6b7280", marginLeft: "6px", fontWeight: 600 }}>
                  （継続中 {activeCount}名 × ¥200）
                </span>
              </div>
            )}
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
            <span>{isLoadingSummary ? "..." : `${activeCount}名`}</span>
          </div>

          {isLoadingSummary ? (
            <div
              style={{
                padding: "24px",
                textAlign: "center",
                fontSize: "13px",
                color: "#6b7280",
                border: "1px dashed #e5e7eb",
                borderRadius: "8px",
              }}
            >
              紹介実績を読み込み中...
            </div>
          ) : summaryError ? (
            <div
              style={{
                padding: "24px",
                textAlign: "center",
                fontSize: "13px",
                color: "#dc2626",
                border: "1px dashed #fecaca",
                borderRadius: "8px",
              }}
            >
              {summaryError}
            </div>
          ) : activeInvitees.length === 0 ? (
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
