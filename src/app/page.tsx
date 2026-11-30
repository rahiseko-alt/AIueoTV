"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  Play,
  Pause,
  Share2,
  Sparkles,
  Tv,
  Users,
  TrendingUp,
  PlusCircle,
  CheckCircle2,
  Copy,
  Shuffle,
  Flame,
  Clock,
  Award,
  Globe,
  FileText,
  ChevronRight,
  MessageSquarePlus,
  ShieldCheck,
  Coins,
  UserPlus,
  Film,
  Zap,
} from "lucide-react";
import {
  INITIAL_PLAYERS,
  INITIAL_PROGRAMS,
  INITIAL_REFERRAL_RECORDS,
  GLOBAL_BENCHMARKS,
  ProgramItem,
  ReferralRecord,
} from "@/data/platformData";

type ActiveTab = "theater" | "studio" | "referrer" | "blueprint";
type InflowType = "referred" | "direct";

export default function AiueoTvPlatform() {
  // Navigation & Global State
  const [activeTab, setActiveTab] = useState<ActiveTab>("theater");
  const [inflowType, setInflowType] = useState<InflowType>("referred");
  const [activeReferrerName, setActiveReferrerName] = useState<string>("鈴木 アオイ（紹介者ID: intro-suzuki）");

  // Programs & Active Player State
  const [programs, setPrograms] = useState<ProgramItem[]>(INITIAL_PROGRAMS);
  const [selectedProgramId, setSelectedProgramId] = useState<string>(INITIAL_PROGRAMS[0].id);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [previewMode, setPreviewMode] = useState<"preview30" | "full">("full");
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(14);
  const [categoryFilter, setCategoryFilter] = useState<string>("すべて");
  const [danmuEnabled, setDanmuEnabled] = useState<boolean>(true);
  const [customDanmuInput, setCustomDanmuInput] = useState<string>("");

  // Viewer's Monthly Watch History (Minutes per Program ID) -> Core of Step 1 & UCPS 600円 allocation!
  const [viewerWatchMap, setViewerWatchMap] = useState<Record<string, number>>({
    "prog-01": 24, // タカシ: 24分
    "prog-02": 12, // ミナミ: 12分
    "prog-03": 14, // 鉄と火花: 14分
    "prog-04": 10, // ハルカ: 10分
    "prog-05": 0,
  });

  // Referral Share Toast / Modal State
  const [copiedLinkToast, setCopiedLinkToast] = useState<string | null>(null);
  const [activeReferrerRole, setActiveReferrerRole] = useState<"only_referrer" | "player_referrer">("only_referrer");
  const [selectedShareProgramId, setSelectedShareProgramId] = useState<string>(INITIAL_PROGRAMS[0].id);
  const [referralRecords, setReferralRecords] = useState<ReferralRecord[]>(INITIAL_REFERRAL_RECORDS);

  // Studio (Step 3: 番組の登録) Form State
  const [newTitle, setNewTitle] = useState("");
  const [newSubtitle, setNewSubtitle] = useState("");
  const [newPlayerName, setNewPlayerName] = useState("コント師・ヤマト（新規参加プレイヤー）");
  const [newCategory, setNewCategory] = useState<ProgramItem["category"]>("バラエティ・企画");
  const [newDuration, setNewDuration] = useState(20);
  const [newPreviewHook, setNewPreviewHook] = useState(
    "「まだ誰も俺を知らない。だからこそ最初の30秒に人生全部詰め込みました」"
  );
  const [studioSuccessMsg, setStudioSuccessMsg] = useState<string | null>(null);

  // Simulator State (Tab 4)
  const [simReferredViewers, setSimReferredViewers] = useState<number>(300);
  const [simDirectViewers, setSimDirectViewers] = useState<number>(100);
  const [simMySelfReferred, setSimMySelfReferred] = useState<number>(35);
  const [simMyWatchSharePct, setSimMyWatchSharePct] = useState<number>(15);

  const selectedProgram = useMemo(
    () => programs.find((p) => p.id === selectedProgramId) || programs[0],
    [programs, selectedProgramId]
  );

  // Live Playback Heartbeat -> records watch history automatically!
  useEffect(() => {
    if (!isPlaying) return;
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => {
        if (previewMode === "preview30" && prev >= 30) {
          return 0;
        }
        return prev + 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [isPlaying, previewMode]);

  // Simulate adding watch time (+5 minutes) to demonstrate UCPS 600円 calculation live
  const handleAddWatchMinutes = (programId: string, minutesToAdd: number) => {
    setViewerWatchMap((prev) => ({
      ...prev,
      [programId]: (prev[programId] || 0) + minutesToAdd,
    }));
    setPrograms((prev) =>
      prev.map((p) =>
        p.id === programId ? { ...p, totalWatchMinutes: p.totalWatchMinutes + minutesToAdd } : p
      )
    );
  };

  // Calculate UCPS 600円 allocation for the current viewer
  const ucpsBreakdown = useMemo(() => {
    const totalMinutes = Object.values(viewerWatchMap).reduce((acc, v) => acc + v, 0);
    const items = programs
      .map((prog) => {
        const mins = viewerWatchMap[prog.id] || 0;
        const share = totalMinutes > 0 ? mins / totalMinutes : 0;
        const yen = Math.round(600 * share);
        return {
          programId: prog.id,
          programTitle: prog.title,
          playerName: prog.playerName,
          accentColor: prog.accentColor,
          minutes: mins,
          sharePct: Math.round(share * 100),
          allocatedYen: yen,
        };
      })
      .filter((item) => item.minutes > 0)
      .sort((a, b) => b.minutes - a.minutes);

    return {
      totalMinutes,
      items,
      referrerYen: inflowType === "referred" ? 200 : 0,
      operatorYen: inflowType === "referred" ? 200 : 400,
      playerPoolYen: 600,
    };
  }, [viewerWatchMap, programs, inflowType]);

  // Challenger Roulette (Random discovery of emerging talent)
  const handleChallengerRoulette = () => {
    const otherPrograms = programs.filter((p) => p.id !== selectedProgramId);
    const randomPick = otherPrograms[Math.floor(Math.random() * otherPrograms.length)] || programs[0];
    setSelectedProgramId(randomPick.id);
    setElapsedSeconds(0);
    setIsPlaying(true);
  };

  // Add Danmu Comment
  const handleSendDanmu = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customDanmuInput.trim()) return;
    const text = customDanmuInput.trim();
    setPrograms((prev) =>
      prev.map((p) =>
        p.id === selectedProgramId
          ? { ...p, danmuSamples: [text, ...p.danmuSamples.slice(0, 7)] }
          : p
      )
    );
    setCustomDanmuInput("");
  };

  // Copy Referral Link (1-Tap Whop/Skool Style)
  const handleCopyReferralLink = (prog: ProgramItem) => {
    const refCode = activeReferrerRole === "player_referrer" ? prog.playerId : "intro-suzuki";
    const url = `https://aiueo.tv/watch?show=${prog.id}&ref=${refCode}`;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(url).catch(() => {});
    }
    setCopiedLinkToast(
      `紹介リンクを発行＆コピーしました！ (${url}) — このリンクから入会した視聴者1人につき毎月200円（プレイヤー本人なら＋視聴枠最大600円＝計800円）が自動記録されます`
    );
    setTimeout(() => setCopiedLinkToast(null), 5000);
  };

  // Simulate a new viewer joining via referral link
  const handleSimulateReferralConversion = () => {
    const targetProg = programs.find((p) => p.id === selectedShareProgramId) || programs[0];
    const newRecord: ReferralRecord = {
      id: `ref-${Date.now().toString().slice(-3)}`,
      viewerName: `新規視聴者 #${referralRecords.length + 101}（紹介リンク経由）`,
      entryProgramTitle: targetProg.title,
      referrerId: activeReferrerRole === "player_referrer" ? targetProg.playerId : "intro-suzuki",
      referrerName:
        activeReferrerRole === "player_referrer"
          ? `${targetProg.playerName}（プレイヤー兼紹介者）`
          : "鈴木 アオイ（紹介専門メンバー）",
      joinedDate: "2026-11-30",
      status: "今月新規",
      monthlyFee: 1000,
      playerPoolCut: 600,
      referrerCut: 200,
      operatorCut: 200,
      monthsActive: 1,
    };
    setReferralRecords((prev) => [newRecord, ...prev]);
    setCopiedLinkToast("🎉 紹介リンク経由で新規視聴者1名が入会しました！（紹介履歴台帳に200円/月が即時記録されました）");
    setTimeout(() => setCopiedLinkToast(null), 4500);
  };

  // Step 3: Register New Program in Player Studio
  const handleRegisterProgram = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const newId = `prog-0${programs.length + 1}`;
    const newProg: ProgramItem = {
      id: newId,
      title: newTitle.trim(),
      subtitle: newSubtitle.trim() || "第1回：無名からの挑戦状スペシャル",
      playerId: `pl-0${programs.length + 1}`,
      playerName: newPlayerName.trim() || "新規チャレンジャー",
      playerRole: "新規参戦プレイヤー",
      category: newCategory,
      durationMinutes: Number(newDuration) || 15,
      previewHook: newPreviewHook.trim(),
      completionRate: 95,
      totalWatchMinutes: 15,
      gradientBg: "linear-gradient(135deg, #31102F 0%, #9D174D 50%, #F43F5E 100%)",
      accentColor: "#F43F5E",
      tags: ["本日新規登録", "30秒無料プレビュー", "チャレンジャー枠"],
      danmuSamples: [
        "新番組きたあああ！",
        "最初からテンション高くて最高w",
        "紹介リンクで拡散してくる！",
      ],
      isNewChallenger: true,
    };
    setPrograms((prev) => [newProg, ...prev]);
    setViewerWatchMap((prev) => ({ ...prev, [newId]: 15 }));
    setSelectedProgramId(newId);
    setNewTitle("");
    setNewSubtitle("");
    setStudioSuccessMsg(`番組「${newProg.title}」を場に登録しました！番組シアターと600円分配対象に即時反映されています。`);
    setTimeout(() => setStudioSuccessMsg(null), 5000);
  };

  const filteredPrograms = useMemo(() => {
    if (categoryFilter === "すべて") return programs;
    if (categoryFilter === "高完走率（90%以上）") return programs.filter((p) => p.completionRate >= 90);
    if (categoryFilter === "新着チャレンジャー") return programs.filter((p) => p.isNewChallenger);
    return programs.filter((p) => p.category === categoryFilter);
  }, [programs, categoryFilter]);

  return (
    <div className="app-shell">
      {/* Global Toast Notification */}
      {copiedLinkToast && (
        <div
          style={{
            position: "fixed",
            bottom: "1.5rem",
            right: "1.5rem",
            left: "1.5rem",
            maxWidth: "680px",
            marginLeft: "auto",
            zIndex: 100,
            background: "linear-gradient(135deg, #065f46 0%, #047857 100%)",
            border: "1px solid #34d399",
            color: "#fff",
            padding: "1rem 1.25rem",
            borderRadius: "14px",
            boxShadow: "0 16px 40px rgba(0,0,0,0.65)",
            display: "flex",
            alignItems: "center",
            gap: "0.75rem",
            fontSize: "0.9rem",
            fontWeight: 600,
          }}
        >
          <CheckCircle2 size={22} color="#6ee7b7" style={{ flexShrink: 0 }} />
          <span>{copiedLinkToast}</span>
        </div>
      )}

      {/* Top Sticky Header */}
      <header className="top-header">
        <div className="header-inner">
          {/* Brand Logo & Concept Pill */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.85rem" }}>
            <div
              style={{
                width: "42px",
                height: "42px",
                flexShrink: 0,
                whiteSpace: "nowrap",
                borderRadius: "12px",
                background: "linear-gradient(135deg, #f59e0b 0%, #ef4444 100%)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 900,
                fontSize: "1.05rem",
                color: "#07090f",
                boxShadow: "0 4px 16px rgba(245, 158, 11, 0.35)",
              }}
            >
              アTV
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "0.55rem", flexWrap: "wrap" }}>
                <span style={{ fontWeight: 900, fontSize: "1.2rem", letterSpacing: "-0.02em" }}>
                  アイウエオTV
                </span>
                <span
                  style={{
                    fontSize: "0.72rem",
                    fontWeight: 700,
                    padding: "0.15rem 0.55rem",
                    borderRadius: "999px",
                    background: "rgba(245, 158, 11, 0.16)",
                    color: "#fbbf24",
                    border: "1px solid rgba(245, 158, 11, 0.35)",
                  }}
                >
                  月額1,000円（60% / 20% / 20% 分配）
                </span>
              </div>
              <p style={{ fontSize: "0.76rem", color: "var(--text-muted)" }}>
                みんなで盛り上げて、みんなでチャンスを作る — 無名プレイヤー＆紹介者主役の配信プラットフォーム
              </p>
            </div>
          </div>

          {/* 4-Mode Navigation Tabs */}
          <nav className="nav-tabs" aria-label="プラットフォーム機能切替">
            <button
              type="button"
              onClick={() => setActiveTab("theater")}
              className={`nav-tab-btn ${activeTab === "theater" ? "active" : ""}`}
            >
              <Tv size={16} />
              <span>1. 番組シアター（視聴＆600円分配）</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("studio")}
              className={`nav-tab-btn ${activeTab === "studio" ? "active" : ""}`}
            >
              <Film size={16} />
              <span>2. プレイヤー・スタジオ（番組登録）</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("referrer")}
              className={`nav-tab-btn ${activeTab === "referrer" ? "active" : ""}`}
            >
              <Share2 size={16} />
              <span>3. 紹介者ハブ（客の入口・20%台帳）</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("blueprint")}
              className={`nav-tab-btn ${activeTab === "blueprint" ? "active" : ""}`}
            >
              <Globe size={16} />
              <span>4. 企画書・世界ベンチマーク＆収益試算</span>
            </button>
          </nav>
        </div>
      </header>

      {/* Sub-Header: Live Inflow Switcher & 4-Step Launch Order Bar */}
      <div
        style={{
          background: "rgba(15, 20, 32, 0.95)",
          borderBottom: "1px solid var(--border-subtle)",
          padding: "0.65rem 1.25rem",
        }}
      >
        <div
          style={{
            maxWidth: "1400px",
            margin: "0 auto",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "1rem",
            flexWrap: "wrap",
          }}
        >
          {/* Left: Current Viewer Inflow Simulation Toggle */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
            <span style={{ fontSize: "0.78rem", color: "var(--text-muted)", fontWeight: 600 }}>
              現在の視聴者流入ステータス体験：
            </span>
            <button
              type="button"
              onClick={() => {
                setInflowType("referred");
                setActiveReferrerName("鈴木 アオイ（紹介者ID: intro-suzuki）");
              }}
              style={{
                padding: "0.3rem 0.75rem",
                borderRadius: "8px",
                fontSize: "0.78rem",
                fontWeight: 700,
                cursor: "pointer",
                border:
                  inflowType === "referred"
                    ? "1px solid #10b981"
                    : "1px solid rgba(255,255,255,0.12)",
                background:
                  inflowType === "referred"
                    ? "rgba(16, 185, 129, 0.18)"
                    : "rgba(255,255,255,0.03)",
                color: inflowType === "referred" ? "#6ee7b7" : "var(--text-muted)",
              }}
            >
              🔗 紹介経由で入会（プレイヤー600円 / 紹介者200円 / 運営200円）
            </button>
            <button
              type="button"
              onClick={() => {
                setInflowType("direct");
                setActiveReferrerName("直接流入（紹介者なし）");
              }}
              style={{
                padding: "0.3rem 0.75rem",
                borderRadius: "8px",
                fontSize: "0.78rem",
                fontWeight: 700,
                cursor: "pointer",
                border:
                  inflowType === "direct"
                    ? "1px solid #38bdf8"
                    : "1px solid rgba(255,255,255,0.12)",
                background:
                  inflowType === "direct"
                    ? "rgba(56, 189, 248, 0.18)"
                    : "rgba(255,255,255,0.03)",
                color: inflowType === "direct" ? "#7dd3fc" : "var(--text-muted)",
              }}
            >
              🌐 直接流入・紹介なし（プレイヤー600円 / 紹介者0円 / 運営400円）
            </button>
          </div>

          {/* Right: Unified Terminology Legend */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.9rem", fontSize: "0.76rem", flexWrap: "wrap" }}>
            <span style={{ color: "#fbbf24", fontWeight: 700 }}>● プレイヤー＝出演・番組提供者（60%）</span>
            <span style={{ color: "#34d399", fontWeight: 700 }}>● 紹介者＝視聴者を呼び込む人（20%）</span>
            <span style={{ color: "#7dd3fc", fontWeight: 700 }}>● 運営＝場の提供・仕組み維持（20〜40%）</span>
          </div>
        </div>
      </div>

      {/* Main Content Container */}
      <main className="main-container">
        {/* =====================================================================
            TAB 1: 番組シアター（視聴・履歴記録・600円リアルタイム分配メーター）
           ===================================================================== */}
        {activeTab === "theater" && (
          <div>
            {/* Top Concept Banner */}
            <div
              style={{
                marginBottom: "1.5rem",
                padding: "1.1rem 1.35rem",
                borderRadius: "16px",
                background:
                  "linear-gradient(90deg, rgba(245,158,11,0.14) 0%, rgba(16,185,129,0.1) 50%, rgba(56,189,248,0.12) 100%)",
                border: "1px solid rgba(245, 158, 11, 0.28)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "1rem",
                flexWrap: "wrap",
              }}
            >
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.2rem" }}>
                  <Sparkles size={17} color="#fbbf24" />
                  <span style={{ fontSize: "0.82rem", fontWeight: 800, color: "#fbbf24", letterSpacing: "0.03em" }}>
                    STEP 1〜4 稼働デモ // 視聴履歴・紹介履歴リアルタイム記録エンジン
                  </span>
                </div>
                <p style={{ fontSize: "0.92rem", color: "#f8fafc", fontWeight: 600 }}>
                  あなたが番組を視聴した時間が秒・分単位で記録され、あなたの月額1,000円のうち
                  <strong style={{ color: "#fbbf24" }}>「600円（60%）」</strong>
                  が、今月あなたが見たプレイヤーへ直接按分されます（有名人に吸い取られないSoundCloud型UCPS方式）。
                </p>
              </div>
              <button
                type="button"
                onClick={handleChallengerRoulette}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.5rem",
                  padding: "0.65rem 1.15rem",
                  borderRadius: "12px",
                  background: "linear-gradient(135deg, #8b5cf6 0%, #ec4899 100%)",
                  color: "#fff",
                  border: "none",
                  fontWeight: 800,
                  fontSize: "0.86rem",
                  cursor: "pointer",
                  boxShadow: "0 6px 20px rgba(236, 72, 153, 0.3)",
                }}
              >
                <Shuffle size={16} />
                <span>無名チャレンジャー番組をランダム発掘</span>
              </button>
            </div>

            {/* Main 2-Column Theater Grid */}
            <div className="theater-grid">
              {/* Left Column: Stage Video Player & Controls */}
              <div className="card-panel" style={{ padding: "1.1rem" }}>
                {/* Video Stage Screen */}
                <div
                  style={{
                    position: "relative",
                    width: "100%",
                    aspectRatio: "16 / 9",
                    borderRadius: "14px",
                    background: selectedProgram.gradientBg,
                    overflow: "hidden",
                    border: "1px solid rgba(255,255,255,0.16)",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    padding: "1.25rem",
                  }}
                >
                  {/* Top Overlay Badges */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "0.5rem",
                      flexWrap: "wrap",
                      zIndex: 5,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                      <span
                        style={{
                          padding: "0.25rem 0.7rem",
                          borderRadius: "999px",
                          background: "rgba(0,0,0,0.7)",
                          color: "#fbbf24",
                          fontSize: "0.75rem",
                          fontWeight: 800,
                          border: "1px solid rgba(245,158,11,0.5)",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "0.35rem",
                        }}
                      >
                        <span
                          style={{
                            width: "8px",
                            height: "8px",
                            borderRadius: "50%",
                            background: isPlaying ? "#10b981" : "#94a3b8",
                            display: "inline-block",
                          }}
                        />
                        {previewMode === "preview30"
                          ? "30秒無料プレビュー再生中（SNS集客用）"
                          : "月額会員フル本編再生中（視聴履歴カウント中）"}
                      </span>
                      <span
                        style={{
                          padding: "0.25rem 0.65rem",
                          borderRadius: "999px",
                          background: "rgba(0,0,0,0.65)",
                          color: "#fff",
                          fontSize: "0.75rem",
                          fontWeight: 700,
                        }}
                      >
                        {selectedProgram.category}
                      </span>
                      <span
                        style={{
                          padding: "0.25rem 0.65rem",
                          borderRadius: "999px",
                          background: "rgba(16, 185, 129, 0.25)",
                          color: "#6ee7b7",
                          border: "1px solid rgba(16, 185, 129, 0.5)",
                          fontSize: "0.75rem",
                          fontWeight: 800,
                        }}
                      >
                        完走率 {selectedProgram.completionRate}%
                      </span>
                    </div>

                    {/* Preview / Full Mode Switch */}
                    <div
                      style={{
                        display: "inline-flex",
                        background: "rgba(0,0,0,0.72)",
                        padding: "0.2rem",
                        borderRadius: "10px",
                        border: "1px solid rgba(255,255,255,0.15)",
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewMode("preview30");
                          setElapsedSeconds(0);
                        }}
                        style={{
                          padding: "0.25rem 0.6rem",
                          borderRadius: "7px",
                          border: "none",
                          fontSize: "0.73rem",
                          fontWeight: 700,
                          cursor: "pointer",
                          background: previewMode === "preview30" ? "#f59e0b" : "transparent",
                          color: previewMode === "preview30" ? "#07090f" : "#cbd5e1",
                        }}
                      >
                        30秒無料予告
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewMode("full")}
                        style={{
                          padding: "0.25rem 0.6rem",
                          borderRadius: "7px",
                          border: "none",
                          fontSize: "0.73rem",
                          fontWeight: 700,
                          cursor: "pointer",
                          background: previewMode === "full" ? "#10b981" : "transparent",
                          color: previewMode === "full" ? "#07090f" : "#cbd5e1",
                        }}
                      >
                        本編（全{selectedProgram.durationMinutes}分）
                      </button>
                    </div>
                  </div>

                  {/* Bilibili-style Danmu (Cheering Comments Overlay) */}
                  {danmuEnabled && (
                    <div
                      style={{
                        position: "absolute",
                        top: "3.4rem",
                        left: 0,
                        right: 0,
                        pointerEvents: "none",
                        display: "flex",
                        flexDirection: "column",
                        gap: "0.45rem",
                        padding: "0 1rem",
                        zIndex: 3,
                      }}
                    >
                      {selectedProgram.danmuSamples.slice(0, 3).map((comment, idx) => (
                        <div
                          key={`${selectedProgram.id}-danmu-${idx}`}
                          style={{
                            alignSelf: idx % 2 === 0 ? "flex-end" : "flex-start",
                            background: "rgba(7, 9, 15, 0.72)",
                            backdropFilter: "blur(6px)",
                            border: "1px solid rgba(255,255,255,0.2)",
                            padding: "0.22rem 0.75rem",
                            borderRadius: "999px",
                            fontSize: "0.78rem",
                            color: "#f8fafc",
                            fontWeight: 600,
                            boxShadow: "0 4px 12px rgba(0,0,0,0.4)",
                          }}
                        >
                          💬 {comment}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Center Stage Hook & Player Info */}
                  <div
                    style={{
                      zIndex: 4,
                      margin: "auto 0",
                      background: "rgba(7, 9, 15, 0.76)",
                      backdropFilter: "blur(10px)",
                      padding: "1.1rem 1.3rem",
                      borderRadius: "14px",
                      border: "1px solid rgba(255,255,255,0.14)",
                    }}
                  >
                    <div
                      style={{
                        fontSize: "0.78rem",
                        color: "#fbbf24",
                        fontWeight: 800,
                        marginBottom: "0.25rem",
                      }}
                    >
                      出演プレイヤー：{selectedProgram.playerName}（{selectedProgram.playerRole}）
                    </div>
                    <h2
                      style={{
                        fontSize: "clamp(1.05rem, 2vw, 1.4rem)",
                        fontWeight: 900,
                        lineHeight: 1.35,
                        marginBottom: "0.35rem",
                      }}
                    >
                      {selectedProgram.title}
                    </h2>
                    <p style={{ fontSize: "0.84rem", color: "#cbd5e1", marginBottom: "0.6rem" }}>
                      {selectedProgram.subtitle}
                    </p>
                    <div
                      style={{
                        padding: "0.5rem 0.8rem",
                        borderRadius: "8px",
                        background: "rgba(245, 158, 11, 0.14)",
                        borderLeft: "3px solid #f59e0b",
                        fontSize: "0.82rem",
                        color: "#fde68a",
                        fontWeight: 600,
                      }}
                    >
                      🔥 最初の30秒フック：{selectedProgram.previewHook}
                    </div>
                  </div>

                  {/* Bottom Player Transport Controls */}
                  <div
                    style={{
                      zIndex: 5,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "0.75rem",
                      flexWrap: "wrap",
                      background: "rgba(7, 9, 15, 0.85)",
                      padding: "0.65rem 0.9rem",
                      borderRadius: "12px",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "0.65rem" }}>
                      <button
                        type="button"
                        onClick={() => setIsPlaying(!isPlaying)}
                        style={{
                          width: "36px",
                          height: "36px",
                          borderRadius: "50%",
                          border: "none",
                          background: "#f59e0b",
                          color: "#07090f",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          cursor: "pointer",
                          fontWeight: 800,
                        }}
                        aria-label={isPlaying ? "一時停止" : "再生"}
                      >
                        {isPlaying ? <Pause size={17} /> : <Play size={17} />}
                      </button>
                      <div>
                        <div style={{ fontSize: "0.78rem", fontWeight: 700 }}>
                          再生経過: {Math.floor(elapsedSeconds / 60)}分{String(elapsedSeconds % 60).padStart(2, "0")}秒
                          {" / "}
                          {previewMode === "preview30" ? "0分30秒（無料予告）" : `${selectedProgram.durationMinutes}分00秒`}
                        </div>
                        <div style={{ fontSize: "0.72rem", color: "#34d399", fontWeight: 700 }}>
                          ● あなたの今月の視聴時間記録: {viewerWatchMap[selectedProgram.id] || 0}分
                        </div>
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        onClick={() => handleAddWatchMinutes(selectedProgram.id, 10)}
                        style={{
                          padding: "0.45rem 0.8rem",
                          borderRadius: "9px",
                          border: "1px solid #f59e0b",
                          background: "rgba(245, 158, 11, 0.2)",
                          color: "#fbbf24",
                          fontSize: "0.78rem",
                          fontWeight: 800,
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "0.35rem",
                        }}
                      >
                        <Clock size={14} />
                        <span>+10分視聴をシミュレート（600円分配を更新）</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDanmuEnabled(!danmuEnabled)}
                        style={{
                          padding: "0.45rem 0.7rem",
                          borderRadius: "9px",
                          border: "1px solid rgba(255,255,255,0.18)",
                          background: danmuEnabled ? "rgba(255,255,255,0.12)" : "transparent",
                          color: "#e2e8f0",
                          fontSize: "0.75rem",
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        応援コメント表示: {danmuEnabled ? "ON" : "OFF"}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Below Player: Cheering Comment Input & 1-Tap Referral Action */}
                <div
                  style={{
                    marginTop: "1rem",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "0.85rem",
                    flexWrap: "wrap",
                  }}
                >
                  <form
                    onSubmit={handleSendDanmu}
                    style={{ display: "flex", gap: "0.5rem", flex: "1 1 280px" }}
                  >
                    <input
                      type="text"
                      value={customDanmuInput}
                      onChange={(e) => setCustomDanmuInput(e.target.value)}
                      placeholder="番組を盛り上げる応援コメントを画面に流す..."
                      style={{
                        flex: 1,
                        padding: "0.6rem 0.9rem",
                        borderRadius: "10px",
                        border: "1px solid var(--border-subtle)",
                        background: "var(--bg-secondary)",
                        color: "#fff",
                        fontSize: "0.85rem",
                      }}
                    />
                    <button
                      type="submit"
                      style={{
                        padding: "0.6rem 1rem",
                        borderRadius: "10px",
                        border: "none",
                        background: "#38bdf8",
                        color: "#07090f",
                        fontWeight: 800,
                        fontSize: "0.82rem",
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "0.35rem",
                        whiteSpace: "nowrap",
                      }}
                    >
                      <MessageSquarePlus size={15} />
                      <span>コメント送信</span>
                    </button>
                  </form>

                  {/* 1-Tap Referral Button (Whop / Skool benchmark) */}
                  <button
                    type="button"
                    onClick={() => handleCopyReferralLink(selectedProgram)}
                    style={{
                      padding: "0.65rem 1.1rem",
                      borderRadius: "10px",
                      border: "1px solid #10b981",
                      background: "linear-gradient(135deg, #059669 0%, #10b981 100%)",
                      color: "#07090f",
                      fontWeight: 900,
                      fontSize: "0.84rem",
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "0.45rem",
                    }}
                  >
                    <Share2 size={16} />
                    <span>この番組を紹介して毎月200円（20%）を受取るリンク発行</span>
                  </button>
                </div>
              </div>

              {/* Right Column: Fan-Powered 1,000円 & 600円 Real-Time Allocation Meter */}
              <div className="card-panel">
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: "0.75rem",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    <Coins size={20} color="#fbbf24" />
                    <h3 style={{ fontSize: "1.02rem", fontWeight: 900 }}>
                      あなたの月額1,000円 リアルタイム分配台帳
                    </h3>
                  </div>
                  <span
                    style={{
                      fontSize: "0.72rem",
                      fontWeight: 800,
                      padding: "0.2rem 0.55rem",
                      borderRadius: "6px",
                      background: "rgba(245, 158, 11, 0.16)",
                      color: "#fbbf24",
                    }}
                  >
                    UCPS（視聴者単位分配）
                  </span>
                </div>

                <p style={{ fontSize: "0.8rem", color: "var(--text-secondary)", marginBottom: "1rem" }}>
                  「呼んだ分」と「見られた分」がそのまま収益になる仕組み。あなたの月額1,000円は以下のように1円の狂いもなく自動分配されます。
                </p>

                {/* 1. Overall 1,000 Yen Split Bar (60% / 20% / 20% or 60% / 0% / 40%) */}
                <div
                  style={{
                    background: "var(--bg-secondary)",
                    padding: "0.95rem",
                    borderRadius: "12px",
                    border: "1px solid var(--border-subtle)",
                    marginBottom: "1.1rem",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: "0.78rem",
                      fontWeight: 700,
                      marginBottom: "0.45rem",
                    }}
                  >
                    <span>
                      流入経路:{" "}
                      <strong style={{ color: inflowType === "referred" ? "#34d399" : "#38bdf8" }}>
                        {inflowType === "referred" ? "紹介経由での入会" : "直接流入（紹介なし）"}
                      </strong>
                    </span>
                    <span>月額 1,000円</span>
                  </div>

                  {/* Stacked Horizontal Bar */}
                  <div
                    style={{
                      height: "26px",
                      borderRadius: "8px",
                      overflow: "hidden",
                      display: "flex",
                      fontWeight: 800,
                      fontSize: "0.73rem",
                      color: "#07090f",
                      marginBottom: "0.65rem",
                    }}
                  >
                    <div
                      style={{
                        width: "60%",
                        background: "#f59e0b",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      プレイヤー 60% (600円)
                    </div>
                    {inflowType === "referred" && (
                      <div
                        style={{
                          width: "20%",
                          background: "#10b981",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        紹介 20%
                      </div>
                    )}
                    <div
                      style={{
                        width: inflowType === "referred" ? "20%" : "40%",
                        background: "#38bdf8",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      運営 {inflowType === "referred" ? "20%" : "40%"}
                    </div>
                  </div>

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(3, 1fr)",
                      gap: "0.4rem",
                      fontSize: "0.75rem",
                    }}
                  >
                    <div
                      style={{
                        padding: "0.45rem",
                        borderRadius: "8px",
                        background: "rgba(245, 158, 11, 0.12)",
                        border: "1px solid rgba(245, 158, 11, 0.3)",
                      }}
                    >
                      <div style={{ color: "#fbbf24", fontWeight: 700 }}>プレイヤー枠</div>
                      <div style={{ fontSize: "0.95rem", fontWeight: 900 }}>600円 (60%)</div>
                    </div>
                    <div
                      style={{
                        padding: "0.45rem",
                        borderRadius: "8px",
                        background: "rgba(16, 185, 129, 0.12)",
                        border: "1px solid rgba(16, 185, 129, 0.3)",
                      }}
                    >
                      <div style={{ color: "#34d399", fontWeight: 700 }}>視聴者紹介枠</div>
                      <div style={{ fontSize: "0.95rem", fontWeight: 900 }}>
                        {ucpsBreakdown.referrerYen}円 ({inflowType === "referred" ? "20%" : "0%"})
                      </div>
                    </div>
                    <div
                      style={{
                        padding: "0.45rem",
                        borderRadius: "8px",
                        background: "rgba(56, 189, 248, 0.12)",
                        border: "1px solid rgba(56, 189, 248, 0.3)",
                      }}
                    >
                      <div style={{ color: "#7dd3fc", fontWeight: 700 }}>運営枠</div>
                      <div style={{ fontSize: "0.95rem", fontWeight: 900 }}>
                        {ucpsBreakdown.operatorYen}円 ({inflowType === "referred" ? "20%" : "40%"})
                      </div>
                    </div>
                  </div>
                </div>

                {/* 2. Breakdown of the 600 Yen Player Pool across watched players */}
                <div style={{ marginBottom: "0.6rem", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: "0.84rem", fontWeight: 800, color: "#fbbf24" }}>
                    ▼ プレイヤー枠600円の視聴時間按分（今月計 {ucpsBreakdown.totalMinutes}分視聴）
                  </span>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: "0.65rem" }}>
                  {ucpsBreakdown.items.map((item) => (
                    <div
                      key={item.programId}
                      style={{
                        padding: "0.7rem 0.85rem",
                        borderRadius: "10px",
                        background: "rgba(255,255,255,0.03)",
                        border:
                          item.programId === selectedProgramId
                            ? "1px solid rgba(245, 158, 11, 0.6)"
                            : "1px solid rgba(255,255,255,0.07)",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          marginBottom: "0.3rem",
                          gap: "0.5rem",
                        }}
                      >
                        <span style={{ fontSize: "0.82rem", fontWeight: 800, color: "#f8fafc" }}>
                          {item.playerName}
                        </span>
                        <span style={{ fontSize: "0.92rem", fontWeight: 900, color: "#fbbf24", whiteSpace: "nowrap" }}>
                          {item.allocatedYen}円{" "}
                          <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                            ({item.sharePct}% / {item.minutes}分)
                          </span>
                        </span>
                      </div>
                      <div
                        style={{
                          width: "100%",
                          height: "7px",
                          borderRadius: "999px",
                          background: "rgba(255,255,255,0.08)",
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            width: `${item.sharePct}%`,
                            height: "100%",
                            background: item.accentColor,
                            transition: "width 0.3s ease",
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div
                  style={{
                    marginTop: "1rem",
                    padding: "0.75rem",
                    borderRadius: "10px",
                    background: "rgba(16, 185, 129, 0.08)",
                    border: "1px solid rgba(16, 185, 129, 0.25)",
                    fontSize: "0.76rem",
                    color: "#a7f3d0",
                  }}
                >
                  💡 <strong>なぜこの仕組みが最強か：</strong>
                  無名プレイヤーが自分のファン1人を呼び（紹介200円）、そのファンが自分の番組だけを見れば（視聴枠600円）、他人の再生数に一切邪魔されず
                  <strong>1人あたり毎月800円（80%）</strong>がそのプレイヤーに入ります。
                </div>
              </div>
            </div>

            {/* Bottom Section: Program Discovery Shelf (Anti-Winner-Take-All UI) */}
            <div style={{ marginTop: "2.25rem" }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "1rem",
                  flexWrap: "wrap",
                  marginBottom: "1.1rem",
                }}
              >
                <div>
                  <h3 style={{ fontSize: "1.2rem", fontWeight: 900, display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    <Flame size={20} color="#f59e0b" />
                    <span>チャレンジャー番組ラインナップ（人気順バイアス排除・完走率＆熱量発掘棚）</span>
                  </h3>
                  <p style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>
                    総再生数順ではなく「見た人が最後まで見た完走率」や「新着チャレンジャー」を優先表示し、まだ売れていない面白い人に光が当たるUI設計
                  </p>
                </div>

                {/* Filter Pills */}
                <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap" }}>
                  {[
                    "すべて",
                    "高完走率（90%以上）",
                    "新着チャレンジャー",
                    "バラエティ・企画",
                    "ドキュメンタリー",
                    "音楽・パフォーマンス",
                    "スキル・実践",
                  ].map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoryFilter(cat)}
                      style={{
                        padding: "0.4rem 0.85rem",
                        borderRadius: "999px",
                        fontSize: "0.78rem",
                        fontWeight: 700,
                        cursor: "pointer",
                        border:
                          categoryFilter === cat
                            ? "1px solid #f59e0b"
                            : "1px solid var(--border-subtle)",
                        background:
                          categoryFilter === cat ? "rgba(245, 158, 11, 0.2)" : "var(--bg-card)",
                        color: categoryFilter === cat ? "#fbbf24" : "var(--text-secondary)",
                      }}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {/* Programs Grid */}
              <div className="programs-grid">
                {filteredPrograms.map((prog) => {
                  const isSelected = prog.id === selectedProgramId;
                  return (
                    <div
                      key={prog.id}
                      className="card-panel"
                      style={{
                        padding: "1rem",
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "space-between",
                        border: isSelected
                          ? "2px solid #f59e0b"
                          : "1px solid var(--border-subtle)",
                        transition: "transform 0.2s ease",
                      }}
                    >
                      <div>
                        {/* Card Thumbnail Banner */}
                        <div
                          onClick={() => {
                            setSelectedProgramId(prog.id);
                            setElapsedSeconds(0);
                            setIsPlaying(true);
                          }}
                          style={{
                            height: "145px",
                            borderRadius: "11px",
                            background: prog.gradientBg,
                            padding: "0.85rem",
                            display: "flex",
                            flexDirection: "column",
                            justifyContent: "space-between",
                            cursor: "pointer",
                            marginBottom: "0.85rem",
                            position: "relative",
                            overflow: "hidden",
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <span
                              style={{
                                fontSize: "0.7rem",
                                fontWeight: 800,
                                padding: "0.2rem 0.55rem",
                                borderRadius: "999px",
                                background: "rgba(0,0,0,0.68)",
                                color: "#fff",
                              }}
                            >
                              {prog.category}
                            </span>
                            <span
                              style={{
                                fontSize: "0.7rem",
                                fontWeight: 800,
                                padding: "0.2rem 0.55rem",
                                borderRadius: "999px",
                                background: "rgba(16, 185, 129, 0.28)",
                                color: "#6ee7b7",
                                border: "1px solid rgba(16, 185, 129, 0.5)",
                              }}
                            >
                              完走率 {prog.completionRate}%
                            </span>
                          </div>

                          <div
                            style={{
                              fontSize: "0.76rem",
                              color: "#fef3c7",
                              background: "rgba(0,0,0,0.68)",
                              padding: "0.4rem 0.65rem",
                              borderRadius: "8px",
                              fontWeight: 600,
                            }}
                          >
                            30秒予告: {prog.previewHook}
                          </div>
                        </div>

                        {/* Player & Title */}
                        <div style={{ fontSize: "0.76rem", color: "#fbbf24", fontWeight: 800, marginBottom: "0.2rem" }}>
                          プレイヤー: {prog.playerName}
                        </div>
                        <h4 style={{ fontSize: "0.98rem", fontWeight: 800, lineHeight: 1.4, marginBottom: "0.35rem" }}>
                          {prog.title}
                        </h4>
                        <p style={{ fontSize: "0.8rem", color: "var(--text-muted)", marginBottom: "0.85rem" }}>
                          {prog.subtitle}（本編 {prog.durationMinutes}分）
                        </p>
                      </div>

                      {/* Card Action Footer */}
                      <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.4rem" }}>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedProgramId(prog.id);
                            setElapsedSeconds(0);
                            setIsPlaying(true);
                            handleAddWatchMinutes(prog.id, 5);
                          }}
                          style={{
                            flex: 1,
                            padding: "0.55rem 0.75rem",
                            borderRadius: "9px",
                            border: "none",
                            background: isSelected ? "#f59e0b" : "rgba(255,255,255,0.1)",
                            color: isSelected ? "#07090f" : "#fff",
                            fontWeight: 800,
                            fontSize: "0.78rem",
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: "0.35rem",
                          }}
                        >
                          <Play size={14} />
                          <span>{isSelected ? "視聴中 (+5分加算)" : "この番組を視聴"}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleCopyReferralLink(prog)}
                          title="この番組の紹介リンクをコピー（毎月200円報酬）"
                          style={{
                            padding: "0.55rem 0.75rem",
                            borderRadius: "9px",
                            border: "1px solid rgba(16, 185, 129, 0.5)",
                            background: "rgba(16, 185, 129, 0.14)",
                            color: "#6ee7b7",
                            fontWeight: 800,
                            fontSize: "0.76rem",
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "0.3rem",
                            whiteSpace: "nowrap",
                          }}
                        >
                          <Share2 size={14} />
                          <span>紹介200円</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* =====================================================================
            TAB 2: プレイヤー・スタジオ（ステップ2・3：プレイヤー参加＆番組の登録）
           ===================================================================== */}
        {activeTab === "studio" && (
          <div>
            <div
              style={{
                marginBottom: "1.5rem",
                padding: "1.2rem 1.4rem",
                borderRadius: "16px",
                background: "linear-gradient(135deg, rgba(245,158,11,0.16) 0%, rgba(239,68,68,0.12) 100%)",
                border: "1px solid rgba(245, 158, 11, 0.35)",
              }}
            >
              <div style={{ fontSize: "0.78rem", fontWeight: 800, color: "#fbbf24", marginBottom: "0.25rem" }}>
                立ち上げステップ 2 & 3 // プレイヤーの参加・番組の登録スタジオ
              </div>
              <h2 style={{ fontSize: "1.35rem", fontWeight: 900, marginBottom: "0.3rem" }}>
                「育成」ではなく「チャンスを掴む場」。番組を登録し、見られた分（60%）＋自分で呼んだ分（20%）を獲得する
              </h2>
              <p style={{ fontSize: "0.86rem", color: "var(--text-secondary)" }}>
                プレイヤー自身が紹介者を兼ねることも可能です。自分のSNSから自分の紹介リンクでファンを呼べば、紹介20%（200円）＋プレイヤー視聴枠最大60%（600円）＝
                <strong style={{ color: "#fbbf24" }}>1人あたり最大800円/月（還元率80%）</strong>を受け取れます。
              </p>
            </div>

            {studioSuccessMsg && (
              <div
                style={{
                  marginBottom: "1.25rem",
                  padding: "1rem 1.25rem",
                  borderRadius: "12px",
                  background: "rgba(16, 185, 129, 0.2)",
                  border: "1px solid #10b981",
                  color: "#a7f3d0",
                  fontWeight: 700,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "1rem",
                  flexWrap: "wrap",
                }}
              >
                <span>✅ {studioSuccessMsg}</span>
                <button
                  type="button"
                  onClick={() => setActiveTab("theater")}
                  style={{
                    padding: "0.45rem 0.9rem",
                    borderRadius: "8px",
                    border: "none",
                    background: "#10b981",
                    color: "#07090f",
                    fontWeight: 800,
                    cursor: "pointer",
                  }}
                >
                  番組シアターで確認する →
                </button>
              </div>
            )}

            <div className="two-col-grid">
              {/* Left: New Program Registration Form */}
              <div className="card-panel">
                <h3
                  style={{
                    fontSize: "1.1rem",
                    fontWeight: 900,
                    marginBottom: "0.4rem",
                    display: "flex",
                    alignItems: "center",
                    gap: "0.5rem",
                  }}
                >
                  <PlusCircle size={20} color="#f59e0b" />
                  <span>新規番組を「場」に登録する（ステップ3実演）</span>
                </h3>
                <p style={{ fontSize: "0.82rem", color: "var(--text-muted)", marginBottom: "1.1rem" }}>
                  ここで登録した番組は即座に「番組シアター」の棚に並び、視聴時間記録と紹介リンク発行の対象になります。
                </p>

                <form onSubmit={handleRegisterProgram} style={{ display: "flex", flexDirection: "column", gap: "0.9rem" }}>
                  <div>
                    <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, marginBottom: "0.3rem" }}>
                      出演プレイヤー名（用語統一：旧「講師」→「プレイヤー」）
                    </label>
                    <input
                      type="text"
                      value={newPlayerName}
                      onChange={(e) => setNewPlayerName(e.target.value)}
                      required
                      style={{
                        width: "100%",
                        padding: "0.65rem 0.85rem",
                        borderRadius: "10px",
                        border: "1px solid var(--border-subtle)",
                        background: "var(--bg-secondary)",
                        color: "#fff",
                        fontSize: "0.88rem",
                      }}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, marginBottom: "0.3rem" }}>
                      番組タイトル（用語統一：旧「本数」→「番組」）
                    </label>
                    <input
                      type="text"
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="例：観客3人の地下ライブから武道館を目指すリアル密着ドキュメント 第1話"
                      required
                      style={{
                        width: "100%",
                        padding: "0.65rem 0.85rem",
                        borderRadius: "10px",
                        border: "1px solid var(--border-subtle)",
                        background: "var(--bg-secondary)",
                        color: "#fff",
                        fontSize: "0.88rem",
                      }}
                    />
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 140px", gap: "0.75rem" }}>
                    <div>
                      <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, marginBottom: "0.3rem" }}>
                        番組ジャンル
                      </label>
                      <select
                        value={newCategory}
                        onChange={(e) => setNewCategory(e.target.value as ProgramItem["category"])}
                        style={{
                          width: "100%",
                          padding: "0.65rem 0.85rem",
                          borderRadius: "10px",
                          border: "1px solid var(--border-subtle)",
                          background: "var(--bg-secondary)",
                          color: "#fff",
                          fontSize: "0.88rem",
                        }}
                      >
                        <option value="バラエティ・企画">バラエティ・企画</option>
                        <option value="ドキュメンタリー">ドキュメンタリー</option>
                        <option value="音楽・パフォーマンス">音楽・パフォーマンス</option>
                        <option value="トーク・深掘り">トーク・深掘り</option>
                        <option value="スキル・実践">スキル・実践</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, marginBottom: "0.3rem" }}>
                        本編尺（分）
                      </label>
                      <input
                        type="number"
                        min={3}
                        max={180}
                        value={newDuration}
                        onChange={(e) => setNewDuration(Number(e.target.value))}
                        style={{
                          width: "100%",
                          padding: "0.65rem 0.85rem",
                          borderRadius: "10px",
                          border: "1px solid var(--border-subtle)",
                          background: "var(--bg-secondary)",
                          color: "#fff",
                          fontSize: "0.88rem",
                        }}
                      />
                    </div>
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, marginBottom: "0.3rem" }}>
                      30秒無料プレビューの掴みセリフ（紹介者がSNSで拡散するフック）
                    </label>
                    <input
                      type="text"
                      value={newPreviewHook}
                      onChange={(e) => setNewPreviewHook(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "0.65rem 0.85rem",
                        borderRadius: "10px",
                        border: "1px solid var(--border-subtle)",
                        background: "var(--bg-secondary)",
                        color: "#fff",
                        fontSize: "0.88rem",
                      }}
                    />
                  </div>

                  <button
                    type="submit"
                    style={{
                      marginTop: "0.35rem",
                      padding: "0.8rem 1.2rem",
                      borderRadius: "12px",
                      border: "none",
                      background: "linear-gradient(135deg, #f59e0b 0%, #ea580c 100%)",
                      color: "#07090f",
                      fontWeight: 900,
                      fontSize: "0.95rem",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: "0.5rem",
                    }}
                  >
                    <PlusCircle size={18} />
                    <span>この番組をプラットフォームに登録して公開する</span>
                  </button>
                </form>
              </div>

              {/* Right: Player Revenue Dashboard & Participate Roster */}
              <div className="card-panel">
                <h3
                  style={{
                    fontSize: "1.1rem",
                    fontWeight: 900,
                    marginBottom: "0.4rem",
                    display: "flex",
                    alignItems: "center",
                    gap: "0.5rem",
                  }}
                >
                  <Award size={20} color="#10b981" />
                  <span>参加プレイヤー一覧＆獲得収益ステータス</span>
                </h3>
                <p style={{ fontSize: "0.82rem", color: "var(--text-muted)", marginBottom: "1rem" }}>
                  有名・無関係なく「その視聴者にどれだけ見られたか（60%枠）」＋「自分で呼んだ客数（20%枠）」で報酬が決まります。
                </p>

                <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                  {INITIAL_PLAYERS.map((player) => {
                    const playerProg = programs.find((p) => p.playerId === player.id);
                    return (
                      <div
                        key={player.id}
                        style={{
                          padding: "0.85rem 1rem",
                          borderRadius: "12px",
                          background: "var(--bg-secondary)",
                          border: "1px solid var(--border-subtle)",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "0.65rem" }}>
                            <div
                              style={{
                                width: "36px",
                                height: "36px",
                                borderRadius: "50%",
                                background: player.avatarColor,
                                color: "#07090f",
                                fontWeight: 900,
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                fontSize: "0.9rem",
                              }}
                            >
                              {player.name.slice(0, 1)}
                            </div>
                            <div>
                              <div style={{ fontWeight: 800, fontSize: "0.9rem" }}>{player.name}</div>
                              <div style={{ fontSize: "0.74rem", color: "var(--text-muted)" }}>
                                {player.roleTitle} ・ SNSフォロワー {player.followerCount}人
                              </div>
                            </div>
                          </div>
                          <span
                            style={{
                              fontSize: "0.72rem",
                              fontWeight: 800,
                              padding: "0.2rem 0.55rem",
                              borderRadius: "999px",
                              background: "rgba(245, 158, 11, 0.16)",
                              color: "#fbbf24",
                            }}
                          >
                            {player.joinedStep}
                          </span>
                        </div>
                        <p style={{ fontSize: "0.78rem", color: "var(--text-secondary)", marginTop: "0.45rem" }}>
                          {player.bio}
                        </p>
                        {playerProg && (
                          <div
                            style={{
                              marginTop: "0.55rem",
                              paddingTop: "0.55rem",
                              borderTop: "1px solid rgba(255,255,255,0.06)",
                              display: "flex",
                              justifyContent: "space-between",
                              fontSize: "0.76rem",
                              color: "#6ee7b7",
                              fontWeight: 700,
                            }}
                          >
                            <span>登録番組: {playerProg.title.slice(0, 26)}...</span>
                            <span>累計視聴 {playerProg.totalWatchMinutes.toLocaleString()}分</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* =====================================================================
            TAB 3: 紹介者ハブ（本線の横を走る「客の入口」＆20%継続報酬台帳）
           ===================================================================== */}
        {activeTab === "referrer" && (
          <div>
            {/* Concept Header for Referrer Positioning */}
            <div
              style={{
                marginBottom: "1.5rem",
                padding: "1.2rem 1.4rem",
                borderRadius: "16px",
                background: "linear-gradient(135deg, rgba(16,185,129,0.16) 0%, rgba(56,189,248,0.12) 100%)",
                border: "1px solid rgba(16, 185, 129, 0.35)",
              }}
            >
              <div style={{ fontSize: "0.78rem", fontWeight: 800, color: "#34d399", marginBottom: "0.25rem" }}>
                紹介者の位置づけ // 本線の横を走る「客（視聴者）の入口」専用ライン
              </div>
              <h2 style={{ fontSize: "1.35rem", fontWeight: 900, marginBottom: "0.35rem" }}>
                番組を持たず「紹介のみ」でも参加OK。呼んだ視聴者が継続する限り毎月20%（200円/人）があなたの収益に
              </h2>
              <div style={{ display: "flex", gap: "1.2rem", flexWrap: "wrap", fontSize: "0.84rem", color: "#d1fae5" }}>
                <span>✅ プレイヤー自身が紹介者を兼ねることも可能（60%＋20%＝最大80%）</span>
                <span>✅ 番組を持たず「紹介のみ」で参加することも可能（20%）</span>
                <span>🚫 <strong>プレイヤー紹介（スカウト報酬）は設けていません</strong>（客を呼んだ分のみが報酬）</span>
              </div>
            </div>

            <div className="two-col-grid">
              {/* Left: Referral Link Generator & Conversion Simulator */}
              <div className="card-panel">
                <h3
                  style={{
                    fontSize: "1.1rem",
                    fontWeight: 900,
                    marginBottom: "0.4rem",
                    display: "flex",
                    alignItems: "center",
                    gap: "0.5rem",
                  }}
                >
                  <Share2 size={20} color="#10b981" />
                  <span>紹介リンク＆30秒プレビュー招待URL発行</span>
                </h3>
                <p style={{ fontSize: "0.82rem", color: "var(--text-muted)", marginBottom: "1rem" }}>
                  どの番組を「客の入口」にするかを選んで、あなたの紹介ID付きURLを発行します。
                </p>

                {/* Role Switcher */}
                <div style={{ marginBottom: "1rem" }}>
                  <label style={{ display: "block", fontSize: "0.78rem", fontWeight: 700, marginBottom: "0.35rem" }}>
                    あなたの参加スタイルを選択：
                  </label>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.6rem" }}>
                    <button
                      type="button"
                      onClick={() => setActiveReferrerRole("only_referrer")}
                      style={{
                        padding: "0.7rem",
                        borderRadius: "10px",
                        border:
                          activeReferrerRole === "only_referrer"
                            ? "2px solid #10b981"
                            : "1px solid var(--border-subtle)",
                        background:
                          activeReferrerRole === "only_referrer"
                            ? "rgba(16, 185, 129, 0.16)"
                            : "var(--bg-secondary)",
                        color: "#fff",
                        textAlign: "left",
                        cursor: "pointer",
                      }}
                    >
                      <div style={{ fontWeight: 800, fontSize: "0.85rem", color: "#34d399" }}>
                        📣 紹介のみで参加（番組なし）
                      </div>
                      <div style={{ fontSize: "0.74rem", color: "var(--text-muted)", marginTop: "0.2rem" }}>
                        面白い番組をSNSや口コミで広め、1人入会につき毎月200円（20%）を獲得
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveReferrerRole("player_referrer")}
                      style={{
                        padding: "0.7rem",
                        borderRadius: "10px",
                        border:
                          activeReferrerRole === "player_referrer"
                            ? "2px solid #f59e0b"
                            : "1px solid var(--border-subtle)",
                        background:
                          activeReferrerRole === "player_referrer"
                            ? "rgba(245, 158, 11, 0.16)"
                            : "var(--bg-secondary)",
                        color: "#fff",
                        textAlign: "left",
                        cursor: "pointer",
                      }}
                    >
                      <div style={{ fontWeight: 800, fontSize: "0.85rem", color: "#fbbf24" }}>
                        🎬 プレイヤー兼紹介者として参加
                      </div>
                      <div style={{ fontSize: "0.74rem", color: "var(--text-muted)", marginTop: "0.2rem" }}>
                        自分の番組で客を呼び、紹介200円＋視聴枠最大600円＝最大800円/月を獲得
                      </div>
                    </button>
                  </div>
                </div>

                {/* Target Program Selector */}
                <div style={{ marginBottom: "1rem" }}>
                  <label style={{ display: "block", fontSize: "0.78rem", fontWeight: 700, marginBottom: "0.35rem" }}>
                    客の入口にする番組を選択（30秒無料プレビュー付きでシェアされます）：
                  </label>
                  <select
                    value={selectedShareProgramId}
                    onChange={(e) => setSelectedShareProgramId(e.target.value)}
                    style={{
                      width: "100%",
                      padding: "0.65rem 0.85rem",
                      borderRadius: "10px",
                      border: "1px solid var(--border-subtle)",
                      background: "var(--bg-secondary)",
                      color: "#fff",
                      fontSize: "0.86rem",
                    }}
                  >
                    {programs.map((p) => (
                      <option key={p.id} value={p.id}>
                        【完走率{p.completionRate}%】{p.title}（{p.playerName}）
                      </option>
                    ))}
                  </select>
                </div>

                {/* Generated URL Box */}
                {(() => {
                  const targetProg = programs.find((p) => p.id === selectedShareProgramId) || programs[0];
                  const refId = activeReferrerRole === "player_referrer" ? targetProg.playerId : "intro-suzuki";
                  const generatedUrl = `https://aiueo.tv/watch?show=${targetProg.id}&ref=${refId}`;
                  return (
                    <div
                      style={{
                        padding: "0.95rem",
                        borderRadius: "12px",
                        background: "var(--bg-secondary)",
                        border: "1px solid rgba(16, 185, 129, 0.4)",
                        marginBottom: "1rem",
                      }}
                    >
                      <div style={{ fontSize: "0.75rem", color: "#34d399", fontWeight: 800, marginBottom: "0.3rem" }}>
                        あなたの専用トラッキングURL（30日間Cookie保持・継続課金自動紐付け）：
                      </div>
                      <div
                        style={{
                          fontFamily: "monospace",
                          fontSize: "0.84rem",
                          padding: "0.55rem 0.75rem",
                          borderRadius: "8px",
                          background: "rgba(0,0,0,0.45)",
                          color: "#a7f3d0",
                          wordBreak: "break-all",
                          marginBottom: "0.75rem",
                        }}
                      >
                        {generatedUrl}
                      </div>

                      <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
                        <button
                          type="button"
                          onClick={() => handleCopyReferralLink(targetProg)}
                          style={{
                            flex: 1,
                            padding: "0.65rem 1rem",
                            borderRadius: "10px",
                            border: "none",
                            background: "#10b981",
                            color: "#07090f",
                            fontWeight: 900,
                            fontSize: "0.84rem",
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: "0.4rem",
                          }}
                        >
                          <Copy size={15} />
                          <span>紹介URLをコピーする</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleSimulateReferralConversion}
                          style={{
                            padding: "0.65rem 1rem",
                            borderRadius: "10px",
                            border: "1px solid #f59e0b",
                            background: "rgba(245, 158, 11, 0.18)",
                            color: "#fbbf24",
                            fontWeight: 800,
                            fontSize: "0.82rem",
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "0.4rem",
                          }}
                        >
                          <UserPlus size={15} />
                          <span>このリンクから1人入会をシミュレート</span>
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Right: Referral History Ledger (ステップ1要件: 紹介履歴の記録) */}
              <div className="card-panel">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" }}>
                  <h3 style={{ fontSize: "1.1rem", fontWeight: 900, display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    <Users size={20} color="#38bdf8" />
                    <span>紹介履歴＆継続報酬台帳（毎月20%自動計上）</span>
                  </h3>
                  <span
                    style={{
                      fontSize: "0.78rem",
                      fontWeight: 900,
                      color: "#34d399",
                      background: "rgba(16, 185, 129, 0.15)",
                      padding: "0.25rem 0.65rem",
                      borderRadius: "999px",
                    }}
                  >
                    現在 {referralRecords.length}名継続 ＝ 月額 {(referralRecords.length * 200).toLocaleString()}円
                  </span>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: "0.65rem", marginTop: "0.85rem" }}>
                  {referralRecords.map((rec) => (
                    <div
                      key={rec.id}
                      style={{
                        padding: "0.8rem 0.95rem",
                        borderRadius: "11px",
                        background: "var(--bg-secondary)",
                        border: "1px solid var(--border-subtle)",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem" }}>
                        <span style={{ fontWeight: 800, fontSize: "0.88rem" }}>{rec.viewerName}</span>
                        <span
                          style={{
                            fontSize: "0.75rem",
                            fontWeight: 800,
                            color: "#07090f",
                            background: "#10b981",
                            padding: "0.15rem 0.55rem",
                            borderRadius: "999px",
                          }}
                        >
                          紹介者報酬 +{rec.referrerCut}円/月 ({rec.status})
                        </span>
                      </div>
                      <div style={{ fontSize: "0.77rem", color: "var(--text-secondary)", marginTop: "0.25rem" }}>
                        入口番組: {rec.entryProgramTitle}
                      </div>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          fontSize: "0.73rem",
                          color: "var(--text-muted)",
                          marginTop: "0.35rem",
                        }}
                      >
                        <span>紹介者: {rec.referrerName}</span>
                        <span>
                          内訳: プレイヤー枠{rec.playerPoolCut}円 / 紹介{rec.referrerCut}円 / 運営{rec.operatorCut}円
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* =====================================================================
            TAB 4: 企画概要・世界ベンチマーク根拠＆収益分配シミュレーター
           ===================================================================== */}
        {activeTab === "blueprint" && (
          <div>
            {/* Section A: Interactive Revenue Share Simulator */}
            <div className="card-panel" style={{ marginBottom: "1.75rem" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.55rem", marginBottom: "0.35rem" }}>
                <TrendingUp size={22} color="#f59e0b" />
                <h2 style={{ fontSize: "1.3rem", fontWeight: 900 }}>
                  アイウエオTV 収益分配シミュレーター（60% / 20% / 20% ＆ 直接流入 60% / 0% / 40%）
                </h2>
              </div>
              <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", marginBottom: "1.25rem" }}>
                視聴者月額1,000円（計算母数）に対して、「紹介経由の会員数」「直接流入の会員数」「あなた自身の紹介人数・視聴シェア」を動かすと、3者の収益がリアルタイムに試算できます。
              </p>

              <div className="two-col-grid">
                {/* Sliders */}
                <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                  <div
                    style={{
                      padding: "0.9rem 1rem",
                      borderRadius: "12px",
                      background: "var(--bg-secondary)",
                      border: "1px solid var(--border-subtle)",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 800, fontSize: "0.86rem" }}>
                      <span>① 紹介経由での入会視聴者数（60% / 20% / 20%）</span>
                      <span style={{ color: "#34d399" }}>{simReferredViewers.toLocaleString()} 人</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={5000}
                      step={50}
                      value={simReferredViewers}
                      onChange={(e) => setSimReferredViewers(Number(e.target.value))}
                      style={{ width: "100%", marginTop: "0.5rem", accentColor: "#10b981" }}
                    />
                  </div>

                  <div
                    style={{
                      padding: "0.9rem 1rem",
                      borderRadius: "12px",
                      background: "var(--bg-secondary)",
                      border: "1px solid var(--border-subtle)",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 800, fontSize: "0.86rem" }}>
                      <span>② 直接流入（紹介なし）の視聴者数（60% / 0% / 40%）</span>
                      <span style={{ color: "#38bdf8" }}>{simDirectViewers.toLocaleString()} 人</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={5000}
                      step={50}
                      value={simDirectViewers}
                      onChange={(e) => setSimDirectViewers(Number(e.target.value))}
                      style={{ width: "100%", marginTop: "0.5rem", accentColor: "#38bdf8" }}
                    />
                  </div>

                  <div
                    style={{
                      padding: "0.9rem 1rem",
                      borderRadius: "12px",
                      background: "var(--bg-secondary)",
                      border: "1px solid rgba(245, 158, 11, 0.35)",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 800, fontSize: "0.86rem" }}>
                      <span>③ プレイヤー個人の試算：自分の番組の視聴時間シェア</span>
                      <span style={{ color: "#fbbf24" }}>{simMyWatchSharePct}%</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={100}
                      step={1}
                      value={simMyWatchSharePct}
                      onChange={(e) => setSimMyWatchSharePct(Number(e.target.value))}
                      style={{ width: "100%", marginTop: "0.5rem", accentColor: "#f59e0b" }}
                    />
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontWeight: 800,
                        fontSize: "0.86rem",
                        marginTop: "0.75rem",
                      }}
                    >
                      <span>④ あなた自身が紹介リンクで呼んだ視聴者数（1人200円）</span>
                      <span style={{ color: "#34d399" }}>{simMySelfReferred.toLocaleString()} 人</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1000}
                      step={5}
                      value={simMySelfReferred}
                      onChange={(e) => setSimMySelfReferred(Number(e.target.value))}
                      style={{ width: "100%", marginTop: "0.5rem", accentColor: "#10b981" }}
                    />
                  </div>
                </div>

                {/* Live Calculation Output */}
                {(() => {
                  const totalViewers = simReferredViewers + simDirectViewers;
                  const totalRevenue = totalViewers * 1000;
                  const totalPlayerPool = totalViewers * 600;
                  const totalReferrerPool = simReferredViewers * 200;
                  const totalOperatorPool = simReferredViewers * 200 + simDirectViewers * 400;

                  const myWatchIncome = Math.round(totalPlayerPool * (simMyWatchSharePct / 100));
                  const myReferralIncome = simMySelfReferred * 200;
                  const myTotalMonthly = myWatchIncome + myReferralIncome;

                  return (
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "space-between",
                        gap: "0.9rem",
                      }}
                    >
                      <div className="three-col-grid">
                        <div
                          style={{
                            padding: "1rem",
                            borderRadius: "12px",
                            background: "rgba(245, 158, 11, 0.14)",
                            border: "1px solid rgba(245, 158, 11, 0.4)",
                          }}
                        >
                          <div style={{ fontSize: "0.76rem", fontWeight: 800, color: "#fbbf24" }}>
                            プレイヤー全体分配枠 (60%)
                          </div>
                          <div style={{ fontSize: "1.35rem", fontWeight: 900, marginTop: "0.2rem" }}>
                            {totalPlayerPool.toLocaleString()}円
                          </div>
                          <div style={{ fontSize: "0.73rem", color: "var(--text-muted)" }}>
                            全会員 {totalViewers.toLocaleString()}人 × 600円
                          </div>
                        </div>

                        <div
                          style={{
                            padding: "1rem",
                            borderRadius: "12px",
                            background: "rgba(16, 185, 129, 0.14)",
                            border: "1px solid rgba(16, 185, 129, 0.4)",
                          }}
                        >
                          <div style={{ fontSize: "0.76rem", fontWeight: 800, color: "#34d399" }}>
                            紹介者全体分配枠 (20%)
                          </div>
                          <div style={{ fontSize: "1.35rem", fontWeight: 900, marginTop: "0.2rem" }}>
                            {totalReferrerPool.toLocaleString()}円
                          </div>
                          <div style={{ fontSize: "0.73rem", color: "var(--text-muted)" }}>
                            紹介入会 {simReferredViewers.toLocaleString()}人 × 200円
                          </div>
                        </div>

                        <div
                          style={{
                            padding: "1rem",
                            borderRadius: "12px",
                            background: "rgba(56, 189, 248, 0.14)",
                            border: "1px solid rgba(56, 189, 248, 0.4)",
                          }}
                        >
                          <div style={{ fontSize: "0.76rem", fontWeight: 800, color: "#7dd3fc" }}>
                            運営取り分 (20% / 40%)
                          </div>
                          <div style={{ fontSize: "1.35rem", fontWeight: 900, marginTop: "0.2rem" }}>
                            {totalOperatorPool.toLocaleString()}円
                          </div>
                          <div style={{ fontSize: "0.73rem", color: "var(--text-muted)" }}>
                            紹介200円＋直接流入400円
                          </div>
                        </div>
                      </div>

                      {/* Personal Earnings Box */}
                      <div
                        style={{
                          padding: "1.2rem",
                          borderRadius: "14px",
                          background: "linear-gradient(135deg, rgba(245,158,11,0.2) 0%, rgba(16,185,129,0.2) 100%)",
                          border: "1px solid #f59e0b",
                        }}
                      >
                        <div style={{ fontSize: "0.8rem", fontWeight: 800, color: "#fde68a" }}>
                          ★ あなた個人（プレイヤー兼紹介者）の月間受取額シミュレーション
                        </div>
                        <div
                          style={{
                            fontSize: "2rem",
                            fontWeight: 900,
                            color: "#fff",
                            margin: "0.2rem 0",
                          }}
                        >
                          月額 {myTotalMonthly.toLocaleString()} 円{" "}
                          <span style={{ fontSize: "0.95rem", color: "#fbbf24" }}>
                            （年間 {(myTotalMonthly * 12).toLocaleString()} 円）
                          </span>
                        </div>
                        <div style={{ fontSize: "0.82rem", color: "#e2e8f0" }}>
                          内訳：番組視聴枠 <strong>{myWatchIncome.toLocaleString()}円</strong>（全体視聴の
                          {simMyWatchSharePct}%） ＋ 自分の紹介報酬 <strong>{myReferralIncome.toLocaleString()}円</strong>（
                          {simMySelfReferred}人 × 200円）
                        </div>
                        <div style={{ fontSize: "0.75rem", color: "#a7f3d0", marginTop: "0.35rem" }}>
                          ※全体流通総額: 月間 {totalRevenue.toLocaleString()}円（プレイヤー＋紹介者＋運営の合計＝100%）
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>

            {/* Section B: 4-Step Launch Order Roadmap */}
            <div style={{ marginBottom: "1.75rem" }}>
              <h3 style={{ fontSize: "1.15rem", fontWeight: 900, marginBottom: "0.85rem" }}>
                立ち上げの順番（4ステップ本線ロードマップ）
              </h3>
              <div className="four-step-grid">
                {[
                  {
                    step: "STEP 01",
                    title: "場（プラットフォーム）の構築",
                    desc: "会員登録、月額決済（1,000円）、番組の視聴、視聴履歴の記録、紹介履歴の記録ができる土台を最優先で整備。",
                    badge: "本プロトタイプで基盤実装済",
                    color: "#38bdf8",
                  },
                  {
                    step: "STEP 02",
                    title: "プレイヤーの参加",
                    desc: "自分たちの力でチャンスを掴みたい、まだ広く知られていない・売れていないプレイヤーを集める。",
                    badge: "スタジオ機能で参加受付",
                    color: "#f59e0b",
                  },
                  {
                    step: "STEP 03",
                    title: "番組の登録",
                    desc: "プレイヤーが「場」に番組（録画オンデマンド＋30秒無料予告）を入れ、いつでも視聴できるコンテンツ棚を揃える。",
                    badge: "番組登録フォーム稼働中",
                    color: "#a855f7",
                  },
                  {
                    step: "STEP 04",
                    title: "客（視聴者）の呼び込み",
                    desc: "番組が揃った段階で、プレイヤー・紹介者みんなで専用紹介リンクを使って視聴者を呼び込む。",
                    badge: "1タップ紹介URL発行対応",
                    color: "#10b981",
                  },
                ].map((st) => (
                  <div
                    key={st.step}
                    className="card-panel"
                    style={{ borderTop: `3px solid ${st.color}`, display: "flex", flexDirection: "column", justifyContent: "space-between" }}
                  >
                    <div>
                      <div style={{ fontSize: "0.76rem", fontWeight: 900, color: st.color }}>{st.step}</div>
                      <h4 style={{ fontSize: "1.02rem", fontWeight: 900, margin: "0.25rem 0 0.5rem" }}>{st.title}</h4>
                      <p style={{ fontSize: "0.81rem", color: "var(--text-secondary)" }}>{st.desc}</p>
                    </div>
                    <div
                      style={{
                        marginTop: "0.85rem",
                        fontSize: "0.73rem",
                        fontWeight: 800,
                        color: st.color,
                        background: "rgba(255,255,255,0.04)",
                        padding: "0.3rem 0.6rem",
                        borderRadius: "6px",
                        alignSelf: "flex-start",
                      }}
                    >
                      ● {st.badge}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Section C: Global Benchmarks & Undecided Items Official Answers */}
            <div className="two-col-grid">
              {/* Global Benchmarks Table */}
              <div className="card-panel">
                <h3
                  style={{
                    fontSize: "1.1rem",
                    fontWeight: 900,
                    marginBottom: "0.4rem",
                    display: "flex",
                    alignItems: "center",
                    gap: "0.5rem",
                  }}
                >
                  <Globe size={20} color="#38bdf8" />
                  <span>世界規模のベンチマーク調査と設計根拠</span>
                </h3>
                <p style={{ fontSize: "0.8rem", color: "var(--text-muted)", marginBottom: "1rem" }}>
                  なぜこの作りとUIにするべきなのか、世界で急成長中の5大プラットフォームの実証データに基づく根拠です。
                </p>

                <div style={{ display: "flex", flexDirection: "column", gap: "0.8rem" }}>
                  {GLOBAL_BENCHMARKS.map((bm) => (
                    <div
                      key={bm.name}
                      style={{
                        padding: "0.85rem 1rem",
                        borderRadius: "11px",
                        background: "var(--bg-secondary)",
                        border: "1px solid var(--border-subtle)",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                        <span style={{ fontWeight: 900, fontSize: "0.92rem", color: "#fbbf24" }}>
                          {bm.name} ({bm.country})
                        </span>
                        <span
                          style={{
                            fontSize: "0.72rem",
                            fontWeight: 800,
                            padding: "0.18rem 0.55rem",
                            borderRadius: "999px",
                            background: "rgba(56, 189, 248, 0.15)",
                            color: "#7dd3fc",
                          }}
                        >
                          実績: {bm.metric}
                        </span>
                      </div>
                      <p style={{ fontSize: "0.8rem", color: "var(--text-secondary)", marginTop: "0.4rem" }}>
                        {bm.insight}
                      </p>
                      <div style={{ fontSize: "0.75rem", color: "#34d399", fontWeight: 700, marginTop: "0.35rem" }}>
                        → アイウエオTVでの採用箇所: {bm.appliedTo}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Official Answers to Undecided Spec Items & Rules */}
              <div className="card-panel">
                <h3
                  style={{
                    fontSize: "1.1rem",
                    fontWeight: 900,
                    marginBottom: "0.4rem",
                    display: "flex",
                    alignItems: "center",
                    gap: "0.5rem",
                  }}
                >
                  <ShieldCheck size={20} color="#10b981" />
                  <span>外部共有時の想定QA＆未確定事項の推奨規定</span>
                </h3>
                <p style={{ fontSize: "0.8rem", color: "var(--text-muted)", marginBottom: "1rem" }}>
                  企画書末尾の「確認メモ（未確定事項）」について、外部パートナーやプレイヤーから質問された際に即答できる標準規定です。
                </p>

                <div style={{ display: "flex", flexDirection: "column", gap: "0.9rem" }}>
                  <div
                    style={{
                      padding: "0.95rem",
                      borderRadius: "12px",
                      background: "var(--bg-secondary)",
                      borderLeft: "4px solid #f59e0b",
                    }}
                  >
                    <div style={{ fontSize: "0.84rem", fontWeight: 900, color: "#fbbf24" }}>
                      Q1. プレイヤー60%（600円）の分配基準は「再生回数」か「総視聴時間」か？
                    </div>
                    <p style={{ fontSize: "0.81rem", color: "var(--text-secondary)", marginTop: "0.35rem" }}>
                      <strong>A. 「視聴者ごとの月間視聴時間シェア（UCPS方式）」を採用します。</strong>
                      <br />
                      ① 再生回数（クリック数）にすると「1分の釣り動画」が有利になって番組の質が落ちるため、Nebula同様に「視聴時間（秒・分）」を基準にします。
                      <br />
                      ② さらに全体プールではなく<strong>「その視聴者が払った600円は、その視聴者が今月見たプレイヤーの間だけで視聴時間按分する」</strong>ため、自分が呼んだファンが自分の番組だけを見れば600円丸ごと自分に入り、有名プレイヤーに吸い取られません。
                    </p>
                  </div>

                  <div
                    style={{
                      padding: "0.95rem",
                      borderRadius: "12px",
                      background: "var(--bg-secondary)",
                      borderLeft: "4px solid #10b981",
                    }}
                  >
                    <div style={{ fontSize: "0.84rem", fontWeight: 900, color: "#34d399" }}>
                      Q2. 番組形式は「録画（オンデマンド）」か「生配信」か？
                    </div>
                    <p style={{ fontSize: "0.81rem", color: "var(--text-secondary)", marginTop: "0.35rem" }}>
                      <strong>A. 「録画番組（オンデマンド配信＋30秒無料プレビュー）」を基本本線とします。</strong>
                      <br />
                      立ち上げステップ3「番組が揃った段階で客を呼び込む」を実現するため、24時間いつでも見られる録画番組で棚を揃えます。また、まだ無名のプレイヤーが生配信で「同時視聴0人」になって心が折れるのを防ぎ、Bilibili型の画面上コメント（弾幕）で常に賑やかな視聴体験を作ります。
                    </p>
                  </div>

                  <div
                    style={{
                      padding: "0.95rem",
                      borderRadius: "12px",
                      background: "var(--bg-secondary)",
                      borderLeft: "4px solid #38bdf8",
                    }}
                  >
                    <div style={{ fontSize: "0.84rem", fontWeight: 900, color: "#7dd3fc" }}>
                      Q3. 月額1,000円の税別・税込区分はどう扱うか？
                    </div>
                    <p style={{ fontSize: "0.81rem", color: "var(--text-secondary)", marginTop: "0.35rem" }}>
                      <strong>A. 「月額1,000円（税別／税込1,100円）」とし、収益分配の計算母数を税抜1,000円とします。</strong>
                      <br />
                      これにより、<strong>プレイヤー600円（60％）・紹介者200円（20％）・運営200円（20％／紹介なし400円）</strong>という企画書の明快な金額が1円の端数も出ずにそのまま成立します。
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
