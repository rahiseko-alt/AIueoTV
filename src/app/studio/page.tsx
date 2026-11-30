"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Film,
  PlusCircle,
  ArrowLeft,
  Clock,
  Coins,
  CheckCircle2,
  Share2,
} from "lucide-react";
import { usePlatform } from "@/context/PlatformContext";
import { ProgramItem } from "@/data/platformData";

export default function PlayerStudioPage() {
  const { programs, registerProgram } = usePlatform();

  const [newTitle, setNewTitle] = useState("");
  const [newSubtitle, setNewSubtitle] = useState("");
  const [newPlayerName, setNewPlayerName] = useState("劇団ノーネーム・タカシ");
  const [newCategory, setNewCategory] = useState<ProgramItem["category"]>("バラエティ・企画");
  const [newDuration, setNewDuration] = useState(20);
  const [newPreviewHook, setNewPreviewHook] = useState(
    "「最初の30秒で笑わせられなければ、そこで再生を止めてください」"
  );
  const [toast, setToast] = useState<string | null>(null);

  const totalWatchMinutes = programs.reduce((acc, p) => acc + p.totalWatchMinutes, 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const created = registerProgram({
      title: newTitle.trim(),
      subtitle: newSubtitle.trim() || "第1話：新着エピソード",
      playerId: "pl-custom",
      playerName: newPlayerName.trim() || "参加プレイヤー",
      playerRole: "プレイヤー",
      category: newCategory,
      durationMinutes: Number(newDuration) || 15,
      previewHook: newPreviewHook.trim(),
    });
    setNewTitle("");
    setNewSubtitle("");
    setToast(`番組「${created.title}」を公開しました（一般視聴ページに反映済み）`);
    setTimeout(() => setToast(null), 4000);
  };

  return (
    <div className="app-shell">
      {toast && (
        <div
          style={{
            position: "fixed",
            bottom: "1.5rem",
            right: "1.5rem",
            zIndex: 100,
            background: "#10b981",
            color: "#090b10",
            padding: "0.8rem 1.2rem",
            borderRadius: "10px",
            fontWeight: 800,
            fontSize: "0.86rem",
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
          }}
        >
          <CheckCircle2 size={18} />
          <span>{toast}</span>
        </div>
      )}

      <header className="top-header">
        <div className="header-inner">
          <div style={{ display: "flex", alignItems: "center", gap: "0.85rem" }}>
            <Film size={22} color="#f59e0b" />
            <div>
              <div style={{ fontWeight: 900, fontSize: "1.08rem" }}>
                アイウエオTV プレイヤー・スタジオ
              </div>
              <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                番組の登録・視聴時間・プレイヤー分配収益（60%枠）の管理画面
              </div>
            </div>
          </div>

          <div style={{ display: "flex", gap: "0.65rem" }}>
            <Link
              href="/partner"
              style={{
                padding: "0.45rem 0.9rem",
                borderRadius: "8px",
                border: "1px solid var(--border-subtle)",
                background: "var(--bg-card)",
                fontSize: "0.8rem",
                fontWeight: 600,
                display: "inline-flex",
                alignItems: "center",
                gap: "0.35rem",
              }}
            >
              <Share2 size={14} color="#10b981" />
              <span>紹介者ポータルへ</span>
            </Link>
            <Link
              href="/"
              style={{
                padding: "0.45rem 0.9rem",
                borderRadius: "8px",
                border: "1px solid var(--border-subtle)",
                background: "var(--bg-card)",
                fontSize: "0.8rem",
                fontWeight: 700,
                display: "inline-flex",
                alignItems: "center",
                gap: "0.35rem",
              }}
            >
              <ArrowLeft size={14} />
              <span>視聴ページ（トップ）へ戻る</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="main-container">
        {/* KPI Summary Cards */}
        <div className="kpi-grid" style={{ marginBottom: "1.5rem" }}>
          <div className="card-panel">
            <div style={{ fontSize: "0.78rem", color: "var(--text-muted)", fontWeight: 700 }}>
              登録済み番組数
            </div>
            <div style={{ fontSize: "1.8rem", fontWeight: 900, marginTop: "0.25rem" }}>
              {programs.length} 番組
            </div>
            <div style={{ fontSize: "0.76rem", color: "#fbbf24", marginTop: "0.2rem" }}>
              オンデマンド配信＋30秒予告
            </div>
          </div>

          <div className="card-panel">
            <div style={{ fontSize: "0.78rem", color: "var(--text-muted)", fontWeight: 700 }}>
              累計総視聴時間
            </div>
            <div style={{ fontSize: "1.8rem", fontWeight: 900, marginTop: "0.25rem" }}>
              {totalWatchMinutes.toLocaleString()} 分
            </div>
            <div style={{ fontSize: "0.76rem", color: "#34d399", marginTop: "0.2rem" }}>
              視聴者ごとの視聴時間シェアで60%（600円）を按分
            </div>
          </div>

          <div className="card-panel">
            <div style={{ fontSize: "0.78rem", color: "var(--text-muted)", fontWeight: 700 }}>
              プレイヤー収益還元率
            </div>
            <div style={{ fontSize: "1.8rem", fontWeight: 900, marginTop: "0.25rem", color: "#fbbf24" }}>
              60%（600円/人）
            </div>
            <div style={{ fontSize: "0.76rem", color: "var(--text-secondary)", marginTop: "0.2rem" }}>
              ※自分で紹介した視聴者なら＋紹介20%＝最大80%（800円/人）
            </div>
          </div>
        </div>

        <div className="two-col-grid">
          {/* Left: Upload / Register Program Form */}
          <div className="card-panel">
            <h2
              style={{
                fontSize: "1.08rem",
                fontWeight: 800,
                marginBottom: "1rem",
                display: "flex",
                alignItems: "center",
                gap: "0.5rem",
              }}
            >
              <PlusCircle size={19} color="#f59e0b" />
              <span>新しい番組を登録する</span>
            </h2>

            <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "0.9rem" }}>
              <div>
                <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, marginBottom: "0.3rem" }}>
                  プレイヤー名（出演・提供者）
                </label>
                <input
                  type="text"
                  value={newPlayerName}
                  onChange={(e) => setNewPlayerName(e.target.value)}
                  required
                  style={{
                    width: "100%",
                    padding: "0.65rem 0.85rem",
                    borderRadius: "9px",
                    border: "1px solid var(--border-subtle)",
                    background: "var(--bg-secondary)",
                    color: "#fff",
                    fontSize: "0.86rem",
                  }}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, marginBottom: "0.3rem" }}>
                  番組タイトル
                </label>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="番組タイトルを入力..."
                  required
                  style={{
                    width: "100%",
                    padding: "0.65rem 0.85rem",
                    borderRadius: "9px",
                    border: "1px solid var(--border-subtle)",
                    background: "var(--bg-secondary)",
                    color: "#fff",
                    fontSize: "0.86rem",
                  }}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, marginBottom: "0.3rem" }}>
                  サブタイトル・エピソード概要
                </label>
                <input
                  type="text"
                  value={newSubtitle}
                  onChange={(e) => setNewSubtitle(e.target.value)}
                  placeholder="例：第1話：観客3人のライブハウスからの挑戦"
                  style={{
                    width: "100%",
                    padding: "0.65rem 0.85rem",
                    borderRadius: "9px",
                    border: "1px solid var(--border-subtle)",
                    background: "var(--bg-secondary)",
                    color: "#fff",
                    fontSize: "0.86rem",
                  }}
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 120px", gap: "0.75rem" }}>
                <div>
                  <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, marginBottom: "0.3rem" }}>
                    カテゴリ
                  </label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as ProgramItem["category"])}
                    style={{
                      width: "100%",
                      padding: "0.65rem 0.85rem",
                      borderRadius: "9px",
                      border: "1px solid var(--border-subtle)",
                      background: "var(--bg-secondary)",
                      color: "#fff",
                      fontSize: "0.86rem",
                    }}
                  >
                    <option value="バラエティ・企画">バラエティ・企画</option>
                    <option value="ドキュメンタリー">ドキュメンタリー</option>
                    <option value="音楽・パフォーマンス">音楽・パフォーマンス</option>
                    <option value="スキル・実践">スキル・実践</option>
                    <option value="トーク・深掘り">トーク・深掘り</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, marginBottom: "0.3rem" }}>
                    動画尺（分）
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={180}
                    value={newDuration}
                    onChange={(e) => setNewDuration(Number(e.target.value))}
                    style={{
                      width: "100%",
                      padding: "0.65rem 0.85rem",
                      borderRadius: "9px",
                      border: "1px solid var(--border-subtle)",
                      background: "var(--bg-secondary)",
                      color: "#fff",
                      fontSize: "0.86rem",
                    }}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, marginBottom: "0.3rem" }}>
                  30秒予告の見どころテキスト
                </label>
                <input
                  type="text"
                  value={newPreviewHook}
                  onChange={(e) => setNewPreviewHook(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "0.65rem 0.85rem",
                    borderRadius: "9px",
                    border: "1px solid var(--border-subtle)",
                    background: "var(--bg-secondary)",
                    color: "#fff",
                    fontSize: "0.86rem",
                  }}
                />
              </div>

              <button
                type="submit"
                style={{
                  marginTop: "0.4rem",
                  padding: "0.75rem 1.2rem",
                  borderRadius: "10px",
                  border: "none",
                  background: "#f59e0b",
                  color: "#090b10",
                  fontWeight: 800,
                  fontSize: "0.9rem",
                  cursor: "pointer",
                }}
              >
                番組を公開する
              </button>
            </form>
          </div>

          {/* Right: Registered Programs & Watch Share */}
          <div className="card-panel">
            <h2
              style={{
                fontSize: "1.08rem",
                fontWeight: 800,
                marginBottom: "1rem",
                display: "flex",
                alignItems: "center",
                gap: "0.5rem",
              }}
            >
              <Coins size={19} color="#10b981" />
              <span>公開中の番組と視聴実績</span>
            </h2>

            <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
              {programs.map((prog) => {
                const sharePct =
                  totalWatchMinutes > 0
                    ? Math.round((prog.totalWatchMinutes / totalWatchMinutes) * 100)
                    : 0;
                return (
                  <div
                    key={prog.id}
                    style={{
                      padding: "0.85rem 1rem",
                      borderRadius: "10px",
                      background: "var(--bg-secondary)",
                      border: "1px solid var(--border-subtle)",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem" }}>
                      <span style={{ fontSize: "0.76rem", color: "#fbbf24", fontWeight: 700 }}>
                        {prog.playerName}
                      </span>
                      <span style={{ fontSize: "0.76rem", color: "#34d399", fontWeight: 700 }}>
                        視聴シェア {sharePct}% ({prog.totalWatchMinutes.toLocaleString()}分)
                      </span>
                    </div>
                    <div style={{ fontWeight: 800, fontSize: "0.9rem", marginTop: "0.2rem" }}>
                      {prog.title}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
