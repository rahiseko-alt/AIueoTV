import React from "react";
import {
  AbsoluteFill,
  Audio,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

export const OVERVIEW_FPS = 30;
export const OVERVIEW_TOTAL_FRAMES = 1800; // Exactly 60.00s

const FONT_STACK =
  '"Noto Sans CJK JP", "Noto Sans JP", "Hiragino Sans", "Yu Gothic", sans-serif';

const YELLOW = "#feea3b";
const BG_BLACK = "#09090b";
const CARD_BG = "#141418";
const CARD_BORDER = "rgba(255, 255, 255, 0.12)";
const MUTED = "#a1a1aa";

// Exact timeline matched to generated edge-tts narration durations (total 57.288s + clean pauses = 60.00s)
const SCENES = {
  s1: { start: 0, duration: 270 }, // 9.00s (audio 8.64s)
  s2: { start: 270, duration: 285 }, // 9.50s (audio 9.00s)
  s3: { start: 555, duration: 500 }, // 16.67s (audio 16.152s)
  s4: { start: 1055, duration: 295 }, // 9.83s (audio 9.312s)
  s5: { start: 1350, duration: 450 }, // 15.00s (audio 14.184s)
} as const;

const BackgroundLayer: React.FC<{ accent?: "yellow" | "warm" | "neutral" }> = ({
  accent = "yellow",
}) => {
  const frame = useCurrentFrame();
  const drift = Math.sin(frame / 45) * 40;
  const glowColor =
    accent === "warm"
      ? "rgba(254, 234, 59, 0.16)"
      : accent === "neutral"
        ? "rgba(254, 234, 59, 0.09)"
        : "rgba(254, 234, 59, 0.13)";

  return (
    <AbsoluteFill
      style={{
        backgroundColor: BG_BLACK,
        overflow: "hidden",
      }}
    >
      {/* Subtle radial glow */}
      <div
        style={{
          position: "absolute",
          top: -180 + drift,
          left: "50%",
          transform: "translateX(-50%)",
          width: 1100,
          height: 1100,
          borderRadius: "50%",
          background: `radial-gradient(circle, ${glowColor} 0%, rgba(9,9,11,0) 68%)`,
        }}
      />
      {/* Subtle grid texture */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage:
            "linear-gradient(rgba(255,255,255,0.03) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.03) 1px, transparent 1px)",
          backgroundSize: "72px 72px",
          opacity: 0.7,
        }}
      />
    </AbsoluteFill>
  );
};

const SubtitleBar: React.FC<{ lines: Array<{ from: number; to: number; text: string }> }> = ({
  lines,
}) => {
  const frame = useCurrentFrame();
  const active = lines.find((l) => frame >= l.from && frame < l.to);
  if (!active) return null;

  const localF = frame - active.from;
  const opacity = interpolate(localF, [0, 6], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div
      style={{
        position: "absolute",
        left: 56,
        right: 56,
        bottom: 185,
        display: "flex",
        justifyContent: "center",
        opacity,
      }}
    >
      <div
        style={{
          backgroundColor: "rgba(0, 0, 0, 0.82)",
          border: "1px solid rgba(254, 234, 59, 0.35)",
          borderRadius: 18,
          padding: "20px 28px",
          color: "#ffffff",
          fontFamily: FONT_STACK,
          fontSize: 34,
          fontWeight: 700,
          lineHeight: 1.5,
          textAlign: "center",
          letterSpacing: "0.02em",
          boxShadow: "0 12px 36px rgba(0,0,0,0.55)",
        }}
      >
        {active.text}
      </div>
    </div>
  );
};

