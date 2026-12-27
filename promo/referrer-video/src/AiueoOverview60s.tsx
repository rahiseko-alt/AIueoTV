import React from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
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
const CYAN = "#38bdf8";

// 127 BPM @ 30fps -> 1 beat = 14.173 frames
// bgm_source.m4a chorus hits at 34.07s -> startFrom=422 (14.07s) so Chorus drops EXACTLY at Scene 3 (frame 600 = 20.00s)!
const BEAT_FRAMES = 14.173;

const SCENES = {
  s1: { start: 0, duration: 225 }, // 7.50s  (audio 6.432s)
  s2: { start: 225, duration: 375 }, // 12.50s (audio 11.016s)
  s3: { start: 600, duration: 495 }, // 16.50s (audio 14.736s) <- CHORUS DROP!
  s4: { start: 1095, duration: 345 }, // 11.50s (audio 9.768s)
  s5: { start: 1440, duration: 360 }, // 12.00s (audio 8.832s)
} as const;

const TEXT_SHADOW_HEAVY =
  "0 8px 28px rgba(0, 0, 0, 0.92), 0 2px 8px rgba(0, 0, 0, 0.98)";

/** Subtle beat-synced pulse (peaks on every 127 BPM beat) */
function useBeatKick(globalFrame: number, intensity = 0.025): number {
  const phase = (globalFrame % BEAT_FRAMES) / BEAT_FRAMES;
  return Math.pow(Math.max(0, 1 - phase * 3.2), 2) * intensity;
}

/** Full-bleed animated background artwork with Ken Burns zoom + dramatic gradient scrim */
const FullBleedVisual: React.FC<{
  src: string;
  duration: number;
  zoomFrom?: number;
  zoomTo?: number;
  panYFrom?: number;
  panYTo?: number;
  globalStart: number;
  dimTop?: number;
  dimBottom?: number;
}> = ({
  src,
  duration,
  zoomFrom = 1.04,
  zoomTo = 1.16,
  panYFrom = 0,
  panYTo = -24,
  globalStart,
  dimTop = 0.35,
  dimBottom = 0.82,
}) => {
  const frame = useCurrentFrame();
  const kick = useBeatKick(globalStart + frame, 0.018);
  const scale =
    interpolate(frame, [0, duration], [zoomFrom, zoomTo], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    }) + kick;
  const translateY = interpolate(frame, [0, duration], [panYFrom, panYTo], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ overflow: "hidden", backgroundColor: "#050507" }}>
      <Img
        src={staticFile(src)}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          transform: `scale(${scale}) translateY(${translateY}px)`,
        }}
      />
      {/* Cinema gradient scrim so giant typography always pops cleanly */}
      <AbsoluteFill
        style={{
          background: `linear-gradient(180deg, rgba(0,0,0,${dimTop}) 0%, rgba(0,0,0,0.18) 38%, rgba(0,0,0,0.52) 68%, rgba(0,0,0,${dimBottom}) 100%)`,
        }}
      />
    </AbsoluteFill>
  );
};

/** 5-frame bright cinema flash at scene entry */
const EntryFlash: React.FC<{ color?: string }> = ({ color = "#ffffff" }) => {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, 7], [0.75, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  if (opacity <= 0.01) return null;
  return (
    <AbsoluteFill
      style={{
        backgroundColor: color,
        opacity,
        pointerEvents: "none",
      }}
    />
  );
};

