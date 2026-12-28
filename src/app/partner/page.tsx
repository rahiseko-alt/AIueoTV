"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { Copy, Check, ArrowLeft, Sparkles, ShieldCheck } from "lucide-react";
import { usePlatform } from "@/context/PlatformContext";
import { RoleGuard } from "@/components/RoleGuard";
import { LocalQrCode } from "@/components/LocalQrCode";
import { isUuid } from "@/lib/supabase/mappers";

interface PartnerInvitee {
  id: string;
  name: string;
  joinedDate: string;
  status?: "paid" | "trial" | "inactive";
}

interface PartnerSummary {
  referralCode: string | null;
  activeCount: number;
  totalCount?: number;
  monthlyScheduledRevenue: number;
  invitees: PartnerInvitee[];
}

interface FreeInviteTokenRecord {
  id: string;
  token_prefix: string;
  label: string;
  max_uses: number;
  used_count: number;
  expires_at: string;
  revoked_at: string | null;
  created_at: string;
}

function formatTokenExpiryJst(iso: string): string {
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return iso.slice(0, 16);
    return new Intl.DateTimeFormat("ja-JP", {
      timeZone: "Asia/Tokyo",
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(dt);
  } catch {
    return iso.slice(0, 16);
  }
}

function PartnerPortalContent() {
  const { currentUser, fetchWithAuth } = usePlatform();
  const [copied, setCopied] = useState(false);
  const [qrMode, setQrMode] = useState<"standard" | "free">("standard");
  const [summary, setSummary] = useState<PartnerSummary | null>(null);
  const [isLoadingSummary, setIsLoadingSummary] = useState(true);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  // Admin-only dedicated free invite token state
  const [freeTokens, setFreeTokens] = useState<FreeInviteTokenRecord[]>([]);
  const [activeFreeInviteUrl, setActiveFreeInviteUrl] = useState<string | null>(null);
  const [tokenLabel, setTokenLabel] = useState<string>("");
  const [isIssuingToken, setIsIssuingToken] = useState(false);
  const [tokenError, setTokenError] = useState<string | null>(null);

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

  useEffect(() => {
    if (!currentUser?.isAdmin || !isUuid(currentUser.id) || qrMode !== "free") return;
    let cancelled = false;
    fetchWithAuth("/api/admin/invite-tokens", { cache: "no-store" })
      .then(async (res) => (res.ok ? ((await res.json()) as { tokens?: FreeInviteTokenRecord[] }) : null))
      .then((data) => {
        if (!cancelled && data?.tokens) {
          setFreeTokens(data.tokens);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [currentUser?.id, currentUser?.isAdmin, qrMode, fetchWithAuth]);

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
      ? activeFreeInviteUrl || ""
      : `https://aiueotv.vercel.app/?ref=${encodeURIComponent(refCode)}`;

  const handleIssueFreeToken = async () => {
    setTokenError(null);
    setIsIssuingToken(true);
    try {
      const res = await fetchWithAuth("/api/admin/invite-tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: tokenLabel.trim(),
        }),
      });
      const data = (await res.json()) as {
        token?: FreeInviteTokenRecord;
        inviteUrl?: string;
        error?: string;
      };
      if (!res.ok || !data.inviteUrl) {
        setTokenError(data.error || "専用トークンの発行に失敗しました");
        return;
      }
      setActiveFreeInviteUrl(data.inviteUrl);
      if (data.token) {
        setFreeTokens((prev) => [data.token!, ...prev]);
      }
      setTokenLabel("");
      setCopied(false);
    } catch {
      setTokenError("専用トークンの発行中に通信エラーが発生しました");
    } finally {
      setIsIssuingToken(false);
    }
  };

  const handleRevokeFreeToken = async (id: string) => {
    setTokenError(null);
    try {
      const res = await fetchWithAuth("/api/admin/invite-tokens", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, revoke: true }),
      });
      const data = (await res.json()) as { token?: FreeInviteTokenRecord; error?: string };
      if (!res.ok || !data.token) {
        setTokenError(data.error || "失効処理に失敗しました");
        return;
      }
      setFreeTokens((prev) => prev.map((t) => (t.id === id ? data.token! : t)));
    } catch {
      setTokenError("失効処理中に通信エラーが発生しました");
    }
  };

  const handleCopy = () => {
    if (!inviteUrl) return;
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
                運営限定：1回限り・24時間有効の専用トークンを発行し、登録時に「無期限無料（原則プレイヤー非カウント）」を付与します。
              </span>
            ) : (
              "このQRから登録すると自動で2週間無料視聴が付与されます。有料プラン（月額¥1,000）継続で毎月¥200の紹介報酬が発生します。"
            )}
          </p>

          {effectiveQrMode === "free" && (
            <div
              style={{
                maxWidth: "460px",
                margin: "0 auto 16px",
                padding: "12px",
                borderRadius: "8px",
                backgroundColor: "#ffffff",
                border: "1px solid #fde68a",
                textAlign: "left",
              }}
            >
              <div style={{ marginBottom: "8px" }}>
                <input
                  type="text"
                  value={tokenLabel}
                  onChange={(e) => setTokenLabel(e.target.value)}
                  placeholder="用途メモ（例：関係者テスト）"
                  maxLength={80}
                  style={{
                    width: "100%",
                    boxSizing: "border-box",
                    padding: "7px 9px",
                    borderRadius: "6px",
                    border: "1px solid #d1d5db",
                    fontSize: "12.5px",
                  }}
                />
              </div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                <span style={{ fontSize: "11px", color: "#6b7280" }}>
                  1回限り（使い回し不可） / 有効 24時間（URLは発行直後のみ表示）
                </span>
                <button
                  type="button"
                  disabled={isIssuingToken}
                  onClick={handleIssueFreeToken}
                  style={{
                    padding: "7px 14px",
                    borderRadius: "6px",
                    border: "none",
                    backgroundColor: "#b45309",
                    color: "#ffffff",
                    fontSize: "12.5px",
                    fontWeight: 700,
                    cursor: isIssuingToken ? "wait" : "pointer",
                    opacity: isIssuingToken ? 0.65 : 1,
                    whiteSpace: "nowrap",
                  }}
                >
                  {isIssuingToken ? "発行中..." : "専用無料QRを発行"}
                </button>
              </div>
              {tokenError && (
                <div style={{ marginTop: "8px", fontSize: "12px", color: "#b91c1c", fontWeight: 600 }}>
                  {tokenError}
                </div>
              )}
            </div>
          )}

          {inviteUrl ? (
            <>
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
                <LocalQrCode
                  value={inviteUrl}
                  size={156}
                  alt={effectiveQrMode === "free" ? "運営専用 無料招待QRコード" : "通常招待QRコード"}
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
            </>
          ) : (
            <div style={{ fontSize: "12.5px", color: "#92400e", padding: "12px 0" }}>
              上の「専用無料QRを発行」ボタンを押すと、1回限り・24時間有効の専用トークンURLとQRコードが生成されます。
            </div>
          )}

          {effectiveQrMode === "free" && freeTokens.length > 0 && (
            <div
              style={{
                maxWidth: "460px",
                margin: "16px auto 0",
                textAlign: "left",
                borderTop: "1px solid #fde68a",
                paddingTop: "12px",
              }}
            >
              <div style={{ fontSize: "12px", fontWeight: 700, color: "#92400e", marginBottom: "8px" }}>
                発行済み専用トークン（最新{freeTokens.length}件）
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                {freeTokens.slice(0, 10).map((tok) => {
                  const isRevoked = Boolean(tok.revoked_at);
                  const isExpired = Date.parse(tok.expires_at) <= Date.now();
                  const isExhausted = tok.used_count >= tok.max_uses;
                  const statusLabel = isRevoked
                    ? "失効済"
                    : isExpired
                      ? "期限切"
                      : isExhausted
                        ? tok.max_uses === 1
                          ? "使用済"
                          : "上限達"
                        : "有効";
                  return (
                    <div
                      key={tok.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "8px",
                        padding: "7px 10px",
                        borderRadius: "6px",
                        backgroundColor: "#ffffff",
                        border: "1px solid #f3f4f6",
                        fontSize: "12px",
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, color: "#111827" }}>
                          <span style={{ fontFamily: "monospace" }}>{tok.token_prefix}…</span>{" "}
                          {tok.label || "（メモなし）"}
                        </div>
                        <div style={{ fontSize: "11px", color: "#6b7280" }}>
                          使用 {tok.used_count}/{tok.max_uses} ・ 期限 {formatTokenExpiryJst(tok.expires_at)} まで ・{" "}
                          <strong>{statusLabel}</strong>
                        </div>
                      </div>
                      {!isRevoked && !isExpired && !isExhausted && (
                        <button
                          type="button"
                          onClick={() => handleRevokeFreeToken(tok.id)}
                          style={{
                            padding: "4px 9px",
                            borderRadius: "5px",
                            border: "1px solid #fca5a5",
                            backgroundColor: "#fef2f2",
                            color: "#b91c1c",
                            fontSize: "11.5px",
                            fontWeight: 700,
                            cursor: "pointer",
                            flexShrink: 0,
                          }}
                        >
                          失効
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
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
                  （有料継続中 {activeCount}名 × ¥200）
                </span>
              </div>
            )}
          </div>

          {/* 招待者一覧 */}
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
            <span>招待者一覧</span>
            <span>{isLoadingSummary ? "..." : `${activeInvitees.length}名`}</span>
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
              まだ招待したメンバーはいません
            </div>
          ) : (
            <div
              style={{
                border: "1px solid #e5e7eb",
                borderRadius: "8px",
                overflow: "hidden",
              }}
            >
              {activeInvitees.map((rec, idx) => {
                const status = rec.status ?? "paid";
                const badge =
                  status === "paid"
                    ? { label: "有料継続中", bg: "#ecfdf5", color: "#047857", border: "#a7f3d0" }
                    : status === "trial"
                      ? { label: "無料お試し中", bg: "#fffbeb", color: "#b45309", border: "#fde68a" }
                      : { label: "未契約", bg: "#f3f4f6", color: "#6b7280", border: "#e5e7eb" };
                return (
                  <div
                    key={rec.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "10px",
                      padding: "13px 16px",
                      borderTop: idx === 0 ? "none" : "1px solid #f3f4f6",
                      backgroundColor: "#ffffff",
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "8px",
                          flexWrap: "wrap",
                        }}
                      >
                        <span style={{ fontSize: "14px", fontWeight: 700, color: "#111827" }}>
                          {rec.name}
                        </span>
                        <span
                          style={{
                            fontSize: "11px",
                            fontWeight: 700,
                            padding: "2px 8px",
                            borderRadius: "999px",
                            backgroundColor: badge.bg,
                            color: badge.color,
                            border: `1px solid ${badge.border}`,
                            whiteSpace: "nowrap",
                          }}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <div style={{ fontSize: "12px", color: "#6b7280", marginTop: "2px" }}>
                        入会日: {rec.joinedDate}
                      </div>
                    </div>
                    <div
                      style={{
                        fontSize: "13px",
                        fontWeight: 700,
                        color: status === "paid" ? "#111827" : "#9ca3af",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {status === "paid" ? "¥200 / 月" : "¥0"}
                    </div>
                  </div>
                );
              })}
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
