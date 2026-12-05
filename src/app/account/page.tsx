"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  User,
  CreditCard,
  Clock,
  ShieldCheck,
  QrCode,
  Film,
  Building2,
  Check,
  Copy,
  Edit3,
  LogOut,
  Lock,
  MessageSquare,
  ExternalLink,
  AlertTriangle,
} from "lucide-react";
import { usePlatform } from "@/context/PlatformContext";
import { RoleGuard } from "@/components/RoleGuard";
import { getRoleBadges, SubscriptionStatus } from "@/lib/rbac";
import { isUuid } from "@/lib/supabase/mappers";
import type { AccountActivityResponse } from "@/app/api/crm/accounts/[id]/route";

function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("ja-JP", {
      timeZone: "Asia/Tokyo",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16);
  }
}

function getStatusBadgeStyle(status: SubscriptionStatus): {
  bg: string;
  color: string;
  border: string;
} {
  if (status === "継続中") {
    return { bg: "rgba(34, 197, 94, 0.14)", color: "#4ade80", border: "rgba(74, 222, 128, 0.35)" };
  }
  if (status === "解約済") {
    return { bg: "rgba(148, 163, 184, 0.14)", color: "#cbd5e1", border: "rgba(148, 163, 184, 0.3)" };
  }
  return { bg: "rgba(254, 234, 59, 0.14)", color: "#feea3b", border: "rgba(254, 234, 59, 0.35)" };
}

