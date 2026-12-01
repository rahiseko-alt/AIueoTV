"use client";

import React, { useState, useMemo } from "react";
import {
  Users,
  Film,
  Share2,
  CreditCard,
  Search,
  Download,
  ExternalLink,
} from "lucide-react";
import { usePlatform } from "@/context/PlatformContext";

type CrmModule = "customers" | "players" | "referrers" | "ledger";

interface CustomerCrmRow {
  id: string;
  name: string;
  email: string;
  inflow: "紹介経由" | "直接流入";
  referrerName: string;
  watchMinutes: number;
  status: "継続中" | "解約済";
  joinedDate: string;
  fee: number;
  playerCut: number;
  referrerCut: number;
  operatorCut: number;
}

const INITIAL_CRM_CUSTOMERS: CustomerCrmRow[] = [
  {
    id: "CUS-1001",
    name: "佐藤 健太",
    email: "k.sato@example.jp",
    inflow: "紹介経由",
    referrerName: "鈴木 アオイ",
    watchMinutes: 142,
    status: "継続中",
    joinedDate: "2026-09-02",
    fee: 1000,
    playerCut: 600,
    referrerCut: 200,
    operatorCut: 200,
  },
  {
    id: "CUS-1002",
    name: "高橋 翔",
    email: "sho.takahashi@example.jp",
    inflow: "紹介経由",
    referrerName: "町工場バンド『鉄と火花』",
    watchMinutes: 98,
    status: "継続中",
    joinedDate: "2026-10-10",
    fee: 1000,
    playerCut: 600,
    referrerCut: 200,
    operatorCut: 200,
  },
  {
    id: "CUS-1003",
    name: "山本 彩花",
    email: "ayaka.y@example.jp",
    inflow: "直接流入",
    referrerName: "—",
    watchMinutes: 215,
    status: "継続中",
    joinedDate: "2026-10-19",
    fee: 1000,
    playerCut: 600,
    referrerCut: 0,
    operatorCut: 400,
  },
  {
    id: "CUS-1004",
    name: "伊藤 美咲",
    email: "misaki.ito@example.jp",
    inflow: "紹介経由",
    referrerName: "鈴木 アオイ",
    watchMinutes: 64,
    status: "継続中",
    joinedDate: "2026-11-18",
    fee: 1000,
    playerCut: 600,
    referrerCut: 200,
    operatorCut: 200,
  },
  {
    id: "CUS-1005",
    name: "渡辺 裕太",
    email: "y.watanabe@example.jp",
    inflow: "紹介経由",
    referrerName: "田中 キュレーター",
    watchMinutes: 110,
    status: "継続中",
    joinedDate: "2026-11-24",
    fee: 1000,
    playerCut: 600,
    referrerCut: 200,
    operatorCut: 200,
  },
  {
    id: "CUS-1006",
    name: "中村 恒一",
    email: "k.nakamura@example.jp",
    inflow: "直接流入",
    referrerName: "—",
    watchMinutes: 85,
    status: "継続中",
    joinedDate: "2026-11-29",
    fee: 1000,
    playerCut: 600,
    referrerCut: 0,
    operatorCut: 400,
  },
  {
    id: "CUS-1007",
    name: "小林 直樹",
    email: "n.kobayashi@example.jp",
    inflow: "紹介経由",
    referrerName: "鈴木 アオイ",
    watchMinutes: 12,
    status: "解約済",
    joinedDate: "2026-08-14",
    fee: 0,
    playerCut: 0,
    referrerCut: 0,
    operatorCut: 0,
  },
];

interface ReferrerCrmRow {
  id: string;
  name: string;
  type: "紹介専用" | "プレイヤー兼任";
  totalInvited: number;
  activeCount: number;
  churnedCount: number;
  monthlyPayout: number;
  bankStatus: "登録済" | "未登録";
}

const INITIAL_CRM_REFERRERS: ReferrerCrmRow[] = [
  {
    id: "REF-01",
    name: "鈴木 アオイ",
    type: "紹介専用",
    totalInvited: 3,
    activeCount: 2,
    churnedCount: 1,
    monthlyPayout: 400,
    bankStatus: "登録済",
  },
  {
    id: "REF-02",
    name: "田中 キュレーター",
    type: "紹介専用",
    totalInvited: 1,
    activeCount: 1,
    churnedCount: 0,
    monthlyPayout: 200,
    bankStatus: "登録済",
  },
  {
    id: "PL-03",
    name: "町工場バンド『鉄と火花』",
    type: "プレイヤー兼任",
    totalInvited: 1,
    activeCount: 1,
    churnedCount: 0,
    monthlyPayout: 200,
    bankStatus: "登録済",
  },
];