/** Bold kinetic caption at lower safe zone */
const KineticCaption: React.FC<{
  lines: Array<{ from: number; to: number; text: string; highlight?: boolean }>;
}> = ({ lines }) => {
  const frame = useCurrentFrame();
  const active = lines.find((l) => frame >= l.from && frame < l.to);
  if (!active) return null;

  const localF = frame - active.from;
  const pop = interpolate(localF, [0, 5], [0.92, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const opacity = interpolate(localF, [0, 5], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div
      style={{
        position: "absolute",
        left: 52,
        right: 52,
        bottom: 165,
        display: "flex",
        justifyContent: "center",
        opacity,
        transform: `scale(${pop})`,
      }}
    >
      <div
        style={{
          backgroundColor: "rgba(0, 0, 0, 0.72)",
          backdropFilter: "blur(8px)",
          borderLeft: `7px solid ${active.highlight ? YELLOW : "#ffffff"}`,
          borderRadius: 14,
          padding: "18px 28px",
          color: active.highlight ? YELLOW : "#ffffff",
          fontFamily: FONT_STACK,
          fontSize: 38,
          fontWeight: 900,
          lineHeight: 1.42,
          textAlign: "center",
          textShadow: "0 4px 14px rgba(0,0,0,0.85)",
          boxShadow: "0 14px 40px rgba(0,0,0,0.6)",
        }}
      >
        {active.text}
      </div>
    </div>
  );
};

/**
 * SCENE 1: Breakout (0:00 - 0:07.5, 225f)
 */
const Scene1Breakout: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const b1 = spring({ frame, fps, config: { damping: 12, stiffness: 200 } });
  const b2 = spring({ frame: frame - 52, fps, config: { damping: 12, stiffness: 200 } });
  const b3 = spring({ frame: frame - 108, fps, config: { damping: 10, stiffness: 170 } });

  return (
    <AbsoluteFill style={{ fontFamily: FONT_STACK }}>
      <FullBleedVisual
        src="media/overview_v2/s1.jpg"
        duration={SCENES.s1.duration}
        zoomFrom={1.02}
        zoomTo={1.2}
        panYFrom={10}
        panYTo={-30}
        globalStart={SCENES.s1.start}
        dimTop={0.55}
        dimBottom={0.78}
      />

      {/* Giant kinetic smash text */}
      <div
        style={{
          position: "absolute",
          top: 170,
          left: 60,
          right: 60,
          display: "flex",
          flexDirection: "column",
          gap: 28,
        }}
      >
        <div
          style={{
            opacity: b1,
            transform: `translateX(${(1 - b1) * -60}px)`,
            fontSize: 64,
            fontWeight: 900,
            color: frame >= 108 ? "rgba(255,255,255,0.45)" : "#ffffff",
            textShadow: TEXT_SHADOW_HEAVY,
            lineHeight: 1.15,
          }}
        >
          広告スキップ待ち。
        </div>
        <div
          style={{
            opacity: b2,
            transform: `translateX(${(1 - b2) * 60}px)`,
            fontSize: 64,
            fontWeight: 900,
            color: frame >= 108 ? "rgba(255,255,255,0.45)" : "#ffffff",
            textShadow: TEXT_SHADOW_HEAVY,
            lineHeight: 1.15,
          }}
        >
          バズ狙いばっか。
        </div>
      </div>

      {/* Explosive punchline */}
      <div
        style={{
          position: "absolute",
          top: 520,
          left: 56,
          right: 56,
          textAlign: "center",
          opacity: b3,
          transform: `scale(${0.72 + 0.28 * b3})`,
        }}
      >
        <div
          style={{
            fontSize: 82,
            fontWeight: 900,
            color: "#ffffff",
            lineHeight: 1.25,
            textShadow: TEXT_SHADOW_HEAVY,
          }}
        >
          観るだけで終わる動画、
          <br />
          <span
            style={{
              color: YELLOW,
              fontSize: 108,
              textShadow:
                "0 10px 40px rgba(254, 234, 59, 0.55), 0 6px 24px rgba(0,0,0,0.95)",
            }}
          >
            もう飽きた。
          </span>
        </div>
      </div>

      <KineticCaption
        lines={[
          { from: 6, to: 52, text: "広告スキップ待ち。" },
          { from: 52, to: 108, text: "バズ狙いばっか。" },
          {
            from: 108,
            to: 218,
            text: "観るだけで終わる動画、もう飽きた。",
            highlight: true,
          },
        ]}
      />
    </AbsoluteFill>
  );
};

/**
 * SCENE 2: Secret Indie TV Station (0:07.5 - 0:20.0, 375f)
 */
const Scene2Studio: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const titleAnim = spring({ frame, fps, config: { damping: 11, stiffness: 160 } });
  const logoAnim = spring({ frame: frame - 75, fps, config: { damping: 10, stiffness: 140 } });
  const tag1 = spring({ frame: frame - 145, fps, config: { damping: 12, stiffness: 180 } });
  const tag2 = spring({ frame: frame - 210, fps, config: { damping: 12, stiffness: 180 } });

  return (
    <AbsoluteFill style={{ fontFamily: FONT_STACK }}>
      <FullBleedVisual
        src="media/overview_v2/s2.jpg"
        duration={SCENES.s2.duration}
        zoomFrom={1.06}
        zoomTo={1.2}
        panYFrom={-15}
        panYTo={20}
        globalStart={SCENES.s2.start}
        dimTop={0.55}
        dimBottom={0.82}
      />

      {/* Top Bold Hook */}
      <div
        style={{
          position: "absolute",
          top: 150,
          left: 56,
          right: 56,
          textAlign: "center",
          opacity: titleAnim,
          transform: `scale(${0.85 + 0.15 * titleAnim})`,
        }}
      >
        <div
          style={{
            fontSize: 66,
            fontWeight: 900,
            color: "#ffffff",
            lineHeight: 1.25,
            textShadow: TEXT_SHADOW_HEAVY,
          }}
        >
          自分たちの
          <span style={{ color: YELLOW }}>テレビ局</span>、
          <br />
          つくっちゃった！
        </div>
      </div>

      {/* Center Glowing Logo */}
      <div
        style={{
          position: "absolute",
          top: 470,
          left: 0,
          right: 0,
          textAlign: "center",
          opacity: logoAnim,
          transform: `scale(${0.7 + 0.3 * logoAnim})`,
        }}
      >
        <div
          style={{
            fontSize: 148,
            fontWeight: 900,
            color: YELLOW,
            letterSpacing: "0.02em",
            lineHeight: 1,
            textShadow:
              "0 14px 56px rgba(254, 234, 59, 0.55), 0 8px 26px rgba(0, 0, 0, 0.95)",
          }}
        >
          AIueo TV
        </div>
      </div>

      {/* Punchy floating tags (no boxes!) */}
      <div
        style={{
          position: "absolute",
          top: 720,
          left: 60,
          right: 60,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 24,
        }}
      >
        <div
          style={{
            opacity: tag1,
            transform: `translateY(${(1 - tag1) * 32}px)`,
            backgroundColor: YELLOW,
            color: "#000000",
            fontSize: 52,
            fontWeight: 900,
            padding: "14px 44px",
            borderRadius: 999,
            boxShadow: "0 12px 36px rgba(0,0,0,0.65)",
          }}
        >
          広告ゼロ。
        </div>

        <div
          style={{
            opacity: tag2,
            transform: `translateY(${(1 - tag2) * 32}px)`,
            fontSize: 48,
            fontWeight: 900,
            color: "#ffffff",
            textAlign: "center",
            lineHeight: 1.35,
            textShadow: TEXT_SHADOW_HEAVY,
          }}
        >
          濃い実践も、仲間の挑戦も、
          <br />
          ぜんぶここに集まる。
        </div>
      </div>

      <KineticCaption
        lines={[
          {
            from: 6,
            to: 120,
            text: "だから、自分たちのテレビ局、つくっちゃった！",
            highlight: true,
          },
          { from: 120, to: 215, text: "広告ゼロ。ここでしか見れない濃い実践も、" },
          {
            from: 215,
            to: 355,
            text: "仲間のリアルな挑戦も、ぜんぶここに集まる。",
          },
        ]}
      />
      <EntryFlash color={YELLOW} />
    </AbsoluteFill>
  );
};

