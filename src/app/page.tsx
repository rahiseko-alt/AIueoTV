"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  Play,
  Pause,
  Share2,
  Shuffle,
  MessageSquare,
  CheckCircle2,
  Clock,
  Sparkles,
  User,
  Film,
  Users,
  Shield,
} from "lucide-react";
import { usePlatform } from "@/context/PlatformContext";
import { ProgramItem } from "@/data/platformData";

export default function ViewerHomePage() {
  const { programs, viewerWatchMap, addWatchMinutes, addComment } = usePlatform();

  const [selectedProgramId, setSelectedProgramId] = useState<string>(programs[0].id);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [previewMode, setPreviewMode] = useState<"preview30" | "full">("full");
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(12);
  const [categoryFilter, setCategoryFilter] = useState<string>("すべて");
  const [commentInput, setCommentInput] = useState<string>("");
  const [shareToast, setShareToast] = useState<string | null>(null);

  const selectedProgram = useMemo(
    () => programs.find((p) => p.id === selectedProgramId) || programs[0],
    [programs, selectedProgramId]
  );

  // Automatic playback timer & watch history tracking in background
  useEffect(() => {
    if (!isPlaying) return;
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => {
        const next = prev + 1;
        if (next % 15 === 0) {
          addWatchMinutes(selectedProgram.id, 1);
        }
        if (previewMode === "preview30" && next >= 30) {
          return 0;
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [isPlaying, previewMode, selectedProgram.id]);

  const filteredPrograms = useMemo(() => {
    if (categoryFilter === "すべて") return programs;
    return programs.filter((p) => p.category === categoryFilter);
  }, [programs, categoryFilter]);

  const upNextPrograms = useMemo(
    () => programs.filter((p) => p.id !== selectedProgram.id),
    [programs, selectedProgram.id]
  );

  const handleRandomPick = () => {
    const candidates = programs.filter((p) => p.id !== selectedProgram.id);
    const pick = candidates[Math.floor(Math.random() * candidates.length)] || programs[0];
    setSelectedProgramId(pick.id);
    setElapsedSeconds(0);
    setIsPlaying(true);
  };

  const handleShareShow = (prog: ProgramItem) => {
    const url = `${typeof window !== "undefined" ? window.location.origin : "https://site-1120.vercel.app"}/?show=${prog.id}&ref=member`;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(url).catch(() => {});
    }
    setShareToast(`「${prog.title}」のシェアURLをコピーしました`);
    setTimeout(() => setShareToast(null), 3500);
  };

  const handlePostComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentInput.trim()) return;
    addComment(selectedProgram.id, commentInput.trim());
    setCommentInput("");
  };

  return (
    <div className="app-shell">
      {/* Subtle Share Toast */}
      {shareToast && (
        <div
          style={{
            position: "fixed",
            bottom: "1.5rem",
            right: "1.5rem",
            zIndex: 100,
            background: "#10b981",
            color: "#090b10",
            padding: "0.75rem 1.15rem",
            borderRadius: "10px",
            fontWeight: 700,
            fontSize: "0.86rem",
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
            boxShadow: "0 10px 30px rgba(0,0,0,0.5)",
          }}
        >
          <CheckCircle2 size={18} />
          <span>{shareToast}</span>
        </div>
      )}

      {/* Clean Viewer Header (Netflix / ABEMA style) */}
      <header className="top-header">
        <div className="header-inner">
          <div style={{ display: "flex", alignItems: "center", gap: "1.75rem", flexWrap: "wrap" }}>
            <Link href="/" style={{ display: "flex", alignItems: "center", gap: "0.65rem" }}>
              <div
                style={{
                  width: "36px",
                  height: "36px",
                  flexShrink: 0,
                  whiteSpace: "nowrap",
                  borderRadius: "9px",
                  background: "linear-gradient(135deg, #f59e0b 0%, #ef4444 100%)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontWeight: 900,
                  fontSize: "0.95rem",
                  color: "#090b10",
                }}
              >
                アTV
              </div>
              <span style={{ fontWeight: 900, fontSize: "1.18rem", letterSpacing: "-0.02em" }}>
                アイウエオTV
              </span>
            </Link>

            {/* Clean Genre Filter Pills */}
            <nav style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap" }}>
              {[
                "すべて",
                "バラエティ・企画",
                "ドキュメンタリー",
                "音楽・パフォーマンス",
                "スキル・実践",
                "トーク・深掘り",
              ].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  style={{
                    padding: "0.4rem 0.85rem",
                    borderRadius: "999px",
                    border: "none",
                    fontSize: "0.82rem",
                    fontWeight: 600,
                    cursor: "pointer",
                    background:
                      categoryFilter === cat ? "#f8fafc" : "transparent",
                    color: categoryFilter === cat ? "#090b10" : "var(--text-secondary)",
                    transition: "all 0.15s ease",
                  }}
                >
                  {cat}
                </button>
              ))}
            </nav>
          </div>

          {/* Right User Actions */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
            <button
              type="button"
              onClick={handleRandomPick}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.4rem",
                padding: "0.45rem 0.9rem",
                borderRadius: "999px",
                border: "1px solid var(--border-subtle)",
                background: "var(--bg-card)",
                color: "var(--text-primary)",
                fontSize: "0.8rem",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <Shuffle size={14} color="#f59e0b" />
              <span>ランダム発掘</span>
            </button>

            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.4rem",
                padding: "0.4rem 0.8rem",
                borderRadius: "999px",
                background: "rgba(255,255,255,0.06)",
                fontSize: "0.78rem",
                color: "var(--text-secondary)",
                fontWeight: 600,
              }}
            >
              <User size={14} />
              <span>見放題プラン</span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Viewer Content */}
      <main className="main-container">
        {/* Top Theater Area: Video Player + Up Next / Comments */}
        <div className="watch-layout">
          {/* Left: Clean Video Player & Episode Info */}
          <div>
            <div
              style={{
                position: "relative",
                width: "100%",
                aspectRatio: "16 / 9",
                borderRadius: "14px",
                background: selectedProgram.gradientBg,
                overflow: "hidden",
                border: "1px solid rgba(255,255,255,0.12)",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                padding: "1.25rem",
                boxShadow: "0 20px 50px rgba(0,0,0,0.6)",
              }}
            >
              {/* Top Bar inside Player */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem" }}>
                <span
                  style={{
                    padding: "0.25rem 0.7rem",
                    borderRadius: "6px",
                    background: "rgba(0,0,0,0.65)",
                    color: "#fff",
                    fontSize: "0.75rem",
                    fontWeight: 700,
                  }}
                >
                  {selectedProgram.category}
                </span>

                <div
                  style={{
                    display: "inline-flex",
                    background: "rgba(0,0,0,0.65)",
                    padding: "0.2rem",
                    borderRadius: "8px",
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewMode("preview30");
                      setElapsedSeconds(0);
                    }}
                    style={{
                      padding: "0.22rem 0.6rem",
                      borderRadius: "6px",
                      border: "none",
                      fontSize: "0.73rem",
                      fontWeight: 700,
                      cursor: "pointer",
                      background: previewMode === "preview30" ? "#f59e0b" : "transparent",
                      color: previewMode === "preview30" ? "#090b10" : "#cbd5e1",
                    }}
                  >
                    予告 (30秒)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMode("full")}
                    style={{
                      padding: "0.22rem 0.6rem",
                      borderRadius: "6px",
                      border: "none",
                      fontSize: "0.73rem",
                      fontWeight: 700,
                      cursor: "pointer",
                      background: previewMode === "full" ? "#fff" : "transparent",
                      color: previewMode === "full" ? "#090b10" : "#cbd5e1",
                    }}
                  >
                    本編 ({selectedProgram.durationMinutes}分)
                  </button>
                </div>
              </div>

              {/* Center Visual Scene */}
              <div
                style={{
                  margin: "auto 0",
                  maxWidth: "680px",
                  background: "rgba(9, 11, 16, 0.7)",
                  backdropFilter: "blur(8px)",
                  padding: "1.2rem 1.4rem",
                  borderRadius: "12px",
                  border: "1px solid rgba(255,255,255,0.1)",
                }}
              >
                <div style={{ fontSize: "0.8rem", color: "#fbbf24", fontWeight: 700, marginBottom: "0.3rem" }}>
                  {selectedProgram.playerName}
                </div>
                <h1 style={{ fontSize: "clamp(1.1rem, 2vw, 1.5rem)", fontWeight: 800, lineHeight: 1.35 }}>
                  {selectedProgram.title}
                </h1>
                <p style={{ fontSize: "0.86rem", color: "#cbd5e1", marginTop: "0.35rem" }}>
                  {selectedProgram.previewHook}
                </p>
              </div>

              {/* Bottom Player Bar */}
              <div
                style={{
                  background: "rgba(9, 11, 16, 0.85)",
                  padding: "0.6rem 0.9rem",
                  borderRadius: "10px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "1rem",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flex: 1 }}>
                  <button
                    type="button"
                    onClick={() => setIsPlaying(!isPlaying)}
                    style={{
                      width: "34px",
                      height: "34px",
                      borderRadius: "50%",
                      border: "none",
                      background: "#fff",
                      color: "#090b10",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      cursor: "pointer",
                      flexShrink: 0,
                    }}
                    aria-label={isPlaying ? "一時停止" : "再生"}
                  >
                    {isPlaying ? <Pause size={16} /> : <Play size={16} />}
                  </button>

                  {/* Progress Bar */}
                  <div style={{ flex: 1, display: "flex", alignItems: "center", gap: "0.75rem" }}>
                    <div
                      style={{
                        flex: 1,
                        height: "5px",
                        borderRadius: "999px",
                        background: "rgba(255,255,255,0.2)",
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          width: `${Math.min(100, (elapsedSeconds / (previewMode === "preview30" ? 30 : 120)) * 100)}%`,
                          height: "100%",
                          background: "#f59e0b",
                        }}
                      />
                    </div>
                    <span style={{ fontSize: "0.76rem", color: "#cbd5e1", fontVariantNumeric: "tabular-nums" }}>
                      {Math.floor(elapsedSeconds / 60)}:{String(elapsedSeconds % 60).padStart(2, "0")} /{" "}
                      {previewMode === "preview30" ? "0:30" : `${selectedProgram.durationMinutes}:00`}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Show Details Below Player */}
            <div
              style={{
                marginTop: "1.15rem",
                display: "flex",
                alignItems: "flex-start",
                justifyContent: "space-between",
                gap: "1rem",
                flexWrap: "wrap",
              }}
            >
              <div>
                <h2 style={{ fontSize: "1.25rem", fontWeight: 800 }}>{selectedProgram.title}</h2>
                <p style={{ fontSize: "0.88rem", color: "var(--text-secondary)", marginTop: "0.2rem" }}>
                  {selectedProgram.subtitle}
                </p>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "0.85rem",
                    marginTop: "0.6rem",
                    fontSize: "0.82rem",
                    color: "var(--text-muted)",
                  }}
                >
                  <span style={{ color: "#fbbf24", fontWeight: 700 }}>{selectedProgram.playerName}</span>
                  <span>•</span>
                  <span>本編 {selectedProgram.durationMinutes}分</span>
                  <span>•</span>
                  <span>あなたの視聴履歴: {viewerWatchMap[selectedProgram.id] || 0}分</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleShareShow(selectedProgram)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.45rem",
                  padding: "0.6rem 1.05rem",
                  borderRadius: "10px",
                  border: "1px solid var(--border-subtle)",
                  background: "var(--bg-card)",
                  color: "#fff",
                  fontSize: "0.84rem",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                <Share2 size={16} />
                <span>友達に紹介・シェア</span>
              </button>
            </div>
          </div>

          {/* Right Sidebar: Comments & Up Next */}
          <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
            {/* Viewer Comments Box */}
            <div className="card-panel" style={{ padding: "1.1rem" }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.45rem",
                  fontWeight: 800,
                  fontSize: "0.92rem",
                  marginBottom: "0.75rem",
                }}
              >
                <MessageSquare size={16} color="#f59e0b" />
                <span>視聴者のコメント</span>
              </div>

              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.5rem",
                  maxHeight: "200px",
                  overflowY: "auto",
                  marginBottom: "0.8rem",
                }}
              >
                {selectedProgram.danmuSamples.map((c, i) => (
                  <div
                    key={i}
                    style={{
                      padding: "0.5rem 0.7rem",
                      borderRadius: "8px",
                      background: "var(--bg-secondary)",
                      fontSize: "0.82rem",
                      color: "var(--text-secondary)",
                    }}
                  >
                    {c}
                  </div>
                ))}
              </div>

              <form onSubmit={handlePostComment} style={{ display: "flex", gap: "0.45rem" }}>
                <input
                  type="text"
                  value={commentInput}
                  onChange={(e) => setCommentInput(e.target.value)}
                  placeholder="応援コメントを入力..."
                  style={{
                    flex: 1,
                    padding: "0.55rem 0.75rem",
                    borderRadius: "8px",
                    border: "1px solid var(--border-subtle)",
                    background: "var(--bg-secondary)",
                    color: "#fff",
                    fontSize: "0.82rem",
                  }}
                />
                <button
                  type="submit"
                  style={{
                    padding: "0.55rem 0.85rem",
                    borderRadius: "8px",
                    border: "none",
                    background: "#f59e0b",
                    color: "#090b10",
                    fontWeight: 800,
                    fontSize: "0.8rem",
                    cursor: "pointer",
                  }}
                >
                  投稿
                </button>
              </form>
            </div>

            {/* Up Next Queue */}
            <div className="card-panel" style={{ padding: "1.1rem" }}>
              <div style={{ fontWeight: 800, fontSize: "0.92rem", marginBottom: "0.75rem" }}>
                次に観るおすすめの番組
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "0.65rem" }}>
                {upNextPrograms.slice(0, 3).map((prog) => (
                  <div
                    key={prog.id}
                    onClick={() => {
                      setSelectedProgramId(prog.id);
                      setElapsedSeconds(0);
                      setIsPlaying(true);
                    }}
                    style={{
                      display: "flex",
                      gap: "0.7rem",
                      alignItems: "center",
                      padding: "0.5rem",
                      borderRadius: "10px",
                      background: "var(--bg-secondary)",
                      cursor: "pointer",
                    }}
                  >
                    <div
                      style={{
                        width: "84px",
                        height: "52px",
                        borderRadius: "7px",
                        background: prog.gradientBg,
                        flexShrink: 0,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Play size={16} color="#fff" />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: "0.82rem",
                          fontWeight: 700,
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {prog.title}
                      </div>
                      <div style={{ fontSize: "0.73rem", color: "var(--text-muted)", marginTop: "0.15rem" }}>
                        {prog.playerName} • {prog.durationMinutes}分
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* All Programs Catalog Grid */}
        <section style={{ marginTop: "2.75rem" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: "1.1rem",
            }}
          >
            <h3 style={{ fontSize: "1.18rem", fontWeight: 800 }}>
              配信中の番組一覧
            </h3>
            <span style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
              全 {filteredPrograms.length} 番組
            </span>
          </div>

          <div className="programs-grid">
            {filteredPrograms.map((prog) => {
              const isCurrent = prog.id === selectedProgram.id;
              return (
                <div
                  key={prog.id}
                  onClick={() => {
                    setSelectedProgramId(prog.id);
                    setElapsedSeconds(0);
                    setIsPlaying(true);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  className="card-panel"
                  style={{
                    padding: "0.9rem",
                    cursor: "pointer",
                    border: isCurrent ? "1.5px solid #f59e0b" : "1px solid var(--border-subtle)",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                  }}
                >
                  <div>
                    <div
                      style={{
                        width: "100%",
                        aspectRatio: "16 / 9",
                        borderRadius: "10px",
                        background: prog.gradientBg,
                        padding: "0.75rem",
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "space-between",
                        marginBottom: "0.8rem",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span
                          style={{
                            fontSize: "0.7rem",
                            fontWeight: 700,
                            padding: "0.18rem 0.5rem",
                            borderRadius: "5px",
                            background: "rgba(0,0,0,0.65)",
                          }}
                        >
                          {prog.category}
                        </span>
                        <span
                          style={{
                            fontSize: "0.7rem",
                            fontWeight: 700,
                            padding: "0.18rem 0.5rem",
                            borderRadius: "5px",
                            background: "rgba(0,0,0,0.65)",
                          }}
                        >
                          {prog.durationMinutes}分
                        </span>
                      </div>

                      <div
                        style={{
                          alignSelf: "flex-start",
                          fontSize: "0.72rem",
                          fontWeight: 700,
                          color: "#fbbf24",
                          background: "rgba(0,0,0,0.7)",
                          padding: "0.2rem 0.55rem",
                          borderRadius: "5px",
                        }}
                      >
                        {isCurrent ? "▶ 再生中" : "▶ 視聴する"}
                      </div>
                    </div>

                    <div style={{ fontSize: "0.76rem", color: "#fbbf24", fontWeight: 700, marginBottom: "0.2rem" }}>
                      {prog.playerName}
                    </div>
                    <h4 style={{ fontSize: "0.95rem", fontWeight: 800, lineHeight: 1.4, marginBottom: "0.3rem" }}>
                      {prog.title}
                    </h4>
                    <p style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>{prog.subtitle}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {/* Clean Footer with Separate Portals for Players, Referrers, and Operators */}
      <footer className="site-footer">
        <div className="footer-inner">
          <div>
            <div style={{ fontWeight: 800, fontSize: "0.95rem" }}>アイウエオTV</div>
            <p style={{ fontSize: "0.78rem", color: "var(--text-muted)", marginTop: "0.2rem" }}>
              みんなで盛り上げて、みんなでチャンスを作る動画・番組配信サービス
            </p>
          </div>

          <div style={{ display: "flex", gap: "1.25rem", flexWrap: "wrap", fontSize: "0.82rem" }}>
            <Link
              href="/studio"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.35rem",
                color: "var(--text-secondary)",
                padding: "0.45rem 0.85rem",
                borderRadius: "8px",
                background: "var(--bg-card)",
                border: "1px solid var(--border-subtle)",
              }}
            >
              <Film size={14} color="#f59e0b" />
              <span>プレイヤー用スタジオ（番組登録）</span>
            </Link>
            <Link
              href="/partner"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.35rem",
                color: "var(--text-secondary)",
                padding: "0.45rem 0.85rem",
                borderRadius: "8px",
                background: "var(--bg-card)",
                border: "1px solid var(--border-subtle)",
              }}
            >
              <Users size={14} color="#10b981" />
              <span>紹介者ポータル（紹介リンク・報酬管理）</span>
            </Link>
            <Link
              href="/admin"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.35rem",
                color: "var(--text-secondary)",
                padding: "0.45rem 0.85rem",
                borderRadius: "8px",
                background: "var(--bg-card)",
                border: "1px solid var(--border-subtle)",
              }}
            >
              <Shield size={14} color="#38bdf8" />
              <span>運営管理コンソール</span>
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