const TopBrandBar: React.FC<{ stepLabel: string }> = ({ stepLabel }) => {
  return (
    <div
      style={{
        position: "absolute",
        top: 86,
        left: 64,
        right: 64,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        fontFamily: FONT_STACK,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div
          style={{
            width: 14,
            height: 14,
            borderRadius: "50%",
            backgroundColor: YELLOW,
          }}
        />
        <span
          style={{
            color: YELLOW,
            fontSize: 32,
            fontWeight: 900,
            letterSpacing: "0.04em",
          }}
        >
          AIueo TV
        </span>
      </div>
      <span
        style={{
          color: MUTED,
          fontSize: 24,
          fontWeight: 700,
          letterSpacing: "0.08em",
          border: "1px solid rgba(255,255,255,0.16)",
          borderRadius: 999,
          padding: "8px 20px",
        }}
      >
        {stepLabel}
      </span>
    </div>
  );
};

/**
 * SCENE 1: Hook (0:00 - 0:09, 270f)
 */
const Scene1Hook: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const b1Enter = spring({ frame, fps, config: { damping: 14, stiffness: 160 } });
  const b2Enter = spring({ frame: frame - 82, fps, config: { damping: 14, stiffness: 160 } });
  const b3Enter = spring({ frame: frame - 165, fps, config: { damping: 13, stiffness: 140 } });

  const b1Strike = interpolate(frame, [40, 62], [0, 100], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const b2Strike = interpolate(frame, [120, 145], [0, 100], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const fadeOut = interpolate(frame, [252, 270], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ opacity: fadeOut, fontFamily: FONT_STACK }}>
      <BackgroundLayer accent="neutral" />

      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "0 76px",
          gap: 54,
        }}
      >
        {/* Beat 1 */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-start",
            opacity: b1Enter,
            transform: `translateY(${(1 - b1Enter) * 40}px)`,
          }}
        >
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 12,
              backgroundColor: "rgba(239, 68, 68, 0.16)",
              border: "1px solid rgba(239, 68, 68, 0.45)",
              color: "#f87171",
              fontSize: 26,
              fontWeight: 800,
              padding: "8px 20px",
              borderRadius: 10,
              marginBottom: 18,
            }}
          >
            <span>AD 0:15</span>
            <span style={{ opacity: 0.7 }}>スキップ不可</span>
          </div>
          <div style={{ position: "relative", display: "inline-block" }}>
            <div
              style={{
                fontSize: 66,
                fontWeight: 900,
                color: frame >= 165 ? "#71717a" : "#ffffff",
                lineHeight: 1.25,
                transition: "color 0.2s",
              }}
            >
              広告に邪魔される動画。
            </div>
            <div
              style={{
                position: "absolute",
                left: 0,
                top: "52%",
                height: 7,
                width: `${b1Strike}%`,
                backgroundColor: "#ef4444",
                borderRadius: 4,
              }}
            />
          </div>
        </div>

        {/* Beat 2 */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-start",
            opacity: b2Enter,
            transform: `translateY(${(1 - b2Enter) * 40}px)`,
          }}
        >
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 12,
              backgroundColor: "rgba(255, 255, 255, 0.08)",
              border: "1px solid rgba(255, 255, 255, 0.18)",
              color: "#d4d4d8",
              fontSize: 26,
              fontWeight: 800,
              padding: "8px 20px",
              borderRadius: 10,
              marginBottom: 18,
            }}
          >
            <span>バズ至上主義</span>
          </div>
          <div style={{ position: "relative", display: "inline-block" }}>
            <div
              style={{
                fontSize: 66,
                fontWeight: 900,
                color: frame >= 165 ? "#71717a" : "#ffffff",
                lineHeight: 1.25,
              }}
            >
              再生数稼ぎだけの動画。
            </div>
            <div
              style={{
                position: "absolute",
                left: 0,
                top: "52%",
                height: 7,
                width: `${b2Strike}%`,
                backgroundColor: "#ef4444",
                borderRadius: 4,
              }}
            />
          </div>
        </div>

        {/* Beat 3 */}
        <div
          style={{
            marginTop: 24,
            opacity: b3Enter,
            transform: `scale(${0.92 + 0.08 * b3Enter}) translateY(${(1 - b3Enter) * 32}px)`,
          }}
        >
          <div
            style={{
              width: 96,
              height: 8,
              backgroundColor: YELLOW,
              borderRadius: 4,
              marginBottom: 28,
            }}
          />
          <div
            style={{
              fontSize: 72,
              fontWeight: 900,
              color: "#ffffff",
              lineHeight: 1.32,
            }}
          >
            そろそろ、
            <br />
            <span style={{ color: YELLOW }}>違う場所</span>があってもいい。
          </div>
        </div>
      </div>

      <SubtitleBar
        lines={[
          { from: 4, to: 82, text: "広告に邪魔される動画。" },
          { from: 82, to: 165, text: "再生数稼ぎだけの動画。" },
          { from: 165, to: 266, text: "そろそろ、違う場所があってもいい。" },
        ]}
      />
    </AbsoluteFill>
  );
};

