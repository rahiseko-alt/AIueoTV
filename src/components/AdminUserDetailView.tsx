"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  X,
  Edit3,
  Check,
  Copy,
  Lock,
  ExternalLink,
  Users,
  Film,
  Clock,
  MessageSquare,
  Building2,
  ShieldCheck,
  CreditCard,
  ArrowUpRight,
  ChevronRight,
} from "lucide-react";
import { usePlatform } from "@/context/PlatformContext";
import { getRoleBadges, SubscriptionStatus } from "@/lib/rbac";
import type { AccountActivityResponse } from "@/app/api/crm/accounts/[id]/route";

interface AdminUserDetailViewProps {
  userId: string;
  onSelectUser: (nextUserId: string) => void;
  onClose?: () => void;
  isFullPage?: boolean;
}

const SUBSCRIPTION_OPTIONS: SubscriptionStatus[] = ["継続中", "解約済", "未契約"];

function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("ja-JP", {
      timeZone: "Asia/Tokyo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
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
    programs,
    toggleUserRole,
    setSubscriptionStatus,
    updateAccountProfile,
  } = usePlatform();

  const user = useMemo(
    () => accounts.find((a) => a.id === userId) || null,
    [accounts, userId]
  );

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
  }, [userId]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 2500);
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
  const churnedInvitedCount = invitedAccounts.filter(
    (a) => a.subscriptionStatus === "解約済"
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
    const watchMinutes = userPrograms.reduce((acc, p) => acc + p.totalWatchMinutes, 0);
    const shareRatio = watchMinutes / totalPlatformWatchMinutes;
    const watchPayout = Math.round(totalPlayerPool * shareRatio);
    return {
      watchMinutes,
      sharePct: (shareRatio * 100).toFixed(1),
      watchPayout,
      totalPayout: watchPayout + monthlyReferrerPayout,
    };
  }, [accounts, programs, userPrograms, monthlyReferrerPayout]);

  if (!user) {
    return (
      <div
        style={{
          padding: "32px 24px",
          textAlign: "center",
          color: "#64748b",
          fontSize: "14px",
        }}
      >
        <p style={{ marginBottom: "14px", fontWeight: 700 }}>
          指定されたアカウントが見つかりませんでした（ID: {userId}）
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
            顧客一覧へ戻る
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
    typeof window !== "undefined" ? window.location.origin : "https://aiueotv.vercel.app";
  const inviteUrl = `${origin}/?ref=${encodeURIComponent(refCode)}`;

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (!trimmed || isSaving) return;
    setIsSaving(true);
    try {
      await updateAccountProfile(user.id, { name: trimmed });
      setIsEditingName(false);
      showNotice("表示名を更新しました");
    } finally {
      setIsSaving(false);
    }
  };

  const handleStatusChange = (nextStatus: SubscriptionStatus) => {
    setSubscriptionStatus(user.id, nextStatus);
    showNotice(`契約ステータスを「${nextStatus}」に更新しました`);
  };

  const handleToggleBank = async () => {
    const nextBank = user.bankStatus === "登録済" ? "未登録" : "登録済";
    await updateAccountProfile(user.id, { bankStatus: nextBank });
    showNotice(`口座ステータスを「${nextBank}」に更新しました`);
  };

  const handleCopyInvite = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(inviteUrl).catch(() => {});
    }
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 2000);
  };

  const sectionStyle: React.CSSProperties = {
    backgroundColor: "#ffffff",
    border: "1px solid #e2e8f0",
    borderRadius: "8px",
    padding: "16px",
  };

  const sectionTitleStyle: React.CSSProperties = {
    display: "flex",
    alignItems: "center",
    gap: "7px",
    fontSize: "13.5px",
    fontWeight: 800,
    color: "#0f172a",
    marginBottom: "12px",
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      {/* Top Identity Header */}
      <div
        style={{
          backgroundColor: "#ffffff",
          border: "1px solid #e2e8f0",
          borderRadius: "8px",
          padding: "16px",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: "12px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: 0 }}>
            <div
              style={{
                width: "44px",
                height: "44px",
                borderRadius: "10px",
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
            <div style={{ minWidth: 0 }}>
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
                      padding: "5px 9px",
                      borderRadius: "6px",
                      border: "1px solid #2563eb",
                      fontSize: "14px",
                      fontWeight: 700,
                      color: "#0f172a",
                      minWidth: "160px",
                    }}
                  />
                  <button
                    type="submit"
                    disabled={isSaving || !nameInput.trim()}
                    style={{
                      padding: "5px 10px",
                      borderRadius: "6px",
                      border: "none",
                      backgroundColor: "#2563eb",
                      color: "#ffffff",
                      fontSize: "12px",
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
                      padding: "5px 9px",
                      borderRadius: "6px",
                      border: "1px solid #cbd5e1",
                      backgroundColor: "#ffffff",
                      color: "#475569",
                      fontSize: "12px",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    取消
                  </button>
                </form>
              ) : (
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <h2 style={{ fontSize: "18px", fontWeight: 900, color: "#0f172a" }}>
                    {user.name}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setIsEditingName(true)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "3px",
                      padding: "2px 7px",
                      borderRadius: "5px",
                      border: "1px solid #cbd5e1",
                      backgroundColor: "#f8fafc",
                      color: "#475569",
                      fontSize: "11px",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    <Edit3 size={11} />
                    <span>編集</span>
                  </button>
                </div>
              )}

              <div
                style={{
                  fontSize: "12px",
                  color: "#64748b",
                  marginTop: "3px",
                  display: "flex",
                  gap: "10px",
                  flexWrap: "wrap",
                }}
              >
                <span style={{ fontFamily: "monospace", fontWeight: 700 }}>{user.crmCode}</span>
                <span>{user.email}</span>
                <span>入会: {user.joinedDate}</span>
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
            {!isFullPage && (
              <Link
                href={`/admin/users/${encodeURIComponent(user.id)}`}
                title="専用ページで開く"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                  padding: "5px 9px",
                  borderRadius: "6px",
                  border: "1px solid #cbd5e1",
                  backgroundColor: "#f8fafc",
                  color: "#334155",
                  fontSize: "11.5px",
                  fontWeight: 700,
                }}
              >
                <span>全画面</span>
                <ArrowUpRight size={13} />
              </Link>
            )}
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="閉じる"
                style={{
                  width: "30px",
                  height: "30px",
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

        {/* Role Badges */}
        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginTop: "12px" }}>
          {roleBadges.map((b) => (
            <span
              key={b}
              style={{
                padding: "2px 9px",
                borderRadius: "999px",
                fontSize: "11.5px",
                fontWeight: 800,
                backgroundColor:
                  b === "運営"
                    ? "#0f172a"
                    : b === "プレイヤー"
                      ? "#eff6ff"
                      : b === "紹介者"
                        ? "#f0fdfa"
                        : "#f1f5f9",
                color:
                  b === "運営"
                    ? "#ffffff"
                    : b === "プレイヤー"
                      ? "#1d4ed8"
                      : b === "紹介者"
                        ? "#0f766e"
                        : "#475569",
                border: "1px solid #e2e8f0",
              }}
            >
              {b}
            </span>
          ))}
        </div>

        {notice && (
          <div
            style={{
              marginTop: "12px",
              padding: "8px 12px",
              borderRadius: "6px",
              backgroundColor: "#ecfdf5",
              border: "1px solid #a7f3d0",
              color: "#065f46",
              fontSize: "12.5px",
              fontWeight: 700,
            }}
          >
            {notice}
          </div>
        )}
      </div>

      {/* Billing & Revenue Split + Bank Status */}
      <section style={sectionStyle}>
        <div style={sectionTitleStyle}>
          <CreditCard size={15} color="#2563eb" />
          <span>契約ステータス・当月分配内訳・口座状況</span>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
            flexWrap: "wrap",
            marginBottom: "12px",
          }}
        >
          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
            {SUBSCRIPTION_OPTIONS.map((st) => {
              const selected = user.subscriptionStatus === st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => handleStatusChange(st)}
                  style={{
                    padding: "5px 12px",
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
                    fontSize: "12px",
                    fontWeight: 800,
                    cursor: "pointer",
                  }}
                >
                  {st}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleToggleBank}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "5px",
              padding: "5px 11px",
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
            <span>振込口座: {user.bankStatus}</span>
          </button>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
            gap: "8px",
            backgroundColor: "#f8fafc",
            border: "1px solid #e2e8f0",
            borderRadius: "6px",
            padding: "10px 12px",
          }}
        >
          <div>
            <div style={{ fontSize: "11px", color: "#64748b", fontWeight: 700 }}>当月課金</div>
            <div style={{ fontSize: "15px", fontWeight: 900, color: "#0f172a", marginTop: "2px" }}>
              {isActive ? "¥1,000" : "¥0"}
            </div>
          </div>
          <div>
            <div style={{ fontSize: "11px", color: "#64748b", fontWeight: 700 }}>P枠 (60%)</div>
            <div style={{ fontSize: "15px", fontWeight: 900, color: "#1d4ed8", marginTop: "2px" }}>
              {isActive ? "¥600" : "¥0"}
            </div>
          </div>
          <div>
            <div style={{ fontSize: "11px", color: "#64748b", fontWeight: 700 }}>紹介枠</div>
            <div style={{ fontSize: "15px", fontWeight: 900, color: "#0f766e", marginTop: "2px" }}>
              {isActive && hasReferrer ? "¥200" : "¥0"}
            </div>
          </div>
          <div>
            <div style={{ fontSize: "11px", color: "#64748b", fontWeight: 700 }}>運営枠</div>
            <div style={{ fontSize: "15px", fontWeight: 900, color: "#334155", marginTop: "2px" }}>
              {isActive ? (hasReferrer ? "¥200" : "¥400") : "¥0"}
            </div>
          </div>
        </div>
      </section>

      {/* 1-ID Multi-Role RBAC Toggles */}
      <section style={sectionStyle}>
        <div style={sectionTitleStyle}>
          <ShieldCheck size={15} color="#2563eb" />
          <span>1-ID マルチロール権限（即時反映）</span>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: "8px" }}>
          {(
            [
              { key: "isPlayer", label: "プレイヤー", sub: "/studio", activeBg: "#eff6ff", activeColor: "#1d4ed8", activeBorder: "#2563eb" },
              { key: "isReferrer", label: "紹介者", sub: "/partner", activeBg: "#f0fdfa", activeColor: "#0f766e", activeBorder: "#0f766e" },
              { key: "isAdmin", label: "運営CRM", sub: "/admin", activeBg: "#0f172a", activeColor: "#ffffff", activeBorder: "#0f172a" },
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
                  padding: "10px 10px",
                  borderRadius: "7px",
                  border: "1px solid",
                  borderColor: on ? r.activeBorder : "#cbd5e1",
                  backgroundColor: on ? r.activeBg : "#ffffff",
                  color: on ? r.activeColor : "#64748b",
                  textAlign: "left",
                  cursor: "pointer",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: "12.5px", fontWeight: 800 }}>{r.label}</span>
                  <span style={{ fontSize: "11px", fontWeight: 900 }}>{on ? "ON" : "OFF"}</span>
                </div>
                <div style={{ fontSize: "11px", opacity: 0.78, marginTop: "2px" }}>{r.sub}</div>
              </button>
            );
          })}
        </div>

        {user.isReferrer && (
          <div
            style={{
              marginTop: "12px",
              padding: "9px 12px",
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
                padding: "4px 9px",
                borderRadius: "5px",
                border: "1px solid #cbd5e1",
                backgroundColor: "#ffffff",
                color: "#0f172a",
                fontSize: "11.5px",
                fontWeight: 700,
                cursor: "pointer",
                flexShrink: 0,
              }}
            >
              {copiedInvite ? <Check size={12} color="#16a34a" /> : <Copy size={12} />}
              <span>{copiedInvite ? "コピー済" : "URLコピー"}</span>
            </button>
          </div>
        )}
      </section>

      {/* Referral Network (Inbound Lock & Outbound Invitees) */}
      <section style={sectionStyle}>
        <div style={sectionTitleStyle}>
          <Users size={15} color="#0f766e" />
          <span>紹介ネットワーク（流入元・招待実績）</span>
        </div>

        {/* Inbound Referrer */}
        <div
          style={{
            padding: "10px 12px",
            borderRadius: "6px",
            backgroundColor: "#f8fafc",
            border: "1px solid #e2e8f0",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "10px",
            marginBottom: "12px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "12.5px", color: "#475569" }}>
            <Lock size={13} color={hasReferrer ? "#1d4ed8" : "#94a3b8"} />
            <span>紹介元（変更不可ロック）:</span>
          </div>
          {referrerAccount ? (
            <button
              type="button"
              onClick={() => onSelectUser(referrerAccount.id)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                padding: "3px 9px",
                borderRadius: "5px",
                border: "1px solid #bfdbfe",
                backgroundColor: "#eff6ff",
                color: "#1d4ed8",
                fontSize: "12px",
                fontWeight: 800,
                cursor: "pointer",
              }}
            >
              <span>{referrerAccount.name}</span>
              <ChevronRight size={13} />
            </button>
          ) : (
            <span style={{ fontSize: "12.5px", fontWeight: 700, color: "#64748b" }}>
              {hasReferrer ? user.referredByUserId : "直接流入（紹介者なし）"}
            </span>
          )}
        </div>

        {/* Outbound Invitees */}
        {(user.isReferrer || invitedAccounts.length > 0) && (
          <div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                fontSize: "12px",
                color: "#475569",
                fontWeight: 700,
                marginBottom: "8px",
                flexWrap: "wrap",
                gap: "6px",
              }}
            >
              <span>
                招待した会員（継続 {activeInvitedCount}名 / 解約 {churnedInvitedCount}名 / 計{" "}
                {invitedAccounts.length}名）
              </span>
              <span style={{ color: "#0f766e", fontWeight: 900 }}>
                当月紹介報酬: ¥{monthlyReferrerPayout.toLocaleString()}
              </span>
            </div>

            {invitedAccounts.length === 0 ? (
              <div style={{ fontSize: "12.5px", color: "#94a3b8", padding: "10px 0" }}>
                まだ招待実績はありません
              </div>
            ) : (
              <div
                style={{
                  border: "1px solid #e2e8f0",
                  borderRadius: "6px",
                  overflow: "hidden",
                }}
              >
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
                      padding: "9px 12px",
                      border: "none",
                      borderTop: idx === 0 ? "none" : "1px solid #f1f5f9",
                      backgroundColor: "#ffffff",
                      textAlign: "left",
                      cursor: "pointer",
                    }}
                  >
                    <div>
                      <div style={{ fontSize: "13px", fontWeight: 700, color: "#0f172a" }}>
                        {inv.name}
                      </div>
                      <div style={{ fontSize: "11.5px", color: "#64748b" }}>
                        {inv.crmCode} ・ 入会 {inv.joinedDate}
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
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
          </div>
        )}
      </section>

      {/* Player Programs & 60% Pool Economics */}
      {(user.isPlayer || userPrograms.length > 0) && (
        <section style={sectionStyle}>
          <div style={sectionTitleStyle}>
            <Film size={15} color="#7c3aed" />
            <span>プレイヤー実績（配信番組・60%枠推定分配）</span>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
              gap: "8px",
              backgroundColor: "#f8fafc",
              border: "1px solid #e2e8f0",
              borderRadius: "6px",
              padding: "10px 12px",
              marginBottom: "12px",
            }}
          >
            <div>
              <div style={{ fontSize: "11px", color: "#64748b", fontWeight: 700 }}>番組数</div>
              <div style={{ fontSize: "15px", fontWeight: 900, color: "#0f172a" }}>
                {userPrograms.length}本
              </div>
            </div>
            <div>
              <div style={{ fontSize: "11px", color: "#64748b", fontWeight: 700 }}>総視聴</div>
              <div style={{ fontSize: "15px", fontWeight: 900, color: "#0f172a" }}>
                {playerEconomics.watchMinutes.toLocaleString()}分
              </div>
            </div>
            <div>
              <div style={{ fontSize: "11px", color: "#64748b", fontWeight: 700 }}>シェア</div>
              <div style={{ fontSize: "15px", fontWeight: 900, color: "#1d4ed8" }}>
                {playerEconomics.sharePct}%
              </div>
            </div>
            <div>
              <div style={{ fontSize: "11px", color: "#64748b", fontWeight: 700 }}>支払見込計</div>
              <div style={{ fontSize: "15px", fontWeight: 900, color: "#0f766e" }}>
                ¥{playerEconomics.totalPayout.toLocaleString()}
              </div>
            </div>
          </div>

          {userPrograms.length === 0 ? (
            <div style={{ fontSize: "12.5px", color: "#94a3b8" }}>公開中の番組はありません</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              {userPrograms.map((prog) => (
                <div
                  key={prog.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "10px",
                    padding: "8px 10px",
                    borderRadius: "6px",
                    border: "1px solid #f1f5f9",
                    backgroundColor: "#ffffff",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: "13px",
                        fontWeight: 700,
                        color: "#0f172a",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {prog.title}
                    </div>
                    <div style={{ fontSize: "11.5px", color: "#64748b" }}>
                      尺 {prog.durationTimestamp} ・ 当月視聴 {prog.totalWatchMinutes.toLocaleString()}分
                    </div>
                  </div>
                  <a
                    href={`/?show=${encodeURIComponent(prog.id)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "3px",
                      fontSize: "11.5px",
                      fontWeight: 700,
                      color: "#2563eb",
                      flexShrink: 0,
                    }}
                  >
                    <span>視聴</span>
                    <ExternalLink size={12} />
                  </a>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Viewer Watch History & Comments */}
      <section style={sectionStyle}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: "12px",
          }}
        >
          <div style={{ ...sectionTitleStyle, marginBottom: 0 }}>
            <Clock size={15} color="#2563eb" />
            <span>視聴ログ・コメント履歴</span>
          </div>
          <span style={{ fontSize: "12px", fontWeight: 800, color: "#1d4ed8" }}>
            当月視聴: {user.monthlyWatchMinutes}分
          </span>
        </div>

        {isLoadingActivity ? (
          <div style={{ fontSize: "12.5px", color: "#94a3b8", padding: "12px 0" }}>
            履歴データを読み込み中...
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
            {/* Program Watch Breakdown */}
            <div>
              <div style={{ fontSize: "12px", fontWeight: 700, color: "#64748b", marginBottom: "6px" }}>
                番組別の当月視聴内訳（{activity?.billingMonth || "当月"}）
              </div>
              {activity && activity.watchByProgram.length > 0 ? (
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  {activity.watchByProgram.map((w) => (
                    <div
                      key={w.programId}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: "8px",
                        padding: "7px 10px",
                        borderRadius: "6px",
                        backgroundColor: "#f8fafc",
                        border: "1px solid #e2e8f0",
                        fontSize: "12.5px",
                      }}
                    >
                      <span style={{ fontWeight: 700, color: "#0f172a" }}>
                        {w.programTitle}{" "}
                        <span style={{ color: "#64748b", fontWeight: 600 }}>({w.playerName})</span>
                      </span>
                      <span style={{ fontWeight: 800, color: "#1d4ed8", flexShrink: 0 }}>
                        {w.watchedMinutes}分
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: "12px", color: "#94a3b8" }}>
                  {user.monthlyWatchMinutes > 0
                    ? `当月累計 ${user.monthlyWatchMinutes}分（番組別詳細ログは Supabase 記録分のみ表示されます）`
                    : "当月の視聴ログはまだありません"}
                </div>
              )}
            </div>

            {/* Recent Comments */}
            <div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "5px",
                  fontSize: "12px",
                  fontWeight: 700,
                  color: "#64748b",
                  marginBottom: "6px",
                }}
              >
                <MessageSquare size={12} />
                <span>最近の投稿コメント（{activity?.recentComments.length || 0}件）</span>
              </div>
              {activity && activity.recentComments.length > 0 ? (
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  {activity.recentComments.map((c) => (
                    <div
                      key={c.id}
                      style={{
                        padding: "8px 10px",
                        borderRadius: "6px",
                        backgroundColor: "#f8fafc",
                        border: "1px solid #e2e8f0",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          fontSize: "11px",
                          color: "#64748b",
                          marginBottom: "3px",
                        }}
                      >
                        <span style={{ fontWeight: 700, color: "#334155" }}>{c.programTitle}</span>
                        <span>{formatDateTime(c.createdAt)}</span>
                      </div>
                      <div style={{ fontSize: "12.5px", color: "#0f172a" }}>{c.body}</div>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: "12px", color: "#94a3b8" }}>投稿コメントはありません</div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