/**
 * SCENE 3: Chorus Drop — 60% / 20% Energy Loop (0:20.0 - 0:36.5, 495f)
 */
const Scene3EnergyLoop: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const introAnim = spring({ frame, fps, config: { damping: 11, stiffness: 180 } });
  const slam60 = spring({ frame: frame - 85, fps, config: { damping: 10, stiffness: 170 } });
  const slam20 = spring({ frame: frame - 235, fps, config: { damping: 10, stiffness: 170 } });
  const slogan = spring({ frame: frame - 355, fps, config: { damping: 12, stiffness: 160 } });

  const show60 = frame >= 85 && frame < 235;
  const show20 = frame >= 235 && frame < 355;
  const showBoth = frame >= 355;

  return (
    <AbsoluteFill style={{ fontFamily: FONT_STACK }}>
      <FullBleedVisual
        src="media/overview_v2/s3.jpg"
        duration={SCENES.s3.duration}
        zoomFrom={1.05}
        zoomTo={1.24}
        panYFrom={16}
        panYTo={-24}
        globalStart={SCENES.s3.start}
        dimTop={0.48}
        dimBottom={0.8}
      />

      {/* Top Tagline */}
      <div
        style={{
          position: "absolute",
          top: 130,
          left: 56,
          right: 56,
          textAlign: "center",
          opacity: introAnim,
          transform: `scale(${0.86 + 0.14 * introAnim})`,
        }}
      >
        <div
          style={{
            display: "inline-block",
            backgroundColor: "rgba(0,0,0,0.68)",
            border: `2px solid ${YELLOW}`,
            color: YELLOW,
            fontSize: 34,
            fontWeight: 900,
            padding: "10px 30px",
            borderRadius: 999,
            marginBottom: 16,
          }}
        >
          ルールがぶっ飛んでる
        </div>
        <div
          style={{
            fontSize: 52,
            fontWeight: 900,
            color: "#ffffff",
            textShadow: TEXT_SHADOW_HEAVY,
          }}
        >
          月額 ¥1,000 の循環
        </div>
      </div>

      {/* Phase A: GIANT 60% SLAM */}
      {show60 && (
        <div
          style={{
            position: "absolute",
            top: 470,
            left: 48,
            right: 48,
            textAlign: "center",
            opacity: slam60,
            transform: `scale(${0.65 + 0.35 * slam60})`,
          }}
        >
          <div
            style={{
              fontSize: 240,
              fontWeight: 900,
              color: YELLOW,
              lineHeight: 0.95,
              textShadow:
                "0 16px 64px rgba(254, 234, 59, 0.65), 0 10px 30px rgba(0,0,0,0.95)",
            }}
          >
            60%
          </div>
          <div
            style={{
              marginTop: 24,
              fontSize: 66,
              fontWeight: 900,
              color: "#ffffff",
              textShadow: TEXT_SHADOW_HEAVY,
            }}
          >
            つくり手へ！
          </div>
          <div
            style={{
              marginTop: 14,
              fontSize: 38,
              fontWeight: 800,
              color: "#f4f4f5",
              textShadow: TEXT_SHADOW_HEAVY,
            }}
          >
            観られた時間に応じて分配
          </div>
        </div>
      )}

      {/* Phase B: GIANT 20% SLAM */}
      {show20 && (
        <div
          style={{
            position: "absolute",
            top: 470,
            left: 48,
            right: 48,
            textAlign: "center",
            opacity: slam20,
            transform: `scale(${0.65 + 0.35 * slam20})`,
          }}
        >
          <div
            style={{
              fontSize: 240,
              fontWeight: 900,
              color: CYAN,
              lineHeight: 0.95,
              textShadow:
                "0 16px 64px rgba(56, 189, 248, 0.65), 0 10px 30px rgba(0,0,0,0.95)",
            }}
          >
            20%
          </div>
          <div
            style={{
              marginTop: 24,
              fontSize: 66,
              fontWeight: 900,
              color: "#ffffff",
              textShadow: TEXT_SHADOW_HEAVY,
            }}
          >
            紹介者へ！
          </div>
          <div
            style={{
              marginTop: 14,
              fontSize: 38,
              fontWeight: 800,
              color: "#f4f4f5",
              textShadow: TEXT_SHADOW_HEAVY,
            }}
          >
            広めてくれた仲間にも毎月還元
          </div>
        </div>
      )}

      {/* Phase C: Combined Big Slogan */}
      {showBoth && (
        <div
          style={{
            position: "absolute",
            top: 470,
            left: 48,
            right: 48,
            textAlign: "center",
            opacity: slogan,
            transform: `scale(${0.8 + 0.2 * slogan})`,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "center",
              alignItems: "baseline",
              gap: 36,
              marginBottom: 42,
            }}
          >
            <div>
              <div style={{ fontSize: 112, fontWeight: 900, color: YELLOW, lineHeight: 1, textShadow: TEXT_SHADOW_HEAVY }}>
                60%
              </div>
              <div style={{ fontSize: 32, fontWeight: 900, color: "#ffffff", textShadow: TEXT_SHADOW_HEAVY }}>
                つくり手
              </div>
            </div>
            <div style={{ fontSize: 70, fontWeight: 900, color: "rgba(255,255,255,0.6)" }}>×</div>
            <div>
              <div style={{ fontSize: 112, fontWeight: 900, color: CYAN, lineHeight: 1, textShadow: TEXT_SHADOW_HEAVY }}>
                20%
              </div>
              <div style={{ fontSize: 32, fontWeight: 900, color: "#ffffff", textShadow: TEXT_SHADOW_HEAVY }}>
                紹介者
              </div>
            </div>
          </div>

          <div
            style={{
              fontSize: 64,
              fontWeight: 900,
              color: "#ffffff",
              lineHeight: 1.32,
              textShadow: TEXT_SHADOW_HEAVY,
            }}
          >
            みんなで推して、
            <br />
            <span style={{ color: YELLOW }}>みんなでチャンスをつくる</span>
          </div>
        </div>
      )}

      <KineticCaption
        lines={[
          { from: 6, to: 85, text: "しかも、ルールがぶっ飛んでる。", highlight: true },
          {
            from: 85,
            to: 235,
            text: "月額千円の60%は、観られた時間に応じてつくり手へ。",
          },
          { from: 235, to: 355, text: "20%は、広めてくれた紹介者へ。" },
          {
            from: 355,
            to: 475,
            text: "みんなで推して、みんなでチャンスをつくるテレビ局！",
            highlight: true,
          },
        ]}
      />
      <EntryFlash color="#ffffff" />
    </AbsoluteFill>
  );
};