/**
 * SCENE 2: AIueo TV Reveal (0:09 - 0:18.5, 285f)
 */
const Scene2Reveal: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const logoSpring = spring({ frame, fps, config: { damping: 12, stiffness: 120 } });
  const p1 = spring({ frame: frame - 55, fps, config: { damping: 14, stiffness: 150 } });
  const p2 = spring({ frame: frame - 105, fps, config: { damping: 14, stiffness: 150 } });
  const p3 = spring({ frame: frame - 160, fps, config: { damping: 14, stiffness: 150 } });

  const fadeOut = interpolate(frame, [267, 285], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const features = [
    {
      anim: p1,
      tag: "NO ADS",
      title: "広告ゼロ",
      desc: "途中で止まらず、動画そのものに集中できる",
    },
    {
      anim: p2,
      tag: "ORIGINAL",
      title: "オリジナル動画 & 限定講座",
      desc: "ここでしか観られない実践コンテンツが集まる",
    },
    {
      anim: p3,
      tag: "COMMUNITY",
      title: "みんなで育てていく場",
      desc: "観る・つくる・広めるがひとつの輪でつながる",
    },
  ];

  return (
    <AbsoluteFill style={{ opacity: fadeOut, fontFamily: FONT_STACK }}>
      <BackgroundLayer accent="warm" />
      <TopBrandBar stepLabel="OVERVIEW" />

      <div
        style={{
          position: "absolute",
          top: 230,
          left: 64,
          right: 64,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
        }}
      >
        {/* Brand Logo Lockup */}
        <div
          style={{
            transform: `scale(${0.8 + 0.2 * logoSpring})`,
            opacity: logoSpring,
            textAlign: "center",
            marginBottom: 64,
          }}
        >
          <div
            style={{
              display: "inline-block",
              backgroundColor: YELLOW,
              color: "#000000",
              fontSize: 28,
              fontWeight: 900,
              letterSpacing: "0.14em",
              padding: "10px 26px",
              borderRadius: 999,
              marginBottom: 24,
            }}
          >
            NEW VIDEO PLATFORM
          </div>
          <div
            style={{
              fontSize: 122,
              fontWeight: 900,
              color: YELLOW,
              letterSpacing: "0.02em",
              lineHeight: 1.05,
              textShadow: "0 16px 60px rgba(254, 234, 59, 0.28)",
            }}
          >
            AIueo TV
          </div>
          <div
            style={{
              marginTop: 18,
              fontSize: 34,
              fontWeight: 700,
              color: "#e4e4e7",
            }}
          >
            アイウエオ ティービー
          </div>
        </div>

        {/* 3 Feature Pills */}
        <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: 26 }}>
          {features.map((item) => (
            <div
              key={item.tag}
              style={{
                opacity: item.anim,
                transform: `translateY(${(1 - item.anim) * 36}px)`,
                backgroundColor: CARD_BG,
                border: `1px solid ${CARD_BORDER}`,
                borderLeft: `8px solid ${YELLOW}`,
                borderRadius: 22,
                padding: "30px 34px",
              }}
            >
              <div
                style={{
                  fontSize: 22,
                  fontWeight: 900,
                  color: YELLOW,
                  letterSpacing: "0.12em",
                  marginBottom: 8,
                }}
              >
                {item.tag}
              </div>
              <div
                style={{
                  fontSize: 44,
                  fontWeight: 900,
                  color: "#ffffff",
                  marginBottom: 8,
                }}
              >
                {item.title}
              </div>
              <div
                style={{
                  fontSize: 28,
                  fontWeight: 600,
                  color: MUTED,
                  lineHeight: 1.4,
                }}
              >
                {item.desc}
              </div>
            </div>
          ))}
        </div>
      </div>

      <SubtitleBar
        lines={[
          {
            from: 6,
            to: 145,
            text: "AIueo TVは、広告ゼロでオリジナル動画や限定講座を楽しめる",
          },
          {
            from: 145,
            to: 278,
            text: "みんなで育てていく動画プラットフォームです。",
          },
        ]}
      />
    </AbsoluteFill>
  );
};

