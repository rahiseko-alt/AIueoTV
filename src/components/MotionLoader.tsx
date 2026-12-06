"use client";

import React, { useMemo } from "react";

interface MotionLoaderProps {
  seed?: string | number;
  label?: string;
}

const VARIANT_COUNT = 6;

const VARIANT_CAPTIONS: Record<number, string> = {
  0: "CH-01 チャンネル調整中...",
  1: "カチンコ準備中！アクションまであと少し",
  2: "あ・い・う・え・お 読み込み中...",
  3: "フィルム爆速巻き取り中...",
  4: "電波キャッチ中... ピピピ",
  5: "スタジオ音響チェック中...",
};

function pickVariant(seed?: string | number): number {
  if (seed === undefined || seed === null) {
    return Math.floor(Math.random() * VARIANT_COUNT);
  }
  const str = String(seed);
  let hash = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash) % VARIANT_COUNT;
}

export function MotionLoader({ seed, label }: MotionLoaderProps) {
  const variant = useMemo(() => pickVariant(seed), [seed]);
  const caption = label || VARIANT_CAPTIONS[variant] || "読み込み中...";

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 5,
        backgroundColor: "#0a0a0a",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "16px",
        padding: "20px",
        overflow: "hidden",
        pointerEvents: "none",
      }}
      aria-live="polite"
    >
      {/* Variant 0: Retro TV Color Bars + Scanline */}
      {variant === 0 && (
        <div
          style={{
            position: "relative",
            width: "164px",
            height: "102px",
            borderRadius: "12px",
            border: "3px solid #feea3b",
            backgroundColor: "#141414",
            overflow: "hidden",
            display: "flex",
            padding: "8px",
            gap: "4px",
            boxShadow: "0 0 28px rgba(254, 234, 59, 0.22)",
          }}
        >
          {["#feea3b", "#38bdf8", "#4ade80", "#f472b6", "#fb923c", "#ffffff"].map(
            (color, idx) => (
              <div
                key={color}
                style={{
                  flex: 1,
                  borderRadius: "4px",
                  backgroundColor: color,
                  transformOrigin: "bottom center",
                  animation: `aiueo-bar-wave 0.9s ease-in-out ${idx * 0.1}s infinite`,
                }}
              />
            )
          )}
          <div
            style={{
              position: "absolute",
              inset: 0,
              height: "36%",
              background:
                "linear-gradient(180deg, transparent, rgba(255,255,255,0.28), transparent)",
              animation: "aiueo-scanline 1.4s linear infinite",
            }}
          />
          <div
            style={{
              position: "absolute",
              right: "10px",
              top: "8px",
              padding: "2px 6px",
              borderRadius: "4px",
              backgroundColor: "rgba(0,0,0,0.8)",
              color: "#feea3b",
              fontSize: "10px",
              fontWeight: 900,
              letterSpacing: "0.06em",
            }}
          >
            ON AIR
          </div>
        </div>
      )}

      {/* Variant 1: Director's Clapperboard */}
      {variant === 1 && (
        <div style={{ position: "relative", width: "128px", height: "108px" }}>
          <div
            style={{
              position: "absolute",
              right: "6px",
              top: "0px",
              display: "flex",
              alignItems: "center",
              gap: "5px",
              fontSize: "10px",
              fontWeight: 900,
              color: "#f87171",
              animation: "aiueo-blink 0.8s step-end infinite",
            }}
          >
            <span
              style={{
                width: "8px",
                height: "8px",
                borderRadius: "999px",
                backgroundColor: "#ef4444",
                display: "inline-block",
              }}
            />
            REC
          </div>
          <svg viewBox="0 0 120 100" width="128" height="108" aria-hidden="true">
            <g
              style={{
                transformOrigin: "18px 38px",
                animation: "aiueo-clap 1.1s ease-in-out infinite",
              }}
            >
              <rect x="14" y="22" width="92" height="16" rx="3" fill="#feea3b" />
              <polygon points="24,22 36,22 28,38 16,38" fill="#111111" />
              <polygon points="48,22 60,22 52,38 40,38" fill="#111111" />
              <polygon points="72,22 84,22 76,38 64,38" fill="#111111" />
              <polygon points="94,22 104,22 98,38 88,38" fill="#111111" />
            </g>
            <rect
              x="14"
              y="38"
              width="92"
              height="52"
              rx="5"
              fill="#1c1c1c"
              stroke="#feea3b"
              strokeWidth="2.5"
            />
            <line x1="24" y1="54" x2="96" y2="54" stroke="#3f3f46" strokeWidth="2" />
            <text
              x="60"
              y="74"
              textAnchor="middle"
              fill="#feea3b"
              fontSize="13"
              fontWeight="900"
              letterSpacing="1.5"
            >
              AIUEO TV
            </text>
          </svg>
        </div>
      )}

      {/* Variant 2: Kinetic あ・い・う・え・お Bounce */}
      {variant === 2 && (
        <div style={{ display: "flex", alignItems: "flex-end", gap: "8px", height: "68px" }}>
          {["あ", "い", "う", "え", "お"].map((ch, idx) => (
            <div
              key={ch}
              style={{
                width: "38px",
                height: "38px",
                borderRadius: "10px",
                backgroundColor: idx % 2 === 0 ? "#feea3b" : "#1f1f1f",
                border: idx % 2 === 0 ? "none" : "2px solid #feea3b",
                color: idx % 2 === 0 ? "#000000" : "#feea3b",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "19px",
                fontWeight: 900,
                animation: `aiueo-bounce-letter 1.05s ease-in-out ${idx * 0.11}s infinite`,
                boxShadow: "0 6px 16px rgba(254, 234, 59, 0.18)",
              }}
            >
              {ch}
            </div>
          ))}
        </div>
      )}

      {/* Variant 3: Twin Cinema Film Reels */}
      {variant === 3 && (
        <div style={{ width: "160px", display: "flex", flexDirection: "column", alignItems: "center", gap: "8px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
            {[0, 1].map((idx) => (
              <svg
                key={idx}
                viewBox="0 0 64 64"
                width="54"
                height="54"
                style={{
                  animation: `${idx === 0 ? "aiueo-spin" : "aiueo-spin-rev"} 1.3s linear infinite`,
                }}
                aria-hidden="true"
              >
                <circle cx="32" cy="32" r="28" fill="#18181b" stroke="#feea3b" strokeWidth="3" />
                <circle cx="32" cy="14" r="6" fill="#feea3b" />
                <circle cx="32" cy="50" r="6" fill="#feea3b" />
                <circle cx="14" cy="32" r="6" fill="#feea3b" />
                <circle cx="50" cy="32" r="6" fill="#feea3b" />
                <circle cx="32" cy="32" r="5" fill="#ffffff" />
              </svg>
            ))}
          </div>
          <div
            style={{
              width: "140px",
              height: "14px",
              borderRadius: "4px",
              border: "1.5px solid #feea3b",
              overflow: "hidden",
              backgroundColor: "#141414",
              position: "relative",
            }}
          >
            <div
              style={{
                width: "220px",
                height: "100%",
                backgroundImage:
                  "repeating-linear-gradient(90deg, #feea3b 0px, #feea3b 12px, transparent 12px, transparent 22px)",
                opacity: 0.85,
                animation: "aiueo-film-scroll 0.6s linear infinite",
              }}
            />
          </div>
        </div>
      )}

      {/* Variant 4: Broadcast Signal Radar */}
      {variant === 4 && (
        <div
          style={{
            position: "relative",
            width: "108px",
            height: "108px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {[0, 0.45, 0.9].map((delay) => (
            <div
              key={delay}
              style={{
                position: "absolute",
                width: "66px",
                height: "66px",
                borderRadius: "999px",
                border: "2.5px solid #feea3b",
                animation: `aiueo-radar-pulse 1.5s ease-out ${delay}s infinite`,
              }}
            />
          ))}
          <div
            style={{
              width: "46px",
              height: "46px",
              borderRadius: "12px",
              backgroundColor: "#feea3b",
              color: "#000000",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontWeight: 900,
              fontSize: "15px",
              boxShadow: "0 0 22px rgba(254, 234, 59, 0.4)",
            }}
          >
            TV
          </div>
        </div>
      )}

      {/* Variant 5: Studio Equalizer */}
      {variant === 5 && (
        <div
          style={{
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "center",
            gap: "6px",
            height: "64px",
            padding: "8px 16px",
            borderRadius: "12px",
            backgroundColor: "#141414",
            border: "1px solid #2e2e2e",
          }}
        >
          {[0.0, 0.14, 0.28, 0.08, 0.36, 0.18, 0.05, 0.3, 0.12].map((delay, idx) => (
            <div
              key={idx}
              style={{
                width: "8px",
                height: "46px",
                borderRadius: "999px",
                backgroundColor: idx % 3 === 0 ? "#ffffff" : "#feea3b",
                transformOrigin: "bottom center",
                animation: `aiueo-eq-bar 0.72s ease-in-out ${delay}s infinite`,
              }}
            />
          ))}
        </div>
      )}

      <div
        style={{
          fontSize: "13.5px",
          fontWeight: 800,
          color: "#f4f4f5",
          letterSpacing: "0.04em",
          textAlign: "center",
        }}
      >
        {caption}
      </div>
    </div>
  );
}
