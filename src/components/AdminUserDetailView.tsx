"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  X,
  Edit3,
  Check,
  Copy,
  ExternalLink,
  ArrowUpRight,
  ChevronRight,
  Building2,
  Smartphone,
  AlertTriangle,
  RotateCcw,
} from "lucide-react";
import { usePlatform } from "@/context/PlatformContext";
import {
  getRoleBadges,
  SubscriptionStatus,
  FreeAccessType,
  FREE_ACCESS_LABELS,
  MAX_DEVICES_PER_ACCOUNT,
  getFreeAccessRemainingDays,
} from "@/lib/rbac";
import type { AccountActivityResponse } from "@/app/api/crm/accounts/[id]/route";

interface AdminUserDetailViewProps {
  userId: string;
  onSelectUser: (nextUserId: string) => void;
  onClose?: () => void;
  isFullPage?: boolean;
}

type DetailTab = "overview" | "roles" | "activity";

const SUBSCRIPTION_OPTIONS: SubscriptionStatus[] = ["継続中", "解約済", "未契約"];
const FREE_ACCESS_OPTIONS: FreeAccessType[] = ["none", "two_weeks", "unlimited"];

function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("ja-JP", {
      timeZone: "Asia/Tokyo",
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16);
  }
}

export function AdminUserDetailView({
  userId,
  onSelectUser,
  onClose,
  isFullPage = false,
}: AdminUserDetailViewProps) {
  const {
    accounts,
    isAccountsLoading,
    programs,
    toggleUserRole,
    setSubscriptionStatus,
    setFreeAccess,
    setCountFreeWatchForPayout,
    resetUserDevices,
    clearSharingAlert,
    updateAccountProfile,
  } = usePlatform();

  const user = useMemo(
    () => accounts.find((a) => a.id === userId) || null,
    [accounts, userId]
  );

  const [activeTab, setActiveTab] = useState<DetailTab>("overview");
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [activity, setActivity] = useState<AccountActivityResponse | null>(null);
  const [isLoadingActivity, setIsLoadingActivity] = useState(false);

  useEffect(() => {
    setIsEditingName(false);
    setNameInput(user?.name || "");
  }, [user?.id, user?.name]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setIsLoadingActivity(true);
    setActivity(null);
    fetch(`/api/crm/accounts/${encodeURIComponent(userId)}`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AccountActivityResponse | null) => {
        if (!cancelled && data) setActivity(data);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setIsLoadingActivity(false);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 2200);
  };

  const referrerAccount = useMemo(() => {
    if (!user?.referredByUserId) return null;
    return accounts.find((a) => a.id === user.referredByUserId) || null;
  }, [accounts, user?.referredByUserId]);

  const invitedAccounts = useMemo(() => {
    if (!user) return [];
    return accounts.filter((a) => a.referredByUserId === user.id);
  }, [accounts, user]);

  const activeInvitedCount = invitedAccounts.filter(
    (a) => a.subscriptionStatus === "継続中"
  ).length;
  const monthlyReferrerPayout = activeInvitedCount * 200;

  const userPrograms = useMemo(() => {
    if (!user) return [];
    return programs.filter(
      (p) =>
        p.playerId === user.id ||
        (user.playerProfileId && p.playerId === user.playerProfileId) ||
        p.playerName === user.name
    );
  }, [programs, user]);

  const playerEconomics = useMemo(() => {
    const activeCustomersCount = accounts.filter(
      (a) => a.subscriptionStatus === "継続中"
    ).length;
    const totalPlayerPool = activeCustomersCount * 600;
    const totalPlatformWatchMinutes =
      programs.reduce((acc, p) => acc + p.totalWatchMinutes, 0) || 1;
    const watchMinutes = userPrograms.reduce(
      (acc, p) => acc + p.totalWatchMinutes,
      0
    );
    const shareRatio = watchMinutes / totalPlatformWatchMinutes;
    const watchPayout = Math.round(totalPlayerPool * shareRatio);
    return {
      watchMinutes,
      sharePct: (shareRatio * 100).toFixed(1),
      watchPayout,
      totalPayout: watchPayout + monthlyReferrerPayout,
    };
  }, [accounts, programs, userPrograms, monthlyReferrerPayout]);

  if (!user && isAccountsLoading) {
    return (
      <div style={{ padding: "48px 20px", textAlign: "center", color: "#64748b", fontSize: "13.5px", fontWeight: 700 }}>
        アカウント情報を読み込み中...
      </div>
    );
  }

  if (!user) {
    return (
      <div style={{ padding: "32px 20px", textAlign: "center", color: "#64748b" }}>
        <p style={{ marginBottom: "14px", fontWeight: 700 }}>
          アカウントが見つかりませんでした
        </p>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: "8px 14px",
              borderRadius: "6px",
              border: "1px solid #cbd5e1",
              backgroundColor: "#ffffff",
              color: "#0f172a",
              fontSize: "13px",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            閉じる
          </button>
        ) : (
          <Link
            href="/admin"
            style={{
              display: "inline-block",
              padding: "8px 14px",
              borderRadius: "6px",
              backgroundColor: "#0f172a",
              color: "#ffffff",
              fontSize: "13px",
              fontWeight: 700,
            }}
          >
            一覧へ戻る
          </Link>
        )}
      </div>
    );
  }

  const isActive = user.subscriptionStatus === "継続中";
  const hasReferrer = Boolean(user.referredByUserId);
  const roleBadges = getRoleBadges(user);
  const refCode = user.referralCode || `ref-${user.crmCode.toLowerCase()}`;
  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : "https://aiueotv.vercel.app";
  const inviteUrl = `${origin}/?ref=${encodeURIComponent(refCode)}`;

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (!trimmed || isSaving) return;
    setIsSaving(true);
    try {
      await updateAccountProfile(user.id, { name: trimmed });
      setIsEditingName(false);
      showNotice("名前を更新しました");
    } finally {
      setIsSaving(false);
    }
  };

  const handleStatusChange = (nextStatus: SubscriptionStatus) => {
    setSubscriptionStatus(user.id, nextStatus);
    showNotice(`契約を「${nextStatus}」に変更しました`);
  };

  const handleToggleBank = async () => {
    const nextBank = user.bankStatus === "登録済" ? "未登録" : "登録済";
    await updateAccountProfile(user.id, { bankStatus: nextBank });
    showNotice(`振込口座を「${nextBank}」に変更しました`);
  };

  const handleCopyInvite = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(inviteUrl).catch(() => {});
    }
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 2000);
  };

  const cardStyle: React.CSSProperties = {
    backgroundColor: "#ffffff",
    border: "1px solid #e2e8f0",
    borderRadius: "10px",
    padding: "16px",
  };

  return (
    <div>
      {/* Sticky Drawer Top Bar (Mobile-Friendly Back / Full Page / Close) */}
      {!isFullPage && (
        <div
          style={{
            position: "sticky",
            top: 0,
            zIndex: 10,
            backgroundColor: "#ffffff",
            borderBottom: "1px solid #e2e8f0",
            padding: "10px 14px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "8px",
          }}
        >
          {onClose ? (
            <button
              type="button"
              onClick={onClose}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                padding: "6px 10px",
                borderRadius: "6px",
                border: "1px solid #cbd5e1",
                backgroundColor: "#f8fafc",
                color: "#0f172a",
                fontSize: "12.5px",
                fontWeight: 700,
                cursor: "pointer",
                whiteSpace: "nowrap",
                flexShrink: 0,
              }}
            >
              <ArrowLeft size={14} />
              <span>一覧へ戻る</span>
            </button>
          ) : (
            <span />
          )}

          <div
            style={{
              fontSize: "13.5px",
              fontWeight: 800,
              color: "#0f172a",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              minWidth: 0,
              textAlign: "center",
            }}
          >
            {user.name}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
            <Link
              href={`/admin/users/${encodeURIComponent(user.id)}`}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "3px",
                padding: "6px 9px",
                borderRadius: "6px",
                border: "1px solid #cbd5e1",
                backgroundColor: "#ffffff",
                color: "#334155",
                fontSize: "12px",
                fontWeight: 700,
                whiteSpace: "nowrap",
              }}
            >
              <span>全画面</span>
              <ArrowUpRight size={13} />
            </Link>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="閉じる"
                style={{
                  width: "32px",
                  height: "32px",
                  borderRadius: "6px",
                  border: "1px solid #cbd5e1",
                  backgroundColor: "#ffffff",
                  color: "#475569",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                }}
              >
                <X size={16} />
              </button>
            )}
          </div>
        </div>
      )}

      <div className="crm-detail-body">
        {/* Person Header Card */}
        <div style={cardStyle}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: "12px", minWidth: 0 }}>
            <div
              style={{
                width: "46px",
                height: "46px",
                borderRadius: "50%",
                backgroundColor: "#0f172a",
                color: "#ffffff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "18px",
                fontWeight: 900,
                flexShrink: 0,
              }}
            >
              {user.name.slice(0, 1).toUpperCase()}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              {isEditingName ? (
                <form
                  onSubmit={handleSaveName}
                  style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}
                >
                  <input
                    type="text"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    maxLength={60}
                    autoFocus
                    style={{
                      width: "100%",
                      flex: "1 1 180px",
                      minWidth: 0,
                      padding: "6px 10px",
                      borderRadius: "6px",
                      border: "1px solid #2563eb",
                      fontSize: "16px",
                      fontWeight: 700,
                      color: "#0f172a",
                    }}
                  />
                  <button
                    type="submit"
                    disabled={isSaving || !nameInput.trim()}
                    style={{
                      padding: "7px 12px",
                      borderRadius: "6px",
                      border: "none",
                      backgroundColor: "#2563eb",
                      color: "#ffffff",
                      fontSize: "12.5px",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    保存
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditingName(false);
                      setNameInput(user.name);
                    }}
                    style={{
                      padding: "7px 10px",
                      borderRadius: "6px",
                      border: "1px solid #cbd5e1",
                      backgroundColor: "#ffffff",
                      color: "#475569",
                      fontSize: "12.5px",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    取消
                  </button>
                </form>
              ) : (
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <h2
                    style={{
                      fontSize: "18px",
                      fontWeight: 900,
                      color: "#0f172a",
                      overflowWrap: "anywhere",
                    }}
                  >
                    {user.name}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setIsEditingName(true)}
                    aria-label="名前を編集"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "3px",
                      padding: "3px 7px",
                      borderRadius: "5px",
                      border: "1px solid #e2e8f0",
                      backgroundColor: "#f8fafc",
                      color: "#64748b",
                      fontSize: "11px",
                      fontWeight: 700,
                      cursor: "pointer",
                      flexShrink: 0,
                    }}
                  >
                    <Edit3 size={12} />
                    <span>編集</span>
                  </button>
                </div>
              )}
              <div
                style={{
                  fontSize: "12px",
                  color: "#64748b",
                  marginTop: "3px",
                  overflowWrap: "anywhere",
                }}
              >
                {user.email} ・ {user.crmCode}
              </div>
              <div style={{ display: "flex", gap: "5px", flexWrap: "wrap", marginTop: "7px" }}>
                {roleBadges.map((b) => (
                  <span
                    key={b}
                    style={{
                      padding: "2px 8px",
                      borderRadius: "999px",
                      fontSize: "11px",
                      fontWeight: 700,
                      backgroundColor: "#f1f5f9",
                      color: "#334155",
                    }}
                  >
                    {b}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* 3 Key Numbers at a Glance */}
          <div
            className="crm-detail-kpi-grid"
            style={{
              marginTop: "14px",
              paddingTop: "14px",
              borderTop: "1px solid #f1f5f9",
            }}
          >
            <div style={{ padding: "8px 8px", borderRadius: "8px", backgroundColor: "#f8fafc" }}>
              <div style={{ fontSize: "11px", color: "#64748b", fontWeight: 700 }}>契約状態</div>
              <div
                style={{
                  fontSize: "14.5px",
                  fontWeight: 900,
                  color: isActive ? "#166534" : "#475569",
                  marginTop: "2px",
                }}
              >
                {user.subscriptionStatus}
              </div>
            </div>
            <div style={{ padding: "8px 8px", borderRadius: "8px", backgroundColor: "#f8fafc" }}>
              <div style={{ fontSize: "11px", color: "#64748b", fontWeight: 700 }}>今月の視聴</div>
              <div style={{ fontSize: "14.5px", fontWeight: 900, color: "#0f172a", marginTop: "2px" }}>
                {user.monthlyWatchMinutes}分
              </div>
            </div>
            <div style={{ padding: "8px 8px", borderRadius: "8px", backgroundColor: "#f8fafc" }}>
              <div style={{ fontSize: "11px", color: "#64748b", fontWeight: 700 }}>紹介 / 番組</div>
              <div style={{ fontSize: "14.5px", fontWeight: 900, color: "#1d4ed8", marginTop: "2px" }}>
                {activeInvitedCount}名 / {userPrograms.length}本
              </div>
            </div>
          </div>

          {notice && (
            <div
              style={{
                marginTop: "10px",
                padding: "7px 12px",
                borderRadius: "6px",
                backgroundColor: "#ecfdf5",
                color: "#065f46",
                fontSize: "12px",
                fontWeight: 700,
              }}
            >
              {notice}
            </div>
          )}
        </div>

        {/* 3 Clean Tabs (Single-Line Labels) */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
            gap: "4px",
            backgroundColor: "#e2e8f0",
            padding: "4px",
            borderRadius: "8px",
          }}
        >
          {(
            [
              { key: "overview", label: "契約・基本" },
              { key: "roles", label: "権限・紹介" },
              { key: "activity", label: "履歴" },
            ] as const
          ).map((t) => {
            const active = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setActiveTab(t.key)}
                style={{
                  padding: "8px 4px",
                  borderRadius: "6px",
                  border: "none",
                  backgroundColor: active ? "#ffffff" : "transparent",
                  color: active ? "#0f172a" : "#475569",
                  fontSize: "12.5px",
                  fontWeight: active ? 800 : 600,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  boxShadow: active ? "0 1px 3px rgba(0,0,0,0.08)" : "none",
                }}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* TAB 1: 契約・基本 */}
        {activeTab === "overview" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <section style={cardStyle}>
              <div style={{ fontSize: "13px", fontWeight: 800, marginBottom: "10px" }}>
                契約ステータス変更
              </div>
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginBottom: "14px" }}>
                {SUBSCRIPTION_OPTIONS.map((st) => {
                  const selected = user.subscriptionStatus === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => handleStatusChange(st)}
                      style={{
                        padding: "7px 14px",
                        borderRadius: "6px",
                        border: "1px solid",
                        borderColor: selected
                          ? st === "継続中"
                            ? "#16a34a"
                            : "#0f172a"
                          : "#cbd5e1",
                        backgroundColor: selected
                          ? st === "継続中"
                            ? "#dcfce7"
                            : "#0f172a"
                          : "#ffffff",
                        color: selected
                          ? st === "継続中"
                            ? "#166534"
                            : "#ffffff"
                          : "#475569",
                        fontSize: "12.5px",
                        fontWeight: 800,
                        cursor: "pointer",
                      }}
                    >
                      {st}
                    </button>
                  );
                })}
              </div>

              <div
                className="crm-detail-split-grid"
                style={{
                  padding: "10px 12px",
                  borderRadius: "8px",
                  backgroundColor: "#f8fafc",
                  border: "1px solid #e2e8f0",
                }}
              >
                <div>
                  <div style={{ fontSize: "11px", color: "#64748b" }}>月額</div>
                  <div style={{ fontSize: "14px", fontWeight: 900 }}>{isActive ? "¥1,000" : "¥0"}</div>
                </div>
                <div>
                  <div style={{ fontSize: "11px", color: "#64748b" }}>プレイヤー</div>
                  <div style={{ fontSize: "14px", fontWeight: 900, color: "#1d4ed8" }}>
                    {isActive ? "¥600" : "¥0"}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: "11px", color: "#64748b" }}>紹介者</div>
                  <div style={{ fontSize: "14px", fontWeight: 900, color: "#0f766e" }}>
                    {isActive && hasReferrer ? "¥200" : "¥0"}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: "11px", color: "#64748b" }}>運営</div>
                  <div style={{ fontSize: "14px", fontWeight: 900 }}>
                    {isActive ? (hasReferrer ? "¥200" : "¥400") : "¥0"}
                  </div>
                </div>
              </div>
            </section>

            <section style={cardStyle}>
              <div style={{ display: "flex", flexDirection: "column", gap: "12px", fontSize: "13px" }}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "8px",
                  }}
                >
                  <span style={{ color: "#64748b", fontWeight: 700 }}>入会日</span>
                  <span style={{ fontWeight: 700 }}>{user.joinedDate}</span>
                </div>

                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "8px",
                    paddingTop: "10px",
                    borderTop: "1px solid #f1f5f9",
                  }}
                >
                  <span style={{ color: "#64748b", fontWeight: 700 }}>紹介元</span>
                  {referrerAccount ? (
                    <button
                      type="button"
                      onClick={() => onSelectUser(referrerAccount.id)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "4px",
                        padding: "4px 9px",
                        borderRadius: "6px",
                        border: "1px solid #bfdbfe",
                        backgroundColor: "#eff6ff",
                        color: "#1d4ed8",
                        fontSize: "12.5px",
                        fontWeight: 800,
                        cursor: "pointer",
                      }}
                    >
                      <span>{referrerAccount.name}</span>
                      <ChevronRight size={13} />
                    </button>
                  ) : (
                    <span style={{ fontWeight: 700, color: "#64748b" }}>直接流入</span>
                  )}
                </div>

                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "8px",
                    paddingTop: "10px",
                    borderTop: "1px solid #f1f5f9",
                  }}
                >
                  <span style={{ color: "#64748b", fontWeight: 700 }}>振込先口座</span>
                  <button
                    type="button"
                    onClick={handleToggleBank}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "5px",
                      padding: "5px 10px",
                      borderRadius: "6px",
                      border: "1px solid",
                      borderColor: user.bankStatus === "登録済" ? "#0f766e" : "#cbd5e1",
                      backgroundColor: user.bankStatus === "登録済" ? "#f0fdfa" : "#f8fafc",
                      color: user.bankStatus === "登録済" ? "#0f766e" : "#64748b",
                      fontSize: "12px",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    <Building2 size={13} />
                    <span>{user.bankStatus}（クリック切替）</span>
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: 権限・紹介 */}
        {activeTab === "roles" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <section style={cardStyle}>
              <div style={{ fontSize: "13px", fontWeight: 800, marginBottom: "10px" }}>
                アカウント権限（クリックで切替）
              </div>
              <div className="crm-detail-role-grid">
                {(
                  [
                    { key: "isPlayer", label: "プレイヤー", activeBg: "#eff6ff", activeColor: "#1d4ed8", activeBorder: "#2563eb" },
                    { key: "isReferrer", label: "紹介者", activeBg: "#f0fdfa", activeColor: "#0f766e", activeBorder: "#0f766e" },
                    { key: "isAdmin", label: "運営", activeBg: "#0f172a", activeColor: "#ffffff", activeBorder: "#0f172a" },
                  ] as const
                ).map((r) => {
                  const on = user[r.key];
                  return (
                    <button
                      key={r.key}
                      type="button"
                      onClick={() => {
                        toggleUserRole(user.id, r.key);
                        showNotice(`${r.label}権限を ${on ? "OFF" : "ON"} にしました`);
                      }}
                      style={{
                        padding: "10px 12px",
                        borderRadius: "8px",
                        border: "1px solid",
                        borderColor: on ? r.activeBorder : "#cbd5e1",
                        backgroundColor: on ? r.activeBg : "#ffffff",
                        color: on ? r.activeColor : "#64748b",
                        fontSize: "13px",
                        fontWeight: 800,
                        cursor: "pointer",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                      }}
                    >
                      <span>{r.label}</span>
                      <span>{on ? "ON" : "OFF"}</span>
                    </button>
                  );
                })}
              </div>

              {/* 支払無し権限（無料視聴期間: 無し / 2週間 / 無期限） */}
              <div
                style={{
                  marginTop: "14px",
                  paddingTop: "14px",
                  borderTop: "1px solid #f1f5f9",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "8px",
                    marginBottom: "8px",
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ fontSize: "13px", fontWeight: 800, color: "#0f172a" }}>
                    支払無し権限（無料視聴期間）
                  </div>
                  {user.freeAccessType === "two_weeks" && user.freeAccessExpiresAt && (
                    <span style={{ fontSize: "11.5px", fontWeight: 700, color: "#b45309" }}>
                      {getFreeAccessRemainingDays(user) > 0
                        ? `残り ${getFreeAccessRemainingDays(user)}日（${user.freeAccessExpiresAt.slice(0, 10)}まで）`
                        : `期限切れ（${user.freeAccessExpiresAt.slice(0, 10)}）`}
                    </span>
                  )}
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                    gap: "8px",
                  }}
                >
                  {FREE_ACCESS_OPTIONS.map((opt) => {
                    const selected = user.freeAccessType === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => {
                          setFreeAccess(user.id, opt);
                          showNotice(`無料視聴期間を「${FREE_ACCESS_LABELS[opt]}」に変更しました`);
                        }}
                        style={{
                          padding: "8px 6px",
                          borderRadius: "8px",
                          border: "1px solid",
                          borderColor: selected
                            ? opt === "unlimited"
                              ? "#d97706"
                              : opt === "two_weeks"
                                ? "#2563eb"
                                : "#0f172a"
                            : "#cbd5e1",
                          backgroundColor: selected
                            ? opt === "unlimited"
                              ? "#fef3c7"
                              : opt === "two_weeks"
                                ? "#eff6ff"
                                : "#f1f5f9"
                            : "#ffffff",
                          color: selected
                            ? opt === "unlimited"
                              ? "#92400e"
                              : opt === "two_weeks"
                                ? "#1d4ed8"
                                : "#0f172a"
                            : "#64748b",
                          fontSize: "12.5px",
                          fontWeight: 800,
                          cursor: "pointer",
                        }}
                      >
                        {FREE_ACCESS_LABELS[opt]}
                      </button>
                    );
                  })}
                </div>

                {/* 無料視聴のプレイヤー報酬カウント ON/OFF（原則 OFF） */}
                <div
                  style={{
                    marginTop: "10px",
                    padding: "10px 12px",
                    borderRadius: "8px",
                    backgroundColor: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "10px",
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: "12.5px", fontWeight: 800, color: "#0f172a" }}>
                      無料視聴のプレイヤー報酬カウント
                    </div>
                    <div style={{ fontSize: "11px", color: "#64748b", marginTop: "2px" }}>
                      原則 OFF（無料視聴分は報酬に非カウント）
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !user.countFreeWatchForPayout;
                      setCountFreeWatchForPayout(user.id, next);
                      showNotice(
                        next
                          ? "無料視聴をプレイヤー報酬にカウントする設定（ON）にしました"
                          : "無料視聴を非カウント（原則 OFF）に戻しました"
                      );
                    }}
                    style={{
                      padding: "6px 12px",
                      borderRadius: "999px",
                      border: "1px solid",
                      borderColor: user.countFreeWatchForPayout ? "#16a34a" : "#cbd5e1",
                      backgroundColor: user.countFreeWatchForPayout ? "#dcfce7" : "#ffffff",
                      color: user.countFreeWatchForPayout ? "#166534" : "#64748b",
                      fontSize: "12px",
                      fontWeight: 800,
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {user.countFreeWatchForPayout ? "ON（カウント）" : "OFF（非カウント）"}
                  </button>
                </div>
              </div>

              {/* 登録端末 & 使い回し防止（最大2台） */}
              <div
                style={{
                  marginTop: "14px",
                  paddingTop: "14px",
                  borderTop: "1px solid #f1f5f9",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "8px",
                    marginBottom: "8px",
                    flexWrap: "wrap",
                  }}
                >
                  <div
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                      fontSize: "13px",
                      fontWeight: 800,
                      color: "#0f172a",
                    }}
                  >
                    <Smartphone size={14} color="#2563eb" />
                    <span>
                      登録端末（{(user.registeredDevices || []).length} / {MAX_DEVICES_PER_ACCOUNT}台）
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await resetUserDevices(user.id);
                      showNotice("登録端末をリセットしました");
                    }}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "4px",
                      padding: "4px 10px",
                      borderRadius: "6px",
                      border: "1px solid #cbd5e1",
                      backgroundColor: "#ffffff",
                      color: "#334155",
                      fontSize: "11.5px",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    <RotateCcw size={12} />
                    <span>端末リセット</span>
                  </button>
                </div>

                {user.sessionSummary?.suspiciousSharingFlag && (
                  <div
                    style={{
                      marginBottom: "8px",
                      padding: "9px 11px",
                      borderRadius: "8px",
                      backgroundColor: "#fef2f2",
                      border: "1px solid #fecaca",
                      color: "#991b1b",
                      fontSize: "12px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "8px",
                      flexWrap: "wrap",
                    }}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", fontWeight: 800 }}>
                      <AlertTriangle size={14} />
                      <span>
                        使い回し疑い検知（24h端末切替: {user.sessionSummary.switchCount24h}回）
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        await clearSharingAlert(user.id);
                        showNotice("使い回しアラートを解除しました");
                      }}
                      style={{
                        padding: "4px 9px",
                        borderRadius: "5px",
                        border: "1px solid #fca5a5",
                        backgroundColor: "#ffffff",
                        color: "#b91c1c",
                        fontSize: "11px",
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      警告解除
                    </button>
                  </div>
                )}

                {user.registeredDevices && user.registeredDevices.length > 0 ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    {user.registeredDevices.map((d) => (
                      <div
                        key={d.deviceId}
                        style={{
                          padding: "8px 10px",
                          borderRadius: "6px",
                          backgroundColor: "#f8fafc",
                          border: "1px solid #e2e8f0",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: "8px",
                          fontSize: "12px",
                        }}
                      >
                        <span style={{ fontWeight: 700, color: "#0f172a" }}>{d.deviceLabel}</span>
                        <span style={{ color: "#64748b", fontSize: "11px" }}>
                          最終: {d.lastSeenAt.slice(0, 10)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ fontSize: "12px", color: "#94a3b8" }}>
                    登録済みの端末はありません
                  </div>
                )}
              </div>

              {user.isReferrer && (
                <div
                  style={{
                    marginTop: "12px",
                    padding: "8px 10px",
                    borderRadius: "6px",
                    backgroundColor: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "8px",
                  }}
                >
                  <span
                    style={{
                      fontSize: "12px",
                      fontFamily: "monospace",
                      color: "#334155",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                      minWidth: 0,
                    }}
                  >
                    {inviteUrl}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyInvite}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "4px",
                      padding: "5px 10px",
                      borderRadius: "5px",
                      border: "1px solid #cbd5e1",
                      backgroundColor: "#ffffff",
                      fontSize: "11.5px",
                      fontWeight: 700,
                      cursor: "pointer",
                      flexShrink: 0,
                    }}
                  >
                    {copiedInvite ? <Check size={12} color="#16a34a" /> : <Copy size={12} />}
                    <span>{copiedInvite ? "済" : "コピー"}</span>
                  </button>
                </div>
              )}
            </section>

            {/* Invitees */}
            <section style={cardStyle}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "6px",
                  marginBottom: "10px",
                }}
              >
                <span style={{ fontSize: "13px", fontWeight: 800 }}>
                  紹介した会員（{invitedAccounts.length}名）
                </span>
                <span style={{ fontSize: "12.5px", fontWeight: 900, color: "#0f766e" }}>
                  当月 ¥{monthlyReferrerPayout.toLocaleString()}
                </span>
              </div>
              {invitedAccounts.length === 0 ? (
                <div style={{ fontSize: "12.5px", color: "#94a3b8" }}>紹介実績はありません</div>
              ) : (
                <div style={{ border: "1px solid #e2e8f0", borderRadius: "8px", overflow: "hidden" }}>
                  {invitedAccounts.map((inv, idx) => (
                    <button
                      key={inv.id}
                      type="button"
                      onClick={() => onSelectUser(inv.id)}
                      style={{
                        width: "100%",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "8px",
                        padding: "10px 12px",
                        border: "none",
                        borderTop: idx === 0 ? "none" : "1px solid #f1f5f9",
                        backgroundColor: "#ffffff",
                        textAlign: "left",
                        cursor: "pointer",
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: "13px",
                            fontWeight: 700,
                            color: "#0f172a",
                            overflowWrap: "anywhere",
                          }}
                        >
                          {inv.name}
                        </div>
                        <div style={{ fontSize: "11px", color: "#64748b" }}>入会 {inv.joinedDate}</div>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
                        <span
                          style={{
                            padding: "2px 8px",
                            borderRadius: "999px",
                            fontSize: "11px",
                            fontWeight: 700,
                            backgroundColor:
                              inv.subscriptionStatus === "継続中" ? "#dcfce7" : "#f1f5f9",
                            color:
                              inv.subscriptionStatus === "継続中" ? "#166534" : "#64748b",
                          }}
                        >
                          {inv.subscriptionStatus}
                        </span>
                        <ChevronRight size={14} color="#94a3b8" />
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Player Programs */}
            {(user.isPlayer || userPrograms.length > 0) && (
              <section style={cardStyle}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "6px",
                    marginBottom: "10px",
                  }}
                >
                  <span style={{ fontSize: "13px", fontWeight: 800 }}>
                    配信番組（{userPrograms.length}本）
                  </span>
                  <span style={{ fontSize: "12.5px", fontWeight: 900, color: "#1d4ed8" }}>
                    見込支払 ¥{playerEconomics.totalPayout.toLocaleString()}（シェア {playerEconomics.sharePct}%）
                  </span>
                </div>
                {userPrograms.length === 0 ? (
                  <div style={{ fontSize: "12.5px", color: "#94a3b8" }}>公開番組はありません</div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                    {userPrograms.map((prog) => (
                      <div
                        key={prog.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "10px",
                          padding: "8px",
                          borderRadius: "8px",
                          border: "1px solid #f1f5f9",
                        }}
                      >
                        <img
                          src={prog.thumbnailUrl}
                          alt={prog.title}
                          style={{
                            width: "76px",
                            height: "43px",
                            borderRadius: "5px",
                            objectFit: "cover",
                            flexShrink: 0,
                          }}
                        />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div
                            style={{
                              fontSize: "12.5px",
                              fontWeight: 700,
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {prog.title}
                          </div>
                          <div style={{ fontSize: "11px", color: "#64748b" }}>
                            視聴 {prog.totalWatchMinutes.toLocaleString()}分
                          </div>
                        </div>
                        <a
                          href={`/?show=${encodeURIComponent(prog.id)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ color: "#2563eb", flexShrink: 0 }}
                          aria-label="番組を開く"
                        >
                          <ExternalLink size={14} />
                        </a>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
        )}

        {/* TAB 3: 履歴 */}
        {activeTab === "activity" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <section style={cardStyle}>
              <div style={{ fontSize: "13px", fontWeight: 800, marginBottom: "10px" }}>
                番組別の当月視聴（合計 {user.monthlyWatchMinutes}分）
              </div>
              {isLoadingActivity ? (
                <div style={{ fontSize: "12.5px", color: "#94a3b8" }}>読み込み中...</div>
              ) : activity && activity.watchByProgram.length > 0 ? (
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  {activity.watchByProgram.map((w) => (
                    <div
                      key={w.programId}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: "8px",
                        padding: "8px 10px",
                        borderRadius: "6px",
                        backgroundColor: "#f8fafc",
                        fontSize: "12.5px",
                      }}
                    >
                      <span style={{ fontWeight: 700, minWidth: 0, overflowWrap: "anywhere" }}>
                        {w.programTitle}
                      </span>
                      <span style={{ fontWeight: 800, color: "#1d4ed8", flexShrink: 0 }}>
                        {w.watchedMinutes}分
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: "12.5px", color: "#94a3b8" }}>
                  当月の番組別ログはありません
                </div>
              )}
            </section>

            <section style={cardStyle}>
              <div style={{ fontSize: "13px", fontWeight: 800, marginBottom: "10px" }}>
                投稿コメント（{activity?.recentComments.length || 0}件）
              </div>
              {activity && activity.recentComments.length > 0 ? (
                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  {activity.recentComments.map((c) => (
                    <div
                      key={c.id}
                      style={{
                        padding: "9px 11px",
                        borderRadius: "6px",
                        backgroundColor: "#f8fafc",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          flexWrap: "wrap",
                          gap: "6px",
                          fontSize: "11px",
                          color: "#64748b",
                          marginBottom: "3px",
                        }}
                      >
                        <span style={{ fontWeight: 700, overflowWrap: "anywhere" }}>{c.programTitle}</span>
                        <span style={{ whiteSpace: "nowrap" }}>{formatDateTime(c.createdAt)}</span>
                      </div>
                      <div style={{ fontSize: "13px", color: "#0f172a", overflowWrap: "anywhere" }}>
                        {c.body}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: "12.5px", color: "#94a3b8" }}>投稿コメントはありません</div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
