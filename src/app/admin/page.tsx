"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Shield,
  ArrowLeft,
  TrendingUp,
  Globe,
  Coins,
} from "lucide-react";
import { GLOBAL_BENCHMARKS } from "@/data/platformData";

export default function OperatorAdminPage() {
  const [simReferredViewers, setSimReferredViewers] = useState<number>(300);
  const [simDirectViewers, setSimDirectViewers] = useState<number>(100);

  const totalViewers = simReferredViewers + simDirectViewers;
  const totalRevenue = totalViewers * 1000;
  const totalPlayerPool = totalViewers * 600;
  const totalReferrerPool = simReferredViewers * 200;
  const totalOperatorPool = simReferredViewers * 200 + simDirectViewers * 400;

  return (
    <div className="app-shell">
      <header className="top-header">
        <div className="header-inner">
          <div style={{ display: "flex", alignItems: "center", gap: "0.85rem" }}>
            <Shield size={22} color="#38bdf8" />
            <div>
              <div style={{ fontWeight: 900, fontSize: "1.08rem" }}>
                アイウエオTV 運営管理コンソール
              </div>
              <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                収益分配台帳（60% / 20% / 20% ＆ 60% / 0% / 40%）・4ステップ進行管理・ベンチマーク資料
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
        {/* Revenue Distribution Rules Table & Simulator */}
        <div className="card-panel" style={{ marginBottom: "1.5rem" }}>
          <h2
            style={{
              fontSize: "1.12rem",
              fontWeight: 800,
              marginBottom: "0.85rem",
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
            }}
          >
            <TrendingUp size={19} color="#f59e0b" />
            <span>収益分配ルールと月次シミュレーター（視聴者月額 1,000円）</span>
          </h2>

          <div className="two-col-grid">
            <div style={{ display: "flex", flexDirection: "column", gap: "0.9rem" }}>
              <div
                style={{
                  padding: "0.9rem",
                  borderRadius: "10px",
                  background: "var(--bg-secondary)",
                  border: "1px solid var(--border-subtle)",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 800, fontSize: "0.85rem" }}>
                  <span>紹介経由での入会数（60% / 20% / 20%）</span>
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
                  padding: "0.9rem",
                  borderRadius: "10px",
                  background: "var(--bg-secondary)",
                  border: "1px solid var(--border-subtle)",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 800, fontSize: "0.85rem" }}>
                  <span>直接流入（紹介なし）の入会数（60% / 0% / 40%）</span>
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
            </div>

            <div className="kpi-grid">
              <div
                style={{
                  padding: "1rem",
                  borderRadius: "10px",
                  background: "rgba(245, 158, 11, 0.12)",
                  border: "1px solid rgba(245, 158, 11, 0.35)",
                }}
              >
                <div style={{ fontSize: "0.75rem", fontWeight: 800, color: "#fbbf24" }}>
                  プレイヤー分配 (60%)
                </div>
                <div style={{ fontSize: "1.35rem", fontWeight: 900, marginTop: "0.25rem" }}>
                  {totalPlayerPool.toLocaleString()} 円
                </div>
                <div style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>
                  1人あたり600円
                </div>
              </div>

              <div
                style={{
                  padding: "1rem",
                  borderRadius: "10px",
                  background: "rgba(16, 185, 129, 0.12)",
                  border: "1px solid rgba(16, 185, 129, 0.35)",
                }}
              >
                <div style={{ fontSize: "0.75rem", fontWeight: 800, color: "#34d399" }}>
                  紹介者分配 (20%)
                </div>
                <div style={{ fontSize: "1.35rem", fontWeight: 900, marginTop: "0.25rem" }}>
                  {totalReferrerPool.toLocaleString()} 円
                </div>
                <div style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>
                  紹介入会1人あたり200円
                </div>
              </div>

              <div
                style={{
                  padding: "1rem",
                  borderRadius: "10px",
                  background: "rgba(56, 189, 248, 0.12)",
                  border: "1px solid rgba(56, 189, 248, 0.35)",
                }}
              >
                <div style={{ fontSize: "0.75rem", fontWeight: 800, color: "#7dd3fc" }}>
                  運営取り分 (20% / 40%)
                </div>
                <div style={{ fontSize: "1.35rem", fontWeight: 900, marginTop: "0.25rem" }}>
                  {totalOperatorPool.toLocaleString()} 円
                </div>
                <div style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>
                  月間総売上 {totalRevenue.toLocaleString()}円
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 4-Step Launch Order */}
        <div style={{ marginBottom: "1.5rem" }}>
          <h3 style={{ fontSize: "1.05rem", fontWeight: 800, marginBottom: "0.75rem" }}>
            立ち上げ4ステップ（本線）
          </h3>
          <div className="four-step-grid">
            {[
              {
                step: "1. 場の構築",
                desc: "会員登録、月額決済、番組視聴、視聴履歴の記録、紹介履歴の記録ができる土台を整備。",
              },
              {
                step: "2. プレイヤーの参加",
                desc: "番組を届けるプレイヤーを集める。",
              },
              {
                step: "3. 番組の登録",
                desc: "プレイヤーが場に番組（/studio）を入れ、視聴できるコンテンツを揃える。",
              },
              {
                step: "4. 客の呼び込み",
                desc: "番組が揃った段階で、プレイヤー・紹介者（/partner）みんなで視聴者を呼び込む。",
              },
            ].map((s) => (
              <div key={s.step} className="card-panel">
                <div style={{ fontWeight: 800, fontSize: "0.92rem", color: "#fbbf24", marginBottom: "0.35rem" }}>
                  {s.step}
                </div>
                <p style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>{s.desc}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Global Benchmarks Reference */}
        <div className="card-panel">
          <h3
            style={{
              fontSize: "1.05rem",
              fontWeight: 800,
              marginBottom: "0.85rem",
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
            }}
          >
            <Globe size={18} color="#38bdf8" />
            <span>グローバルベンチマーク調査データ（設計根拠）</span>
          </h3>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            {GLOBAL_BENCHMARKS.map((bm) => (
              <div
                key={bm.name}
                style={{
                  padding: "0.85rem 1rem",
                  borderRadius: "10px",
                  background: "var(--bg-secondary)",
                  border: "1px solid var(--border-subtle)",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }}>
                  <span style={{ fontWeight: 800, fontSize: "0.9rem", color: "#fbbf24" }}>
                    {bm.name} ({bm.country})
                  </span>
                  <span style={{ fontSize: "0.75rem", color: "#7dd3fc", fontWeight: 700 }}>
                    {bm.metric}
                  </span>
                </div>
                <p style={{ fontSize: "0.8rem", color: "var(--text-secondary)", marginTop: "0.3rem" }}>
                  {bm.insight}
                </p>
              </div>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