function MemberAccountContent() {
  const router = useRouter();
  const {
    accounts,
    currentUser,
    programs,
    viewerWatchMap,
    updateAccountProfile,
    logout,
  } = usePlatform();

  const [isEditingName, setIsEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(currentUser?.name || "");
  const [isSaving, setIsSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [activity, setActivity] = useState<AccountActivityResponse | null>(null);
  const [isLoadingActivity, setIsLoadingActivity] = useState(false);

  useEffect(() => {
    if (currentUser?.name) {
      setNameInput(currentUser.name);
    }
  }, [currentUser?.name]);

  useEffect(() => {
    if (!currentUser?.id) return;
    let cancelled = false;
    setIsLoadingActivity(true);
    fetch(`/api/crm/accounts/${encodeURIComponent(currentUser.id)}`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AccountActivityResponse | null) => {
        if (!cancelled && data) {
          setActivity(data);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setIsLoadingActivity(false);
      });
    return () => {
      cancelled = true;
    };
  }, [currentUser?.id]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  };

  const referrerAccount = useMemo(() => {
    if (!currentUser?.referredByUserId) return null;
    return accounts.find((a) => a.id === currentUser.referredByUserId) || null;
  }, [accounts, currentUser?.referredByUserId]);

  const activeInvitees = useMemo(() => {
    if (!currentUser) return [];
    return accounts.filter(
      (a) => a.referredByUserId === currentUser.id && a.subscriptionStatus === "継続中"
    );
  }, [accounts, currentUser]);

  const myPrograms = useMemo(() => {
    if (!currentUser) return [];
    return programs.filter(
      (p) =>
        p.playerId === currentUser.id ||
        (currentUser.playerProfileId && p.playerId === currentUser.playerProfileId)
    );
  }, [programs, currentUser]);

  // UCPS breakdown: prefer real Supabase watch_logs when available, else local session viewerWatchMap
  const watchBreakdown = useMemo(() => {
    if (activity?.source === "supabase" && activity.watchByProgram.length > 0) {
      return activity.watchByProgram;
    }
    return Object.entries(viewerWatchMap)
      .filter(([, mins]) => mins > 0)
      .map(([programId, watchedMinutes]) => {
        const prog = programs.find((p) => p.id === programId);
        return {
          programId,
          programTitle: prog?.title || programId,
          playerId: prog?.playerId || "",
          playerName: prog?.playerName || "プレイヤー",
          watchedMinutes,
        };
      })
      .sort((a, b) => b.watchedMinutes - a.watchedMinutes);
  }, [activity, viewerWatchMap, programs]);

  const totalBreakdownMinutes = useMemo(
    () => watchBreakdown.reduce((sum, item) => sum + item.watchedMinutes, 0),
    [watchBreakdown]
  );

  if (!currentUser) return null;

  const isSubscribed = currentUser.subscriptionStatus === "継続中";
  const hasReferrer = Boolean(currentUser.referredByUserId);
  const statusStyle = getStatusBadgeStyle(currentUser.subscriptionStatus);
  const roleBadges = getRoleBadges(currentUser);
  const refCode =
    currentUser.referralCode || `ref-${currentUser.crmCode.toLowerCase()}`;
  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://aiueotv.vercel.app";
  const inviteUrl = `${origin}/?ref=${encodeURIComponent(refCode)}`;

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (!trimmed || isSaving) return;
    setIsSaving(true);
    try {
      await updateAccountProfile(
        currentUser.id,
        { name: trimmed },
        { selfService: isUuid(currentUser.id) }
      );
      setIsEditingName(false);
      showToast("表示名を更新しました");
    } finally {
      setIsSaving(false);
    }
  };

  const handleUpdateSubscription = async (nextStatus: SubscriptionStatus) => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      await updateAccountProfile(
        currentUser.id,
        { subscriptionStatus: nextStatus },
        { selfService: isUuid(currentUser.id) }
      );
      setShowCancelConfirm(false);
      showToast(
        nextStatus === "継続中"
          ? "見放題プラン（月額 ¥1,000）を開始しました"
          : "見放題プランを解約済みに更新しました"
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleBankStatus = async () => {
    if (isSaving) return;
    const nextBank = currentUser.bankStatus === "登録済" ? "未登録" : "登録済";
    setIsSaving(true);
    try {
      await updateAccountProfile(
        currentUser.id,
        { bankStatus: nextBank },
        { selfService: isUuid(currentUser.id) }
      );
      showToast(
        nextBank === "登録済"
          ? "振込先口座ステータスを「登録済」にしました"
          : "振込先口座ステータスを「未登録」に変更しました"
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopyInvite = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(inviteUrl).catch(() => {});
    }
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 2400);
  };

  const handleLogout = () => {
    logout();
    router.push("/");
  };

  return (
    <div className="app-shell">
      {toast && (
        <div
          style={{
            position: "fixed",
            bottom: "24px",
            right: "24px",
            zIndex: 80,
            backgroundColor: "#feea3b",
            color: "#000000",
            padding: "11px 18px",
            borderRadius: "8px",
            fontWeight: 800,
            fontSize: "13.5px",
            boxShadow: "0 12px 30px rgba(0,0,0,0.5)",
            display: "flex",
            alignItems: "center",
            gap: "8px",
          }}
        >
          <Check size={16} />
          <span>{toast}</span>
        </div>
      )}

      {/* Header */}
      <header
        className="dropout-header"
        style={{ height: "auto", minHeight: "60px", padding: "10px 0" }}
      >
        <div
          className="dropout-header-inner"
          style={{ gap: "12px", flexWrap: "wrap" }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <Link
              href="/"
              className="dropout-logo"
              style={{ marginRight: 0, fontSize: "21px" }}
            >
              AIueo TV
            </Link>
            <span
              style={{
                fontSize: "12.5px",
                fontWeight: 700,
                color: "#bebebb",
                borderLeft: "1px solid #2e2e2e",
                paddingLeft: "12px",
              }}
            >
              会員マイページ
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            {(currentUser.isReferrer || currentUser.isAdmin) && (
              <Link
                href="/partner"
                style={{
                  padding: "6px 11px",
                  borderRadius: "6px",
                  border: "1px solid rgba(254, 234, 59, 0.45)",
                  backgroundColor: "rgba(254, 234, 59, 0.1)",
                  color: "#feea3b",
                  fontSize: "12.5px",
                  fontWeight: 800,
                }}
              >
                招待QR
              </Link>
            )}
            {(currentUser.isPlayer || currentUser.isAdmin) && (
              <Link
                href="/studio"
                style={{
                  padding: "6px 11px",
                  borderRadius: "6px",
                  border: "1px solid #323232",
                  backgroundColor: "#1c1c1c",
                  color: "#ffffff",
                  fontSize: "12.5px",
                  fontWeight: 700,
                }}
              >
                STUDIO
              </Link>
            )}
            {currentUser.isAdmin && (
              <Link
                href="/admin"
                style={{
                  padding: "6px 11px",
                  borderRadius: "6px",
                  border: "1px solid #323232",
                  backgroundColor: "#1c1c1c",
                  color: "#ffffff",
                  fontSize: "12.5px",
                  fontWeight: 700,
                }}
              >
                運営CRM
              </Link>
            )}
            <Link
              href="/"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
                padding: "6px 11px",
                borderRadius: "6px",
                border: "1px solid #323232",
                backgroundColor: "#1c1c1c",
                color: "#bebebb",
                fontSize: "12.5px",
                fontWeight: 700,
              }}
            >
              <ArrowLeft size={13} />
              <span>視聴トップ</span>
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
                padding: "6px 11px",
                borderRadius: "6px",
                border: "1px solid #323232",
                backgroundColor: "transparent",
                color: "#bebebb",
                fontSize: "12.5px",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              <LogOut size={13} />
              <span>ログアウト</span>
            </button>
          </div>
        </div>
      </header>

      <main className="main-container" style={{ maxWidth: "1080px", padding: "24px 18px 64px" }}>
        {/* Hero Profile Banner */}
        <section
          className="card-panel"
          style={{
            marginBottom: "20px",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "18px",
            background: "linear-gradient(135deg, #1b1b1b 0%, #141414 100%)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "16px", minWidth: 0 }}>
            <div
              style={{
                width: "56px",
                height: "56px",
                borderRadius: "12px",
                backgroundColor: "#feea3b",
                color: "#000000",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "22px",
                fontWeight: 900,
                flexShrink: 0,
              }}
            >
              {currentUser.name.slice(0, 1).toUpperCase()}
            </div>
            <div style={{ minWidth: 0 }}>
              {isEditingName ? (
                <form
                  onSubmit={handleSaveName}
                  style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}
                >
                  <input
                    type="text"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    maxLength={60}
                    autoFocus
                    style={{
                      padding: "6px 10px",
                      borderRadius: "6px",
                      border: "1px solid #feea3b",
                      backgroundColor: "#141414",
                      color: "#ffffff",
                      fontSize: "16px",
                      fontWeight: 700,
                      minWidth: "200px",
                    }}
                  />
                  <button
                    type="submit"
                    disabled={isSaving || !nameInput.trim()}
                    style={{
                      padding: "6px 12px",
                      borderRadius: "6px",
                      border: "none",
                      backgroundColor: "#feea3b",
                      color: "#000000",
                      fontSize: "12.5px",
                      fontWeight: 800,
                      cursor: "pointer",
                    }}
                  >
                    保存
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditingName(false);
                      setNameInput(currentUser.name);
                    }}
                    style={{
                      padding: "6px 10px",
                      borderRadius: "6px",
                      border: "1px solid #383838",
                      backgroundColor: "transparent",
                      color: "#bebebb",
                      fontSize: "12.5px",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    取消
                  </button>
                </form>
              ) : (
                <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                  <h1 style={{ fontSize: "22px", fontWeight: 900, color: "#ffffff" }}>
                    {currentUser.name}
                  </h1>
                  <button
                    type="button"
                    onClick={() => setIsEditingName(true)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "4px",
                      padding: "3px 8px",
                      borderRadius: "5px",
                      border: "1px solid #323232",
                      backgroundColor: "#242424",
                      color: "#bebebb",
                      fontSize: "11.5px",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    <Edit3 size={11} />
                    <span>表示名を変更</span>
                  </button>
                </div>
              )}

              <div
                style={{
                  fontSize: "13px",
                  color: "#bebebb",
                  marginTop: "4px",
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "12px",
                }}
              >
                <span>{currentUser.email}</span>
                <span style={{ fontFamily: "monospace", color: "#8c8c8c" }}>
                  ID: {currentUser.crmCode}
                </span>
                <span style={{ color: "#8c8c8c" }}>入会日: {currentUser.joinedDate}</span>
              </div>

              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginTop: "10px" }}>
                {roleBadges.map((badge) => (
                  <span
                    key={badge}
                    style={{
                      padding: "2px 10px",
                      borderRadius: "999px",
                      backgroundColor:
                        badge === "運営"
                          ? "#2563eb"
                          : badge === "プレイヤー"
                            ? "#7c3aed"
                            : badge === "紹介者"
                              ? "#0f766e"
                              : "#2a2a2a",
                      color: "#ffffff",
                      fontSize: "11.5px",
                      fontWeight: 800,
                    }}
                  >
                    {badge}
                  </span>
                ))}
                <span
                  style={{
                    padding: "2px 10px",
                    borderRadius: "999px",
                    backgroundColor: statusStyle.bg,
                    color: statusStyle.color,
                    border: `1px solid ${statusStyle.border}`,
                    fontSize: "11.5px",
                    fontWeight: 800,
                  }}
                >
                  プラン: {currentUser.subscriptionStatus}
                </span>
              </div>
            </div>
          </div>

          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <Link
              href="/login?next=/account"
              style={{
                padding: "8px 13px",
                borderRadius: "6px",
                border: "1px solid #383838",
                backgroundColor: "#242424",
                color: "#ffffff",
                fontSize: "12.5px",
                fontWeight: 700,
              }}
            >
              アカウント切替
            </Link>
          </div>
        </section>

        {/* Top 2-Column Grid: Subscription & Attribution / Multi-Role Workspaces */}
        <div className="two-col-grid" style={{ marginBottom: "20px" }}>
          {/* Subscription & Ecosystem Allocation */}
          <section className="card-panel">
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: "14px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <CreditCard size={18} color="#feea3b" />
                <h2 style={{ fontSize: "15.5px", fontWeight: 800 }}>見放題サブスクリプション</h2>
              </div>
              <span
                style={{
                  padding: "3px 10px",
                  borderRadius: "999px",
                  backgroundColor: statusStyle.bg,
                  color: statusStyle.color,
                  border: `1px solid ${statusStyle.border}`,
                  fontSize: "12px",
                  fontWeight: 800,
                }}
              >
                {currentUser.subscriptionStatus}
              </span>
            </div>

            <div
              style={{
                backgroundColor: "#141414",
                border: "1px solid #2e2e2e",
                borderRadius: "8px",
                padding: "14px 16px",
                marginBottom: "14px",
              }}
            >
              <div style={{ fontSize: "12.5px", color: "#bebebb" }}>AIueo TV スタンダード見放題</div>
              <div style={{ display: "flex", alignItems: "baseline", gap: "6px", marginTop: "4px" }}>
                <span style={{ fontSize: "28px", fontWeight: 900, color: "#ffffff" }}>¥1,000</span>
                <span style={{ fontSize: "13px", color: "#8c8c8c" }}>/ 月（税込）</span>
              </div>

              <div
                style={{
                  marginTop: "12px",
                  paddingTop: "12px",
                  borderTop: "1px solid #262626",
                  display: "grid",
                  gridTemplateColumns: "repeat(3, 1fr)",
                  gap: "8px",
                  fontSize: "12px",
                }}
              >
                <div>
                  <div style={{ color: "#8c8c8c" }}>プレイヤー還元</div>
                  <div style={{ fontWeight: 800, color: "#feea3b", marginTop: "2px" }}>
                    ¥600 (60%)
                  </div>
                </div>
                <div>
                  <div style={{ color: "#8c8c8c" }}>紹介者報酬</div>
                  <div style={{ fontWeight: 800, color: "#38bdf8", marginTop: "2px" }}>
                    {hasReferrer ? "¥200 (20%)" : "¥0 (直接)"}
                  </div>
                </div>
                <div>
                  <div style={{ color: "#8c8c8c" }}>運営維持</div>
                  <div style={{ fontWeight: 800, color: "#e5e7eb", marginTop: "2px" }}>
                    {hasReferrer ? "¥200 (20%)" : "¥400 (40%)"}
                  </div>
                </div>
              </div>
            </div>

            {/* Referral Lock Info */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "10px",
                padding: "10px 12px",
                borderRadius: "6px",
                backgroundColor: "#161616",
                border: "1px solid #2a2a2a",
                marginBottom: "14px",
                fontSize: "12.5px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "6px", color: "#bebebb" }}>
                <Lock size={13} color={hasReferrer ? "#38bdf8" : "#7c7c7c"} />
                <span>紹介元アカウント:</span>
              </div>
              <div style={{ fontWeight: 800, color: hasReferrer ? "#38bdf8" : "#9ca3af" }}>
                {hasReferrer
                  ? `${referrerAccount?.name || currentUser.referredByUserId}（ロック済）`
                  : "直接入会（紹介者なし）"}
              </div>
            </div>

            {/* Subscription Action */}
            {isSubscribed ? (
              showCancelConfirm ? (
                <div
                  style={{
                    padding: "12px",
                    borderRadius: "8px",
                    backgroundColor: "rgba(239, 68, 68, 0.1)",
                    border: "1px solid rgba(239, 68, 68, 0.35)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "6px",
                      fontSize: "13px",
                      fontWeight: 800,
                      color: "#fca5a5",
                      marginBottom: "8px",
                    }}
                  >
                    <AlertTriangle size={15} />
                    <span>見放題プランを解約しますか？</span>
                  </div>
                  <p style={{ fontSize: "12px", color: "#e5e7eb", marginBottom: "10px" }}>
                    解約すると紹介者報酬・プレイヤー分配の当月対象から外れます（いつでも再開可能です）。
                  </p>
                  <div style={{ display: "flex", gap: "8px" }}>
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => handleUpdateSubscription("解約済")}
                      style={{
                        padding: "7px 14px",
                        borderRadius: "6px",
                        border: "none",
                        backgroundColor: "#dc2626",
                        color: "#ffffff",
                        fontSize: "12.5px",
                        fontWeight: 800,
                        cursor: "pointer",
                      }}
                    >
                      解約を確定する
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCancelConfirm(false)}
                      style={{
                        padding: "7px 12px",
                        borderRadius: "6px",
                        border: "1px solid #3f3f46",
                        backgroundColor: "transparent",
                        color: "#e5e7eb",
                        fontSize: "12.5px",
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      キャンセル
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowCancelConfirm(true)}
                  style={{
                    width: "100%",
                    padding: "9px 14px",
                    borderRadius: "6px",
                    border: "1px solid #383838",
                    backgroundColor: "transparent",
                    color: "#bebebb",
                    fontSize: "13px",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  プランを解約する
                </button>
              )
            ) : (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => handleUpdateSubscription("継続中")}
                style={{
                  width: "100%",
                  padding: "11px 16px",
                  borderRadius: "6px",
                  border: "none",
                  backgroundColor: "#feea3b",
                  color: "#000000",
                  fontSize: "14px",
                  fontWeight: 900,
                  cursor: "pointer",
                }}
              >
                {currentUser.subscriptionStatus === "解約済"
                  ? "見放題プランを再開する（月額 ¥1,000）"
                  : "見放題プランを開始する（月額 ¥1,000）"}
              </button>
            )}
          </section>

          {/* 1-ID Multi-Role & Payout Account Card */}
          <section className="card-panel" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <ShieldCheck size={18} color="#feea3b" />
              <h2 style={{ fontSize: "15.5px", fontWeight: 800 }}>1-ID マルチロール＆受取口座</h2>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              {/* Referrer Portal Summary */}
              <div
                style={{
                  padding: "12px 14px",
                  borderRadius: "8px",
                  backgroundColor: "#141414",
                  border: "1px solid #2e2e2e",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "8px",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "7px", fontSize: "13.5px", fontWeight: 800 }}>
                    <QrCode size={15} color="#38bdf8" />
                    <span>紹介者ポータル（20%継続報酬）</span>
                  </div>
                  <span
                    style={{
                      fontSize: "11.5px",
                      fontWeight: 800,
                      color: currentUser.isReferrer ? "#4ade80" : "#8c8c8c",
                    }}
                  >
                    {currentUser.isReferrer ? "有効" : "未付与"}
                  </span>
                </div>

                {currentUser.isReferrer ? (
                  <div style={{ marginTop: "10px" }}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontSize: "12.5px",
                        color: "#bebebb",
                        marginBottom: "8px",
                      }}
                    >
                      <span>継続紹介中: {activeInvitees.length}名</span>
                      <span style={{ color: "#feea3b", fontWeight: 900 }}>
                        今月予定 ¥{(activeInvitees.length * 200).toLocaleString()}
                      </span>
                    </div>
                    <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        onClick={handleCopyInvite}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                          padding: "6px 10px",
                          borderRadius: "6px",
                          border: "1px solid #383838",
                          backgroundColor: "#1f1f1f",
                          color: "#ffffff",
                          fontSize: "12px",
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {copiedInvite ? <Check size={13} color="#4ade80" /> : <Copy size={13} />}
                        <span>{copiedInvite ? "招待URLをコピー済" : "招待URLをコピー"}</span>
                      </button>
                      <Link
                        href="/partner"
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                          padding: "6px 10px",
                          borderRadius: "6px",
                          backgroundColor: "#feea3b",
                          color: "#000000",
                          fontSize: "12px",
                          fontWeight: 800,
                        }}
                      >
                        <span>招待QRを開く</span>
                        <ExternalLink size={12} />
                      </Link>
                    </div>
                  </div>
                ) : (
                  <p style={{ fontSize: "12px", color: "#8c8c8c", marginTop: "6px" }}>
                    運営CRMで「紹介者」権限が付与されると、招待QR・紹介報酬ポータルが使えます。
                  </p>
                )}
              </div>

              {/* Player Studio Summary */}
              <div
                style={{
                  padding: "12px 14px",
                  borderRadius: "8px",
                  backgroundColor: "#141414",
                  border: "1px solid #2e2e2e",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "8px",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "7px", fontSize: "13.5px", fontWeight: 800 }}>
                    <Film size={15} color="#c084fc" />
                    <span>プレイヤー STUDIO（60%視聴分配）</span>
                  </div>
                  <span
                    style={{
                      fontSize: "11.5px",
                      fontWeight: 800,
                      color: currentUser.isPlayer ? "#4ade80" : "#8c8c8c",
                    }}
                  >
                    {currentUser.isPlayer ? "有効" : "未付与"}
                  </span>
                </div>

                {currentUser.isPlayer ? (
                  <div
                    style={{
                      marginTop: "8px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "8px",
                      flexWrap: "wrap",
                    }}
                  >
                    <span style={{ fontSize: "12.5px", color: "#bebebb" }}>
                      公開番組 {myPrograms.length}本 / 合計視聴{" "}
                      {myPrograms.reduce((sum, p) => sum + p.totalWatchMinutes, 0).toLocaleString()}分
                    </span>
                    <Link
                      href="/studio"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "4px",
                        padding: "6px 10px",
                        borderRadius: "6px",
                        border: "1px solid #383838",
                        backgroundColor: "#1f1f1f",
                        color: "#ffffff",
                        fontSize: "12px",
                        fontWeight: 700,
                      }}
                    >
                      <span>STUDIOを開く</span>
                      <ExternalLink size={12} />
                    </Link>
                  </div>
                ) : (
                  <p style={{ fontSize: "12px", color: "#8c8c8c", marginTop: "6px" }}>
                    運営CRMで「プレイヤー」権限が付与されると、番組アップロードが可能になります。
                  </p>
                )}
              </div>

              {/* Bank Payout Status */}
              <div
                style={{
                  padding: "12px 14px",
                  borderRadius: "8px",
                  backgroundColor: "#141414",
                  border: "1px solid #2e2e2e",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "10px",
                  flexWrap: "wrap",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <Building2 size={15} color="#feea3b" />
                  <div>
                    <div style={{ fontSize: "13px", fontWeight: 800 }}>報酬振込先口座</div>
                    <div style={{ fontSize: "12px", color: "#8c8c8c" }}>
                      現在の状態:{" "}
                      <strong
                        style={{
                          color: currentUser.bankStatus === "登録済" ? "#4ade80" : "#fbbf24",
                        }}
                      >
                        {currentUser.bankStatus}
                      </strong>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleToggleBankStatus}
                  style={{
                    padding: "6px 12px",
                    borderRadius: "6px",
                    border: "1px solid #383838",
                    backgroundColor:
                      currentUser.bankStatus === "登録済" ? "#1f1f1f" : "#feea3b",
                    color: currentUser.bankStatus === "登録済" ? "#bebebb" : "#000000",
                    fontSize: "12px",
                    fontWeight: 800,
                    cursor: "pointer",
                  }}
                >
                  {currentUser.bankStatus === "登録済" ? "未登録に戻す" : "口座を登録済にする"}
                </button>
              </div>
            </div>
          </section>
        </div>

        {/* Bottom 2-Column Grid: UCPS Watch History & Comments */}
        <div className="two-col-grid">
          {/* Watch Breakdown & UCPS 600 JPY Allocation */}
          <section className="card-panel">
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: "14px",
                gap: "8px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <Clock size={18} color="#feea3b" />
                <h2 style={{ fontSize: "15.5px", fontWeight: 800 }}>
                  当月の視聴＆600円（UCPS）応援内訳
                </h2>
              </div>
              <span style={{ fontSize: "12.5px", fontWeight: 800, color: "#feea3b" }}>
                合計 {Math.max(currentUser.monthlyWatchMinutes, totalBreakdownMinutes)}分
              </span>
            </div>

            {isLoadingActivity ? (
              <div style={{ padding: "24px 0", textAlign: "center", color: "#8c8c8c", fontSize: "13px" }}>
                視聴履歴を読み込み中...
              </div>
            ) : watchBreakdown.length === 0 ? (
              <div
                style={{
                  padding: "24px 16px",
                  textAlign: "center",
                  color: "#8c8c8c",
                  fontSize: "13px",
                  border: "1px dashed #2e2e2e",
                  borderRadius: "8px",
                }}
              >
                今月の視聴履歴はまだありません。番組を視聴すると、あなたの月額600円が視聴時間に応じて推しプレイヤーへ分配されます。
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                {watchBreakdown.map((item) => {
                  const ratio =
                    totalBreakdownMinutes > 0
                      ? item.watchedMinutes / totalBreakdownMinutes
                      : 0;
                  const pct = Math.round(ratio * 100);
                  const allocatedYen = isSubscribed ? Math.round(600 * ratio) : 0;
                  return (
                    <div
                      key={item.programId}
                      style={{
                        padding: "11px 12px",
                        borderRadius: "8px",
                        backgroundColor: "#141414",
                        border: "1px solid #2a2a2a",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "baseline",
                          justifyContent: "space-between",
                          gap: "10px",
                          marginBottom: "4px",
                        }}
                      >
                        <Link
                          href={`/?show=${encodeURIComponent(item.programId)}`}
                          style={{
                            fontSize: "13.5px",
                            fontWeight: 800,
                            color: "#ffffff",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {item.programTitle}
                        </Link>
                        <span
                          style={{
                            fontSize: "12.5px",
                            fontWeight: 800,
                            color: "#feea3b",
                            flexShrink: 0,
                          }}
                        >
                          {item.watchedMinutes}分（{pct}%）
                        </span>
                      </div>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          fontSize: "11.5px",
                          color: "#8c8c8c",
                          marginBottom: "7px",
                        }}
                      >
                        <span>{item.playerName}</span>
                        <span>
                          {isSubscribed
                            ? `推し還元イメージ: 約 ¥${allocatedYen.toLocaleString()}`
                            : "見放題契約で還元対象"}
                        </span>
                      </div>
                      <div
                        style={{
                          width: "100%",
                          height: "6px",
                          borderRadius: "999px",
                          backgroundColor: "#262626",
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            width: `${Math.max(4, pct)}%`,
                            height: "100%",
                            backgroundColor: "#feea3b",
                            borderRadius: "999px",
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Recent Comments */}
          <section className="card-panel">
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: "14px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <MessageSquare size={18} color="#feea3b" />
                <h2 style={{ fontSize: "15.5px", fontWeight: 800 }}>投稿したコメント履歴</h2>
              </div>
              <span style={{ fontSize: "12px", color: "#8c8c8c" }}>
                {activity?.recentComments.length || 0}件
              </span>
            </div>

            {isLoadingActivity ? (
              <div style={{ padding: "24px 0", textAlign: "center", color: "#8c8c8c", fontSize: "13px" }}>
                コメント履歴を読み込み中...
              </div>
            ) : !activity || activity.recentComments.length === 0 ? (
              <div
                style={{
                  padding: "24px 16px",
                  textAlign: "center",
                  color: "#8c8c8c",
                  fontSize: "13px",
                  border: "1px dashed #2e2e2e",
                  borderRadius: "8px",
                }}
              >
                投稿済みのコメントはまだありません。番組プレイヤーから感想を送るとここに履歴が残ります。
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                {activity.recentComments.map((c) => (
                  <div
                    key={c.id}
                    style={{
                      padding: "11px 12px",
                      borderRadius: "8px",
                      backgroundColor: "#141414",
                      border: "1px solid #2a2a2a",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: "8px",
                        fontSize: "11.5px",
                        color: "#8c8c8c",
                        marginBottom: "4px",
                      }}
                    >
                      <Link
                        href={`/?show=${encodeURIComponent(c.programId)}`}
                        style={{ color: "#feea3b", fontWeight: 700 }}
                      >
                        {c.programTitle}
                      </Link>
                      <span>{formatDateTime(c.createdAt)}</span>
                    </div>
                    <div style={{ fontSize: "13.5px", color: "#f3f4f6", lineHeight: 1.5 }}>
                      {c.body}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Quick Account Meta */}
            <div
              style={{
                marginTop: "18px",
                paddingTop: "14px",
                borderTop: "1px solid #2a2a2a",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                fontSize: "12px",
                color: "#8c8c8c",
              }}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
                <User size={13} />
                1-ID マルチロール統合アカウント
              </span>
              <span>集計月: {activity?.billingMonth || "当月"}</span>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}

export default function MemberAccountPage() {
  return (
    <RoleGuard requiredRole="viewer" theme="dark" nextPath="/account">
      <MemberAccountContent />
    </RoleGuard>
  );
}