/**
 * SCENE 3: Transparent ¥1,000 Revenue Split (0:18.5 - 0:35.2, 500f)
 */
const Scene3Split: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const headerAnim = spring({ frame, fps, config: { damping: 14, stiffness: 140 } });
  const bar1 = spring({ frame: frame - 150, fps, config: { damping: 14, stiffness: 120 } });
  const bar2 = spring({ frame: frame - 285, fps, config: { damping: 14, stiffness: 120 } });
  const bar3 = spring({ frame: frame - 375, fps, config: { damping: 14, stiffness: 120 } });

  const ringProgress = interpolate(frame, [110, 410], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const fadeOut = interpolate(frame, [482, 500], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const R = 148;
  const C = 2 * Math.PI * R;
  const seg60 = C * 0.6 * Math.min(1, ringProgress / 0.6);
  const seg20a =
    ringProgress > 0.6 ? C * 0.2 * Math.min(1, (ringProgress - 0.6) / 0.2) : 0;
  const seg20b =
    ringProgress > 0.8 ? C * 0.2 * Math.min(1, (ringProgress - 0.8) / 0.2) : 0;

  return (
    <AbsoluteFill style={{ opacity: fadeOut, fontFamily: FONT_STACK }}>
      <BackgroundLayer accent="yellow" />
      <TopBrandBar stepLabel="REVENUE MODEL" />

      <div
        style={{
          position: "absolute",
          top: 190,
          left: 64,
          right: 64,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
        }}
      >
        {/* Header */}
        <div
          style={{
            opacity: headerAnim,
            transform: `translateY(${(1 - headerAnim) * 24}px)`,
            textAlign: "center",
            marginBottom: 34,
          }}
        >
          <div
            style={{
              fontSize: 56,
              fontWeight: 900,
              color: "#ffffff",
              lineHeight: 1.25,
            }}
          >
            会費の行き先が、
            <span style={{ color: YELLOW }}>すべて透明</span>。
          </div>
          <div
            style={{
              marginTop: 14,
              fontSize: 30,
              fontWeight: 700,
              color: MUTED,
            }}
          >
            有料プラン（月額 ¥1,000）の分配ルール
          </div>
        </div>

        {/* Donut Chart */}
        <div
          style={{
            position: "relative",
            width: 360,
            height: 360,
            marginBottom: 36,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <svg width={360} height={360} viewBox="0 0 360 360">
            <circle
              cx={180}
              cy={180}
              r={R}
              fill="none"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth={38}
            />
            {/* 60% Player */}
            <circle
              cx={180}
              cy={180}
              r={R}
              fill="none"
              stroke={YELLOW}
              strokeWidth={38}
              strokeDasharray={`${seg60} ${C}`}
              transform="rotate(-90 180 180)"
            />
            {/* 20% Referrer */}
            <circle
              cx={180}
              cy={180}
              r={R}
              fill="none"
              stroke="#38bdf8"
              strokeWidth={38}
              strokeDasharray={`${seg20a} ${C}`}
              strokeDashoffset={-C * 0.6}
              transform="rotate(-90 180 180)"
            />
            {/* 20% Platform */}
            <circle
              cx={180}
              cy={180}
              r={R}
              fill="none"
              stroke="#71717a"
              strokeWidth={38}
              strokeDasharray={`${seg20b} ${C}`}
              strokeDashoffset={-C * 0.8}
              transform="rotate(-90 180 180)"
            />
          </svg>
          <div
            style={{
              position: "absolute",
              textAlign: "center",
            }}
          >
            <div style={{ fontSize: 24, fontWeight: 700, color: MUTED }}>月額プラン</div>
            <div style={{ fontSize: 56, fontWeight: 900, color: "#ffffff" }}>¥1,000</div>
          </div>
        </div>

        {/* 3 Breakdown Cards */}
        <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: 20 }}>
          {/* 60% */}
          <div
            style={{
              opacity: bar1,
              transform: `translateX(${(1 - bar1) * -40}px)`,
              backgroundColor: CARD_BG,
              border: "2px solid rgba(254, 234, 59, 0.55)",
              borderRadius: 20,
              padding: "24px 30px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 20,
            }}
          >
            <div>
              <div style={{ fontSize: 38, fontWeight: 900, color: YELLOW }}>
                60%　つくり手へ
              </div>
              <div style={{ fontSize: 25, fontWeight: 600, color: "#e4e4e7", marginTop: 6 }}>
                有料会員の有効視聴時間シェアに応じて分配
              </div>
            </div>
            <div style={{ fontSize: 42, fontWeight: 900, color: "#ffffff", whiteSpace: "nowrap" }}>
              ¥600
            </div>
          </div>

          {/* 20% Referrer */}
          <div
            style={{
              opacity: bar2,
              transform: `translateX(${(1 - bar2) * -40}px)`,
              backgroundColor: CARD_BG,
              border: "2px solid rgba(56, 189, 248, 0.45)",
              borderRadius: 20,
              padding: "24px 30px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 20,
            }}
          >
            <div>
              <div style={{ fontSize: 38, fontWeight: 900, color: "#38bdf8" }}>
                20%　紹介者へ
              </div>
              <div style={{ fontSize: 25, fontWeight: 600, color: "#e4e4e7", marginTop: 6 }}>
                紹介した有料会員が継続する間、毎月還元
              </div>
            </div>
            <div style={{ fontSize: 42, fontWeight: 900, color: "#ffffff", whiteSpace: "nowrap" }}>
              ¥200
            </div>
          </div>

          {/* 20% Operator */}
          <div
            style={{
              opacity: bar3,
              transform: `translateX(${(1 - bar3) * -40}px)`,
              backgroundColor: CARD_BG,
              border: `1px solid ${CARD_BORDER}`,
              borderRadius: 20,
              padding: "22px 30px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 20,
            }}
          >
            <div>
              <div style={{ fontSize: 34, fontWeight: 900, color: "#d4d4d8" }}>
                20%　プラットフォーム運営
              </div>
              <div style={{ fontSize: 23, fontWeight: 600, color: MUTED, marginTop: 4 }}>
                ※直接入会（紹介者なし）の場合は運営40%
              </div>
            </div>
            <div style={{ fontSize: 38, fontWeight: 900, color: "#d4d4d8", whiteSpace: "nowrap" }}>
              ¥200
            </div>
          </div>
        </div>
      </div>

      <SubtitleBar
        lines={[
          { from: 6, to: 118, text: "特徴は、会費の行き先がすべて透明なこと。" },
          {
            from: 118,
            to: 278,
            text: "月額千円の有料プランでは、60%を視聴時間に応じてつくり手へ、",
          },
          {
            from: 278,
            to: 492,
            text: "20%を継続中の紹介者へ、残りを運営へ分配します。",
          },
        ]}
      />
    </AbsoluteFill>
  );
};

/**
 * SCENE 4: 3 Ways to Participate (0:35.2 - 0:45.0, 295f)
 */
const Scene4Roles: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const headerAnim = spring({ frame, fps, config: { damping: 14, stiffness: 140 } });
  const c1 = spring({ frame: frame - 35, fps, config: { damping: 14, stiffness: 145 } });
  const c2 = spring({ frame: frame - 75, fps, config: { damping: 14, stiffness: 145 } });
  const c3 = spring({ frame: frame - 115, fps, config: { damping: 14, stiffness: 145 } });
  const deviceAnim = spring({ frame: frame - 175, fps, config: { damping: 14, stiffness: 140 } });

  const fadeOut = interpolate(frame, [277, 295], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const roles = [
    {
      anim: c1,
      badge: "01  観る",
      color: YELLOW,
      title: "広告ゼロで集中して視聴",
      note: "有料プランで見放題 ／ 無料枠は月10時間まで",
    },
    {
      anim: c2,
      badge: "02  つくる",
      color: "#34d399",
      title: "観られた時間で正当に報われる",
      note: "登録者数に頼らない仕組み（※運営承認制）",
    },
    {
      anim: c3,
      badge: "03  広める",
      color: "#38bdf8",
      title: "応援したい場を広げて継続関与",
      note: "紹介QR・リンクで応援の輪を広げる（※運営承認制）",
    },
  ];

  return (
    <AbsoluteFill style={{ opacity: fadeOut, fontFamily: FONT_STACK }}>
      <BackgroundLayer accent="neutral" />
      <TopBrandBar stepLabel="3 ROLES" />

      <div
        style={{
          position: "absolute",
          top: 205,
          left: 64,
          right: 64,
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div
          style={{
            opacity: headerAnim,
            transform: `translateY(${(1 - headerAnim) * 24}px)`,
            marginBottom: 42,
          }}
        >
          <div style={{ fontSize: 54, fontWeight: 900, color: "#ffffff", lineHeight: 1.3 }}>
            1つのアカウントで、
            <br />
            <span style={{ color: YELLOW }}>観る・つくる・広める</span>。
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 26 }}>
          {roles.map((r) => (
            <div
              key={r.badge}
              style={{
                opacity: r.anim,
                transform: `translateY(${(1 - r.anim) * 34}px)`,
                backgroundColor: CARD_BG,
                border: `1px solid ${CARD_BORDER}`,
                borderRadius: 24,
                padding: "30px 34px",
              }}
            >
              <div
                style={{
                  display: "inline-block",
                  backgroundColor: "rgba(255,255,255,0.06)",
                  border: `1px solid ${r.color}`,
                  color: r.color,
                  fontSize: 26,
                  fontWeight: 900,
                  padding: "6px 20px",
                  borderRadius: 999,
                  marginBottom: 14,
                }}
              >
                {r.badge}
              </div>
              <div style={{ fontSize: 40, fontWeight: 900, color: "#ffffff", marginBottom: 8 }}>
                {r.title}
              </div>
              <div style={{ fontSize: 26, fontWeight: 600, color: MUTED }}>{r.note}</div>
            </div>
          ))}
        </div>

        {/* Multi-device pill */}
        <div
          style={{
            marginTop: 34,
            opacity: deviceAnim,
            transform: `translateY(${(1 - deviceAnim) * 20}px)`,
            backgroundColor: "rgba(254, 234, 59, 0.1)",
            border: "1px solid rgba(254, 234, 59, 0.35)",
            borderRadius: 18,
            padding: "22px 28px",
            textAlign: "center",
            color: "#ffffff",
            fontSize: 30,
            fontWeight: 800,
          }}
        >
          スマホでも PC でも視聴 OK
          <span style={{ color: MUTED, fontSize: 24, fontWeight: 600, marginLeft: 12 }}>
            （同時視聴1台まで）
          </span>
        </div>
      </div>

      <SubtitleBar
        lines={[
          {
            from: 6,
            to: 155,
            text: "1つのアカウントで、観る・つくる・広めるを広げられる。",
          },
          {
            from: 155,
            to: 288,
            text: "スマホでもパソコンでも、好きな場所で楽しめます。",
          },
        ]}
      />
    </AbsoluteFill>
  );
};

/**
 * SCENE 5: Free Test Phase CTA & Closing (0:45.0 - 1:00.0, 450f)
 */
const Scene5CTA: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const badgeSpring = spring({ frame, fps, config: { damping: 12, stiffness: 140 } });
  const cardSpring = spring({ frame: frame - 45, fps, config: { damping: 14, stiffness: 130 } });
  const brandSpring = spring({ frame: frame - 195, fps, config: { damping: 12, stiffness: 120 } });

  const pulse = 1 + Math.sin(frame / 10) * 0.025;

  return (
    <AbsoluteFill style={{ fontFamily: FONT_STACK }}>
      <BackgroundLayer accent="warm" />

      <div
        style={{
          position: "absolute",
          top: 190,
          left: 64,
          right: 64,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
        }}
      >
        {/* Test Phase Badge */}
        <div
          style={{
            opacity: badgeSpring,
            transform: `scale(${(0.85 + 0.15 * badgeSpring) * pulse})`,
            backgroundColor: YELLOW,
            color: "#000000",
            fontSize: 36,
            fontWeight: 900,
            padding: "16px 42px",
            borderRadius: 999,
            marginBottom: 42,
            boxShadow: "0 12px 44px rgba(254, 234, 59, 0.35)",
          }}
        >
          現在 無料テスト運用中
        </div>

        {/* Two-tier transparent card */}
        <div
          style={{
            width: "100%",
            opacity: cardSpring,
            transform: `translateY(${(1 - cardSpring) * 34}px)`,
            display: "flex",
            flexDirection: "column",
            gap: 24,
            marginBottom: 70,
          }}
        >
          <div
            style={{
              backgroundColor: CARD_BG,
              border: "2px solid rgba(254, 234, 59, 0.65)",
              borderRadius: 26,
              padding: "36px 34px",
              textAlign: "left",
            }}
          >
            <div style={{ fontSize: 26, fontWeight: 800, color: YELLOW, marginBottom: 10 }}>
              いま試せる無料枠
            </div>
            <div style={{ fontSize: 52, fontWeight: 900, color: "#ffffff", lineHeight: 1.2 }}>
              月10時間まで無料視聴
            </div>
            <div style={{ fontSize: 28, fontWeight: 600, color: "#d4d4d8", marginTop: 10 }}>
              クレジットカード不要・翌月1日に自動リセット
            </div>
          </div>

          <div
            style={{
              backgroundColor: CARD_BG,
              border: `1px solid ${CARD_BORDER}`,
              borderRadius: 26,
              padding: "30px 34px",
              textAlign: "left",
            }}
          >
            <div style={{ fontSize: 24, fontWeight: 800, color: MUTED, marginBottom: 8 }}>
              順次スタート予定
            </div>
            <div style={{ fontSize: 42, fontWeight: 900, color: "#ffffff" }}>
              有料プラン　月額 ¥1,000（見放題）
            </div>
          </div>
        </div>

        {/* Final Brand Lockup */}
        <div
          style={{
            opacity: brandSpring,
            transform: `scale(${0.86 + 0.14 * brandSpring})`,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
          }}
        >
          <div
            style={{
              fontSize: 34,
              fontWeight: 700,
              color: "#e4e4e7",
              marginBottom: 18,
            }}
          >
            まずは覗いてみてください
          </div>
          <div
            style={{
              fontSize: 118,
              fontWeight: 900,
              color: YELLOW,
              letterSpacing: "0.02em",
              lineHeight: 1.05,
              textShadow: "0 16px 60px rgba(254, 234, 59, 0.3)",
            }}
          >
            AIueo TV
          </div>
          <div
            style={{
              marginTop: 26,
              backgroundColor: "rgba(255, 255, 255, 0.08)",
              border: "1px solid rgba(255, 255, 255, 0.22)",
              borderRadius: 999,
              padding: "16px 40px",
              fontSize: 34,
              fontWeight: 800,
              color: "#ffffff",
              letterSpacing: "0.03em",
            }}
          >
            aiueotv.vercel.app
          </div>
        </div>
      </div>

      <SubtitleBar
        lines={[
          { from: 6, to: 145, text: "現在、月10時間まで観られる無料テスト運用中。" },
          { from: 145, to: 285, text: "月額千円の有料プランも順次スタート予定です。" },
          { from: 285, to: 432, text: "まずは覗いてみてください。AIueo TV。" },
        ]}
      />
    </AbsoluteFill>
  );
};

