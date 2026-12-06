"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Home,
  History,
  CreditCard,
  Settings,
  Play,
  Check,
  Copy,
  LogOut,
  QrCode,
  Film,
  ShieldCheck,
  ChevronRight,
  ArrowLeft,
  Pencil,
  AlertCircle,
  MessageSquare,
  Building2,
  Smartphone,
} from "lucide-react";
import { usePlatform } from "@/context/PlatformContext";
import { RoleGuard } from "@/components/RoleGuard";
import {
  SubscriptionStatus,
  MAX_DEVICES_PER_ACCOUNT,
  getAccountAccessSummary,
} from "@/lib/rbac";
import { isUuid } from "@/lib/supabase/mappers";
import type { AccountActivityResponse } from "@/app/api/crm/accounts/[id]/route";

type AccountTab = "home" | "history" | "plan" | "settings";

const TABS: {
  key: AccountTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ size?: number }>;
}[] = [
  { key: "home", label: "ホーム", shortLabel: "ホーム", icon: Home },
  { key: "history", label: "視聴履歴", shortLabel: "視聴履歴", icon: History },
  { key: "plan", label: "プラン・お支払い", shortLabel: "プラン", icon: CreditCard },
  { key: "settings", label: "アカウント設定", shortLabel: "設定", icon: Settings },
];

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

