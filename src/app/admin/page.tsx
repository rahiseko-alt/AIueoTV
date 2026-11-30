"use client";

import React, { useState, useMemo } from "react";
import {
  Users,
  Film,
  Share2,
  CreditCard,
  Search,
  Download,
  CheckCircle2,
  AlertCircle,
  Building2,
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
  topWatchedPlayer: string;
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
    referrerName: "鈴木 アオイ (REF-01)",
    watchMinutes: 142,
    topWatchedPlayer: "劇団ノーネーム・タカシ",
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
    referrerName: "町工場バンド『鉄と火花』 (PL-03)",
    watchMinutes: 98,
    topWatchedPlayer: "町工場バンド『鉄と火花』",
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
    referrerName: "—（直接流入）",
    watchMinutes: 215,
    topWatchedPlayer: "深夜ラジオのミナミ",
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
    referrerName: "鈴木 アオイ (REF-01)",
    watchMinutes: 64,
    topWatchedPlayer: "深夜ラジオのミナミ",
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
    referrerName: "田中 キュレーター (REF-02)",
    watchMinutes: 110,
    topWatchedPlayer: "路地裏マジック・KEN",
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
    referrerName: "—（直接流入）",
    watchMinutes: 85,
    topWatchedPlayer: "料理研究見習い・ハルカ",
    status: "継続中",
    joinedDate: "2026-11-25",
    fee: 1000,
    playerCut: 600,
    referrerCut: 0,
    operatorCut: 400,
  },
  {
    id: "CUS-1007",
    name: "小林 誠",
    email: "m.kobayashi@example.jp",
    inflow: "紹介経由",
    referrerName: "鈴木 アオイ (REF-01)",
    watchMinutes: 0,
    topWatchedPlayer: "—",
    status: "解約済",
    joinedDate: "2026-08-14",
    fee: 0,
    playerCut: 0,
    referrerCut: 0,
    operatorCut: 0,
  },
];