export const AiueoOverview60s: React.FC = () => {
  const frame = useCurrentFrame();
  const progressPct = (frame / OVERVIEW_TOTAL_FRAMES) * 100;

  // Ducked BGM under narration, gentle fade-in & clean fade-out
  const bgmVolume = (f: number) => {
    const fadeIn = interpolate(f, [0, 25], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    const fadeOut = interpolate(f, [OVERVIEW_TOTAL_FRAMES - 45, OVERVIEW_TOTAL_FRAMES], [1, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    const base = f >= OVERVIEW_TOTAL_FRAMES - 75 ? 0.2 : 0.13;
    return base * fadeIn * fadeOut;
  };

  return (
    <AbsoluteFill style={{ backgroundColor: BG_BLACK }}>
      {/* Background Music (looped cleanly at ducked level) */}
      <Audio
        src={staticFile("media/bgm_source.m4a")}
        startFrom={0}
        loop
        volume={bgmVolume}
      />

      {/* Scene 1 */}
      <Sequence from={SCENES.s1.start} durationInFrames={SCENES.s1.duration}>
        <Scene1Hook />
        <Sequence from={4}>
          <Audio src={staticFile("media/overview/scene1.mp3")} volume={1} />
        </Sequence>
      </Sequence>

      {/* Scene 2 */}
      <Sequence from={SCENES.s2.start} durationInFrames={SCENES.s2.duration}>
        <Scene2Reveal />
        <Sequence from={6}>
          <Audio src={staticFile("media/overview/scene2.mp3")} volume={1} />
        </Sequence>
      </Sequence>

      {/* Scene 3 */}
      <Sequence from={SCENES.s3.start} durationInFrames={SCENES.s3.duration}>
        <Scene3Split />
        <Sequence from={6}>
          <Audio src={staticFile("media/overview/scene3.mp3")} volume={1} />
        </Sequence>
      </Sequence>

      {/* Scene 4 */}
      <Sequence from={SCENES.s4.start} durationInFrames={SCENES.s4.duration}>
        <Scene4Roles />
        <Sequence from={6}>
          <Audio src={staticFile("media/overview/scene4.mp3")} volume={1} />
        </Sequence>
      </Sequence>

      {/* Scene 5 */}
      <Sequence from={SCENES.s5.start} durationInFrames={SCENES.s5.duration}>
        <Scene5CTA />
        <Sequence from={6}>
          <Audio src={staticFile("media/overview/scene5.mp3")} volume={1} />
        </Sequence>
      </Sequence>

      {/* Persistent Top Progress Bar */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 10,
          backgroundColor: "rgba(255,255,255,0.1)",
        }}
      >
        <div
          style={{
            height: "100%",
            width: `${progressPct}%`,
            backgroundColor: YELLOW,
          }}
        />
      </div>
    </AbsoluteFill>
  );
};
