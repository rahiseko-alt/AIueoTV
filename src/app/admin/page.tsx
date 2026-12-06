"use client";

import React, { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import {
  Users,
  ShieldCheck,
  PieChart,
  CreditCard,
  Search,
  Download,
  ExternalLink,
  ChevronRight,
  QrCode,
  AlertTriangle,
} from "lucide-react";
import { usePlatform } from "@/context/PlatformContext";
import { RoleGuard } from "@/components/RoleGuard";
import { AdminUserDetailView } from "@/components/AdminUserDetailView";
import {
  FreeAccessType,
  FREE_ACCESS_LABELS,
  getFreeAccessRemainingDays,
} from "@/lib/rbac";

type CrmModule = "customers" | "permissions" | "payouts" | "ledger";

const NAV_ITEMS: {
  key: CrmModule;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ size?: number }>;
}[] = [
  { key: "customers", label: "顧客管理", shortLabel: "顧客", icon: Users },
  { key: "permissions", label: "権限管理", shortLabel: "権限", icon: ShieldCheck },
  { key: "payouts", label: "分配管理", shortLabel: "分配", icon: PieChart },
  { key: "ledger", label: "月次仕訳", shortLabel: "仕訳", icon: CreditCard },
];

function OperatorCrmContent() {
  const {
    accounts,
    programs,
    toggleUserRole,
    setSubscriptionStatus,
    setFreeAccess,
    setCountFreeWatchForPayout,
  } = usePlatform();

  const [activeModule, setActiveModule] = useState<CrmModule>("customers");
  const [searchQuery, setSearchQuery] = useState("");
  const [inflowFilter, setInflowFilter] = useState<"ALL" | "紹介経由" | "直接流入">("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "継続中" | "解約済">("ALL");
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);

  useEffect(() => {
    try {
      const userParam = new URLSearchParams(window.location.search).get("user");
      if (userParam) setSelectedUserId(userParam);
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedUserId(null);
    };
    const prevOverflow = document.body.style.overflow;
    if (selectedUserId) {
      window.addEventListener("keydown", onKeyDown);
      document.body.style.overflow = "hidden";
    }
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [selectedUserId]);

  const openUserDetail = (userId: string) => {
    setSelectedUserId(userId);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("user", userId);
      window.history.replaceState({}, "", url.toString());
    } catch {
      // Ignore
    }
  };

  const closeUserDetail = () => {
    setSelectedUserId(null);
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete("user");
      window.history.replaceState({}, "", url.toString());
    } catch {
      // Ignore
    }
  };

  const accountById = useMemo(() => {
    const map = new Map(accounts.map((a) => [a.id, a]));
    return map;
  }, [accounts]);

  // Paid / Churned Customer Accounts (CRM)
  const customerAccounts = useMemo(
    () => accounts.filter((a) => a.subscriptionStatus !== "未契約"),
    [accounts]
  );

  const activeCustomers = useMemo(
    () => customerAccounts.filter((c) => c.subscriptionStatus === "継続中"),
    [customerAccounts]
  );

  const referredActiveCount = activeCustomers.filter((c) => c.referredByUserId !== null).length;
  const directActiveCount = activeCustomers.filter((c) => c.referredByUserId === null).length;

  const totalRevenue = activeCustomers.length * 1000;
  const totalPlayerPool = activeCustomers.length * 600;
  const totalReferrerPool = referredActiveCount * 200;
  const totalOperatorPool = referredActiveCount * 200 + directActiveCount * 400;

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return customerAccounts.filter((c) => {
      const inflow = c.referredByUserId ? "紹介経由" : "直接流入";
      if (inflowFilter !== "ALL" && inflow !== inflowFilter) return false;
      if (statusFilter !== "ALL" && c.subscriptionStatus !== statusFilter) return false;
      if (!q) return true;
      const refName = c.referredByUserId ? accountById.get(c.referredByUserId)?.name || "" : "";
      return (
        c.crmCode.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        refName.toLowerCase().includes(q)
      );
    });
  }, [customerAccounts, searchQuery, inflowFilter, statusFilter, accountById]);

  // Referrer Payout Rows (Live from unified accounts)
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

  // Player 60% Pool Payout Rows (Live from unified accounts & programs)
  const totalPlatformWatchMinutes =
    programs.reduce((acc, p) => acc + p.totalWatchMinutes, 0) || 1;

  const playerPayoutRows = useMemo(() => {
    return accounts
      .filter((a) => a.isPlayer)
      .map((pl) => {
        const plPrograms = programs.filter(
          (p) => p.playerId === pl.id || p.playerId === pl.playerProfileId || p.playerName === pl.name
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
        };
      });
  }, [accounts, programs, totalPlatformWatchMinutes, totalPlayerPool, referrerPayoutRows]);

  const handleCsvExport = () => {
    const escapeCell = (val: string | number) => {
      const str = String(val ?? "").replace(/"/g, '""');
      return `"${str}"`;
    };
    const header = ["CRMコード", "氏名", "メール", "契約状態", "流入経路", "紹介者", "当月視聴分", "入会日"];
    const rows = filteredCustomers.map((c) => {
      const inflow = c.referredByUserId ? "紹介経由" : "直接流入";
      const refName = c.referredByUserId
        ? accountById.get(c.referredByUserId)?.name || c.referredByUserId
        : "-";
      return [
        c.crmCode,
        c.name,
        c.email,
        c.subscriptionStatus,
        inflow,
        refName,
        c.monthlyWatchMinutes,
        c.joinedDate,
      ]
        .map(escapeCell)
        .join(",");
    });
    const csv = "\uFEFF" + [header.map(escapeCell).join(","), ...rows].join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `aiueo-tv-crm-${new Date().toISOString().slice(0, 7)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);

    setExportNotice(`CSV（${filteredCustomers.length}件）を出力しました`);
    setTimeout(() => setExportNotice(null), 2500);
  };

  const thStyle: React.CSSProperties = {
    textAlign: "left",
    padding: "10px 12px",
    fontSize: "12px",
    fontWeight: 700,
    color: "#64748b",
    borderBottom: "1px solid #e2e8f0",
    backgroundColor: "#f8fafc",
    whiteSpace: "nowrap",
  };

  const tdStyle: React.CSSProperties = {
    padding: "11px 12px",
    fontSize: "13px",
    color: "#0f172a",
    borderBottom: "1px solid #f1f5f9",
    whiteSpace: "nowrap",
  };

  const activeNav = NAV_ITEMS.find((n) => n.key === activeModule) || NAV_ITEMS[0];

  return (
    <div
      className="crm-layout"
      style={{
        fontFamily:
          '-apple-system, BlinkMacSystemFont, "Segoe UI", "Hiragino Kaku Gothic ProN", "Hiragino Sans", Meiryo, sans-serif',
      }}
    >
      {/* Desktop Left Sidebar */}
      <aside className="crm-sidebar">
        <div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              padding: "4px 8px 18px",
              borderBottom: "1px solid #1e293b",
              marginBottom: "16px",
            }}
          >
            <div
              style={{
                width: "30px",
                height: "30px",
                borderRadius: "6px",
                backgroundColor: "#2563eb",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 900,
                fontSize: "11px",
                color: "#ffffff",
                flexShrink: 0,
              }}
            >
              CRM
            </div>
            <div>
              <div style={{ fontSize: "14px", fontWeight: 800, color: "#ffffff" }}>AIueo TV CRM</div>
              <div style={{ fontSize: "11px", color: "#94a3b8" }}>運営・権限管理</div>
            </div>
          </div>

          <nav style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeModule === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveModule(item.key)}
                  style={{
                    width: "100%",
                    display: "flex",
                    alignItems: "center",
                    gap: "10px",
                    padding: "10px 12px",
                    borderRadius: "6px",
                    border: "none",
                    backgroundColor: isActive ? "#2563eb" : "transparent",
                    color: isActive ? "#ffffff" : "#cbd5e1",
                    fontSize: "13px",
                    fontWeight: isActive ? 700 : 600,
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
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
          <Link
            href="/login?next=/admin"
            style={{
              display: "block",
              padding: "8px 12px",
              borderRadius: "6px",
              border: "1px solid #334155",
              color: "#cbd5e1",
              fontSize: "12px",
              fontWeight: 600,
              textAlign: "center",
            }}
          >
            アカウント切替
          </Link>
          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "8px 12px",
              borderRadius: "6px",
              border: "1px solid #334155",
              color: "#cbd5e1",
              fontSize: "12px",
              fontWeight: 600,
            }}
          >
            <span>配信サイト</span>
            <ExternalLink size={13} />
          </a>
        </div>
      </aside>

      {/* Mobile Top Header & Tab Bar (< 1024px) */}
      <div className="crm-mobile-bar">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "11px 14px",
            borderBottom: "1px solid #1e293b",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <span
              style={{
                backgroundColor: "#2563eb",
                color: "#ffffff",
                fontSize: "11px",
                fontWeight: 800,
                padding: "3px 7px",
                borderRadius: "4px",
              }}
            >
              CRM
            </span>
            <span style={{ fontSize: "14px", fontWeight: 800, color: "#ffffff" }}>AIueo TV CRM</span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <Link
              href="/login?next=/admin"
              style={{
                fontSize: "11.5px",
                fontWeight: 600,
                color: "#cbd5e1",
                padding: "4px 8px",
                borderRadius: "5px",
                border: "1px solid #334155",
              }}
            >
              切替
            </Link>
            <a
              href="/"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                fontSize: "11.5px",
                fontWeight: 600,
                color: "#cbd5e1",
                padding: "4px 8px",
                borderRadius: "5px",
                border: "1px solid #334155",
              }}
            >
              <span>サイト</span>
              <ExternalLink size={11} />
            </a>
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(4, 1fr)",
            padding: "6px 8px",
            gap: "4px",
          }}
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeModule === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveModule(item.key)}
                style={{
                  padding: "8px 4px",
                  borderRadius: "6px",
                  border: "none",
                  backgroundColor: isActive ? "#2563eb" : "transparent",
                  color: isActive ? "#ffffff" : "#94a3b8",
                  fontSize: "12px",
                  fontWeight: 700,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                {item.shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Workspace */}
      <div className="crm-main-area">
        <header className="crm-topbar">
          <h1 style={{ fontSize: "16px", fontWeight: 800, color: "#0f172a" }}>
            {activeNav.label}
          </h1>

          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <span
              style={{
                fontSize: "12px",
                fontWeight: 700,
                color: "#1e40af",
                backgroundColor: "#eff6ff",
                border: "1px solid #bfdbfe",
                padding: "4px 10px",
                borderRadius: "6px",
                whiteSpace: "nowrap",
              }}
            >
              2026年12月
            </span>
            <Link
              href="/partner"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
                padding: "6px 11px",
                borderRadius: "6px",
                border: "1px solid #f59e0b",
                backgroundColor: "#fffbeb",
                color: "#92400e",
                fontSize: "12px",
                fontWeight: 800,
                whiteSpace: "nowrap",
              }}
            >
              <QrCode size={13} />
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
                fontSize: "12px",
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
          {exportNotice && (
            <div
              style={{
                marginBottom: "14px",
                padding: "10px 14px",
                borderRadius: "6px",
                backgroundColor: "#ecfdf5",
                border: "1px solid #a7f3d0",
                color: "#065f46",
                fontSize: "13px",
                fontWeight: 700,
              }}
            >
              {exportNotice}
            </div>
          )}

          {/* KPI Summary (4-col PC / 2-col Mobile) */}
          <div className="crm-kpi-grid">
            <div
              style={{
                backgroundColor: "#ffffff",
                border: "1px solid #e2e8f0",
                borderRadius: "8px",
                padding: "14px",
              }}
            >
              <div style={{ fontSize: "12px", fontWeight: 700, color: "#64748b" }}>継続会員</div>
              <div style={{ fontSize: "22px", fontWeight: 900, color: "#0f172a", marginTop: "4px" }}>
                {activeCustomers.length}名
              </div>
              <div style={{ fontSize: "11px", color: "#64748b", marginTop: "2px" }}>
                紹介 {referredActiveCount} / 直接 {directActiveCount}
              </div>
            </div>

            <div
              style={{
                backgroundColor: "#ffffff",
                border: "1px solid #e2e8f0",
                borderRadius: "8px",
                padding: "14px",
              }}
            >
              <div style={{ fontSize: "12px", fontWeight: 700, color: "#64748b" }}>月間売上</div>
              <div style={{ fontSize: "22px", fontWeight: 900, color: "#0f172a", marginTop: "4px" }}>
                ¥{totalRevenue.toLocaleString()}
              </div>
              <div style={{ fontSize: "11px", color: "#64748b", marginTop: "2px" }}>
                月額 ¥1,000
              </div>
            </div>

            <div
              style={{
                backgroundColor: "#ffffff",
                border: "1px solid #e2e8f0",
                borderRadius: "8px",
                padding: "14px",
              }}
            >
              <div style={{ fontSize: "12px", fontWeight: 700, color: "#64748b" }}>プレイヤー (60%)</div>
              <div style={{ fontSize: "22px", fontWeight: 900, color: "#1d4ed8", marginTop: "4px" }}>
                ¥{totalPlayerPool.toLocaleString()}
              </div>
              <div style={{ fontSize: "11px", color: "#64748b", marginTop: "2px" }}>
                紹介枠 ¥{totalReferrerPool.toLocaleString()}
              </div>
            </div>

            <div
              style={{
                backgroundColor: "#ffffff",
                border: "1px solid #e2e8f0",
                borderRadius: "8px",
                padding: "14px",
              }}
            >
              <div style={{ fontSize: "12px", fontWeight: 700, color: "#64748b" }}>運営収益</div>
              <div style={{ fontSize: "22px", fontWeight: 900, color: "#0f766e", marginTop: "4px" }}>
                ¥{totalOperatorPool.toLocaleString()}
              </div>
              <div style={{ fontSize: "11px", color: "#64748b", marginTop: "2px" }}>
                20% + 直接40%
              </div>
            </div>
          </div>

          {/* 1. 顧客管理（契約ステータス切替で /partner と仕訳が即連動） */}
          {activeModule === "customers" && (
            <section
              style={{
                backgroundColor: "#ffffff",
                border: "1px solid #e2e8f0",
                borderRadius: "8px",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  padding: "12px 14px",
                  borderBottom: "1px solid #e2e8f0",
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  flexWrap: "wrap",
                }}
              >
                <div style={{ position: "relative", flex: "1 1 180px", minWidth: 0 }}>
                  <Search
                    size={14}
                    color="#94a3b8"
                    style={{
                      position: "absolute",
                      left: "10px",
                      top: "50%",
                      transform: "translateY(-50%)",
                    }}
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="名前・ID・紹介者で検索"
                    style={{
                      width: "100%",
                      padding: "7px 10px 7px 30px",
                      borderRadius: "6px",
                      border: "1px solid #cbd5e1",
                      fontSize: "13px",
                      color: "#0f172a",
                      backgroundColor: "#ffffff",
                    }}
                  />
                </div>

                <select
                  value={inflowFilter}
                  onChange={(e) => setInflowFilter(e.target.value as "ALL" | "紹介経由" | "直接流入")}
                  style={{
                    padding: "7px 10px",
                    borderRadius: "6px",
                    border: "1px solid #cbd5e1",
                    fontSize: "12.5px",
                    color: "#0f172a",
                    backgroundColor: "#ffffff",
                  }}
                >
                  <option value="ALL">全経路</option>
                  <option value="紹介経由">紹介経由</option>
                  <option value="直接流入">直接流入</option>
                </select>

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as "ALL" | "継続中" | "解約済")}
                  style={{
                    padding: "7px 10px",
                    borderRadius: "6px",
                    border: "1px solid #cbd5e1",
                    fontSize: "12.5px",
                    color: "#0f172a",
                    backgroundColor: "#ffffff",
                  }}
                >
                  <option value="ALL">全ステータス</option>
                  <option value="継続中">継続中</option>
                  <option value="解約済">解約済</option>
                </select>
              </div>

              <div className="crm-table-wrap crm-desktop-table">
                <table style={{ width: "100%", borderCollapse: "collapse", minWidth: "680px" }}>
                  <thead>
                    <tr>
                      <th style={thStyle}>ID</th>
                      <th style={thStyle}>顧客名</th>
                      <th style={thStyle}>契約状態（クリック切替）</th>
                      <th style={thStyle}>経路</th>
                      <th style={thStyle}>紹介者</th>
                      <th style={thStyle}>視聴</th>
                      <th style={thStyle}>分配 (P / 紹 / 運)</th>
                      <th style={thStyle}>詳細</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCustomers.map((c) => {
                      const isActive = c.subscriptionStatus === "継続中";
                      const isRef = c.referredByUserId !== null;
                      const refName = c.referredByUserId
                        ? accountById.get(c.referredByUserId)?.name || "—"
                        : "—";
                      const isSelected = selectedUserId === c.id;
                      return (
                        <tr
                          key={c.id}
                          className="crm-row-clickable"
                          onClick={() => openUserDetail(c.id)}
                          style={{
                            backgroundColor: isSelected ? "#eff6ff" : undefined,
                          }}
                        >
                          <td style={{ ...tdStyle, fontFamily: "monospace", color: "#64748b" }}>
                            {c.crmCode}
                          </td>
                          <td style={{ ...tdStyle, fontWeight: 800, color: "#0f172a" }}>
                            <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                              <span>{c.name}</span>
                              {c.sessionSummary?.suspiciousSharingFlag && (
                                <span
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "3px",
                                    padding: "1px 6px",
                                    borderRadius: "999px",
                                    backgroundColor: "#fef2f2",
                                    border: "1px solid #fecaca",
                                    color: "#b91c1c",
                                    fontSize: "10.5px",
                                    fontWeight: 800,
                                  }}
                                >
                                  <AlertTriangle size={11} />
                                  <span>使い回し疑い</span>
                                </span>
                              )}
                            </div>
                          </td>
                          <td style={tdStyle} onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() =>
                                setSubscriptionStatus(c.id, isActive ? "解約済" : "継続中")
                              }
                              style={{
                                padding: "3px 10px",
                                borderRadius: "999px",
                                border: "none",
                                fontSize: "11.5px",
                                fontWeight: 700,
                                cursor: "pointer",
                                backgroundColor: isActive ? "#dcfce7" : "#f1f5f9",
                                color: isActive ? "#166534" : "#64748b",
                              }}
                            >
                              {c.subscriptionStatus}
                            </button>
                          </td>
                          <td style={tdStyle}>
                            <span
                              style={{
                                padding: "2px 8px",
                                borderRadius: "4px",
                                fontSize: "11.5px",
                                fontWeight: 700,
                                backgroundColor: isRef ? "#eff6ff" : "#fef3c7",
                                color: isRef ? "#1d4ed8" : "#92400e",
                              }}
                            >
                              {isRef ? "紹介経由" : "直接流入"}
                            </span>
                          </td>
                          <td style={tdStyle} onClick={(e) => e.stopPropagation()}>
                            {c.referredByUserId && accountById.has(c.referredByUserId) ? (
                              <button
                                type="button"
                                onClick={() => openUserDetail(c.referredByUserId!)}
                                style={{
                                  background: "transparent",
                                  border: "none",
                                  padding: 0,
                                  color: "#0f766e",
                                  fontWeight: 700,
                                  fontSize: "13px",
                                  cursor: "pointer",
                                }}
                              >
                                {refName}
                              </button>
                            ) : (
                              refName
                            )}
                          </td>
                          <td style={{ ...tdStyle, fontWeight: 700 }}>{c.monthlyWatchMinutes}分</td>
                          <td style={{ ...tdStyle, fontFamily: "monospace", fontSize: "12px" }}>
                            {isActive
                              ? `¥600 / ¥${isRef ? 200 : 0} / ¥${isRef ? 200 : 400}`
                              : "—"}
                          </td>
                          <td style={tdStyle}>
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "2px",
                                color: "#2563eb",
                                fontSize: "12px",
                                fontWeight: 700,
                              }}
                            >
                              <span>詳細</span>
                              <ChevronRight size={14} />
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Customer Card List (<= 768px) */}
              <div className="crm-mobile-list">
                {filteredCustomers.length === 0 ? (
                  <div style={{ padding: "24px 16px", textAlign: "center", fontSize: "13px", color: "#64748b" }}>
                    該当する顧客はいません
                  </div>
                ) : (
                  filteredCustomers.map((c, idx) => {
                    const isActive = c.subscriptionStatus === "継続中";
                    const isRef = c.referredByUserId !== null;
                    const refName = c.referredByUserId
                      ? accountById.get(c.referredByUserId)?.name || "—"
                      : "—";
                    return (
                      <div
                        key={c.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => openUserDetail(c.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            openUserDetail(c.id);
                          }
                        }}
                        style={{
                          padding: "13px 14px",
                          borderTop: idx === 0 ? "none" : "1px solid #f1f5f9",
                          backgroundColor: selectedUserId === c.id ? "#eff6ff" : "#ffffff",
                          cursor: "pointer",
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
                          <div style={{ minWidth: 0 }}>
                            <div
                              style={{
                                fontSize: "14.5px",
                                fontWeight: 800,
                                color: "#0f172a",
                                overflowWrap: "anywhere",
                                display: "flex",
                                alignItems: "center",
                                gap: "6px",
                                flexWrap: "wrap",
                              }}
                            >
                              <span>{c.name}</span>
                              {c.sessionSummary?.suspiciousSharingFlag && (
                                <span
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "3px",
                                    padding: "1px 6px",
                                    borderRadius: "999px",
                                    backgroundColor: "#fef2f2",
                                    border: "1px solid #fecaca",
                                    color: "#b91c1c",
                                    fontSize: "10.5px",
                                    fontWeight: 800,
                                  }}
                                >
                                  <AlertTriangle size={10} />
                                  <span>使い回し疑い</span>
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: "11px", color: "#64748b", fontFamily: "monospace", marginTop: "1px" }}>
                              {c.crmCode}
                            </div>
                          </div>

                          <div
                            style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setSubscriptionStatus(c.id, isActive ? "解約済" : "継続中")
                              }
                              style={{
                                padding: "4px 10px",
                                borderRadius: "999px",
                                border: "none",
                                fontSize: "11.5px",
                                fontWeight: 700,
                                cursor: "pointer",
                                backgroundColor: isActive ? "#dcfce7" : "#f1f5f9",
                                color: isActive ? "#166534" : "#64748b",
                              }}
                            >
                              {c.subscriptionStatus}
                            </button>
                            <ChevronRight size={16} color="#94a3b8" onClick={() => openUserDetail(c.id)} />
                          </div>
                        </div>

                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            flexWrap: "wrap",
                            gap: "6px",
                            marginTop: "8px",
                            fontSize: "12px",
                            color: "#475569",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                            <span
                              style={{
                                padding: "2px 7px",
                                borderRadius: "4px",
                                fontSize: "11px",
                                fontWeight: 700,
                                backgroundColor: isRef ? "#eff6ff" : "#fef3c7",
                                color: isRef ? "#1d4ed8" : "#92400e",
                              }}
                            >
                              {isRef ? "紹介経由" : "直接流入"}
                            </span>
                            {isRef && <span>紹介元: {refName}</span>}
                          </div>
                          <div style={{ fontWeight: 700 }}>
                            視聴 {c.monthlyWatchMinutes}分
                            {isActive && ` ・ 運¥${isRef ? 200 : 400}`}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          )}

          {/* 2. 権限管理（1ID・マルチロール RBAC制御） */}
          {activeModule === "permissions" && (
            <section
              style={{
                backgroundColor: "#ffffff",
                border: "1px solid #e2e8f0",
                borderRadius: "8px",
                overflow: "hidden",
              }}
            >
              <div className="crm-table-wrap crm-desktop-table">
                <table style={{ width: "100%", borderCollapse: "collapse", minWidth: "900px" }}>
                  <thead>
                    <tr>
                      <th style={thStyle}>ID</th>
                      <th style={thStyle}>アカウント名</th>
                      <th style={thStyle}>プレイヤー</th>
                      <th style={thStyle}>紹介者</th>
                      <th style={thStyle}>運営</th>
                      <th style={thStyle}>支払無し（無料期間）</th>
                      <th style={thStyle}>無料カウント</th>
                      <th style={thStyle}>詳細</th>
                    </tr>
                  </thead>
                  <tbody>
                    {accounts.map((acc) => {
                      const remDays = getFreeAccessRemainingDays(acc);
                      return (
                        <tr
                          key={acc.id}
                          className="crm-row-clickable"
                          onClick={() => openUserDetail(acc.id)}
                          style={{
                            backgroundColor: selectedUserId === acc.id ? "#eff6ff" : undefined,
                          }}
                        >
                          <td style={{ ...tdStyle, fontFamily: "monospace", color: "#64748b" }}>
                            {acc.crmCode}
                          </td>
                          <td style={{ ...tdStyle, fontWeight: 800, color: "#0f172a" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                              <span>{acc.name}</span>
                              {acc.sessionSummary?.suspiciousSharingFlag && (
                                <span
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "3px",
                                    padding: "1px 6px",
                                    borderRadius: "999px",
                                    backgroundColor: "#fef2f2",
                                    border: "1px solid #fecaca",
                                    color: "#b91c1c",
                                    fontSize: "10.5px",
                                    fontWeight: 800,
                                  }}
                                >
                                  <AlertTriangle size={10} />
                                  <span>使い回し疑い</span>
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: "11px", color: "#64748b", fontWeight: 500 }}>
                              {acc.email}
                            </div>
                          </td>
                          <td style={tdStyle} onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => toggleUserRole(acc.id, "isPlayer")}
                              style={{
                                padding: "4px 10px",
                                borderRadius: "6px",
                                border: "1px solid",
                                borderColor: acc.isPlayer ? "#2563eb" : "#cbd5e1",
                                backgroundColor: acc.isPlayer ? "#eff6ff" : "#ffffff",
                                color: acc.isPlayer ? "#1d4ed8" : "#94a3b8",
                                fontSize: "12px",
                                fontWeight: 700,
                                cursor: "pointer",
                              }}
                            >
                              {acc.isPlayer ? "ON" : "OFF"}
                            </button>
                          </td>
                          <td style={tdStyle} onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => toggleUserRole(acc.id, "isReferrer")}
                              style={{
                                padding: "4px 10px",
                                borderRadius: "6px",
                                border: "1px solid",
                                borderColor: acc.isReferrer ? "#0f766e" : "#cbd5e1",
                                backgroundColor: acc.isReferrer ? "#f0fdfa" : "#ffffff",
                                color: acc.isReferrer ? "#0f766e" : "#94a3b8",
                                fontSize: "12px",
                                fontWeight: 700,
                                cursor: "pointer",
                              }}
                            >
                              {acc.isReferrer ? "ON" : "OFF"}
                            </button>
                          </td>
                          <td style={tdStyle} onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => toggleUserRole(acc.id, "isAdmin")}
                              style={{
                                padding: "4px 10px",
                                borderRadius: "6px",
                                border: "1px solid",
                                borderColor: acc.isAdmin ? "#0f172a" : "#cbd5e1",
                                backgroundColor: acc.isAdmin ? "#0f172a" : "#ffffff",
                                color: acc.isAdmin ? "#ffffff" : "#94a3b8",
                                fontSize: "12px",
                                fontWeight: 700,
                                cursor: "pointer",
                              }}
                            >
                              {acc.isAdmin ? "ON" : "OFF"}
                            </button>
                          </td>
                          <td style={tdStyle} onClick={(e) => e.stopPropagation()}>
                            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                              <select
                                aria-label={`${acc.name}の無料視聴期間`}
                                value={acc.freeAccessType}
                                onChange={(e) =>
                                  setFreeAccess(acc.id, e.target.value as FreeAccessType)
                                }
                                style={{
                                  padding: "4px 8px",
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
                                <option value="two_weeks">2週間</option>
                                <option value="unlimited">無期限</option>
                              </select>
                              {acc.freeAccessType === "two_weeks" && (
                                <span style={{ fontSize: "11px", color: remDays > 0 ? "#2563eb" : "#dc2626", fontWeight: 700 }}>
                                  {remDays > 0 ? `残${remDays}日` : "期限切"}
                                </span>
                              )}
                            </div>
                          </td>
                          <td style={tdStyle} onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() =>
                                setCountFreeWatchForPayout(acc.id, !acc.countFreeWatchForPayout)
                              }
                              style={{
                                padding: "4px 9px",
                                borderRadius: "6px",
                                border: "1px solid",
                                borderColor: acc.countFreeWatchForPayout ? "#16a34a" : "#cbd5e1",
                                backgroundColor: acc.countFreeWatchForPayout ? "#dcfce7" : "#ffffff",
                                color: acc.countFreeWatchForPayout ? "#166534" : "#94a3b8",
                                fontSize: "11.5px",
                                fontWeight: 700,
                                cursor: "pointer",
                              }}
                            >
                              {acc.countFreeWatchForPayout ? "ON" : "OFF"}
                            </button>
                          </td>
                          <td style={tdStyle}>
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "2px",
                                color: "#2563eb",
                                fontSize: "12px",
                                fontWeight: 700,
                              }}
                            >
                              <span>詳細</span>
                              <ChevronRight size={14} />
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Permissions Card List (<= 768px) */}
              <div className="crm-mobile-list">
                {accounts.map((acc, idx) => {
                  const remDays = getFreeAccessRemainingDays(acc);
                  return (
                    <div
                      key={acc.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => openUserDetail(acc.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          openUserDetail(acc.id);
                        }
                      }}
                      style={{
                        padding: "13px 14px",
                        borderTop: idx === 0 ? "none" : "1px solid #f1f5f9",
                        backgroundColor: selectedUserId === acc.id ? "#eff6ff" : "#ffffff",
                        cursor: "pointer",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "8px",
                          marginBottom: "10px",
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: "14px", fontWeight: 800, color: "#0f172a", overflowWrap: "anywhere", display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                            <span>{acc.name}</span>
                            {acc.sessionSummary?.suspiciousSharingFlag && (
                              <span
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "3px",
                                  padding: "1px 6px",
                                  borderRadius: "999px",
                                  backgroundColor: "#fef2f2",
                                  border: "1px solid #fecaca",
                                  color: "#b91c1c",
                                  fontSize: "10px",
                                  fontWeight: 800,
                                }}
                              >
                                <AlertTriangle size={10} />
                                <span>使い回し疑い</span>
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: "11.5px", color: "#64748b", overflowWrap: "anywhere" }}>
                            {acc.email} ・ {acc.crmCode}
                          </div>
                        </div>
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "2px",
                            color: "#2563eb",
                            fontSize: "12px",
                            fontWeight: 700,
                            flexShrink: 0,
                          }}
                        >
                          <span>詳細</span>
                          <ChevronRight size={14} />
                        </span>
                      </div>

                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                          gap: "6px",
                        }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => toggleUserRole(acc.id, "isPlayer")}
                          style={{
                            padding: "7px 4px",
                            borderRadius: "6px",
                            border: "1px solid",
                            borderColor: acc.isPlayer ? "#2563eb" : "#cbd5e1",
                            backgroundColor: acc.isPlayer ? "#eff6ff" : "#ffffff",
                            color: acc.isPlayer ? "#1d4ed8" : "#94a3b8",
                            fontSize: "11.5px",
                            fontWeight: 700,
                            cursor: "pointer",
                            whiteSpace: "nowrap",
                          }}
                        >
                          P: {acc.isPlayer ? "ON" : "OFF"}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleUserRole(acc.id, "isReferrer")}
                          style={{
                            padding: "7px 4px",
                            borderRadius: "6px",
                            border: "1px solid",
                            borderColor: acc.isReferrer ? "#0f766e" : "#cbd5e1",
                            backgroundColor: acc.isReferrer ? "#f0fdfa" : "#ffffff",
                            color: acc.isReferrer ? "#0f766e" : "#94a3b8",
                            fontSize: "11.5px",
                            fontWeight: 700,
                            cursor: "pointer",
                            whiteSpace: "nowrap",
                          }}
                        >
                          紹介: {acc.isReferrer ? "ON" : "OFF"}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleUserRole(acc.id, "isAdmin")}
                          style={{
                            padding: "7px 4px",
                            borderRadius: "6px",
                            border: "1px solid",
                            borderColor: acc.isAdmin ? "#0f172a" : "#cbd5e1",
                            backgroundColor: acc.isAdmin ? "#0f172a" : "#ffffff",
                            color: acc.isAdmin ? "#ffffff" : "#94a3b8",
                            fontSize: "11.5px",
                            fontWeight: 700,
                            cursor: "pointer",
                            whiteSpace: "nowrap",
                          }}
                        >
                          運営: {acc.isAdmin ? "ON" : "OFF"}
                        </button>
                      </div>

                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "1fr auto",
                          gap: "6px",
                          marginTop: "6px",
                        }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <select
                          aria-label={`${acc.name}の無料視聴期間`}
                          value={acc.freeAccessType}
                          onChange={(e) =>
                            setFreeAccess(acc.id, e.target.value as FreeAccessType)
                          }
                          style={{
                            padding: "7px 8px",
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
                            fontWeight: 800,
                          }}
                        >
                          <option value="none">無料枠: {FREE_ACCESS_LABELS.none}</option>
                          <option value="two_weeks">
                            無料枠: {FREE_ACCESS_LABELS.two_weeks}
                            {acc.freeAccessType === "two_weeks"
                              ? remDays > 0
                                ? ` (残${remDays}日)`
                                : " (期限切)"
                              : ""}
                          </option>
                          <option value="unlimited">無料枠: {FREE_ACCESS_LABELS.unlimited}</option>
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            setCountFreeWatchForPayout(acc.id, !acc.countFreeWatchForPayout)
                          }
                          style={{
                            padding: "7px 8px",
                            borderRadius: "6px",
                            border: "1px solid",
                            borderColor: acc.countFreeWatchForPayout ? "#16a34a" : "#cbd5e1",
                            backgroundColor: acc.countFreeWatchForPayout ? "#dcfce7" : "#ffffff",
                            color: acc.countFreeWatchForPayout ? "#166534" : "#64748b",
                            fontSize: "11px",
                            fontWeight: 800,
                            cursor: "pointer",
                            whiteSpace: "nowrap",
                          }}
                        >
                          無料算入: {acc.countFreeWatchForPayout ? "ON" : "OFF"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* 3. 分配管理（プレイヤー60% ＋ 紹介者20%） */}
          {activeModule === "payouts" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
              <section
                style={{
                  backgroundColor: "#ffffff",
                  border: "1px solid #e2e8f0",
                  borderRadius: "8px",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    padding: "12px 14px",
                    borderBottom: "1px solid #e2e8f0",
                    fontSize: "13px",
                    fontWeight: 800,
                    color: "#0f172a",
                  }}
                >
                  プレイヤー分配（60%枠：¥{totalPlayerPool.toLocaleString()} ※有効視聴時間のみで按分）
                </div>
                <div className="crm-table-wrap crm-desktop-table">
                  <table style={{ width: "100%", borderCollapse: "collapse", minWidth: "680px" }}>
                    <thead>
                      <tr>
                        <th style={thStyle}>プレイヤー</th>
                        <th style={thStyle}>番組数</th>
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
                        <tr
                          key={pl.id}
                          className="crm-row-clickable"
                          onClick={() => openUserDetail(pl.id)}
                        >
                          <td style={{ ...tdStyle, fontWeight: 800, color: "#0f172a" }}>
                            {pl.name}
                          </td>
                          <td style={tdStyle}>{pl.programCount}本</td>
                          <td style={{ ...tdStyle, fontWeight: 700, color: "#0f172a" }}>
                            {pl.watchMinutes.toLocaleString()}分
                          </td>
                          <td style={{ ...tdStyle, color: "#64748b" }}>
                            {pl.freeWatchMinutes.toLocaleString()}分
                          </td>
                          <td style={{ ...tdStyle, fontWeight: 700, color: "#1d4ed8" }}>
                            {pl.sharePct}%
                          </td>
                          <td style={tdStyle}>¥{pl.watchPayout.toLocaleString()}</td>
                          <td style={tdStyle}>¥{pl.selfRefPayout.toLocaleString()}</td>
                          <td style={{ ...tdStyle, fontWeight: 800 }}>
                            ¥{pl.totalPayout.toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="crm-mobile-list">
                  {playerPayoutRows.map((pl, idx) => (
                    <div
                      key={pl.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => openUserDetail(pl.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          openUserDetail(pl.id);
                        }
                      }}
                      style={{
                        padding: "13px 14px",
                        borderTop: idx === 0 ? "none" : "1px solid #f1f5f9",
                        cursor: "pointer",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                        <span style={{ fontSize: "14px", fontWeight: 800, color: "#0f172a", overflowWrap: "anywhere" }}>
                          {pl.name}
                        </span>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", fontSize: "14px", fontWeight: 900, color: "#0f172a", flexShrink: 0 }}>
                          ¥{pl.totalPayout.toLocaleString()}
                          <ChevronRight size={15} color="#94a3b8" />
                        </span>
                      </div>
                      <div style={{ fontSize: "12px", color: "#64748b", marginTop: "5px" }}>
                        {pl.programCount}本 ・ 有効 {pl.watchMinutes.toLocaleString()}分 ({pl.sharePct}%) ・ 無料 {pl.freeWatchMinutes.toLocaleString()}分 ・ 60% ¥{pl.watchPayout.toLocaleString()}
                        {pl.selfRefPayout > 0 && ` / 紹介 ¥${pl.selfRefPayout.toLocaleString()}`}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section
                style={{
                  backgroundColor: "#ffffff",
                  border: "1px solid #e2e8f0",
                  borderRadius: "8px",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    padding: "12px 14px",
                    borderBottom: "1px solid #e2e8f0",
                    fontSize: "13px",
                    fontWeight: 800,
                    color: "#0f172a",
                  }}
                >
                  紹介者報酬（20%枠：¥{totalReferrerPool.toLocaleString()}）
                </div>
                <div className="crm-table-wrap crm-desktop-table">
                  <table style={{ width: "100%", borderCollapse: "collapse", minWidth: "540px" }}>
                    <thead>
                      <tr>
                        <th style={thStyle}>紹介者</th>
                        <th style={thStyle}>区分</th>
                        <th style={thStyle}>継続中</th>
                        <th style={thStyle}>解約</th>
                        <th style={thStyle}>当月報酬</th>
                        <th style={thStyle}>口座</th>
                      </tr>
                    </thead>
                    <tbody>
                      {referrerPayoutRows.map((r) => (
                        <tr
                          key={r.id}
                          className="crm-row-clickable"
                          onClick={() => openUserDetail(r.id)}
                        >
                          <td style={{ ...tdStyle, fontWeight: 800, color: "#0f172a" }}>
                            {r.name}
                          </td>
                          <td style={tdStyle}>{r.type}</td>
                          <td style={{ ...tdStyle, fontWeight: 800, color: "#166534" }}>
                            {r.activeCount}名
                          </td>
                          <td style={{ ...tdStyle, color: "#64748b" }}>{r.churnedCount}名</td>
                          <td style={{ ...tdStyle, fontWeight: 800 }}>
                            ¥{r.monthlyPayout.toLocaleString()}
                          </td>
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
                      role="button"
                      tabIndex={0}
                      onClick={() => openUserDetail(r.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          openUserDetail(r.id);
                        }
                      }}
                      style={{
                        padding: "13px 14px",
                        borderTop: idx === 0 ? "none" : "1px solid #f1f5f9",
                        cursor: "pointer",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                        <span style={{ fontSize: "14px", fontWeight: 800, color: "#0f172a", overflowWrap: "anywhere" }}>
                          {r.name}
                        </span>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", fontSize: "14px", fontWeight: 900, color: "#0f766e", flexShrink: 0 }}>
                          ¥{r.monthlyPayout.toLocaleString()}
                          <ChevronRight size={15} color="#94a3b8" />
                        </span>
                      </div>
                      <div style={{ fontSize: "12px", color: "#64748b", marginTop: "5px" }}>
                        {r.type} ・ 継続 {r.activeCount}名 / 解約 {r.churnedCount}名 ・ 口座: {r.bankStatus}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* 4. 月次仕訳 */}
          {activeModule === "ledger" && (
            <section
              style={{
                backgroundColor: "#ffffff",
                border: "1px solid #e2e8f0",
                borderRadius: "8px",
                overflow: "hidden",
              }}
            >
              <div className="crm-table-wrap">
                <table style={{ width: "100%", borderCollapse: "collapse", minWidth: "560px" }}>
                  <thead>
                    <tr>
                      <th style={thStyle}>区分</th>
                      <th style={thStyle}>人数</th>
                      <th style={thStyle}>売上</th>
                      <th style={thStyle}>プレイヤー (60%)</th>
                      <th style={thStyle}>紹介者</th>
                      <th style={thStyle}>運営</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td style={{ ...tdStyle, fontWeight: 700 }}>紹介経由 (60/20/20)</td>
                      <td style={tdStyle}>{referredActiveCount}名</td>
                      <td style={tdStyle}>¥{(referredActiveCount * 1000).toLocaleString()}</td>
                      <td style={tdStyle}>¥{(referredActiveCount * 600).toLocaleString()}</td>
                      <td style={tdStyle}>¥{(referredActiveCount * 200).toLocaleString()}</td>
                      <td style={tdStyle}>¥{(referredActiveCount * 200).toLocaleString()}</td>
                    </tr>
                    <tr>
                      <td style={{ ...tdStyle, fontWeight: 700 }}>直接流入 (60/0/40)</td>
                      <td style={tdStyle}>{directActiveCount}名</td>
                      <td style={tdStyle}>¥{(directActiveCount * 1000).toLocaleString()}</td>
                      <td style={tdStyle}>¥{(directActiveCount * 600).toLocaleString()}</td>
                      <td style={tdStyle}>¥0</td>
                      <td style={tdStyle}>¥{(directActiveCount * 400).toLocaleString()}</td>
                    </tr>
                    <tr style={{ backgroundColor: "#f8fafc" }}>
                      <td style={{ ...tdStyle, fontWeight: 900 }}>合計</td>
                      <td style={{ ...tdStyle, fontWeight: 900 }}>{activeCustomers.length}名</td>
                      <td style={{ ...tdStyle, fontWeight: 900 }}>¥{totalRevenue.toLocaleString()}</td>
                      <td style={{ ...tdStyle, fontWeight: 900, color: "#1d4ed8" }}>
                        ¥{totalPlayerPool.toLocaleString()}
                      </td>
                      <td style={{ ...tdStyle, fontWeight: 900 }}>
                        ¥{totalReferrerPool.toLocaleString()}
                      </td>
                      <td style={{ ...tdStyle, fontWeight: 900, color: "#0f766e" }}>
                        ¥{totalOperatorPool.toLocaleString()}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </main>
      </div>

      {/* Person Detail Slide-over Drawer */}
      {selectedUserId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="個人詳細"
          onClick={closeUserDetail}
          className="crm-drawer-backdrop"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="crm-drawer-panel"
          >
            <AdminUserDetailView
              userId={selectedUserId}
              onSelectUser={openUserDetail}
              onClose={closeUserDetail}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export default function OperatorCrmSystemPage() {
  return (
    <RoleGuard requiredRole="admin" theme="light" nextPath="/admin">
      <OperatorCrmContent />
    </RoleGuard>
  );
}