/**
 * SCENE 4: 3 Ways to Jump In (0:36.5 - 0:48.0, 345f)
 */
const Scene4Roles: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const w1 = spring({ frame: frame - 6, fps, config: { damping: 10, stiffness: 200 } });
  const w2 = spring({ frame: frame - 34, fps, config: { damping: 10, stiffness: 200 } });
  const w3 = spring({ frame: frame - 62, fps, config: { damping: 10, stiffness: 200 } });
  const ask = spring({ frame: frame - 190, fps, config: { damping: 11, stiffness: 160 } });

  return (
    <AbsoluteFill style={{ fontFamily: FONT_STACK }}>
      <FullBleedVisual
        src="media/overview_v2/s4.jpg"
        duration={SCENES.s4.duration}
        zoomFrom={1.04}
        zoomTo={1.18}
        panYFrom={-10}
        panYTo={20}
        globalStart={SCENES.s4.start}
        dimTop={0.58}
        dimBottom={0.8}
      />

      {/* Giant 3-word kinetic stack */}
      <div
        style={{
          position: "absolute",
          top: 150,
          left: 64,
          right: 64,
          display: "flex",
          flexDirection: "column",
          gap: 18,
        }}
      >
        <div
          style={{
            opacity: w1,
            transform: `translateX(${(1 - w1) * -70}px)`,
            fontSize: 108,
            fontWeight: 900,
            color: YELLOW,
            lineHeight: 1.08,
            textShadow: TEXT_SHADOW_HEAVY,
          }}
        >
          観る。
        </div>
        <div
          style={{
            opacity: w2,
            transform: `translateX(${(1 - w2) * 70}px)`,
            fontSize: 108,
            fontWeight: 900,
            color: "#ffffff",
            lineHeight: 1.08,
            textAlign: "right",
            textShadow: TEXT_SHADOW_HEAVY,
          }}
        >
          つくる。
        </div>
        <div
          style={{
            opacity: w3,
            transform: `translateX(${(1 - w3) * -70}px)`,
            fontSize: 108,
            fontWeight: 900,
            color: CYAN,
            lineHeight: 1.08,
            textShadow: TEXT_SHADOW_HEAVY,
          }}
        >
          広める。
        </div>
      </div>

      {/* Bottom Question Punch */}
      <div
        style={{
          position: "absolute",
          bottom: 390,
          left: 56,
          right: 56,
          textAlign: "center",
          opacity: ask,
          transform: `scale(${0.82 + 0.18 * ask})`,
        }}
      >
        <div
          style={{
            fontSize: 66,
            fontWeight: 900,
            color: "#ffffff",
            lineHeight: 1.28,
            textShadow: TEXT_SHADOW_HEAVY,
          }}
        >
          さあ、
          <span style={{ color: YELLOW }}>どの席</span>に座る？
        </div>
      </div>

      <KineticCaption
        lines={[
          { from: 6, to: 100, text: "観る。つくる。広める。", highlight: true },
          {
            from: 100,
            to: 205,
            text: "スマホでもパソコンでも、あなたの関わり方は自由。",
          },
          { from: 205, to: 325, text: "さあ、どの席に座る？", highlight: true },
        ]}
      />
      <EntryFlash color={YELLOW} />
    </AbsoluteFill>
  );
};

