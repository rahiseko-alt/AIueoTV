"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import {
  Users,
  PieChart,
  CreditCard,
  Search,
  Download,
  ExternalLink,
  QrCode,
  AlertTriangle,
  RotateCcw,
  Pencil,
  Check,
  X,
  Copy,
  Smartphone,
} from "lucide-react";
import { usePlatform } from "@/context/PlatformContext";
import { RoleGuard } from "@/components/RoleGuard";
import {
  FreeAccessType,
  FREE_ACCESS_LABELS,
  MAX_DEVICES_PER_ACCOUNT,
  SubscriptionStatus,
  getFreeAccessRemainingDays,
  isFreeAccessActive,
} from "@/lib/rbac";

type AdminTab = "accounts" | "payouts" | "ledger";
type AccountFilter = "ALL" | "PAID" | "FREE" | "ALERT";

const NAV_ITEMS: {
  key: AdminTab;
  label: string;
  icon: React.ComponentType<{ size?: number }>;
}[] = [
  { key: "accounts", label: "アカウント", icon: Users },
  { key: "payouts", label: "分配", icon: PieChart },
  { key: "ledger", label: "仕訳", icon: CreditCard },
];

const UI_FONT =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", "Hiragino Kaku Gothic ProN", "Hiragino Sans", Meiryo, sans-serif';