function MemberAccountContent() {
  const router = useRouter();
  const {
    accounts,
    currentUser,
    programs,
    viewerWatchMap,
    currentDeviceId,
    currentDeviceLabel,
    updateAccountProfile,
    logout,
  } = usePlatform();

  const [activeTab, setActiveTab] = useState<AccountTab>("home");
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(currentUser?.name || "");
  const [isSaving, setIsSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [activity, setActivity] = useState<AccountActivityResponse | null>(null);

  useEffect(() => {
    try {
      const tabParam = new URLSearchParams(window.location.search).get("tab");
      if (
        tabParam === "home" ||
        tabParam === "history" ||
        tabParam === "plan" ||
        tabParam === "settings"
      ) {
        setActiveTab(tabParam);
      }
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    if (currentUser?.name) setNameInput(currentUser.name);
  }, [currentUser?.name]);

  useEffect(() => {
    if (!currentUser?.id) return;
    let cancelled = false;
    fetch(`/api/crm/accounts/${encodeURIComponent(currentUser.id)}`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AccountActivityResponse | null) => {
        if (!cancelled && data) setActivity(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [currentUser?.id]);

  const selectTab = (tab: AccountTab) => {
    setActiveTab(tab);
    try {
      const url = new URL(window.location.href);
      if (tab === "home") url.searchParams.delete("tab");
      else url.searchParams.set("tab", tab);
      window.history.replaceState({}, "", url.toString());
    } catch {
      // Ignore
    }
  };

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  const programById = useMemo(
    () => new Map(programs.map((p) => [p.id, p])),
    [programs]
  );

  const referrerAccount = useMemo(() => {
    if (!currentUser?.referredByUserId) return null;
    return accounts.find((a) => a.id === currentUser.referredByUserId) || null;
  }, [accounts, currentUser?.referredByUserId]);

  const activeInvitees = useMemo(() => {
    if (!currentUser) return [];
    return accounts.filter(
      (a) =>
        a.referredByUserId === currentUser.id && a.subscriptionStatus === "継続中"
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

  // Thumbnail-enriched watch history (YouTube-style)
  const watchedItems = useMemo(() => {
    if (activity?.source === "supabase" && activity.watchByProgram.length > 0) {
      return activity.watchByProgram.map((w) => {
        const matched = programById.get(w.programId);
        return {
          programId: w.programId,
          title: matched?.title || w.programTitle,
          creatorName: matched?.playerName || w.playerName,
          thumbnailUrl:
            matched?.thumbnailUrl ||
            "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=900&q=85",
          durationTimestamp: matched?.durationTimestamp || "",
          watchedMinutes: w.watchedMinutes,
        };
      });
    }
    return Object.entries(viewerWatchMap)
      .filter(([, mins]) => mins > 0)
      .map(([programId, watchedMinutes]) => {
        const matched = programById.get(programId);
        return {
          programId,
          title: matched?.title || programId,
          creatorName: matched?.playerName || "AIueo TV",
          thumbnailUrl:
            matched?.thumbnailUrl ||
            "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=900&q=85",
          durationTimestamp: matched?.durationTimestamp || "",
          watchedMinutes,
        };
      })
      .sort((a, b) => b.watchedMinutes - a.watchedMinutes);
  }, [activity, viewerWatchMap, programById]);

  const totalWatchMins = useMemo(() => {
    const sum = watchedItems.reduce((acc, i) => acc + i.watchedMinutes, 0);
    return Math.max(currentUser?.monthlyWatchMinutes || 0, sum);
  }, [watchedItems, currentUser?.monthlyWatchMinutes]);

  if (!currentUser) return null;

  const isSubscribed = currentUser.subscriptionStatus === "継続中";
  const accessSummary = getAccountAccessSummary(currentUser);
  const isUnlimitedFree = !isSubscribed && currentUser.freeAccessType === "unlimited";
  const hasCreatorOrPartner = currentUser.isReferrer || currentUser.isPlayer;
  const refCode =
    currentUser.referralCode || `ref-${currentUser.crmCode.toLowerCase()}`;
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
      await updateAccountProfile(
        currentUser.id,
        { name: trimmed },
        { selfService: isUuid(currentUser.id) }
      );
      setIsEditingName(false);
      showToast("お名前を変更しました");
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubscriptionChange = async (nextStatus: SubscriptionStatus) => {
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
          ? "見放題プランを開始しました"
          : "見放題プランを解約しました"
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleBank = async () => {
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
          ? "受取口座を登録済にしました"
          : "受取口座を未登録に戻しました"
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
    setTimeout(() => setCopiedInvite(false), 2200);
  };

  const handleLogout = () => {
    logout();
    router.push("/");
  };

  return (
    <div style={{ minHeight: "100vh", backgroundColor: "#0f0f0f", color: "#f1f1f1" }}>
      {toast && (
        <div
          style={{
            position: "fixed",
            bottom: "24px",
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 90,
            backgroundColor: "#ffffff",
            color: "#0f0f0f",
            padding: "10px 20px",
            borderRadius: "999px",
            fontWeight: 800,
            fontSize: "13.5px",
            boxShadow: "0 10px 30px rgba(0,0,0,0.5)",
            display: "flex",
            alignItems: "center",
            gap: "6px",
          }}
        >
          <Check size={15} />
          <span>{toast}</span>
        </div>
      )}

      {/* Simple Clean Top Bar (YouTube / Netflix Style) */}
      <header
        style={{
          position: "sticky",
          top: 0,
          zIndex: 40,
          height: "60px",
          backgroundColor: "#0f0f0f",
          borderBottom: "1px solid #272727",
          display: "flex",
          alignItems: "center",
        }}
      >
        <div className="account-header-inner">
          <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
            <Link
              href="/"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
                color: "#aaaaaa",
                fontSize: "13px",
                fontWeight: 700,
                whiteSpace: "nowrap",
              }}
            >
              <ArrowLeft size={16} />
              <span>ホームへ</span>
            </Link>
            <span style={{ color: "#3f3f3f" }}>|</span>
            <Link
              href="/"
              style={{
                color: "#feea3b",
                fontSize: "18px",
                fontWeight: 900,
                letterSpacing: "0.02em",
                whiteSpace: "nowrap",
              }}
            >
              AIueo TV
            </Link>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "5px",
              padding: "6px 11px",
              borderRadius: "999px",
              border: "1px solid #303030",
              backgroundColor: "transparent",
              color: "#aaaaaa",
              fontSize: "12px",
              fontWeight: 700,
              cursor: "pointer",
              whiteSpace: "nowrap",
              flexShrink: 0,
            }}
          >
            <LogOut size={14} />
            <span>ログアウト</span>
          </button>
        </div>
      </header>

      {/* Mobile Tab Bar (4 equal columns, no horizontal scroll) */}
      <div className="account-mobile-tabs">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => selectTab(t.key)}
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: "3px",
                minHeight: "50px",
                padding: "6px 4px",
                borderRadius: "10px",
                border: "none",
                backgroundColor: active ? "#f1f1f1" : "#1c1c1c",
                color: active ? "#0f0f0f" : "#cccccc",
                fontSize: "11px",
                fontWeight: active ? 800 : 700,
                whiteSpace: "nowrap",
                cursor: "pointer",
              }}
            >
              <Icon size={16} />
              <span>{t.shortLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Main 2-Column Netflix/YouTube Account Layout */}
      <div className="account-layout">
        {/* Left Navigation Sidebar (Desktop) */}
        <aside className="account-sidebar">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => selectTab(t.key)}
                style={{
                  width: "100%",
                  display: "flex",
                  alignItems: "center",
                  gap: "12px",
                  padding: "11px 14px",
                  borderRadius: "10px",
                  border: "none",
                  backgroundColor: active ? "#272727" : "transparent",
                  color: active ? "#ffffff" : "#aaaaaa",
                  fontSize: "14px",
                  fontWeight: active ? 800 : 600,
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                <Icon size={18} />
                <span>{t.label}</span>
              </button>
            );
          })}

          {/* Portal Links (Only shown if user has permission) */}
          {(currentUser.isReferrer || currentUser.isPlayer || currentUser.isAdmin) && (
            <>
              <div
                style={{
                  height: "1px",
                  backgroundColor: "#272727",
                  margin: "12px 6px",
                }}
              />
              <div
                style={{
                  fontSize: "11.5px",
                  color: "#717171",
                  fontWeight: 700,
                  padding: "0 14px 6px",
                }}
              >
                パートナー・管理メニュー
              </div>
              {(currentUser.isReferrer || currentUser.isAdmin) && (
                <Link
                  href="/partner"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "12px",
                    padding: "10px 14px",
                    borderRadius: "10px",
                    color: "#feea3b",
                    fontSize: "13.5px",
                    fontWeight: 700,
                  }}
                >
                  <QrCode size={17} />
                  <span>招待QR・紹介報酬</span>
                </Link>
              )}
              {(currentUser.isPlayer || currentUser.isAdmin) && (
                <Link
                  href="/studio"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "12px",
                    padding: "10px 14px",
                    borderRadius: "10px",
                    color: "#f1f1f1",
                    fontSize: "13.5px",
                    fontWeight: 700,
                  }}
                >
                  <Film size={17} />
                  <span>動画投稿スタジオ</span>
                </Link>
              )}
              {currentUser.isAdmin && (
                <Link
                  href="/admin"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "12px",
                    padding: "10px 14px",
                    borderRadius: "10px",
                    color: "#f1f1f1",
                    fontSize: "13.5px",
                    fontWeight: 700,
                  }}
                >
                  <ShieldCheck size={17} />
                  <span>運営管理（CRM）</span>
                </Link>
              )}
            </>
          )}
        </aside>

        {/* Right Content Area */}
        <main style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: "24px" }}>
          {/* TAB 1: ホーム（YouTubeマイページ風） */}
          {activeTab === "home" && (
            <>
              {/* Profile Header */}
              <section
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "18px",
                  flexWrap: "wrap",
                  paddingBottom: "22px",
                  borderBottom: "1px solid #272727",
                }}
              >
                <div className="account-profile-header" style={{ width: "100%" }}>
                  <div className="account-profile-avatar">
                    {currentUser.name.slice(0, 1).toUpperCase()}
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <h1
                        style={{
                          fontSize: "22px",
                          fontWeight: 900,
                          color: "#ffffff",
                          overflowWrap: "anywhere",
                        }}
                      >
                        {currentUser.name}
                      </h1>
                      <span
                        style={{
                          padding: "3px 10px",
                          borderRadius: "999px",
                          fontSize: "11.5px",
                          fontWeight: 800,
                          backgroundColor:
                            accessSummary.tone === "paid"
                              ? "rgba(34,197,94,0.18)"
                              : accessSummary.tone === "free"
                                ? "rgba(254,234,59,0.18)"
                                : "rgba(255,255,255,0.1)",
                          color:
                            accessSummary.tone === "paid"
                              ? "#4ade80"
                              : accessSummary.tone === "free"
                                ? "#feea3b"
                                : "#aaaaaa",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {accessSummary.shortLabel}
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: "13px",
                        color: "#aaaaaa",
                        marginTop: "4px",
                        overflowWrap: "anywhere",
                      }}
                    >
                      {currentUser.email}
                    </div>
                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "10px" }}>
                      <button
                        type="button"
                        onClick={() => selectTab("settings")}
                        style={{
                          padding: "7px 14px",
                          borderRadius: "999px",
                          border: "none",
                          backgroundColor: "#272727",
                          color: "#f1f1f1",
                          fontSize: "12.5px",
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        プロフィール編集
                      </button>
                      <button
                        type="button"
                        onClick={() => selectTab("plan")}
                        style={{
                          padding: "7px 14px",
                          borderRadius: "999px",
                          border: "none",
                          backgroundColor:
                            isSubscribed || isUnlimitedFree ? "#272727" : "#feea3b",
                          color: isSubscribed || isUnlimitedFree ? "#f1f1f1" : "#0f0f0f",
                          fontSize: "12.5px",
                          fontWeight: 800,
                          cursor: "pointer",
                        }}
                      >
                        {isSubscribed || isUnlimitedFree
                          ? "プラン・視聴権限を確認"
                          : "月額 ¥1,000 で見放題を始める"}
                      </button>
                    </div>
                  </div>
                </div>
              </section>

              {/* Recently Watched Shelf (YouTube History Style) */}
              <section>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: "14px",
                  }}
                >
                  <h2 style={{ fontSize: "18px", fontWeight: 800, color: "#ffffff" }}>
                    最近見た番組
                  </h2>
                  <button
                    type="button"
                    onClick={() => selectTab("history")}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "2px",
                      padding: "5px 12px",
                      borderRadius: "999px",
                      border: "1px solid #303030",
                      backgroundColor: "transparent",
                      color: "#f1f1f1",
                      fontSize: "12.5px",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    <span>すべて見る</span>
                    <ChevronRight size={14} />
                  </button>
                </div>

                {watchedItems.length === 0 ? (
                  <div
                    style={{
                      padding: "32px 20px",
                      borderRadius: "12px",
                      backgroundColor: "#181818",
                      textAlign: "center",
                    }}
                  >
                    <p style={{ fontSize: "14px", color: "#aaaaaa", marginBottom: "14px" }}>
                      まだ視聴した番組はありません
                    </p>
                    <Link
                      href="/"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        padding: "9px 18px",
                        borderRadius: "999px",
                        backgroundColor: "#feea3b",
                        color: "#0f0f0f",
                        fontSize: "13.5px",
                        fontWeight: 800,
                      }}
                    >
                      <Play size={14} fill="#0f0f0f" />
                      <span>番組をさがす</span>
                    </Link>
                  </div>
                ) : (
                  <div className="account-video-grid">
                    {watchedItems.slice(0, 6).map((item) => (
                      <Link
                        key={item.programId}
                        href={`/?show=${encodeURIComponent(item.programId)}`}
                        style={{ display: "block" }}
                      >
                        <div
                          style={{
                            position: "relative",
                            width: "100%",
                            aspectRatio: "16 / 9",
                            borderRadius: "10px",
                            overflow: "hidden",
                            backgroundColor: "#202020",
                          }}
                        >
                          <img
                            src={item.thumbnailUrl}
                            alt={item.title}
                            style={{
                              width: "100%",
                              height: "100%",
                              objectFit: "cover",
                              display: "block",
                            }}
                          />
                          <span
                            style={{
                              position: "absolute",
                              bottom: "6px",
                              right: "6px",
                              padding: "2px 7px",
                              borderRadius: "4px",
                              backgroundColor: "rgba(0,0,0,0.82)",
                              color: "#ffffff",
                              fontSize: "11.5px",
                              fontWeight: 700,
                            }}
                          >
                            {item.watchedMinutes}分視聴
                          </span>
                          {/* Red/Yellow YouTube-style watched progress bar */}
                          <div
                            style={{
                              position: "absolute",
                              left: 0,
                              right: 0,
                              bottom: 0,
                              height: "3px",
                              backgroundColor: "rgba(255,255,255,0.2)",
                            }}
                          >
                            <div
                              style={{
                                width: `${Math.min(100, Math.max(18, item.watchedMinutes * 4))}%`,
                                height: "100%",
                                backgroundColor: "#feea3b",
                              }}
                            />
                          </div>
                        </div>
                        <div
                          style={{
                            marginTop: "8px",
                            fontSize: "14px",
                            fontWeight: 700,
                            color: "#ffffff",
                            lineHeight: 1.35,
                            display: "-webkit-box",
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: "vertical",
                            overflow: "hidden",
                          }}
                        >
                          {item.title}
                        </div>
                        <div style={{ fontSize: "12.5px", color: "#aaaaaa", marginTop: "3px" }}>
                          {item.creatorName}
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </section>

              {/* Quick Partner / Creator Cards (Only for users who have these roles) */}
              {(currentUser.isReferrer || currentUser.isPlayer) && (
                <section>
                  <h2 style={{ fontSize: "18px", fontWeight: 800, marginBottom: "12px" }}>
                    あなたの活動
                  </h2>
                  <div className="two-col-grid">
                    {currentUser.isReferrer && (
                      <div
                        style={{
                          padding: "18px",
                          borderRadius: "12px",
                          backgroundColor: "#181818",
                          border: "1px solid #272727",
                        }}
                      >
                        <div style={{ fontSize: "13px", color: "#aaaaaa", fontWeight: 700 }}>
                          友達紹介（今月の予定報酬）
                        </div>
                        <div
                          style={{
                            fontSize: "28px",
                            fontWeight: 900,
                            color: "#feea3b",
                            marginTop: "4px",
                          }}
                        >
                          ¥{(activeInvitees.length * 200).toLocaleString()}
                          <span style={{ fontSize: "13px", color: "#aaaaaa", marginLeft: "8px" }}>
                            ({activeInvitees.length}名継続中)
                          </span>
                        </div>
                        <div style={{ display: "flex", gap: "8px", marginTop: "14px", flexWrap: "wrap" }}>
                          <Link
                            href="/partner"
                            style={{
                              padding: "7px 14px",
                              borderRadius: "999px",
                              backgroundColor: "#feea3b",
                              color: "#0f0f0f",
                              fontSize: "12.5px",
                              fontWeight: 800,
                            }}
                          >
                            招待QRを表示
                          </Link>
                          <button
                            type="button"
                            onClick={handleCopyInvite}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "5px",
                              padding: "7px 14px",
                              borderRadius: "999px",
                              border: "1px solid #303030",
                              backgroundColor: "#242424",
                              color: "#ffffff",
                              fontSize: "12.5px",
                              fontWeight: 700,
                              cursor: "pointer",
                            }}
                          >
                            {copiedInvite ? <Check size={13} color="#4ade80" /> : <Copy size={13} />}
                            <span>{copiedInvite ? "コピーしました" : "招待URLをコピー"}</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {currentUser.isPlayer && (
                      <div
                        style={{
                          padding: "18px",
                          borderRadius: "12px",
                          backgroundColor: "#181818",
                          border: "1px solid #272727",
                        }}
                      >
                        <div style={{ fontSize: "13px", color: "#aaaaaa", fontWeight: 700 }}>
                          クリエイタースタジオ
                        </div>
                        <div style={{ fontSize: "24px", fontWeight: 900, marginTop: "6px" }}>
                          公開中 {myPrograms.length}本
                        </div>
                        <div style={{ fontSize: "12.5px", color: "#aaaaaa", marginTop: "2px" }}>
                          今月の再生合計{" "}
                          {myPrograms
                            .reduce((sum, p) => sum + p.totalWatchMinutes, 0)
                            .toLocaleString()}
                          分
                        </div>
                        <div style={{ marginTop: "14px" }}>
                          <Link
                            href="/studio"
                            style={{
                              display: "inline-block",
                              padding: "7px 14px",
                              borderRadius: "999px",
                              backgroundColor: "#f1f1f1",
                              color: "#0f0f0f",
                              fontSize: "12.5px",
                              fontWeight: 800,
                            }}
                          >
                            動画をアップロードする
                          </Link>
                        </div>
                      </div>
                    )}
                  </div>
                </section>
              )}

              {/* Mobile Portal Shortcuts (shown on <=900px when sidebar is hidden) */}
              {(currentUser.isReferrer || currentUser.isPlayer || currentUser.isAdmin) && (
                <section className="account-mobile-portals">
                  <h2 style={{ fontSize: "16px", fontWeight: 800, marginBottom: "10px", color: "#ffffff" }}>
                    パートナー・管理メニュー
                  </h2>
                  <div
                    style={{
                      borderRadius: "12px",
                      backgroundColor: "#181818",
                      border: "1px solid #272727",
                      overflow: "hidden",
                    }}
                  >
                    {(currentUser.isReferrer || currentUser.isAdmin) && (
                      <Link
                        href="/partner"
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          padding: "13px 14px",
                          color: "#feea3b",
                          fontSize: "14px",
                          fontWeight: 800,
                        }}
                      >
                        <span style={{ display: "inline-flex", alignItems: "center", gap: "10px" }}>
                          <QrCode size={17} />
                          <span>招待QR・紹介報酬</span>
                        </span>
                        <ChevronRight size={16} color="#aaaaaa" />
                      </Link>
                    )}
                    {(currentUser.isPlayer || currentUser.isAdmin) && (
                      <Link
                        href="/studio"
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          padding: "13px 14px",
                          borderTop:
                            currentUser.isReferrer || currentUser.isAdmin
                              ? "1px solid #272727"
                              : "none",
                          color: "#f1f1f1",
                          fontSize: "14px",
                          fontWeight: 700,
                        }}
                      >
                        <span style={{ display: "inline-flex", alignItems: "center", gap: "10px" }}>
                          <Film size={17} color="#aaaaaa" />
                          <span>動画投稿スタジオ</span>
                        </span>
                        <ChevronRight size={16} color="#aaaaaa" />
                      </Link>
                    )}
                    {currentUser.isAdmin && (
                      <Link
                        href="/admin"
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          padding: "13px 14px",
                          borderTop: "1px solid #272727",
                          color: "#f1f1f1",
                          fontSize: "14px",
                          fontWeight: 700,
                        }}
                      >
                        <span style={{ display: "inline-flex", alignItems: "center", gap: "10px" }}>
                          <ShieldCheck size={17} color="#aaaaaa" />
                          <span>運営管理（CRM）</span>
                        </span>
                        <ChevronRight size={16} color="#aaaaaa" />
                      </Link>
                    )}
                  </div>
                </section>
              )}
            </>
          )}

          {/* TAB 2: 視聴履歴（YouTube 履歴画面風） */}
          {activeTab === "history" && (
            <section>
              <div
                style={{
                  display: "flex",
                  alignItems: "baseline",
                  justifyContent: "space-between",
                  marginBottom: "18px",
                  flexWrap: "wrap",
                  gap: "8px",
                }}
              >
                <h1 style={{ fontSize: "22px", fontWeight: 900 }}>視聴履歴</h1>
                <span style={{ fontSize: "13px", color: "#aaaaaa" }}>
                  今月の合計視聴：{totalWatchMins}分
                </span>
              </div>

              {watchedItems.length === 0 ? (
                <div
                  style={{
                    padding: "40px 20px",
                    borderRadius: "12px",
                    backgroundColor: "#181818",
                    textAlign: "center",
                    color: "#aaaaaa",
                    fontSize: "14px",
                  }}
                >
                  まだ視聴履歴がありません。気になる番組を再生するとここに表示されます。
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                  {watchedItems.map((item) => {
                    const ratio =
                      totalWatchMins > 0 ? item.watchedMinutes / totalWatchMins : 0;
                    const supportYen = isSubscribed ? Math.round(600 * ratio) : 0;
                    return (
                      <Link
                        key={item.programId}
                        href={`/?show=${encodeURIComponent(item.programId)}`}
                        className="account-history-card"
                      >
                        <div className="account-history-thumb">
                          <img
                            src={item.thumbnailUrl}
                            alt={item.title}
                            style={{
                              width: "100%",
                              height: "100%",
                              objectFit: "cover",
                              display: "block",
                            }}
                          />
                          {item.durationTimestamp && (
                            <span
                              style={{
                                position: "absolute",
                                bottom: "5px",
                                right: "5px",
                                padding: "2px 5px",
                                borderRadius: "4px",
                                backgroundColor: "rgba(0,0,0,0.82)",
                                color: "#ffffff",
                                fontSize: "10.5px",
                                fontWeight: 700,
                              }}
                            >
                              {item.durationTimestamp}
                            </span>
                          )}
                        </div>

                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div
                            style={{
                              fontSize: "14.5px",
                              fontWeight: 800,
                              color: "#ffffff",
                              lineHeight: 1.35,
                              display: "-webkit-box",
                              WebkitLineClamp: 2,
                              WebkitBoxOrient: "vertical",
                              overflow: "hidden",
                              overflowWrap: "anywhere",
                            }}
                          >
                            {item.title}
                          </div>
                          <div
                            style={{
                              fontSize: "12.5px",
                              color: "#aaaaaa",
                              marginTop: "4px",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {item.creatorName}
                          </div>
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "8px",
                              marginTop: "6px",
                              fontSize: "12px",
                              flexWrap: "wrap",
                            }}
                          >
                            <span style={{ color: "#feea3b", fontWeight: 800 }}>
                              {item.watchedMinutes}分視聴
                            </span>
                            {isSubscribed && (
                              <span style={{ color: "#aaaaaa" }}>
                                応援目安：約¥{supportYen.toLocaleString()}
                              </span>
                            )}
                          </div>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* TAB 3: プラン・お支払い（Netflix アカウント風） */}
          {activeTab === "plan" && (
            <section style={{ maxWidth: "680px" }}>
              <h1 style={{ fontSize: "22px", fontWeight: 900, marginBottom: "18px" }}>
                プラン・お支払い
              </h1>

              <div
                style={{
                  borderRadius: "14px",
                  backgroundColor: "#181818",
                  border: "1px solid #272727",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    padding: "22px 22px 18px",
                    borderBottom: "1px solid #272727",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "12px",
                    flexWrap: "wrap",
                  }}
                >
                  <div>
                    <div style={{ fontSize: "12.5px", color: "#aaaaaa", fontWeight: 700 }}>
                      現在の視聴権限・プラン
                    </div>
                    <div style={{ fontSize: "20px", fontWeight: 900, marginTop: "4px" }}>
                      {isUnlimitedFree
                        ? "支払不要・無期限無料権限"
                        : "AIueo TV 見放題プラン"}
                    </div>
                    <div style={{ fontSize: "14px", color: "#d4d4d4", marginTop: "2px" }}>
                      {isUnlimitedFree
                        ? "運営付与の特別視聴枠（月額 ¥0）"
                        : "月額 ¥1,000（税込）"}
                    </div>
                  </div>
                  <span
                    style={{
                      padding: "5px 14px",
                      borderRadius: "999px",
                      fontSize: "13px",
                      fontWeight: 800,
                      backgroundColor:
                        accessSummary.tone === "paid"
                          ? "rgba(34,197,94,0.18)"
                          : accessSummary.tone === "free"
                            ? "rgba(254,234,59,0.18)"
                            : "rgba(255,255,255,0.1)",
                      color:
                        accessSummary.tone === "paid"
                          ? "#4ade80"
                          : accessSummary.tone === "free"
                            ? "#feea3b"
                            : "#aaaaaa",
                    }}
                  >
                    {accessSummary.shortLabel}
                  </span>
                </div>

                <div style={{ padding: "20px 22px", display: "flex", flexDirection: "column", gap: "14px" }}>
                  <p style={{ fontSize: "13.5px", color: "#cccccc", lineHeight: 1.65 }}>
                    {isUnlimitedFree
                      ? "運営より無期限の無料視聴権限（支払不要）が付与されているため、課金なしですべての番組をご視聴いただけます。"
                      : accessSummary.tone === "free"
                        ? `${accessSummary.label}。期間終了後は自動でロックされ、無断で課金されることはありません。見放題プラン（月額 ¥1,000）へ切り替えると、月額の60%が視聴したクリエイターへ還元されます。`
                        : "すべてのオリジナル番組が見放題になります。月額料金の60%（600円）は、あなたが見た番組のクリエイターへ視聴時間に応じて届けられます。"}
                  </p>

                  {referrerAccount && (
                    <div
                      style={{
                        padding: "10px 14px",
                        borderRadius: "8px",
                        backgroundColor: "#222222",
                        fontSize: "13px",
                        color: "#d4d4d4",
                      }}
                    >
                      <strong>{referrerAccount.name}</strong> さんの紹介で登録されています
                    </div>
                  )}

                  {isSubscribed ? (
                    showCancelConfirm ? (
                      <div
                        style={{
                          padding: "16px",
                          borderRadius: "10px",
                          backgroundColor: "rgba(239,68,68,0.12)",
                          border: "1px solid rgba(239,68,68,0.35)",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "6px",
                            fontSize: "14px",
                            fontWeight: 800,
                            color: "#fca5a5",
                            marginBottom: "6px",
                          }}
                        >
                          <AlertCircle size={16} />
                          <span>本当に解約しますか？</span>
                        </div>
                        <p style={{ fontSize: "13px", color: "#e5e5e5", marginBottom: "12px" }}>
                          いつでも同じアカウントから再開できます。
                        </p>
                        <div style={{ display: "flex", gap: "10px" }}>
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => handleSubscriptionChange("解約済")}
                            style={{
                              padding: "8px 16px",
                              borderRadius: "8px",
                              border: "none",
                              backgroundColor: "#dc2626",
                              color: "#ffffff",
                              fontSize: "13px",
                              fontWeight: 800,
                              cursor: "pointer",
                            }}
                          >
                            解約する
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowCancelConfirm(false)}
                            style={{
                              padding: "8px 16px",
                              borderRadius: "8px",
                              border: "1px solid #404040",
                              backgroundColor: "transparent",
                              color: "#f1f1f1",
                              fontSize: "13px",
                              fontWeight: 700,
                              cursor: "pointer",
                            }}
                          >
                            やめる
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div>
                        <button
                          type="button"
                          onClick={() => setShowCancelConfirm(true)}
                          style={{
                            padding: "10px 18px",
                            borderRadius: "8px",
                            border: "1px solid #3f3f3f",
                            backgroundColor: "transparent",
                            color: "#aaaaaa",
                            fontSize: "13.5px",
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          メンバーシップを解約する
                        </button>
                      </div>
                    )
                  ) : isUnlimitedFree ? (
                    <div
                      style={{
                        padding: "12px 14px",
                        borderRadius: "8px",
                        backgroundColor: "rgba(254, 234, 59, 0.1)",
                        border: "1px solid rgba(254, 234, 59, 0.3)",
                        fontSize: "13px",
                        color: "#fde68a",
                        fontWeight: 700,
                      }}
                    >
                      支払不要（無期限無料）が有効です。お支払い手続きは必要ありません。
                    </div>
                  ) : (
                    <div>
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleSubscriptionChange("継続中")}
                        style={{
                          padding: "12px 24px",
                          borderRadius: "999px",
                          border: "none",
                          backgroundColor: "#feea3b",
                          color: "#0f0f0f",
                          fontSize: "14.5px",
                          fontWeight: 900,
                          cursor: "pointer",
                        }}
                      >
                        {currentUser.subscriptionStatus === "解約済"
                          ? "見放題プランを再開する（月額 ¥1,000）"
                          : "見放題プランを始める（月額 ¥1,000）"}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* TAB 4: アカウント設定 */}
          {activeTab === "settings" && (
            <section style={{ maxWidth: "680px", display: "flex", flexDirection: "column", gap: "16px" }}>
              <h1 style={{ fontSize: "22px", fontWeight: 900 }}>アカウント設定</h1>

              {/* Profile Form */}
              <div
                className="account-card"
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "16px",
                }}
              >
                <div>
                  <div style={{ fontSize: "12.5px", color: "#aaaaaa", marginBottom: "6px" }}>
                    表示名
                  </div>
                  {isEditingName ? (
                    <form
                      onSubmit={handleSaveName}
                      style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}
                    >
                      <input
                        type="text"
                        value={nameInput}
                        onChange={(e) => setNameInput(e.target.value)}
                        maxLength={60}
                        autoFocus
                        style={{
                          flex: "1 1 180px",
                          width: "100%",
                          minWidth: 0,
                          padding: "9px 12px",
                          borderRadius: "8px",
                          border: "1px solid #feea3b",
                          backgroundColor: "#0f0f0f",
                          color: "#ffffff",
                          fontSize: "16px",
                          fontWeight: 700,
                        }}
                      />
                      <button
                        type="submit"
                        disabled={isSaving || !nameInput.trim()}
                        style={{
                          padding: "9px 18px",
                          borderRadius: "8px",
                          border: "none",
                          backgroundColor: "#feea3b",
                          color: "#0f0f0f",
                          fontSize: "13px",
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
                          padding: "9px 14px",
                          borderRadius: "8px",
                          border: "1px solid #3f3f3f",
                          backgroundColor: "transparent",
                          color: "#aaaaaa",
                          fontSize: "13px",
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        キャンセル
                      </button>
                    </form>
                  ) : (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "12px",
                      }}
                    >
                      <span style={{ fontSize: "16px", fontWeight: 800, overflowWrap: "anywhere", minWidth: 0 }}>
                        {currentUser.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => setIsEditingName(true)}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "5px",
                          padding: "6px 12px",
                          borderRadius: "8px",
                          border: "1px solid #303030",
                          backgroundColor: "#242424",
                          color: "#f1f1f1",
                          fontSize: "12.5px",
                          fontWeight: 700,
                          cursor: "pointer",
                          flexShrink: 0,
                        }}
                      >
                        <Pencil size={12} />
                        <span>変更</span>
                      </button>
                    </div>
                  )}
                </div>

                <div style={{ borderTop: "1px solid #272727", paddingTop: "14px" }}>
                  <div style={{ fontSize: "12.5px", color: "#aaaaaa" }}>メールアドレス</div>
                  <div
                    style={{
                      fontSize: "15px",
                      fontWeight: 700,
                      marginTop: "3px",
                      overflowWrap: "anywhere",
                    }}
                  >
                    {currentUser.email}
                  </div>
                </div>

                <div style={{ borderTop: "1px solid #272727", paddingTop: "14px" }}>
                  <div style={{ fontSize: "12.5px", color: "#aaaaaa" }}>登録日</div>
                  <div style={{ fontSize: "15px", fontWeight: 700, marginTop: "3px" }}>
                    {currentUser.joinedDate}
                  </div>
                </div>
              </div>

              {/* Bank Payout Setting (Only shown for Referrer/Player) */}
              {hasCreatorOrPartner && (
                <div
                  className="account-card"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "12px",
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <Building2 size={18} color="#feea3b" />
                    <div>
                      <div style={{ fontSize: "14.5px", fontWeight: 800 }}>報酬の受取口座</div>
                      <div style={{ fontSize: "12.5px", color: "#aaaaaa", marginTop: "2px" }}>
                        現在の状態：{currentUser.bankStatus}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={handleToggleBank}
                    style={{
                      padding: "8px 16px",
                      borderRadius: "999px",
                      border: "none",
                      backgroundColor:
                        currentUser.bankStatus === "登録済" ? "#272727" : "#feea3b",
                      color: currentUser.bankStatus === "登録済" ? "#f1f1f1" : "#0f0f0f",
                      fontSize: "12.5px",
                      fontWeight: 800,
                      cursor: "pointer",
                    }}
                  >
                    {currentUser.bankStatus === "登録済" ? "未登録にする" : "口座を登録済にする"}
                  </button>
                </div>
              )}

              {/* Posted Comments */}
              {activity && activity.recentComments.length > 0 && (
                <div className="account-card">
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      fontSize: "14.5px",
                      fontWeight: 800,
                      marginBottom: "12px",
                    }}
                  >
                    <MessageSquare size={16} color="#feea3b" />
                    <span>投稿したコメント（{activity.recentComments.length}件）</span>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                    {activity.recentComments.map((c) => (
                      <div
                        key={c.id}
                        style={{
                          padding: "10px 12px",
                          borderRadius: "8px",
                          backgroundColor: "#0f0f0f",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            flexWrap: "wrap",
                            gap: "6px",
                            fontSize: "12px",
                            color: "#aaaaaa",
                            marginBottom: "4px",
                          }}
                        >
                          <Link
                            href={`/?show=${encodeURIComponent(c.programId)}`}
                            style={{ color: "#feea3b", fontWeight: 700, overflowWrap: "anywhere" }}
                          >
                            {c.programTitle}
                          </Link>
                          <span style={{ whiteSpace: "nowrap" }}>{formatDateTime(c.createdAt)}</span>
                        </div>
                        <div style={{ fontSize: "13.5px", color: "#f1f1f1", overflowWrap: "anywhere" }}>
                          {c.body}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Registered Devices & Anti-Sharing Policy */}
              <div className="account-card">
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "8px",
                    marginBottom: "8px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      fontSize: "14.5px",
                      fontWeight: 800,
                    }}
                  >
                    <Smartphone size={16} color="#feea3b" />
                    <span>登録済み端末（最大 {MAX_DEVICES_PER_ACCOUNT} 台）</span>
                  </div>
                  <span style={{ fontSize: "11.5px", fontWeight: 700, color: "#9ca3af" }}>
                    同時接続：1台まで
                  </span>
                </div>
                <p style={{ fontSize: "12.5px", color: "#9ca3af", lineHeight: 1.55, marginBottom: "12px" }}>
                  別の端末で接続すると先に視聴していた端末は自動停止されます。端末の買い替え等で上限に達した場合は運営までご連絡ください。
                </p>
                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  {(currentUser.registeredDevices && currentUser.registeredDevices.length > 0
                    ? currentUser.registeredDevices
                    : [
                        {
                          deviceId: currentDeviceId || "current",
                          deviceLabel: currentDeviceLabel,
                          firstSeenAt: new Date().toISOString(),
                          lastSeenAt: new Date().toISOString(),
                        },
                      ]
                  ).map((d) => {
                    const isCurrent = d.deviceId === currentDeviceId;
                    return (
                      <div
                        key={d.deviceId}
                        style={{
                          padding: "10px 12px",
                          borderRadius: "8px",
                          backgroundColor: "#0f0f0f",
                          border: isCurrent ? "1px solid rgba(254,234,59,0.4)" : "1px solid #262626",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "8px",
                          flexWrap: "wrap",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                          <span style={{ fontSize: "13px", fontWeight: 700, color: "#f1f1f1" }}>
                            {d.deviceLabel}
                          </span>
                          {isCurrent && (
                            <span
                              style={{
                                fontSize: "10.5px",
                                fontWeight: 800,
                                padding: "2px 7px",
                                borderRadius: "999px",
                                backgroundColor: "rgba(254,234,59,0.18)",
                                color: "#feea3b",
                              }}
                            >
                              この端末
                            </span>
                          )}
                        </div>
                        <span style={{ fontSize: "11.5px", color: "#8c8c8c" }}>
                          最終利用: {d.lastSeenAt.slice(0, 10)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Switch Account / Logout */}
              <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                <Link
                  href="/login?next=/account"
                  style={{
                    padding: "9px 16px",
                    borderRadius: "8px",
                    border: "1px solid #303030",
                    backgroundColor: "#181818",
                    color: "#f1f1f1",
                    fontSize: "13px",
                    fontWeight: 700,
                  }}
                >
                  別のアカウントに切り替える
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  style={{
                    padding: "9px 16px",
                    borderRadius: "8px",
                    border: "1px solid #303030",
                    backgroundColor: "transparent",
                    color: "#aaaaaa",
                    fontSize: "13px",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  ログアウト
                </button>
              </div>
            </section>
          )}
        </main>
      </div>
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