/**
 * SCENE 5: Grand Opening Finale (0:48.0 - 1:00.0, 360f)
 */
const Scene5Finale: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const badge = spring({ frame: frame - 8, fps, config: { damping: 10, stiffness: 160 } });
  const logo = spring({ frame: frame - 125, fps, config: { damping: 9, stiffness: 130 } });
  const url = spring({ frame: frame - 180, fps, config: { damping: 12, stiffness: 140 } });

  const pulse = 1 + Math.sin(frame / 7) * 0.035;

  return (
    <AbsoluteFill style={{ fontFamily: FONT_STACK }}>
      <FullBleedVisual
        src="media/overview_v2/s5.jpg"
        duration={SCENES.s5.duration}
        zoomFrom={1.04}
        zoomTo={1.22}
        panYFrom={0}
        panYTo={-18}
        globalStart={SCENES.s5.start}
        dimTop={0.38}
        dimBottom={0.74}
      />

      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: "0 56px 140px",
          textAlign: "center",
        }}
      >
        {/* Free Test Now Open Badge */}
        <div
          style={{
            opacity: badge,
            transform: `scale(${(0.75 + 0.25 * badge) * pulse})`,
            backgroundColor: YELLOW,
            color: "#000000",
            fontSize: 44,
            fontWeight: 900,
            padding: "18px 50px",
            borderRadius: 999,
            boxShadow: "0 14px 50px rgba(254, 234, 59, 0.5)",
            marginBottom: 52,
          }}
        >
          無料テスト解禁中！
        </div>

        {/* Grand Brand Logo */}
        <div
          style={{
            opacity: logo,
            transform: `scale(${0.7 + 0.3 * logo})`,
          }}
        >
          <div
            style={{
              fontSize: 40,
              fontWeight: 800,
              color: "#ffffff",
              letterSpacing: "0.08em",
              marginBottom: 14,
              textShadow: TEXT_SHADOW_HEAVY,
            }}
          >
            新しいテレビ局
          </div>
          <div
            style={{
              fontSize: 156,
              fontWeight: 900,
              color: YELLOW,
              letterSpacing: "0.02em",
              lineHeight: 1,
              textShadow:
                "0 18px 70px rgba(254, 234, 59, 0.6), 0 8px 28px rgba(0, 0, 0, 0.95)",
            }}
          >
            AIueo TV
          </div>
        </div>

        {/* URL Pill */}
        <div
          style={{
            marginTop: 54,
            opacity: url,
            transform: `translateY(${(1 - url) * 30}px)`,
            backgroundColor: "rgba(0, 0, 0, 0.78)",
            border: `2px solid ${YELLOW}`,
            borderRadius: 999,
            padding: "20px 52px",
            fontSize: 40,
            fontWeight: 900,
            color: "#ffffff",
            letterSpacing: "0.04em",
            boxShadow: "0 14px 40px rgba(0, 0, 0, 0.7)",
          }}
        >
          aiueotv.vercel.app
        </div>
      </div>

      <KineticCaption
        lines={[
          { from: 6, to: 100, text: "いま、無料テスト解禁中。", highlight: true },
          { from: 100, to: 195, text: "まずは飛び込んで、体感してみて。" },
          { from: 195, to: 280, text: "新しいテレビ局、AIueo TV！", highlight: true },
        ]}
      />
      <EntryFlash color="#ffffff" />
    </AbsoluteFill>
  );
};