export default function OperatorCrmSite() {
  const { programs, players } = usePlatform();

  const [activeModule, setActiveModule] = useState<CrmModule>("customers");
  const [searchQuery, setSearchQuery] = useState("");
  const [inflowFilter, setInflowFilter] = useState<"ALL" | "紹介経由" | "直接流入">("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "継続中" | "解約済">("継続中");
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const activeCustomers = useMemo(
    () => INITIAL_CRM_CUSTOMERS.filter((c) => c.status === "継続中"),
    []
  );

  const filteredCustomers = useMemo(() => {
    return INITIAL_CRM_CUSTOMERS.filter((c) => {
      if (inflowFilter !== "ALL" && c.inflow !== inflowFilter) return false;
      if (statusFilter !== "ALL" && c.status !== statusFilter) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        c.name.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.referrerName.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, inflowFilter, statusFilter]);

  // Financial aggregates from active customers
  const financialTotals = useMemo(() => {
    const gross = activeCustomers.reduce((sum, c) => sum + c.fee, 0);
    const playerPool = activeCustomers.reduce((sum, c) => sum + c.playerCut, 0);
    const referrerPool = activeCustomers.reduce((sum, c) => sum + c.referrerCut, 0);
    const operatorNet = activeCustomers.reduce((sum, c) => sum + c.operatorCut, 0);
    const referredCount = activeCustomers.filter((c) => c.inflow === "紹介経由").length;
    const directCount = activeCustomers.filter((c) => c.inflow === "直接流入").length;
    return {
      activeCount: activeCustomers.length,
      referredCount,
      directCount,
      gross,
      playerPool,
      referrerPool,
      operatorNet,
    };
  }, [activeCustomers]);

  // Player payout ledger rows
  const playerPayoutRows = useMemo(() => {
    const totalPlatformWatch = programs.reduce((acc, p) => acc + p.totalWatchMinutes, 0);
    return players.map((pl) => {
      const playerProgs = programs.filter((p) => p.playerId === pl.id);
      const watchMins = playerProgs.reduce((acc, p) => acc + p.totalWatchMinutes, 0);
      const shareRatio = totalPlatformWatch > 0 ? watchMins / totalPlatformWatch : 0;
      const watchPayout = Math.round(financialTotals.playerPool * shareRatio);
      const selfReferrals = activeCustomers.filter((c) => c.referrerName.includes(pl.name)).length;
      const referralBonus = selfReferrals * 200;
      return {
        id: pl.id.toUpperCase(),
        name: pl.name,
        handle: pl.handle,
        programCount: playerProgs.length,
        watchMins,
        sharePct: (shareRatio * 100).toFixed(1),
        watchPayout,
        selfReferrals,
        referralBonus,
        totalPayout: watchPayout + referralBonus,
      };
    });
  }, [players, programs, financialTotals.playerPool, activeCustomers]);

  // Referrer CRM rows
  const referrerCrmRows = [
    {
      id: "REF-01",
      name: "鈴木 アオイ",
      type: "紹介のみ（番組なし）",
      totalInvited: 3,
      aliveCount: 2,
      churnedCount: 1,
      monthlyPayout: 400,
      bankStatus: "口座確認済",
    },
    {
      id: "REF-02",
      name: "田中 キュレーター",
      type: "紹介のみ（番組なし）",
      totalInvited: 1,
      aliveCount: 1,
      churnedCount: 0,
      monthlyPayout: 200,
      bankStatus: "口座確認済",
    },
    {
      id: "PL-03",
      name: "町工場バンド『鉄と火花』",
      type: "プレイヤー兼紹介者",
      totalInvited: 1,
      aliveCount: 1,
      churnedCount: 0,
      monthlyPayout: 200,
      bankStatus: "口座確認済",
    },
  ];

  const handleExportCsv = (label: string) => {
    setExportNotice(`${label}データをCSV出力しました（2026年12月度_確定台帳.csv）`);
    setTimeout(() => setExportNotice(null), 3500);
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "grid",
        gridTemplateColumns: "250px 1fr",
        backgroundColor: "#f1f5f9",
        color: "#0f172a",
        fontFamily:
          '-apple-system, BlinkMacSystemFont, "Segoe UI", "Hiragino Kaku Gothic ProN", "Hiragino Sans", Meiryo, sans-serif',
      }}
    >
      {/* Left Enterprise CRM Sidebar */}
      <aside
        style={{
          backgroundColor: "#0f172a",
          color: "#f8fafc",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "20px 14px",
          borderRight: "1px solid #1e293b",
        }}
      >
        <div>
          {/* CRM System Title */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              padding: "6px 10px 18px",
              borderBottom: "1px solid #1e293b",
              marginBottom: "16px",
            }}
          >
            <div
              style={{
                width: "34px",
                height: "34px",
                borderRadius: "6px",
                backgroundColor: "#2563eb",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 900,
                fontSize: "14px",
                color: "#ffffff",
              }}
            >
              CRM
            </div>
            <div>
              <div style={{ fontSize: "14px", fontWeight: 800, letterSpacing: "-0.01em" }}>
                AIUEO Cloud CRM
              </div>
              <div style={{ fontSize: "11px", color: "#94a3b8" }}>
                運営基幹システム v2.4
              </div>
            </div>
          </div>

          <div
            style={{
              fontSize: "11px",
              fontWeight: 700,
              color: "#64748b",
              padding: "0 10px 8px",
              textTransform: "uppercase",
              letterSpacing: "0.05em",
            }}
          >
            データベース・台帳管理
          </div>

          <nav style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
            {[
              {
                key: "customers",
                label: "顧客（視聴者）管理",
                icon: <Users size={16} />,
                badge: `${financialTotals.activeCount}名`,
              },
              {
                key: "players",
                label: "プレイヤー・60%分配管理",
                icon: <Film size={16} />,
                badge: `${players.length}組`,
              },
              {
                key: "referrers",
                label: "紹介者・20%報酬管理",
                icon: <Share2 size={16} />,
                badge: `${referrerCrmRows.length}名`,
              },
              {
                key: "ledger",
                label: "月次売上・分配仕訳台帳",
                icon: <CreditCard size={16} />,
                badge: "確定",
              },
            ].map((item) => {
              const active = activeModule === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveModule(item.key as CrmModule)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    width: "100%",
                    padding: "10px 12px",
                    borderRadius: "6px",
                    border: "none",
                    backgroundColor: active ? "#2563eb" : "transparent",
                    color: active ? "#ffffff" : "#cbd5e1",
                    fontSize: "13px",
                    fontWeight: active ? 700 : 500,
                    cursor: "pointer",
                    textAlign: "left",
                  }}
                >
                  <span style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    {item.icon}
                    <span>{item.label}</span>
                  </span>
                  <span
                    style={{
                      fontSize: "11px",
                      padding: "1px 7px",
                      borderRadius: "999px",
                      backgroundColor: active ? "rgba(255,255,255,0.2)" : "#1e293b",
                      color: active ? "#fff" : "#94a3b8",
                    }}
                  >
                    {item.badge}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom External System Links */}
        <div
          style={{
            borderTop: "1px solid #1e293b",
            paddingTop: "14px",
            display: "flex",
            flexDirection: "column",
            gap: "6px",
            fontSize: "12px",
          }}
        >
          <div style={{ fontSize: "11px", color: "#64748b", padding: "0 8px 4px", fontWeight: 700 }}>
            外部フロント画面確認
          </div>
          <a
            href="/"
            target="_blank"
            rel="noopener"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "7px 10px",
              borderRadius: "5px",
              color: "#94a3b8",
              backgroundColor: "#1e293b",
            }}
          >
            <span>客用配信サイト (/)</span>
            <ExternalLink size={13} />
          </a>
          <a
            href="/studio"
            target="_blank"
            rel="noopener"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "7px 10px",
              borderRadius: "5px",
              color: "#94a3b8",
              backgroundColor: "#1e293b",
            }}
          >
            <span>プレイヤースタジオ (/studio)</span>
            <ExternalLink size={13} />
          </a>
          <a
            href="/partner"
            target="_blank"
            rel="noopener"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "7px 10px",
              borderRadius: "5px",
              color: "#94a3b8",
              backgroundColor: "#1e293b",
            }}
          >
            <span>紹介者ポータル (/partner)</span>
            <ExternalLink size={13} />
          </a>
        </div>
      </aside>

      {/* Right CRM Workspace */}
      <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
        {/* CRM Top Utility Bar */}
        <header
          style={{
            height: "60px",
            backgroundColor: "#ffffff",
            borderBottom: "1px solid #e2e8f0",
            padding: "0 28px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <Building2 size={18} color="#2563eb" />
            <span style={{ fontWeight: 800, fontSize: "15px", color: "#0f172a" }}>
              アイウエオTV 運営CRM（顧客・契約・収益分配管理システム）
            </span>
            <span
              style={{
                fontSize: "11.5px",
                padding: "2px 8px",
                borderRadius: "4px",
                backgroundColor: "#dbeafe",
                color: "#1d4ed8",
                fontWeight: 700,
              }}
            >
              2026年12月度 稼働中
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <button
              type="button"
              onClick={() => handleExportCsv(activeModule)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                padding: "7px 14px",
                borderRadius: "6px",
                border: "1px solid #cbd5e1",
                backgroundColor: "#ffffff",
                color: "#334155",
                fontSize: "12.5px",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              <Download size={14} />
              <span>CSVエクスポート</span>
            </button>
            <div
              style={{
                fontSize: "12.5px",
                fontWeight: 700,
                color: "#475569",
                padding: "6px 12px",
                backgroundColor: "#f8fafc",
                border: "1px solid #e2e8f0",
                borderRadius: "6px",
              }}
            >
              管理者: 本部アカウント
            </div>
          </div>
        </header>

        {exportNotice && (
          <div
            style={{
              margin: "16px 28px 0",
              padding: "10px 16px",
              backgroundColor: "#dcfce7",
              border: "1px solid #86efac",
              color: "#166534",
              borderRadius: "6px",
              fontSize: "13px",
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              gap: "8px",
            }}
          >
            <CheckCircle2 size={16} />
            <span>{exportNotice}</span>
          </div>
        )}

        {/* Top 4 Financial KPI Strip */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(4, 1fr)",
            gap: "16px",
            padding: "22px 28px 6px",
          }}
        >
          <div
            style={{
              backgroundColor: "#ffffff",
              border: "1px solid #e2e8f0",
              borderRadius: "8px",
              padding: "16px 18px",
            }}
          >
            <div style={{ fontSize: "12px", color: "#64748b", fontWeight: 700 }}>
              有効課金会員数（月額 ¥1,000）
            </div>
            <div style={{ fontSize: "24px", fontWeight: 900, color: "#0f172a", marginTop: "4px" }}>
              {financialTotals.activeCount} 名
            </div>
            <div style={{ fontSize: "12px", color: "#475569", marginTop: "4px" }}>
              紹介経由: {financialTotals.referredCount}名 / 直接流入: {financialTotals.directCount}名
            </div>
          </div>

          <div
            style={{
              backgroundColor: "#ffffff",
              border: "1px solid #e2e8f0",
              borderRadius: "8px",
              padding: "16px 18px",
            }}
          >
            <div style={{ fontSize: "12px", color: "#64748b", fontWeight: 700 }}>
              プレイヤー分配原資（60%枠）
            </div>
            <div style={{ fontSize: "24px", fontWeight: 900, color: "#d97706", marginTop: "4px" }}>
              ¥{financialTotals.playerPool.toLocaleString()}
            </div>
            <div style={{ fontSize: "12px", color: "#475569", marginTop: "4px" }}>
              全会員1人あたり ¥600（視聴時間按分）
            </div>
          </div>

          <div
            style={{
              backgroundColor: "#ffffff",
              border: "1px solid #e2e8f0",
              borderRadius: "8px",
              padding: "16px 18px",
            }}
          >
            <div style={{ fontSize: "12px", color: "#64748b", fontWeight: 700 }}>
              紹介者報酬原資（紹介経由 20%枠）
            </div>
            <div style={{ fontSize: "24px", fontWeight: 900, color: "#059669", marginTop: "4px" }}>
              ¥{financialTotals.referrerPool.toLocaleString()}
            </div>
            <div style={{ fontSize: "12px", color: "#475569", marginTop: "4px" }}>
              紹介経由 {financialTotals.referredCount}名 × ¥200（直接流入は¥0）
            </div>
          </div>

          <div
            style={{
              backgroundColor: "#ffffff",
              border: "1px solid #e2e8f0",
              borderRadius: "8px",
              padding: "16px 18px",
            }}
          >
            <div style={{ fontSize: "12px", color: "#64748b", fontWeight: 700 }}>
              運営純収益（紹介20% / 直接40%）
            </div>
            <div style={{ fontSize: "24px", fontWeight: 900, color: "#2563eb", marginTop: "4px" }}>
              ¥{financialTotals.operatorNet.toLocaleString()}
            </div>
            <div style={{ fontSize: "12px", color: "#475569", marginTop: "4px" }}>
              紹介¥200×{financialTotals.referredCount} + 直接¥400×{financialTotals.directCount}
            </div>
          </div>
        </div>

        {/* Main CRM Data Table Area */}
        <main style={{ padding: "16px 28px 48px", flex: 1 }}>
          {/* =================================================================
              MODULE 1: 顧客（視聴者）管理テーブル
             ================================================================= */}
          {activeModule === "customers" && (
            <div
              style={{
                backgroundColor: "#ffffff",
                border: "1px solid #e2e8f0",
                borderRadius: "8px",
                overflow: "hidden",
              }}
            >
              {/* Filter & Search Toolbar */}
              <div
                style={{
                  padding: "14px 18px",
                  borderBottom: "1px solid #e2e8f0",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "12px",
                  flexWrap: "wrap",
                }}
              >
                <div style={{ position: "relative", flex: "1 1 280px", maxWidth: "380px" }}>
                  <Search
                    size={15}
                    color="#64748b"
                    style={{ position: "absolute", left: "11px", top: "50%", transform: "translateY(-50%)" }}
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="顧客ID・氏名・メール・紹介者で検索..."
                    style={{
                      width: "100%",
                      padding: "7px 12px 7px 34px",
                      border: "1px solid #cbd5e1",
                      borderRadius: "6px",
                      fontSize: "13px",
                      color: "#0f172a",
                    }}
                  />
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <span style={{ fontSize: "12px", color: "#64748b", fontWeight: 700 }}>流入経路:</span>
                  {(["ALL", "紹介経由", "直接流入"] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setInflowFilter(f)}
                      style={{
                        padding: "5px 11px",
                        borderRadius: "5px",
                        border: "1px solid #cbd5e1",
                        backgroundColor: inflowFilter === f ? "#0f172a" : "#ffffff",
                        color: inflowFilter === f ? "#ffffff" : "#334155",
                        fontSize: "12px",
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      {f === "ALL" ? "すべて" : f}
                    </button>
                  ))}

                  <span style={{ fontSize: "12px", color: "#64748b", fontWeight: 700, marginLeft: "8px" }}>
                    契約状態:
                  </span>
                  {(["継続中", "ALL", "解約済"] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatusFilter(st)}
                      style={{
                        padding: "5px 11px",
                        borderRadius: "5px",
                        border: "1px solid #cbd5e1",
                        backgroundColor: statusFilter === st ? "#2563eb" : "#ffffff",
                        color: statusFilter === st ? "#ffffff" : "#334155",
                        fontSize: "12px",
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      {st === "ALL" ? "全履歴" : st}
                    </button>
                  ))}
                </div>
              </div>

              {/* CRM Data Table */}
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
                  <thead>
                    <tr
                      style={{
                        backgroundColor: "#f8fafc",
                        borderBottom: "1px solid #e2e8f0",
                        textAlign: "left",
                        color: "#475569",
                        fontSize: "12px",
                      }}
                    >
                      <th style={{ padding: "11px 16px" }}>顧客ID</th>
                      <th style={{ padding: "11px 16px" }}>氏名 / メール</th>
                      <th style={{ padding: "11px 16px" }}>契約状態</th>
                      <th style={{ padding: "11px 16px" }}>流入経路</th>
                      <th style={{ padding: "11px 16px" }}>紐付け紹介者</th>
                      <th style={{ padding: "11px 16px" }}>当月視聴時間</th>
                      <th style={{ padding: "11px 16px" }}>プレイヤー60%</th>
                      <th style={{ padding: "11px 16px" }}>紹介者20%</th>
                      <th style={{ padding: "11px 16px" }}>運営20/40%</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCustomers.map((c) => (
                      <tr key={c.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                        <td style={{ padding: "12px 16px", fontFamily: "monospace", fontWeight: 700, color: "#334155" }}>
                          {c.id}
                        </td>
                        <td style={{ padding: "12px 16px" }}>
                          <div style={{ fontWeight: 700, color: "#0f172a" }}>{c.name}</div>
                          <div style={{ fontSize: "11.5px", color: "#64748b" }}>{c.email}</div>
                        </td>
                        <td style={{ padding: "12px 16px" }}>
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
                        <td style={{ padding: "12px 16px" }}>
                          <span
                            style={{
                              padding: "2px 8px",
                              borderRadius: "4px",
                              fontSize: "11.5px",
                              fontWeight: 700,
                              backgroundColor: c.inflow === "紹介経由" ? "#ede9fe" : "#e0f2fe",
                              color: c.inflow === "紹介経由" ? "#6d28d9" : "#0369a1",
                            }}
                          >
                            {c.inflow}
                          </span>
                        </td>
                        <td style={{ padding: "12px 16px", color: "#334155", fontWeight: 600 }}>
                          {c.referrerName}
                        </td>
                        <td style={{ padding: "12px 16px" }}>
                          <div style={{ fontWeight: 700 }}>{c.watchMinutes} 分</div>
                          <div style={{ fontSize: "11px", color: "#64748b" }}>主視聴: {c.topWatchedPlayer}</div>
                        </td>
                        <td style={{ padding: "12px 16px", fontWeight: 700, color: "#b45309" }}>
                          ¥{c.playerCut}
                        </td>
                        <td style={{ padding: "12px 16px", fontWeight: 700, color: "#059669" }}>
                          ¥{c.referrerCut}
                        </td>
                        <td style={{ padding: "12px 16px", fontWeight: 800, color: "#1d4ed8" }}>
                          ¥{c.operatorCut}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* =================================================================
              MODULE 2: プレイヤー・60%分配管理テーブル
             ================================================================= */}
          {activeModule === "players" && (
            <div
              style={{
                backgroundColor: "#ffffff",
                border: "1px solid #e2e8f0",
                borderRadius: "8px",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  padding: "14px 18px",
                  borderBottom: "1px solid #e2e8f0",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <div style={{ fontWeight: 800, fontSize: "14px" }}>
                  プレイヤー別 視聴時間シェア＆60%枠支払台帳
                </div>
                <span style={{ fontSize: "12px", color: "#64748b" }}>
                  プレイヤー分配原資合計: ¥{financialTotals.playerPool.toLocaleString()}
                </span>
              </div>

              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
                  <thead>
                    <tr
                      style={{
                        backgroundColor: "#f8fafc",
                        borderBottom: "1px solid #e2e8f0",
                        textAlign: "left",
                        color: "#475569",
                        fontSize: "12px",
                      }}
                    >
                      <th style={{ padding: "11px 16px" }}>プレイヤーID</th>
                      <th style={{ padding: "11px 16px" }}>プレイヤー名</th>
                      <th style={{ padding: "11px 16px" }}>登録番組数</th>
                      <th style={{ padding: "11px 16px" }}>累計視聴時間</th>
                      <th style={{ padding: "11px 16px" }}>視聴時間シェア</th>
                      <th style={{ padding: "11px 16px" }}>60%視聴枠分配金</th>
                      <th style={{ padding: "11px 16px" }}>自己紹介20%枠</th>
                      <th style={{ padding: "11px 16px" }}>当月支払総額</th>
                    </tr>
                  </thead>
                  <tbody>
                    {playerPayoutRows.map((row) => (
                      <tr key={row.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                        <td style={{ padding: "12px 16px", fontFamily: "monospace", fontWeight: 700 }}>
                          {row.id}
                        </td>
                        <td style={{ padding: "12px 16px" }}>
                          <div style={{ fontWeight: 700, color: "#0f172a" }}>{row.name}</div>
                          <div style={{ fontSize: "11.5px", color: "#64748b" }}>{row.handle}</div>
                        </td>
                        <td style={{ padding: "12px 16px", fontWeight: 600 }}>{row.programCount} 番組</td>
                        <td style={{ padding: "12px 16px", fontWeight: 700 }}>
                          {row.watchMins.toLocaleString()} 分
                        </td>
                        <td style={{ padding: "12px 16px", fontWeight: 700, color: "#2563eb" }}>
                          {row.sharePct}%
                        </td>
                        <td style={{ padding: "12px 16px", fontWeight: 700, color: "#b45309" }}>
                          ¥{row.watchPayout.toLocaleString()}
                        </td>
                        <td style={{ padding: "12px 16px", fontWeight: 700, color: "#059669" }}>
                          ¥{row.referralBonus.toLocaleString()} ({row.selfReferrals}名)
                        </td>
                        <td style={{ padding: "12px 16px", fontWeight: 900, color: "#0f172a" }}>
                          ¥{row.totalPayout.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* =================================================================
              MODULE 3: 紹介者・20%報酬管理テーブル
             ================================================================= */}
          {activeModule === "referrers" && (
            <div
              style={{
                backgroundColor: "#ffffff",
                border: "1px solid #e2e8f0",
                borderRadius: "8px",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  padding: "14px 18px",
                  borderBottom: "1px solid #e2e8f0",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <div style={{ fontWeight: 800, fontSize: "14px" }}>
                  紹介者（アフィリエイト）継続会員数＆20%報酬支払台帳
                </div>
                <span style={{ fontSize: "12px", color: "#64748b" }}>
                  ※プレイヤー紹介（スカウト報酬）対象外・視聴者継続分のみ計上
                </span>
              </div>

              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
                  <thead>
                    <tr
                      style={{
                        backgroundColor: "#f8fafc",
                        borderBottom: "1px solid #e2e8f0",
                        textAlign: "left",
                        color: "#475569",
                        fontSize: "12px",
                      }}
                    >
                      <th style={{ padding: "11px 16px" }}>紹介者ID</th>
                      <th style={{ padding: "11px 16px" }}>紹介者名</th>
                      <th style={{ padding: "11px 16px" }}>参加区分</th>
                      <th style={{ padding: "11px 16px" }}>累計招待数</th>
                      <th style={{ padding: "11px 16px" }}>現在継続中（生きてる会員）</th>
                      <th style={{ padding: "11px 16px" }}>解約済</th>
                      <th style={{ padding: "11px 16px" }}>当月支払予定（継続×¥200）</th>
                      <th style={{ padding: "11px 16px" }}>口座状態</th>
                    </tr>
                  </thead>
                  <tbody>
                    {referrerCrmRows.map((r) => (
                      <tr key={r.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                        <td style={{ padding: "12px 16px", fontFamily: "monospace", fontWeight: 700 }}>
                          {r.id}
                        </td>
                        <td style={{ padding: "12px 16px", fontWeight: 700, color: "#0f172a" }}>{r.name}</td>
                        <td style={{ padding: "12px 16px", color: "#475569" }}>{r.type}</td>
                        <td style={{ padding: "12px 16px" }}>{r.totalInvited} 名</td>
                        <td style={{ padding: "12px 16px", fontWeight: 800, color: "#059669" }}>
                          {r.aliveCount} 名
                        </td>
                        <td style={{ padding: "12px 16px", color: "#94a3b8" }}>{r.churnedCount} 名</td>
                        <td style={{ padding: "12px 16px", fontWeight: 900, color: "#0f172a" }}>
                          ¥{r.monthlyPayout.toLocaleString()}
                        </td>
                        <td style={{ padding: "12px 16px" }}>
                          <span
                            style={{
                              padding: "2px 8px",
                              borderRadius: "999px",
                              fontSize: "11.5px",
                              fontWeight: 700,
                              backgroundColor: "#dcfce7",
                              color: "#166534",
                            }}
                          >
                            {r.bankStatus}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* =================================================================
              MODULE 4: 月次売上・分配仕訳台帳
             ================================================================= */}
          {activeModule === "ledger" && (
            <div
              style={{
                backgroundColor: "#ffffff",
                border: "1px solid #e2e8f0",
                borderRadius: "8px",
                padding: "22px",
              }}
            >
              <h2 style={{ fontSize: "15px", fontWeight: 800, marginBottom: "14px" }}>
                月次収益分配ルール・仕訳マスタ（月額 ¥1,000 基準）
              </h2>

              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13.5px" }}>
                <thead>
                  <tr
                    style={{
                      backgroundColor: "#f8fafc",
                      borderBottom: "1px solid #e2e8f0",
                      textAlign: "left",
                      color: "#475569",
                    }}
                  >
                    <th style={{ padding: "12px 16px" }}>流入経路区分</th>
                    <th style={{ padding: "12px 16px" }}>対象会員数</th>
                    <th style={{ padding: "12px 16px" }}>プレイヤー枠 (60%)</th>
                    <th style={{ padding: "12px 16px" }}>視聴者紹介枠 (20% / 0%)</th>
                    <th style={{ padding: "12px 16px" }}>運営枠 (20% / 40%)</th>
                    <th style={{ padding: "12px 16px" }}>売上小計</th>
                  </tr>
                </thead>
                <tbody>
                  <tr style={{ borderBottom: "1px solid #e2e8f0" }}>
                    <td style={{ padding: "14px 16px", fontWeight: 700 }}>
                      紹介経由での入会（60% / 20% / 20%）
                    </td>
                    <td style={{ padding: "14px 16px", fontWeight: 700 }}>
                      {financialTotals.referredCount} 名
                    </td>
                    <td style={{ padding: "14px 16px", color: "#b45309", fontWeight: 700 }}>
                      ¥{(financialTotals.referredCount * 600).toLocaleString()} (@¥600)
                    </td>
                    <td style={{ padding: "14px 16px", color: "#059669", fontWeight: 700 }}>
                      ¥{(financialTotals.referredCount * 200).toLocaleString()} (@¥200)
                    </td>
                    <td style={{ padding: "14px 16px", color: "#1d4ed8", fontWeight: 700 }}>
                      ¥{(financialTotals.referredCount * 200).toLocaleString()} (@¥200)
                    </td>
                    <td style={{ padding: "14px 16px", fontWeight: 800 }}>
                      ¥{(financialTotals.referredCount * 1000).toLocaleString()}
                    </td>
                  </tr>
                  <tr style={{ borderBottom: "1px solid #e2e8f0" }}>
                    <td style={{ padding: "14px 16px", fontWeight: 700 }}>
                      直接流入・紹介なし（60% / 0% / 40%）
                    </td>
                    <td style={{ padding: "14px 16px", fontWeight: 700 }}>
                      {financialTotals.directCount} 名
                    </td>
                    <td style={{ padding: "14px 16px", color: "#b45309", fontWeight: 700 }}>
                      ¥{(financialTotals.directCount * 600).toLocaleString()} (@¥600)
                    </td>
                    <td style={{ padding: "14px 16px", color: "#94a3b8", fontWeight: 700 }}>
                      ¥0 (@¥0)
                    </td>
                    <td style={{ padding: "14px 16px", color: "#1d4ed8", fontWeight: 700 }}>
                      ¥{(financialTotals.directCount * 400).toLocaleString()} (@¥400)
                    </td>
                    <td style={{ padding: "14px 16px", fontWeight: 800 }}>
                      ¥{(financialTotals.directCount * 1000).toLocaleString()}
                    </td>
                  </tr>
                  <tr style={{ backgroundColor: "#f8fafc", fontWeight: 900 }}>
                    <td style={{ padding: "14px 16px" }}>当月合計</td>
                    <td style={{ padding: "14px 16px" }}>{financialTotals.activeCount} 名</td>
                    <td style={{ padding: "14px 16px", color: "#b45309" }}>
                      ¥{financialTotals.playerPool.toLocaleString()}
                    </td>
                    <td style={{ padding: "14px 16px", color: "#059669" }}>
                      ¥{financialTotals.referrerPool.toLocaleString()}
                    </td>
                    <td style={{ padding: "14px 16px", color: "#1d4ed8" }}>
                      ¥{financialTotals.operatorNet.toLocaleString()}
                    </td>
                    <td style={{ padding: "14px 16px" }}>
                      ¥{financialTotals.gross.toLocaleString()}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