function OperatorCrmContent() {
  const {
    accounts,
    programs,
    toggleUserRole,
    setSubscriptionStatus,
    setFreeAccess,
    setCountFreeWatchForPayout,
    resetUserDevices,
    clearSharingAlert,
    updateAccountProfile,
  } = usePlatform();

  const [activeTab, setActiveTab] = useState<AdminTab>("accounts");
  const [searchQuery, setSearchQuery] = useState("");
  const [accountFilter, setAccountFilter] = useState<AccountFilter>("ALL");
  const [notice, setNotice] = useState<string | null>(null);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [copiedUserId, setCopiedUserId] = useState<string | null>(null);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 2600);
  };

  const accountById = useMemo(
    () => new Map(accounts.map((a) => [a.id, a])),
    [accounts]
  );

  // KPI & Financial Calculations (Paid active members only)
  const activeCustomers = useMemo(
    () => accounts.filter((a) => a.subscriptionStatus === "継続中"),
    [accounts]
  );
  const referredActiveCount = activeCustomers.filter((c) => c.referredByUserId !== null).length;
  const directActiveCount = activeCustomers.filter((c) => c.referredByUserId === null).length;
  const totalRevenue = activeCustomers.length * 1000;
  const totalPlayerPool = activeCustomers.length * 600;
  const totalReferrerPool = referredActiveCount * 200;
  const totalOperatorPool = referredActiveCount * 200 + directActiveCount * 400;

  const alertCount = useMemo(
    () => accounts.filter((a) => a.sessionSummary?.suspiciousSharingFlag).length,
    [accounts]
  );

  const filteredAccounts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return accounts.filter((a) => {
      if (accountFilter === "PAID" && a.subscriptionStatus !== "継続中") return false;
      if (accountFilter === "FREE" && !isFreeAccessActive(a)) return false;
      if (accountFilter === "ALERT" && !a.sessionSummary?.suspiciousSharingFlag) return false;
      if (!q) return true;
      const refName = a.referredByUserId ? accountById.get(a.referredByUserId)?.name || "" : "";
      return (
        a.name.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        a.crmCode.toLowerCase().includes(q) ||
        refName.toLowerCase().includes(q)
      );
    });
  }, [accounts, searchQuery, accountFilter, accountById]);

  // Referrer Payout Rows
  const referrerPayoutRows = useMemo(() => {
    return accounts
      .filter((a) => a.isReferrer)
      .map((ref) => {
        const invited = accounts.filter((u) => u.referredByUserId === ref.id);
        const activeCount = invited.filter((u) => u.subscriptionStatus === "継続中").length;
        const churnedCount = invited.filter((u) => u.subscriptionStatus === "解約済").length;
        return {
          id: ref.id,
          name: ref.name,
          type: ref.isPlayer ? "プレイヤー兼任" : "紹介専用",
          activeCount,
          churnedCount,
          monthlyPayout: activeCount * 200,
          bankStatus: ref.bankStatus,
        };
      });
  }, [accounts]);

  // Player 60% Pool Payout Rows (Valid watch minutes only)
  const totalPlatformWatchMinutes =
    programs.reduce((acc, p) => acc + p.totalWatchMinutes, 0) || 1;

  const playerPayoutRows = useMemo(() => {
    return accounts
      .filter((a) => a.isPlayer)
      .map((pl) => {
        const plPrograms = programs.filter(
          (p) =>
            p.playerId === pl.id ||
            p.playerId === pl.playerProfileId ||
            p.playerName === pl.name
        );
        const watchMins = plPrograms.reduce((acc, p) => acc + p.totalWatchMinutes, 0);
        const freeWatchMins = plPrograms.reduce((acc, p) => acc + (p.freeWatchMinutes || 0), 0);
        const shareRatio = watchMins / totalPlatformWatchMinutes;
        const watchPayout = Math.round(totalPlayerPool * shareRatio);
        const refRow = referrerPayoutRows.find((r) => r.id === pl.id);
        const selfRefPayout = refRow ? refRow.monthlyPayout : 0;
        return {
          id: pl.id,
          name: pl.name,
          programCount: plPrograms.length,
          watchMinutes: watchMins,
          freeWatchMinutes: freeWatchMins,
          sharePct: (shareRatio * 100).toFixed(1),
          watchPayout,
          selfRefPayout,
          totalPayout: watchPayout + selfRefPayout,
          bankStatus: pl.bankStatus,
        };
      })
      .sort((a, b) => b.totalPayout - a.totalPayout);
  }, [accounts, programs, totalPlatformWatchMinutes, totalPlayerPool, referrerPayoutRows]);

  const handleSaveInlineName = async (userId: string) => {
    const trimmed = editingName.trim();
    if (!trimmed) {
      setEditingUserId(null);
      return;
    }
    await updateAccountProfile(userId, { name: trimmed });
    setEditingUserId(null);
    flashNotice("名前を更新しました");
  };

  const handleCopyInvite = (userId: string, refCode: string) => {
    const url = `https://aiueotv.vercel.app/?ref=${encodeURIComponent(refCode)}`;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(url).catch(() => {});
    }
    setCopiedUserId(userId);
    setTimeout(() => setCopiedUserId(null), 2000);
  };

  const handleCsvExport = () => {
    const header = [
      "ID",
      "名前",
      "メール",
      "契約",
      "無料枠",
      "無料算入",
      "プレイヤー",
      "紹介者",
      "運営",
      "口座",
      "紹介元",
      "視聴分",
    ];
    const rows = accounts.map((a) => {
      const refName = a.referredByUserId ? accountById.get(a.referredByUserId)?.name || "" : "";
      return [
        a.crmCode,
        a.name,
        a.email,
        a.subscriptionStatus,
        FREE_ACCESS_LABELS[a.freeAccessType],
        a.countFreeWatchForPayout ? "ON" : "OFF",
        a.isPlayer ? "ON" : "OFF",
        a.isReferrer ? "ON" : "OFF",
        a.isAdmin ? "ON" : "OFF",
        a.bankStatus,
        refName,
        String(a.monthlyWatchMinutes),
      ];
    });
    const csvContent =
      "\uFEFF" + [header, ...rows].map((r) => r.map((v) => `"${v}"`).join(",")).join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "aiueotv_admin_accounts.csv";
    a.click();
    URL.revokeObjectURL(url);
    flashNotice("CSVを出力しました");
  };

  const thStyle: React.CSSProperties = {
    textAlign: "left",
    padding: "10px 10px",
    fontSize: "11.5px",
    fontWeight: 700,
    color: "#64748b",
    borderBottom: "1px solid #e2e8f0",
    backgroundColor: "#f8fafc",
    whiteSpace: "nowrap",
  };

  const tdStyle: React.CSSProperties = {
    padding: "10px 10px",
    fontSize: "12.5px",
    color: "#1e293b",
    borderBottom: "1px solid #f1f5f9",
    verticalAlign: "middle",
  };

  return (
    <div className="crm-layout" style={{ fontFamily: UI_FONT }}>
      {/* Mobile Top Bar */}
      <div className="crm-mobile-bar">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "10px 12px",
            borderBottom: "1px solid #1e293b",
            gap: "8px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
            <span
              style={{
                backgroundColor: "#2563eb",
                color: "#ffffff",
                padding: "2px 6px",
                borderRadius: "4px",
                fontSize: "11px",
                fontWeight: 800,
                flexShrink: 0,
              }}
            >
              管理
            </span>
            <span style={{ fontSize: "14px", fontWeight: 800, color: "#ffffff", whiteSpace: "nowrap" }}>
              AIueo TV
            </span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
            <Link
              href="/partner"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                fontSize: "12px",
                fontWeight: 700,
                letterSpacing: "0.02em",
                color: "#111827",
                backgroundColor: "#feea3b",
                padding: "5px 9px",
                borderRadius: "6px",
                whiteSpace: "nowrap",
              }}
            >
              <QrCode size={13} />
              <span>QR</span>
            </Link>
            <Link
              href="/"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                fontSize: "12px",
                fontWeight: 600,
                color: "#cbd5e1",
                padding: "5px 8px",
                borderRadius: "6px",
                border: "1px solid #334155",
                whiteSpace: "nowrap",
              }}
            >
              <span>サイト</span>
              <ExternalLink size={11} />
            </Link>
          </div>
        </div>

        <nav style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "4px", padding: "8px 10px" }}>
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                style={{
                  padding: "8px 4px",
                  borderRadius: "6px",
                  border: "none",
                  backgroundColor: active ? "#2563eb" : "transparent",
                  color: active ? "#ffffff" : "#94a3b8",
                  fontSize: "12.5px",
                  fontWeight: 700,
                  cursor: "pointer",
                  textAlign: "center",
                }}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Desktop Left Sidebar */}
      <aside className="crm-sidebar">
        <div
          style={{
            padding: "16px",
            borderBottom: "1px solid #1e293b",
            display: "flex",
            alignItems: "center",
            gap: "8px",
          }}
        >
          <span
            style={{
              backgroundColor: "#2563eb",
              color: "#ffffff",
              padding: "2px 6px",
              borderRadius: "4px",
              fontSize: "11px",
              fontWeight: 800,
            }}
          >
            管理
          </span>
          <span style={{ fontSize: "14px", fontWeight: 800, color: "#ffffff" }}>AIueo TV</span>
        </div>

        <nav style={{ padding: "12px 10px", flex: 1, display: "flex", flexDirection: "column", gap: "4px" }}>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  padding: "9px 12px",
                  borderRadius: "6px",
                  border: "none",
                  backgroundColor: active ? "#2563eb" : "transparent",
                  color: active ? "#ffffff" : "#94a3b8",
                  fontSize: "13px",
                  fontWeight: active ? 700 : 500,
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                <Icon size={16} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div style={{ padding: "12px", borderTop: "1px solid #1e293b", display: "flex", flexDirection: "column", gap: "6px" }}>
          <Link
            href="/partner"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "6px",
              padding: "8px 10px",
              borderRadius: "6px",
              backgroundColor: "#feea3b",
              color: "#111827",
              fontSize: "12.5px",
              fontWeight: 700,
              letterSpacing: "0.02em",
            }}
          >
            <QrCode size={14} />
            <span>通常 / 無料QR発行</span>
          </Link>
          <Link
            href="/"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "7px 10px",
              borderRadius: "6px",
              backgroundColor: "#1e293b",
              color: "#e2e8f0",
              fontSize: "12px",
              fontWeight: 600,
            }}
          >
            <span>配信サイト</span>
            <ExternalLink size={12} />
          </Link>
        </div>
      </aside>

      {/* Main Content */}
      <div className="crm-main-area">
        <header className="crm-topbar">
          <div style={{ fontSize: "15px", fontWeight: 800, color: "#0f172a" }}>
            {NAV_ITEMS.find((n) => n.key === activeTab)?.label}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <Link
              href="/partner"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
                padding: "6px 12px",
                borderRadius: "6px",
                border: "1px solid #eab308",
                backgroundColor: "#fffbeb",
                color: "#92400e",
                fontSize: "13px",
                fontWeight: 700,
                letterSpacing: "0.02em",
                whiteSpace: "nowrap",
              }}
            >
              <QrCode size={14} />
              <span>通常/無料QR</span>
            </Link>
            <button
              type="button"
              onClick={handleCsvExport}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
                padding: "6px 11px",
                borderRadius: "6px",
                border: "1px solid #cbd5e1",
                backgroundColor: "#ffffff",
                color: "#0f172a",
                fontSize: "12.5px",
                fontWeight: 700,
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              <Download size={13} />
              <span>CSV</span>
            </button>
          </div>
        </header>

        <main className="crm-content">
          {notice && (
            <div
              style={{
                marginBottom: "12px",
                padding: "9px 12px",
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

          {/* Compact 4-KPI Strip */}
          <div className="crm-kpi-grid">
            <div style={{ backgroundColor: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "8px", padding: "12px 14px" }}>
              <div style={{ fontSize: "11.5px", fontWeight: 700, color: "#64748b" }}>有料会員</div>
              <div style={{ fontSize: "20px", fontWeight: 800, color: "#0f172a", marginTop: "2px" }}>
                {activeCustomers.length}名
              </div>
            </div>
            <div style={{ backgroundColor: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "8px", padding: "12px 14px" }}>
              <div style={{ fontSize: "11.5px", fontWeight: 700, color: "#64748b" }}>月間売上</div>
              <div style={{ fontSize: "20px", fontWeight: 800, color: "#0f172a", marginTop: "2px" }}>
                ¥{totalRevenue.toLocaleString()}
              </div>
            </div>
            <div style={{ backgroundColor: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "8px", padding: "12px 14px" }}>
              <div style={{ fontSize: "11.5px", fontWeight: 700, color: "#64748b" }}>プレイヤー (60%)</div>
              <div style={{ fontSize: "20px", fontWeight: 800, color: "#1d4ed8", marginTop: "2px" }}>
                ¥{totalPlayerPool.toLocaleString()}
              </div>
            </div>
            <div style={{ backgroundColor: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "8px", padding: "12px 14px" }}>
              <div style={{ fontSize: "11.5px", fontWeight: 700, color: "#64748b" }}>運営収益</div>
              <div style={{ fontSize: "20px", fontWeight: 800, color: "#0f766e", marginTop: "2px" }}>
                ¥{totalOperatorPool.toLocaleString()}
              </div>
            </div>
          </div>

          {/* TAB 1: アカウント（顧客・権限・無料枠・端末・口座を1画面で直接操作、詳細画面なし） */}
          {activeTab === "accounts" && (
            <section
              style={{
                backgroundColor: "#ffffff",
                border: "1px solid #e2e8f0",
                borderRadius: "8px",
                overflow: "hidden",
              }}
            >
              {/* Search & Filter Bar */}
              <div
                style={{
                  padding: "12px 14px",
                  borderBottom: "1px solid #e2e8f0",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "10px",
                  flexWrap: "wrap",
                }}
              >
                <div style={{ position: "relative", flex: "1 1 200px", maxWidth: "300px" }}>
                  <Search
                    size={14}
                    style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }}
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="名前・メール・紹介元で検索"
                    style={{
                      width: "100%",
                      padding: "7px 10px 7px 30px",
                      borderRadius: "6px",
                      border: "1px solid #cbd5e1",
                      fontSize: "13px",
                      color: "#0f172a",
                    }}
                  />
                </div>

                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                  {(
                    [
                      { key: "ALL", label: `全員 (${accounts.length})` },
                      { key: "PAID", label: `有料 (${activeCustomers.length})` },
                      { key: "FREE", label: "無料枠" },
                      { key: "ALERT", label: `警告 (${alertCount})` },
                    ] as const
                  ).map((f) => {
                    const on = accountFilter === f.key;
                    return (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() => setAccountFilter(f.key)}
                        style={{
                          padding: "5px 10px",
                          borderRadius: "999px",
                          border: "1px solid",
                          borderColor: on ? "#0f172a" : "#cbd5e1",
                          backgroundColor: on ? "#0f172a" : "#ffffff",
                          color: on ? "#ffffff" : f.key === "ALERT" && alertCount > 0 ? "#b91c1c" : "#475569",
                          fontSize: "12px",
                          fontWeight: 700,
                          cursor: "pointer",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {f.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Desktop Direct-Action Table (NO 詳細 column!) */}
              <div className="crm-table-wrap crm-desktop-table">
                <table style={{ width: "100%", borderCollapse: "collapse", minWidth: "980px" }}>
                  <thead>
                    <tr>
                      <th style={thStyle}>アカウント</th>
                      <th style={thStyle}>契約</th>
                      <th style={thStyle}>権限 (P / 紹介 / 運営)</th>
                      <th style={thStyle}>無料枠・報酬算入</th>
                      <th style={thStyle}>口座</th>
                      <th style={thStyle}>端末 / 監視</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredAccounts.map((acc) => {
                      const remDays = getFreeAccessRemainingDays(acc);
                      const refName = acc.referredByUserId
                        ? accountById.get(acc.referredByUserId)?.name || ""
                        : "";
                      const refCode = acc.referralCode || `ref-${acc.crmCode.toLowerCase()}`;
                      const devCount = (acc.registeredDevices || []).length;
                      const isEditing = editingUserId === acc.id;

                      return (
                        <tr key={acc.id}>
                          {/* Name (inline edit) + Email + Referrer */}
                          <td style={tdStyle}>
                            {isEditing ? (
                              <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                                <input
                                  type="text"
                                  value={editingName}
                                  onChange={(e) => setEditingName(e.target.value)}
                                  style={{
                                    padding: "4px 6px",
                                    borderRadius: "4px",
                                    border: "1px solid #2563eb",
                                    fontSize: "12.5px",
                                    width: "140px",
                                  }}
                                />
                                <button
                                  type="button"
                                  aria-label="保存"
                                  onClick={() => handleSaveInlineName(acc.id)}
                                  style={{ padding: "4px", border: "none", background: "#2563eb", color: "#fff", borderRadius: "4px", cursor: "pointer" }}
                                >
                                  <Check size={12} />
                                </button>
                                <button
                                  type="button"
                                  aria-label="キャンセル"
                                  onClick={() => setEditingUserId(null)}
                                  style={{ padding: "4px", border: "1px solid #cbd5e1", background: "#fff", color: "#64748b", borderRadius: "4px", cursor: "pointer" }}
                                >
                                  <X size={12} />
                                </button>
                              </div>
                            ) : (
                              <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                                <span style={{ fontWeight: 700, color: "#0f172a" }}>{acc.name}</span>
                                <button
                                  type="button"
                                  aria-label={`${acc.name}を編集`}
                                  onClick={() => {
                                    setEditingUserId(acc.id);
                                    setEditingName(acc.name);
                                  }}
                                  style={{ border: "none", background: "transparent", color: "#94a3b8", cursor: "pointer", padding: "2px", display: "inline-flex" }}
                                >
                                  <Pencil size={12} />
                                </button>
                                {acc.isReferrer && (
                                  <button
                                    type="button"
                                    onClick={() => handleCopyInvite(acc.id, refCode)}
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: "3px",
                                      padding: "2px 6px",
                                      borderRadius: "4px",
                                      border: "1px solid #e2e8f0",
                                      backgroundColor: "#f8fafc",
                                      color: "#475569",
                                      fontSize: "10.5px",
                                      fontWeight: 700,
                                      cursor: "pointer",
                                    }}
                                  >
                                    {copiedUserId === acc.id ? <Check size={10} /> : <Copy size={10} />}
                                    <span>{copiedUserId === acc.id ? "済" : "URL"}</span>
                                  </button>
                                )}
                              </div>
                            )}
                            <div style={{ fontSize: "11px", color: "#64748b", marginTop: "2px" }}>
                              {acc.email}
                              {refName && ` ・ 紹介: ${refName}`}
                              {acc.monthlyWatchMinutes > 0 && ` ・ ${acc.monthlyWatchMinutes}分`}
                            </div>
                          </td>

                          {/* Subscription Status */}
                          <td style={tdStyle}>
                            <select
                              aria-label={`${acc.name}の契約状態`}
                              value={acc.subscriptionStatus}
                              onChange={(e) =>
                                setSubscriptionStatus(acc.id, e.target.value as SubscriptionStatus)
                              }
                              style={{
                                padding: "4px 7px",
                                borderRadius: "6px",
                                border: "1px solid",
                                borderColor: acc.subscriptionStatus === "継続中" ? "#16a34a" : "#cbd5e1",
                                backgroundColor: acc.subscriptionStatus === "継続中" ? "#dcfce7" : "#ffffff",
                                color: acc.subscriptionStatus === "継続中" ? "#166534" : "#475569",
                                fontSize: "12px",
                                fontWeight: 700,
                                cursor: "pointer",
                              }}
                            >
                              <option value="継続中">継続中</option>
                              <option value="解約済">解約済</option>
                              <option value="未契約">未契約</option>
                            </select>
                          </td>

                          {/* 3 Role Toggles */}
                          <td style={tdStyle}>
                            <div style={{ display: "flex", gap: "4px" }}>
                              <button
                                type="button"
                                onClick={() => toggleUserRole(acc.id, "isPlayer")}
                                style={{
                                  padding: "4px 8px",
                                  borderRadius: "5px",
                                  border: "1px solid",
                                  borderColor: acc.isPlayer ? "#2563eb" : "#cbd5e1",
                                  backgroundColor: acc.isPlayer ? "#eff6ff" : "#ffffff",
                                  color: acc.isPlayer ? "#1d4ed8" : "#94a3b8",
                                  fontSize: "11.5px",
                                  fontWeight: 700,
                                  cursor: "pointer",
                                }}
                              >
                                P
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleUserRole(acc.id, "isReferrer")}
                                style={{
                                  padding: "4px 8px",
                                  borderRadius: "5px",
                                  border: "1px solid",
                                  borderColor: acc.isReferrer ? "#0f766e" : "#cbd5e1",
                                  backgroundColor: acc.isReferrer ? "#f0fdfa" : "#ffffff",
                                  color: acc.isReferrer ? "#0f766e" : "#94a3b8",
                                  fontSize: "11.5px",
                                  fontWeight: 700,
                                  cursor: "pointer",
                                }}
                              >
                                紹介
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleUserRole(acc.id, "isAdmin")}
                                style={{
                                  padding: "4px 8px",
                                  borderRadius: "5px",
                                  border: "1px solid",
                                  borderColor: acc.isAdmin ? "#0f172a" : "#cbd5e1",
                                  backgroundColor: acc.isAdmin ? "#0f172a" : "#ffffff",
                                  color: acc.isAdmin ? "#ffffff" : "#94a3b8",
                                  fontSize: "11.5px",
                                  fontWeight: 700,
                                  cursor: "pointer",
                                }}
                              >
                                運営
                              </button>
                            </div>
                          </td>

                          {/* Free Access Period + Free Count Toggle */}
                          <td style={tdStyle}>
                            <div style={{ display: "flex", alignItems: "center", gap: "5px", flexWrap: "wrap" }}>
                              <select
                                aria-label={`${acc.name}の無料視聴期間`}
                                value={acc.freeAccessType}
                                onChange={(e) =>
                                  setFreeAccess(acc.id, e.target.value as FreeAccessType)
                                }
                                style={{
                                  padding: "4px 7px",
                                  borderRadius: "6px",
                                  border: "1px solid",
                                  borderColor:
                                    acc.freeAccessType === "unlimited"
                                      ? "#d97706"
                                      : acc.freeAccessType === "two_weeks"
                                        ? "#2563eb"
                                        : "#cbd5e1",
                                  backgroundColor:
                                    acc.freeAccessType === "unlimited"
                                      ? "#fef3c7"
                                      : acc.freeAccessType === "two_weeks"
                                        ? "#eff6ff"
                                        : "#ffffff",
                                  color:
                                    acc.freeAccessType === "unlimited"
                                      ? "#92400e"
                                      : acc.freeAccessType === "two_weeks"
                                        ? "#1d4ed8"
                                        : "#475569",
                                  fontSize: "12px",
                                  fontWeight: 700,
                                  cursor: "pointer",
                                }}
                              >
                                <option value="none">無し</option>
                                <option value="two_weeks">
                                  2週間{acc.freeAccessType === "two_weeks" ? (remDays > 0 ? `(残${remDays}日)` : "(切)") : ""}
                                </option>
                                <option value="unlimited">無期限</option>
                              </select>
                              <button
                                type="button"
                                onClick={() =>
                                  setCountFreeWatchForPayout(acc.id, !acc.countFreeWatchForPayout)
                                }
                                style={{
                                  padding: "4px 7px",
                                  borderRadius: "5px",
                                  border: "1px solid",
                                  borderColor: acc.countFreeWatchForPayout ? "#16a34a" : "#cbd5e1",
                                  backgroundColor: acc.countFreeWatchForPayout ? "#dcfce7" : "#ffffff",
                                  color: acc.countFreeWatchForPayout ? "#166534" : "#94a3b8",
                                  fontSize: "11px",
                                  fontWeight: 700,
                                  cursor: "pointer",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                算入:{acc.countFreeWatchForPayout ? "ON" : "OFF"}
                              </button>
                            </div>
                          </td>

                          {/* Bank Status Toggle */}
                          <td style={tdStyle}>
                            <button
                              type="button"
                              onClick={() => {
                                const next = acc.bankStatus === "登録済" ? "未登録" : "登録済";
                                void updateAccountProfile(acc.id, { bankStatus: next });
                              }}
                              style={{
                                padding: "4px 8px",
                                borderRadius: "5px",
                                border: "1px solid",
                                borderColor: acc.bankStatus === "登録済" ? "#0f766e" : "#cbd5e1",
                                backgroundColor: acc.bankStatus === "登録済" ? "#f0fdfa" : "#ffffff",
                                color: acc.bankStatus === "登録済" ? "#0f766e" : "#94a3b8",
                                fontSize: "11.5px",
                                fontWeight: 700,
                                cursor: "pointer",
                                whiteSpace: "nowrap",
                              }}
                            >
                              {acc.bankStatus}
                            </button>
                          </td>

                          {/* Devices & Anti-Sharing Inline Controls */}
                          <td style={tdStyle}>
                            <div style={{ display: "flex", alignItems: "center", gap: "5px", flexWrap: "wrap" }}>
                              <span style={{ display: "inline-flex", alignItems: "center", gap: "3px", fontSize: "11.5px", color: "#475569", fontWeight: 600 }}>
                                <Smartphone size={12} />
                                {devCount}/{MAX_DEVICES_PER_ACCOUNT}
                              </span>
                              {devCount > 0 && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await resetUserDevices(acc.id);
                                    flashNotice(`${acc.name} の登録端末をリセットしました`);
                                  }}
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "3px",
                                    padding: "3px 6px",
                                    borderRadius: "4px",
                                    border: "1px solid #cbd5e1",
                                    backgroundColor: "#ffffff",
                                    color: "#475569",
                                    fontSize: "11px",
                                    fontWeight: 700,
                                    cursor: "pointer",
                                  }}
                                >
                                  <RotateCcw size={10} />
                                  <span>リセット</span>
                                </button>
                              )}
                              {acc.sessionSummary?.suspiciousSharingFlag && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await clearSharingAlert(acc.id);
                                    flashNotice(`${acc.name} の使い回し警告を解除しました`);
                                  }}
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "3px",
                                    padding: "3px 7px",
                                    borderRadius: "999px",
                                    border: "1px solid #fca5a5",
                                    backgroundColor: "#fef2f2",
                                    color: "#b91c1c",
                                    fontSize: "10.5px",
                                    fontWeight: 800,
                                    cursor: "pointer",
                                  }}
                                >
                                  <AlertTriangle size={11} />
                                  <span>使い回し疑い・解除</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Direct-Action Card List (NO 詳細 button!) */}
              <div className="crm-mobile-list">
                {filteredAccounts.map((acc, idx) => {
                  const remDays = getFreeAccessRemainingDays(acc);
                  const refName = acc.referredByUserId
                    ? accountById.get(acc.referredByUserId)?.name || ""
                    : "";
                  const devCount = (acc.registeredDevices || []).length;
                  const isEditing = editingUserId === acc.id;

                  return (
                    <div
                      key={acc.id}
                      style={{
                        padding: "13px 14px",
                        borderTop: idx === 0 ? "none" : "1px solid #f1f5f9",
                        backgroundColor: "#ffffff",
                        display: "flex",
                        flexDirection: "column",
                        gap: "8px",
                      }}
                    >
                      {/* Row 1: Name + Subscription Select */}
                      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "8px" }}>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          {isEditing ? (
                            <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                              <input
                                type="text"
                                value={editingName}
                                onChange={(e) => setEditingName(e.target.value)}
                                style={{
                                  padding: "4px 6px",
                                  borderRadius: "4px",
                                  border: "1px solid #2563eb",
                                  fontSize: "14px",
                                  width: "100%",
                                }}
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveInlineName(acc.id)}
                                style={{ padding: "5px", border: "none", background: "#2563eb", color: "#fff", borderRadius: "4px" }}
                              >
                                <Check size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingUserId(null)}
                                style={{ padding: "5px", border: "1px solid #cbd5e1", background: "#fff", color: "#64748b", borderRadius: "4px" }}
                              >
                                <X size={13} />
                              </button>
                            </div>
                          ) : (
                            <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                              <span style={{ fontSize: "14px", fontWeight: 800, color: "#0f172a", overflowWrap: "anywhere" }}>
                                {acc.name}
                              </span>
                              <button
                                type="button"
                                aria-label={`${acc.name}を編集`}
                                onClick={() => {
                                  setEditingUserId(acc.id);
                                  setEditingName(acc.name);
                                }}
                                style={{ border: "none", background: "transparent", color: "#94a3b8", padding: "2px", display: "inline-flex" }}
                              >
                                <Pencil size={12} />
                              </button>
                            </div>
                          )}
                          <div style={{ fontSize: "11.5px", color: "#64748b", overflowWrap: "anywhere" }}>
                            {acc.email}
                            {refName && ` ・ 紹介: ${refName}`}
                          </div>
                        </div>

                        <select
                          aria-label={`${acc.name}の契約状態`}
                          value={acc.subscriptionStatus}
                          onChange={(e) =>
                            setSubscriptionStatus(acc.id, e.target.value as SubscriptionStatus)
                          }
                          style={{
                            padding: "5px 7px",
                            borderRadius: "6px",
                            border: "1px solid",
                            borderColor: acc.subscriptionStatus === "継続中" ? "#16a34a" : "#cbd5e1",
                            backgroundColor: acc.subscriptionStatus === "継続中" ? "#dcfce7" : "#ffffff",
                            color: acc.subscriptionStatus === "継続中" ? "#166534" : "#475569",
                            fontSize: "11.5px",
                            fontWeight: 700,
                            flexShrink: 0,
                          }}
                        >
                          <option value="継続中">継続中</option>
                          <option value="解約済">解約済</option>
                          <option value="未契約">未契約</option>
                        </select>
                      </div>

                      {/* Row 2: 3 Role Toggles */}
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: "6px" }}>
                        <button
                          type="button"
                          onClick={() => toggleUserRole(acc.id, "isPlayer")}
                          style={{
                            padding: "6px 4px",
                            borderRadius: "6px",
                            border: "1px solid",
                            borderColor: acc.isPlayer ? "#2563eb" : "#cbd5e1",
                            backgroundColor: acc.isPlayer ? "#eff6ff" : "#ffffff",
                            color: acc.isPlayer ? "#1d4ed8" : "#94a3b8",
                            fontSize: "11.5px",
                            fontWeight: 700,
                          }}
                        >
                          P: {acc.isPlayer ? "ON" : "OFF"}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleUserRole(acc.id, "isReferrer")}
                          style={{
                            padding: "6px 4px",
                            borderRadius: "6px",
                            border: "1px solid",
                            borderColor: acc.isReferrer ? "#0f766e" : "#cbd5e1",
                            backgroundColor: acc.isReferrer ? "#f0fdfa" : "#ffffff",
                            color: acc.isReferrer ? "#0f766e" : "#94a3b8",
                            fontSize: "11.5px",
                            fontWeight: 700,
                          }}
                        >
                          紹介: {acc.isReferrer ? "ON" : "OFF"}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleUserRole(acc.id, "isAdmin")}
                          style={{
                            padding: "6px 4px",
                            borderRadius: "6px",
                            border: "1px solid",
                            borderColor: acc.isAdmin ? "#0f172a" : "#cbd5e1",
                            backgroundColor: acc.isAdmin ? "#0f172a" : "#ffffff",
                            color: acc.isAdmin ? "#ffffff" : "#94a3b8",
                            fontSize: "11.5px",
                            fontWeight: 700,
                          }}
                        >
                          運営: {acc.isAdmin ? "ON" : "OFF"}
                        </button>
                      </div>

                      {/* Row 3: Free Access + Free Payout Count */}
                      <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: "6px" }}>
                        <select
                          aria-label={`${acc.name}の無料視聴期間`}
                          value={acc.freeAccessType}
                          onChange={(e) =>
                            setFreeAccess(acc.id, e.target.value as FreeAccessType)
                          }
                          style={{
                            padding: "6px 8px",
                            borderRadius: "6px",
                            border: "1px solid",
                            borderColor:
                              acc.freeAccessType === "unlimited"
                                ? "#d97706"
                                : acc.freeAccessType === "two_weeks"
                                  ? "#2563eb"
                                  : "#cbd5e1",
                            backgroundColor:
                              acc.freeAccessType === "unlimited"
                                ? "#fef3c7"
                                : acc.freeAccessType === "two_weeks"
                                  ? "#eff6ff"
                                  : "#ffffff",
                            color:
                              acc.freeAccessType === "unlimited"
                                ? "#92400e"
                                : acc.freeAccessType === "two_weeks"
                                  ? "#1d4ed8"
                                  : "#475569",
                            fontSize: "11.5px",
                            fontWeight: 700,
                          }}
                        >
                          <option value="none">無料枠: 無し</option>
                          <option value="two_weeks">
                            無料枠: 2週間{acc.freeAccessType === "two_weeks" ? (remDays > 0 ? ` (残${remDays}日)` : " (期限切)") : ""}
                          </option>
                          <option value="unlimited">無料枠: 無期限</option>
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            setCountFreeWatchForPayout(acc.id, !acc.countFreeWatchForPayout)
                          }
                          style={{
                            padding: "6px 8px",
                            borderRadius: "6px",
                            border: "1px solid",
                            borderColor: acc.countFreeWatchForPayout ? "#16a34a" : "#cbd5e1",
                            backgroundColor: acc.countFreeWatchForPayout ? "#dcfce7" : "#ffffff",
                            color: acc.countFreeWatchForPayout ? "#166534" : "#64748b",
                            fontSize: "11px",
                            fontWeight: 700,
                            whiteSpace: "nowrap",
                          }}
                        >
                          無料算入: {acc.countFreeWatchForPayout ? "ON" : "OFF"}
                        </button>
                      </div>

                      {/* Row 4: Bank + Devices + Alert inline */}
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", flexWrap: "wrap", fontSize: "11.5px", color: "#64748b" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                          <button
                            type="button"
                            onClick={() => {
                              const next = acc.bankStatus === "登録済" ? "未登録" : "登録済";
                              void updateAccountProfile(acc.id, { bankStatus: next });
                            }}
                            style={{
                              padding: "3px 7px",
                              borderRadius: "5px",
                              border: "1px solid #cbd5e1",
                              backgroundColor: "#f8fafc",
                              color: acc.bankStatus === "登録済" ? "#0f766e" : "#64748b",
                              fontSize: "11px",
                              fontWeight: 700,
                            }}
                          >
                            口座: {acc.bankStatus}
                          </button>
                          <span>端末 {devCount}/{MAX_DEVICES_PER_ACCOUNT}</span>
                          {devCount > 0 && (
                            <button
                              type="button"
                              onClick={async () => {
                                await resetUserDevices(acc.id);
                                flashNotice(`${acc.name} の登録端末をリセットしました`);
                              }}
                              style={{
                                padding: "3px 7px",
                                borderRadius: "5px",
                                border: "1px solid #cbd5e1",
                                backgroundColor: "#ffffff",
                                color: "#475569",
                                fontSize: "11px",
                                fontWeight: 700,
                              }}
                            >
                              リセット
                            </button>
                          )}
                        </div>
                        {acc.sessionSummary?.suspiciousSharingFlag && (
                          <button
                            type="button"
                            onClick={async () => {
                              await clearSharingAlert(acc.id);
                              flashNotice(`${acc.name} の使い回し警告を解除しました`);
                            }}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "3px",
                              padding: "3px 7px",
                              borderRadius: "999px",
                              border: "1px solid #fca5a5",
                              backgroundColor: "#fef2f2",
                              color: "#b91c1c",
                              fontSize: "10.5px",
                              fontWeight: 800,
                            }}
                          >
                            <AlertTriangle size={10} />
                            <span>使い回し疑い・解除</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* TAB 2: 分配（プレイヤー60% + 紹介者20%） */}
          {activeTab === "payouts" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <section style={{ backgroundColor: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "8px", overflow: "hidden" }}>
                <div style={{ padding: "12px 14px", borderBottom: "1px solid #e2e8f0", fontSize: "13px", fontWeight: 800, color: "#0f172a" }}>
                  プレイヤー分配（60%枠：¥{totalPlayerPool.toLocaleString()} ※有効視聴のみ按分）
                </div>
                <div className="crm-table-wrap crm-desktop-table">
                  <table style={{ width: "100%", borderCollapse: "collapse", minWidth: "660px" }}>
                    <thead>
                      <tr>
                        <th style={thStyle}>プレイヤー</th>
                        <th style={thStyle}>番組</th>
                        <th style={thStyle}>有効視聴</th>
                        <th style={thStyle}>無料視聴(非計上)</th>
                        <th style={thStyle}>シェア</th>
                        <th style={thStyle}>60%分配</th>
                        <th style={thStyle}>紹介20%</th>
                        <th style={thStyle}>支払計</th>
                      </tr>
                    </thead>
                    <tbody>
                      {playerPayoutRows.map((pl) => (
                        <tr key={pl.id}>
                          <td style={{ ...tdStyle, fontWeight: 700, color: "#0f172a" }}>{pl.name}</td>
                          <td style={tdStyle}>{pl.programCount}本</td>
                          <td style={{ ...tdStyle, fontWeight: 700 }}>{pl.watchMinutes.toLocaleString()}分</td>
                          <td style={{ ...tdStyle, color: "#64748b" }}>{pl.freeWatchMinutes.toLocaleString()}分</td>
                          <td style={{ ...tdStyle, fontWeight: 700, color: "#1d4ed8" }}>{pl.sharePct}%</td>
                          <td style={tdStyle}>¥{pl.watchPayout.toLocaleString()}</td>
                          <td style={tdStyle}>¥{pl.selfRefPayout.toLocaleString()}</td>
                          <td style={{ ...tdStyle, fontWeight: 800 }}>¥{pl.totalPayout.toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="crm-mobile-list">
                  {playerPayoutRows.map((pl, idx) => (
                    <div
                      key={pl.id}
                      style={{
                        padding: "12px 14px",
                        borderTop: idx === 0 ? "none" : "1px solid #f1f5f9",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                        <span style={{ fontSize: "14px", fontWeight: 800, color: "#0f172a" }}>{pl.name}</span>
                        <span style={{ fontSize: "14px", fontWeight: 800, color: "#0f172a" }}>¥{pl.totalPayout.toLocaleString()}</span>
                      </div>
                      <div style={{ fontSize: "12px", color: "#64748b", marginTop: "4px" }}>
                        有効 {pl.watchMinutes.toLocaleString()}分 ({pl.sharePct}%) ・ 無料 {pl.freeWatchMinutes.toLocaleString()}分
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section style={{ backgroundColor: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "8px", overflow: "hidden" }}>
                <div style={{ padding: "12px 14px", borderBottom: "1px solid #e2e8f0", fontSize: "13px", fontWeight: 800, color: "#0f172a" }}>
                  紹介者報酬（20%枠：¥{totalReferrerPool.toLocaleString()}）
                </div>
                <div className="crm-table-wrap crm-desktop-table">
                  <table style={{ width: "100%", borderCollapse: "collapse", minWidth: "520px" }}>
                    <thead>
                      <tr>
                        <th style={thStyle}>紹介者</th>
                        <th style={thStyle}>区分</th>
                        <th style={thStyle}>継続中</th>
                        <th style={thStyle}>解約済</th>
                        <th style={thStyle}>月額報酬</th>
                        <th style={thStyle}>口座</th>
                      </tr>
                    </thead>
                    <tbody>
                      {referrerPayoutRows.map((r) => (
                        <tr key={r.id}>
                          <td style={{ ...tdStyle, fontWeight: 700, color: "#0f172a" }}>{r.name}</td>
                          <td style={tdStyle}>{r.type}</td>
                          <td style={{ ...tdStyle, fontWeight: 700, color: "#15803d" }}>{r.activeCount}名</td>
                          <td style={{ ...tdStyle, color: "#64748b" }}>{r.churnedCount}名</td>
                          <td style={{ ...tdStyle, fontWeight: 800 }}>¥{r.monthlyPayout.toLocaleString()}</td>
                          <td style={tdStyle}>{r.bankStatus}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="crm-mobile-list">
                  {referrerPayoutRows.map((r, idx) => (
                    <div
                      key={r.id}
                      style={{
                        padding: "12px 14px",
                        borderTop: idx === 0 ? "none" : "1px solid #f1f5f9",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "8px",
                      }}
                    >
                      <div>
                        <div style={{ fontSize: "14px", fontWeight: 800, color: "#0f172a" }}>{r.name}</div>
                        <div style={{ fontSize: "12px", color: "#64748b" }}>
                          継続 {r.activeCount}名 / 解約 {r.churnedCount}名 ・ 口座: {r.bankStatus}
                        </div>
                      </div>
                      <div style={{ fontSize: "14px", fontWeight: 800, color: "#0f172a" }}>
                        ¥{r.monthlyPayout.toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* TAB 3: 仕訳 */}
          {activeTab === "ledger" && (
            <section style={{ backgroundColor: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "8px", padding: "18px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", marginBottom: "14px", flexWrap: "wrap" }}>
                <div style={{ fontSize: "14px", fontWeight: 800, color: "#0f172a" }}>
                  月次売上・分配仕訳（有料会員 {activeCustomers.length}名）
                </div>
                <button
                  type="button"
                  onClick={handleCsvExport}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "5px",
                    padding: "6px 12px",
                    borderRadius: "6px",
                    border: "1px solid #cbd5e1",
                    backgroundColor: "#ffffff",
                    color: "#0f172a",
                    fontSize: "12.5px",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  <Download size={13} />
                  <span>CSV出力</span>
                </button>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "10px", fontSize: "13.5px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", paddingBottom: "8px", borderBottom: "1px solid #f1f5f9" }}>
                  <span style={{ color: "#475569" }}>月間売上（{activeCustomers.length}名 × ¥1,000）</span>
                  <strong style={{ color: "#0f172a" }}>¥{totalRevenue.toLocaleString()}</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", paddingBottom: "8px", borderBottom: "1px solid #f1f5f9" }}>
                  <span style={{ color: "#475569" }}>プレイヤー原資（60%）</span>
                  <strong style={{ color: "#1d4ed8" }}>¥{totalPlayerPool.toLocaleString()}</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", paddingBottom: "8px", borderBottom: "1px solid #f1f5f9" }}>
                  <span style={{ color: "#475569" }}>紹介者報酬（紹介 {referredActiveCount}名 × ¥200）</span>
                  <strong style={{ color: "#0f766e" }}>¥{totalReferrerPool.toLocaleString()}</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "#475569" }}>
                    運営収益（紹介 {referredActiveCount}名×¥200 ＋ 直接 {directActiveCount}名×¥400）
                  </span>
                  <strong style={{ color: "#0f172a" }}>¥{totalOperatorPool.toLocaleString()}</strong>
                </div>
              </div>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}

export default function OperatorCrmPage() {
  return (
    <RoleGuard requiredRole="admin" theme="light" nextPath="/admin">
      <OperatorCrmContent />
    </RoleGuard>
  );
}