const NAV_ITEMS: { key: CrmModule; label: string; shortLabel: string; icon: React.ComponentType<{ size?: number }> }[] = [
  { key: "customers", label: "顧客管理", shortLabel: "顧客", icon: Users },
  { key: "players", label: "プレイヤー分配", shortLabel: "プレイヤー", icon: Film },
  { key: "referrers", label: "紹介者報酬", shortLabel: "紹介者", icon: Share2 },
  { key: "ledger", label: "月次仕訳", shortLabel: "仕訳", icon: CreditCard },
];

export default function OperatorCrmSystemPage() {
  const { programs, players } = usePlatform();

  const [activeModule, setActiveModule] = useState<CrmModule>("customers");
  const [customerSearch, setCustomerSearch] = useState("");
  const [inflowFilter, setInflowFilter] = useState<"ALL" | "紹介経由" | "直接流入">("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "継続中" | "解約済">("ALL");
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const activeCustomers = INITIAL_CRM_CUSTOMERS.filter((c) => c.status === "継続中");
  const referredActiveCount = activeCustomers.filter((c) => c.inflow === "紹介経由").length;
  const directActiveCount = activeCustomers.filter((c) => c.inflow === "直接流入").length;

  const totalRevenue = activeCustomers.length * 1000;
  const totalPlayerPool = activeCustomers.length * 600;
  const totalReferrerPool = referredActiveCount * 200;
  const totalOperatorPool = referredActiveCount * 200 + directActiveCount * 400;

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    return INITIAL_CRM_CUSTOMERS.filter((c) => {
      if (inflowFilter !== "ALL" && c.inflow !== inflowFilter) return false;
      if (statusFilter !== "ALL" && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.id.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.referrerName.toLowerCase().includes(q)
      );
    });
  }, [customerSearch, inflowFilter, statusFilter]);

  const totalPlatformWatchMinutes = programs.reduce((acc, p) => acc + p.totalWatchMinutes, 0) || 1;
  const playerPayoutRows = useMemo(() => {
    return players.map((pl) => {
      const plPrograms = programs.filter((p) => p.playerId === pl.id);
      const watchMins = plPrograms.reduce((acc, p) => acc + p.totalWatchMinutes, 0);
      const shareRatio = watchMins / totalPlatformWatchMinutes;
      const watchPayout = Math.round(totalPlayerPool * shareRatio);
      const selfRefRow = INITIAL_CRM_REFERRERS.find((r) => r.name === pl.name);
      const selfRefPayout = selfRefRow ? selfRefRow.monthlyPayout : 0;
      return {
        id: pl.id,
        name: pl.name,
        programCount: plPrograms.length,
        watchMinutes: watchMins,
        sharePct: (shareRatio * 100).toFixed(1),
        watchPayout,
        selfRefPayout,
        totalPayout: watchPayout + selfRefPayout,
      };
    });
  }, [players, programs, totalPlatformWatchMinutes, totalPlayerPool]);

  const handleCsvExport = () => {
    setExportNotice("CSVを出力しました");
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
              <div style={{ fontSize: "14px", fontWeight: 800, color: "#ffffff" }}>AIUEO CRM</div>
              <div style={{ fontSize: "11px", color: "#94a3b8" }}>運営管理</div>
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

        <a
          href="/"
          target="_blank"
          rel="noopener noreferrer"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "9px 12px",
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
            <span style={{ fontSize: "14px", fontWeight: 800, color: "#ffffff" }}>AIUEO CRM</span>
          </div>

          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              fontSize: "12px",
              fontWeight: 600,
              color: "#cbd5e1",
              padding: "4px 9px",
              borderRadius: "5px",
              border: "1px solid #334155",
            }}
          >
            <span>配信サイト</span>
            <ExternalLink size={12} />
          </a>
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

          {/* 1. 顧客管理 */}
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
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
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

              <div className="crm-table-wrap">
                <table style={{ width: "100%", borderCollapse: "collapse", minWidth: "680px" }}>
                  <thead>
                    <tr>
                      <th style={thStyle}>ID</th>
                      <th style={thStyle}>顧客名</th>
                      <th style={thStyle}>状態</th>
                      <th style={thStyle}>経路</th>
                      <th style={thStyle}>紹介者</th>
                      <th style={thStyle}>視聴</th>
                      <th style={thStyle}>分配 (P / 紹 / 運)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCustomers.map((c) => (
                      <tr key={c.id}>
                        <td style={{ ...tdStyle, fontFamily: "monospace", color: "#64748b" }}>{c.id}</td>
                        <td style={{ ...tdStyle, fontWeight: 700 }}>{c.name}</td>
                        <td style={tdStyle}>
                          <span
                            style={{
                              padding: "2px 8px",
                              borderRadius: "999px",
                              fontSize: "11.5px",
                              fontWeight: 700,
                              backgroundColor: c.status === "継続中" ? "#dcfce7" : "#f1f5f9",
                              color: c.status === "継続中" ? "#166534" : "#64748b",
                            }}
                          >
                            {c.status}
                          </span>
                        </td>
                        <td style={tdStyle}>
                          <span
                            style={{
                              padding: "2px 8px",
                              borderRadius: "4px",
                              fontSize: "11.5px",
                              fontWeight: 700,
                              backgroundColor: c.inflow === "紹介経由" ? "#eff6ff" : "#fef3c7",
                              color: c.inflow === "紹介経由" ? "#1d4ed8" : "#92400e",
                            }}
                          >
                            {c.inflow}
                          </span>
                        </td>
                        <td style={tdStyle}>{c.referrerName}</td>
                        <td style={{ ...tdStyle, fontWeight: 700 }}>{c.watchMinutes}分</td>
                        <td style={{ ...tdStyle, fontFamily: "monospace", fontSize: "12px" }}>
                          {c.status === "継続中"
                            ? `¥${c.playerCut} / ¥${c.referrerCut} / ¥${c.operatorCut}`
                            : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* 2. プレイヤー分配 */}
          {activeModule === "players" && (
            <section
              style={{
                backgroundColor: "#ffffff",
                border: "1px solid #e2e8f0",
                borderRadius: "8px",
                overflow: "hidden",
              }}
            >
              <div className="crm-table-wrap">
                <table style={{ width: "100%", borderCollapse: "collapse", minWidth: "620px" }}>
                  <thead>
                    <tr>
                      <th style={thStyle}>プレイヤー</th>
                      <th style={thStyle}>番組数</th>
                      <th style={thStyle}>視聴時間</th>
                      <th style={thStyle}>シェア</th>
                      <th style={thStyle}>60%分配</th>
                      <th style={thStyle}>紹介20%</th>
                      <th style={thStyle}>支払計</th>
                    </tr>
                  </thead>
                  <tbody>
                    {playerPayoutRows.map((pl) => (
                      <tr key={pl.id}>
                        <td style={{ ...tdStyle, fontWeight: 700 }}>{pl.name}</td>
                        <td style={tdStyle}>{pl.programCount}本</td>
                        <td style={tdStyle}>{pl.watchMinutes.toLocaleString()}分</td>
                        <td style={{ ...tdStyle, fontWeight: 700, color: "#1d4ed8" }}>{pl.sharePct}%</td>
                        <td style={tdStyle}>¥{pl.watchPayout.toLocaleString()}</td>
                        <td style={tdStyle}>¥{pl.selfRefPayout.toLocaleString()}</td>
                        <td style={{ ...tdStyle, fontWeight: 800 }}>¥{pl.totalPayout.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* 3. 紹介者報酬 */}
          {activeModule === "referrers" && (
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
                      <th style={thStyle}>紹介者</th>
                      <th style={thStyle}>区分</th>
                      <th style={thStyle}>継続中</th>
                      <th style={thStyle}>解約</th>
                      <th style={thStyle}>当月報酬</th>
                      <th style={thStyle}>口座</th>
                    </tr>
                  </thead>
                  <tbody>
                    {INITIAL_CRM_REFERRERS.map((r) => (
                      <tr key={r.id}>
                        <td style={{ ...tdStyle, fontWeight: 700 }}>{r.name}</td>
                        <td style={tdStyle}>{r.type}</td>
                        <td style={{ ...tdStyle, fontWeight: 800, color: "#166534" }}>{r.activeCount}名</td>
                        <td style={{ ...tdStyle, color: "#64748b" }}>{r.churnedCount}名</td>
                        <td style={{ ...tdStyle, fontWeight: 800 }}>¥{r.monthlyPayout.toLocaleString()}</td>
                        <td style={tdStyle}>{r.bankStatus}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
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
    </div>
  );
}
