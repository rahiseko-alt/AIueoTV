"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Share2,
  Copy,
  CheckCircle2,
  ArrowLeft,
  UserPlus,
  Users,
} from "lucide-react";
import { usePlatform } from "@/context/PlatformContext";

export default function PartnerPortalPage() {
  const { programs, referralRecords, addReferralConversion } = usePlatform();

  const [roleType, setRoleType] = useState<"only_referrer" | "player_referrer">("only_referrer");
  const [selectedProgramId, setSelectedProgramId] = useState<string>(programs[0].id);
  const [toast, setToast] = useState<string | null>(null);

  const targetProgram = programs.find((p) => p.id === selectedProgramId) || programs[0];
  const refCode = roleType === "player_referrer" ? targetProgram.playerId : "intro-suzuki";
  const referralUrl = `https://site-1120.vercel.app/?show=${targetProgram.id}&ref=${refCode}`;

  const handleCopy = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(referralUrl).catch(() => {});
    }
    setToast("紹介URLをコピーしました");
    setTimeout(() => setToast(null), 3500);
  };

  const handleSimulateJoin = () => {
    addReferralConversion(targetProgram.id, roleType);
    setToast("紹介リンク経由で新規視聴者1名の入会が記録されました（+200円/月）");
    setTimeout(() => setToast(null), 3500);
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
            <Share2 size={22} color="#10b981" />
            <div>
              <div style={{ fontWeight: 900, fontSize: "1.08rem" }}>
                アイウエオTV 紹介者ポータル
              </div>
              <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                視聴者紹介リンクの発行・紹介履歴・継続報酬（20%＝200円/人）の管理画面
              </div>
            </div>
          </div>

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
      </header>

      <main className="main-container">
        <div className="kpi-grid" style={{ marginBottom: "1.5rem" }}>
          <div className="card-panel">
            <div style={{ fontSize: "0.78rem", color: "var(--text-muted)", fontWeight: 700 }}>
              紹介経由の継続会員数
            </div>
            <div style={{ fontSize: "1.8rem", fontWeight: 900, marginTop: "0.25rem" }}>
              {referralRecords.length} 名
            </div>
            <div style={{ fontSize: "0.76rem", color: "#34d399", marginTop: "0.2rem" }}>
              会員が継続する限り毎月報酬が発生
            </div>
          </div>

          <div className="card-panel">
            <div style={{ fontSize: "0.78rem", color: "var(--text-muted)", fontWeight: 700 }}>
              今月の紹介報酬合計（20%枠）
            </div>
            <div style={{ fontSize: "1.8rem", fontWeight: 900, marginTop: "0.25rem", color: "#34d399" }}>
              {(referralRecords.length * 200).toLocaleString()} 円
            </div>
            <div style={{ fontSize: "0.76rem", color: "var(--text-secondary)", marginTop: "0.2rem" }}>
              視聴者1人あたり月額200円（20%）
            </div>
          </div>

          <div className="card-panel">
            <div style={{ fontSize: "0.78rem", color: "var(--text-muted)", fontWeight: 700 }}>
              紹介ルール
            </div>
            <div style={{ fontSize: "1rem", fontWeight: 800, marginTop: "0.45rem" }}>
              「紹介のみ」でも「プレイヤー兼任」でも参加可能
            </div>
            <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: "0.2rem" }}>
              ※プレイヤー紹介（スカウト報酬）はありません
            </div>
          </div>
        </div>

        <div className="two-col-grid">
          {/* Left: Link Generator */}
          <div className="card-panel">
            <h2 style={{ fontSize: "1.08rem", fontWeight: 800, marginBottom: "1rem" }}>
              番組別の紹介リンクを発行する
            </h2>

            <div style={{ marginBottom: "1rem" }}>
              <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, marginBottom: "0.35rem" }}>
                参加区分
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.6rem" }}>
                <button
                  type="button"
                  onClick={() => setRoleType("only_referrer")}
                  style={{
                    padding: "0.7rem",
                    borderRadius: "9px",
                    border:
                      roleType === "only_referrer"
                        ? "1.5px solid #10b981"
                        : "1px solid var(--border-subtle)",
                    background:
                      roleType === "only_referrer"
                        ? "rgba(16, 185, 129, 0.14)"
                        : "var(--bg-secondary)",
                    color: "#fff",
                    textAlign: "left",
                    cursor: "pointer",
                  }}
                >
                  <div style={{ fontWeight: 800, fontSize: "0.84rem", color: "#34d399" }}>
                    紹介のみで参加
                  </div>
                  <div style={{ fontSize: "0.73rem", color: "var(--text-muted)", marginTop: "0.15rem" }}>
                    1人入会につき毎月200円（20%）
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setRoleType("player_referrer")}
                  style={{
                    padding: "0.7rem",
                    borderRadius: "9px",
                    border:
                      roleType === "player_referrer"
                        ? "1.5px solid #f59e0b"
                        : "1px solid var(--border-subtle)",
                    background:
                      roleType === "player_referrer"
                        ? "rgba(245, 158, 11, 0.14)"
                        : "var(--bg-secondary)",
                    color: "#fff",
                    textAlign: "left",
                    cursor: "pointer",
                  }}
                >
                  <div style={{ fontWeight: 800, fontSize: "0.84rem", color: "#fbbf24" }}>
                    プレイヤー兼紹介者
                  </div>
                  <div style={{ fontSize: "0.73rem", color: "var(--text-muted)", marginTop: "0.15rem" }}>
                    紹介200円＋視聴枠最大600円
                  </div>
                </button>
              </div>
            </div>

            <div style={{ marginBottom: "1rem" }}>
              <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, marginBottom: "0.35rem" }}>
                入口にする番組を選択
              </label>
              <select
                value={selectedProgramId}
                onChange={(e) => setSelectedProgramId(e.target.value)}
                style={{
                  width: "100%",
                  padding: "0.65rem 0.85rem",
                  borderRadius: "9px",
                  border: "1px solid var(--border-subtle)",
                  background: "var(--bg-secondary)",
                  color: "#fff",
                  fontSize: "0.85rem",
                }}
              >
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}（{p.playerName}）
                  </option>
                ))}
              </select>
            </div>

            <div
              style={{
                padding: "0.9rem",
                borderRadius: "10px",
                background: "var(--bg-secondary)",
                border: "1px solid var(--border-subtle)",
              }}
            >
              <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginBottom: "0.3rem" }}>
                専用紹介URL：
              </div>
              <div
                style={{
                  fontFamily: "monospace",
                  fontSize: "0.82rem",
                  padding: "0.5rem 0.7rem",
                  borderRadius: "7px",
                  background: "rgba(0,0,0,0.4)",
                  color: "#6ee7b7",
                  wordBreak: "break-all",
                  marginBottom: "0.75rem",
                }}
              >
                {referralUrl}
              </div>

              <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={handleCopy}
                  style={{
                    flex: 1,
                    padding: "0.65rem 1rem",
                    borderRadius: "8px",
                    border: "none",
                    background: "#10b981",
                    color: "#090b10",
                    fontWeight: 800,
                    fontSize: "0.84rem",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "0.4rem",
                  }}
                >
                  <Copy size={15} />
                  <span>URLをコピー</span>
                </button>
                <button
                  type="button"
                  onClick={handleSimulateJoin}
                  style={{
                    padding: "0.65rem 1rem",
                    borderRadius: "8px",
                    border: "1px solid var(--border-subtle)",
                    background: "var(--bg-card)",
                    color: "#fff",
                    fontWeight: 700,
                    fontSize: "0.82rem",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "0.4rem",
                  }}
                >
                  <UserPlus size={15} />
                  <span>入会テスト記録 (+1名)</span>
                </button>
              </div>
            </div>
          </div>

          {/* Right: Referral History */}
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
              <Users size={19} color="#38bdf8" />
              <span>紹介履歴一覧</span>
            </h2>

            <div style={{ display: "flex", flexDirection: "column", gap: "0.65rem" }}>
              {referralRecords.map((rec) => (
                <div
                  key={rec.id}
                  style={{
                    padding: "0.8rem 0.95rem",
                    borderRadius: "10px",
                    background: "var(--bg-secondary)",
                    border: "1px solid var(--border-subtle)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontWeight: 800, fontSize: "0.86rem" }}>{rec.viewerName}</span>
                    <span
                      style={{
                        fontSize: "0.75rem",
                        fontWeight: 800,
                        color: "#34d399",
                      }}
                    >
                      +{rec.referrerCut}円 / 月 ({rec.status})
                    </span>
                  </div>
                  <div style={{ fontSize: "0.76rem", color: "var(--text-secondary)", marginTop: "0.2rem" }}>
                    入口番組: {rec.entryProgramTitle}
                  </div>
                  <div style={{ fontSize: "0.72rem", color: "var(--text-muted)", marginTop: "0.2rem" }}>
                    紹介者: {rec.referrerName} • 入会日: {rec.joinedDate}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