export const AiueoOverview60s: React.FC = () => {
  const frame = useCurrentFrame();
  const progressPct = (frame / OVERVIEW_TOTAL_FRAMES) * 100;

  // BGM synced so its 34.07s chorus hits EXACTLY at Scene 3 (frame 600 = 20.00s)
  const bgmVolume = (f: number) => {
    const fadeIn = interpolate(f, [0, 18], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    const fadeOut = interpolate(
      f,
      [OVERVIEW_TOTAL_FRAMES - 45, OVERVIEW_TOTAL_FRAMES],
      [1, 0],
      { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
    );
    // Swell on chorus & outro hold
    const base =
      f >= OVERVIEW_TOTAL_FRAMES - 95
        ? 0.34
        : f >= SCENES.s3.start
          ? 0.2
          : 0.16;
    return base * fadeIn * fadeOut;
  };

  return (
    <AbsoluteFill style={{ backgroundColor: "#050507" }}>
      <Audio
        src={staticFile("media/bgm_source.m4a")}
        startFrom={422}
        loop
        volume={bgmVolume}
      />

      <Sequence from={SCENES.s1.start} durationInFrames={SCENES.s1.duration}>
        <Scene1Breakout />
        <Sequence from={6}>
          <Audio src={staticFile("media/overview_v2/scene1.mp3")} volume={1} />
        </Sequence>
      </Sequence>

      <Sequence from={SCENES.s2.start} durationInFrames={SCENES.s2.duration}>
        <Scene2Studio />
        <Sequence from={6}>
          <Audio src={staticFile("media/overview_v2/scene2.mp3")} volume={1} />
        </Sequence>
      </Sequence>

      <Sequence from={SCENES.s3.start} durationInFrames={SCENES.s3.duration}>
        <Scene3EnergyLoop />
        <Sequence from={6}>
          <Audio src={staticFile("media/overview_v2/scene3.mp3")} volume={1} />
        </Sequence>
      </Sequence>

      <Sequence from={SCENES.s4.start} durationInFrames={SCENES.s4.duration}>
        <Scene4Roles />
        <Sequence from={6}>
          <Audio src={staticFile("media/overview_v2/scene4.mp3")} volume={1} />
        </Sequence>
      </Sequence>

      <Sequence from={SCENES.s5.start} durationInFrames={SCENES.s5.duration}>
        <Scene5Finale />
        <Sequence from={6}>
          <Audio src={staticFile("media/overview_v2/scene5.mp3")} volume={1} />
        </Sequence>
      </Sequence>

      {/* Top thin yellow progress line */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 8,
          backgroundColor: "rgba(255,255,255,0.12)",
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
