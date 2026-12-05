import React from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  OffthreadVideo,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { TransitionSeries, linearTiming } from "@remotion/transitions";
import { slide } from "@remotion/transitions/slide";
import { wipe } from "@remotion/transitions/wipe";
import { PhoneFrame } from "./components/PhoneFrame";

const FONT_STACK =
  '"Noto Sans JP", "Noto Sans CJK JP", "Yu Gothic UI", "Meiryo", system-ui, sans-serif';
const YELLOW = "#feea3b";
const CYAN = "#38bdf8";
const RED = "#ef4444";
const BAND_BG = "#0b0c10";
const STAGE_H = 548;
const BAND_H = 720 - STAGE_H; // 172px dedicated band

interface SplitStageProps {
  stageBg?: string;
  showBrandCorner?: boolean;
  roleLabel?: string;
  accentColor?: string;
  gradientBorder?: string;
  mainLine: string;
  subLine: string;
  children: React.ReactNode;
}

const SplitStageLayout: React.FC<SplitStageProps> = ({
  stageBg = "#08090d",
  showBrandCorner = true,
  roleLabel,
  accentColor = YELLOW,
  gradientBorder,
  mainLine,
  subLine,
  children,
}) => {
  const isCyan = !gradientBorder && accentColor === CYAN;

  return (
    <AbsoluteFill
      style={{
        background: BAND_BG,
        fontFamily: FONT_STACK,
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* Upper video/UI stage */}
      <div
        style={{
          width: 1280,
          height: STAGE_H,
          position: "relative",
          overflow: "hidden",
          background: stageBg,
        }}
      >
        {children}

        {showBrandCorner && (
          <div
            style={{
              position: "absolute",
              top: 18,
              left: 22,
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "6px 14px",
              borderRadius: 999,
              background: "rgba(11,12,16,0.78)",
              border: "1px solid rgba(255,255,255,0.18)",
            }}
          >
            <div
              style={{
                width: 9,
                height: 9,
                borderRadius: "50%",
                background: YELLOW,
              }}
            />
            <span
              style={{
                color: "#ffffff",
                fontSize: 15,
                fontWeight: 900,
                letterSpacing: "0.06em",
              }}
            >
              AIueo TV
            </span>
          </div>
        )}
      </div>

      {/* Dedicated lower solid subtitle & role band (172px) */}
      <div
        style={{
          width: 1280,
          height: BAND_H,
          background: BAND_BG,
          position: "relative",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: "8px 44px 10px",
          boxSizing: "border-box",
        }}
      >
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: 4,
            background: gradientBorder ?? accentColor,
          }}
        />

        {roleLabel && (
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              padding: "4px 18px",
              borderRadius: 999,
              background: gradientBorder ?? accentColor,
              color: "#0b0c10",
              fontSize: 16,
              fontWeight: 900,
              letterSpacing: "0.04em",
              marginBottom: 8,
              boxShadow: "0 2px 10px rgba(0,0,0,0.45)",
            }}
          >
            {roleLabel}
          </div>
        )}

        <div
          style={{
            color: "#ffffff",
            fontSize: 40,
            fontWeight: 900,
            lineHeight: 1.2,
            letterSpacing: "0.01em",
            textAlign: "center",
            whiteSpace: "nowrap",
          }}
        >
          {mainLine}
        </div>

        <div
          style={{
            color: isCyan ? "#bae6fd" : "#e5e7eb",
            fontSize: 21,
            fontWeight: 700,
            lineHeight: 1.35,
            textAlign: "center",
            marginTop: 6,
            whiteSpace: "nowrap",
          }}
        >
          {subLine}
        </div>
      </div>
    </AbsoluteFill>
  );
};

interface RedCalloutRingProps {
  left: string;
  top: string;
  width: number;
  height: number;
  borderRadius?: number;
  delay?: number;
  label?: string;
  labelLeft?: string;
  labelTop?: string;
}

const RedCalloutRing: React.FC<RedCalloutRingProps> = ({
  left,
  top,
  width,
  height,
  borderRadius = 999,
  delay = 6,
  label,
  labelLeft,
  labelTop,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const localFrame = Math.max(0, frame - delay);

  const pop = spring({
    frame: localFrame,
    fps,
    config: { damping: 12, stiffness: 190 },
  });

  const enterScale = interpolate(pop, [0, 1], [1.28, 1]);
  const pulse =
    frame >= delay
      ? 1 + 0.045 * Math.sin((localFrame / 18) * Math.PI * 2)
      : 1;

  return (
    <>
      <div
        style={{
          position: "absolute",
          left,
          top,
          width,
          height,
          transform: `translate(-50%, -50%) scale(${enterScale * pulse})`,
          opacity: pop,
          borderRadius,
          border: `5px solid ${RED}`,
          boxShadow:
            "0 0 0 2px rgba(255,255,255,0.9), 0 0 20px rgba(239,68,68,0.65)",
          pointerEvents: "none",
          boxSizing: "border-box",
        }}
      />

      {label && (
        <div
          style={{
            position: "absolute",
            left: labelLeft ?? left,
            top: labelTop ?? top,
            transform: `translate(-50%, -50%) scale(${interpolate(
              pop,
              [0, 1],
              [0.85, 1]
            )})`,
            opacity: pop,
            padding: "6px 14px",
            borderRadius: 999,
            background: RED,
            color: "#ffffff",
            fontSize: 16,
            fontWeight: 900,
            letterSpacing: "0.02em",
            whiteSpace: "nowrap",
            boxShadow:
              "0 6px 18px rgba(0,0,0,0.45), 0 0 0 2px rgba(255,255,255,0.92)",
            pointerEvents: "none",
          }}
        >
          {label}
        </div>
      )}
    </>
  );
};

// Beat 1: Hook — Shibuya evening walk, steady natural framing
const Beat1Hook: React.FC = () => {
  const frame = useCurrentFrame();
  const subtleDrift = interpolate(frame, [0, 65], [1.0, 1.025], {
    extrapolateRight: "clamp",
  });

  return (
    <SplitStageLayout
      roleLabel="仕組みの全体像"
      accentColor={YELLOW}
      mainLine="紹介するだけで、毎月ずっと報酬が入る。"
      subLine="AIueo TV（月額1,000円）→ 1名紹介ごとに毎月 ¥200"
    >
      <OffthreadVideo
        src={staticFile("media/cut1.mp4")}
        startFrom={0}
        muted
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          transform: `scale(${subtleDrift})`,
        }}
      />
    </SplitStageLayout>
  );
};

// Beat 2: Referrer Action 1 — Static Top UI + Red circle on 「招待QR」
const Beat2ReferrerOpenQR: React.FC = () => {
  return (
    <SplitStageLayout
      stageBg="#0d1117"
      showBrandCorner={false}
      roleLabel="あなた（紹介者）の操作 ①"
      accentColor={YELLOW}
      mainLine="トップ右上の「招待QR」を押す"
      subLine="ログイン後、赤丸の部分を1クリックするだけ"
    >
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          position: "relative",
        }}
      >
        <div style={{ position: "relative", width: 974, height: 548 }}>
          <Img
            src={staticFile("media/static_b2_top.png")}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              display: "block",
            }}
          />
          <RedCalloutRing
            left="76.05%"
            top="16.32%"
            width={96}
            height={50}
            borderRadius={999}
            delay={8}
            label="▲ ここを押す！"
            labelLeft="76.05%"
            labelTop="26.5%"
          />
        </div>

        <div
          style={{
            position: "absolute",
            top: 14,
            left: 18,
            padding: "4px 12px",
            borderRadius: 8,
            background: "rgba(11,12,16,0.88)",
            border: `1.5px solid ${YELLOW}`,
            color: YELLOW,
            fontSize: 13,
            fontWeight: 900,
          }}
        >
          紹介者の画面
        </div>
      </div>
    </SplitStageLayout>
  );
};

// Beat 3: Referrer Action 2 — Static Partner Portal + Red circles on QR and URLコピー
const Beat3ReferrerShare: React.FC = () => {
  return (
    <SplitStageLayout
      stageBg="#0d1117"
      showBrandCorner={false}
      roleLabel="あなた（紹介者）の操作 ②"
      accentColor={YELLOW}
      mainLine="QRを見せる・または「URLコピー」"
      subLine="あなたの作業はこれだけ！あとは友達に渡すだけ"
    >
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          position: "relative",
        }}
      >
        <div style={{ position: "relative", width: 974, height: 548 }}>
          <Img
            src={staticFile("media/static_b3_partner.png")}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              display: "block",
            }}
          />
          <RedCalloutRing
            left="49.4%"
            top="40.9%"
            width={176}
            height={176}
            borderRadius={20}
            delay={6}
            label="① 対面なら見せる →"
            labelLeft="24%"
            labelTop="40.9%"
          />
          <RedCalloutRing
            left="63.67%"
            top="63.47%"
            width={128}
            height={48}
            borderRadius={999}
            delay={32}
            label="← ② SNSなら押す"
            labelLeft="84%"
            labelTop="63.47%"
          />
        </div>

        <div
          style={{
            position: "absolute",
            top: 14,
            left: 18,
            padding: "4px 12px",
            borderRadius: 8,
            background: "rgba(11,12,16,0.88)",
            border: `1.5px solid ${YELLOW}`,
            color: YELLOW,
            fontSize: 13,
            fontWeight: 900,
          }}
        >
          紹介者の画面
        </div>
      </div>
    </SplitStageLayout>
  );
};

// Beat 4: Baton Pass — Real-world QR scan / link handoff
const Beat4Handoff: React.FC = () => {
  return (
    <SplitStageLayout
      roleLabel="バトンタッチ｜あなた → 友達"
      gradientBorder={`linear-gradient(90deg, ${YELLOW} 0%, ${CYAN} 100%)`}
      mainLine="友達にQRを読み取ってもらう（URL送信もOK）"
      subLine="▼ ここからは「友達（視聴者になる人）」側の操作です"
    >
      <OffthreadVideo
        src={staticFile("media/cut3.mp4")}
        startFrom={0}
        muted
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
        }}
      />
      <div
        style={{
          position: "absolute",
          top: 18,
          right: 22,
          padding: "7px 15px",
          borderRadius: 999,
          background: "rgba(11,12,16,0.82)",
          border: `1.5px solid ${CYAN}`,
          color: "#ffffff",
          fontSize: 14,
          fontWeight: 800,
        }}
      >
        対面QRでも・SNS/LINE送信でもOK
      </div>
    </SplitStageLayout>
  );
};

// Beat 5: Friend Action 1 — Static Signup UI + Red callouts on auto-applied banner & 新規登録 button
const Beat5FriendSignup: React.FC = () => {
  return (
    <SplitStageLayout
      stageBg="#0d1117"
      showBrandCorner={false}
      roleLabel="友達（視聴者）の操作 ①"
      accentColor={CYAN}
      mainLine="友達が招待URLからそのまま会員登録"
      subLine="紹介コード入力は不要・「紹介リンク適用中」が自動反映"
    >
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          position: "relative",
        }}
      >
        <div style={{ position: "relative", width: 974, height: 548 }}>
          <Img
            src={staticFile("media/static_b5_signup.png")}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              display: "block",
            }}
          />
          <RedCalloutRing
            left="50%"
            top="30.6%"
            width={378}
            height={50}
            borderRadius={12}
            delay={6}
            label="← 自動反映・入力不要"
            labelLeft="84%"
            labelTop="30.6%"
          />
          <RedCalloutRing
            left="50%"
            top="76.4%"
            width={378}
            height={52}
            borderRadius={14}
            delay={32}
            label="← ここを押して登録"
            labelLeft="84%"
            labelTop="76.4%"
          />
        </div>

        <div
          style={{
            position: "absolute",
            top: 14,
            left: 18,
            padding: "4px 12px",
            borderRadius: 8,
            background: "rgba(11,12,16,0.88)",
            border: `1.5px solid ${CYAN}`,
            color: CYAN,
            fontSize: 13,
            fontWeight: 900,
          }}
        >
          友達の画面
        </div>
      </div>
    </SplitStageLayout>
  );
};

// Beat 6: Friend Action 2 — Starts ¥1,000 subscription + Static browse screen in phone frame
const Beat6FriendWatches: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const stampPop = spring({
    frame: Math.max(0, frame - 14),
    fps,
    config: { damping: 12, stiffness: 180 },
  });

  return (
    <SplitStageLayout
      roleLabel="友達（視聴者）の操作 ②"
      accentColor={CYAN}
      mainLine="友達が月額1,000円で見放題スタート"
      subLine="友達が視聴を始めた時点で紹介成立！"
    >
      <OffthreadVideo
        src={staticFile("media/cut4.mp4")}
        startFrom={66}
        muted
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          filter: "brightness(0.86)",
        }}
      />

      <div
        style={{
          position: "absolute",
          left: 72,
          bottom: 58,
          transform: `scale(${stampPop}) rotate(-3deg)`,
          opacity: stampPop,
          padding: "12px 24px",
          borderRadius: 14,
          background: "rgba(11,12,16,0.88)",
          border: `3px solid ${CYAN}`,
          boxShadow: "0 12px 32px rgba(0,0,0,0.5)",
        }}
      >
        <div
          style={{
            color: CYAN,
            fontSize: 28,
            fontWeight: 900,
            letterSpacing: "0.04em",
          }}
        >
          ✓ 紹介成立！
        </div>
        <div
          style={{
            color: "#e2e8f0",
            fontSize: 15,
            fontWeight: 700,
            marginTop: 2,
          }}
        >
          紐付け完了 → 毎月の報酬が確定
        </div>
      </div>

      <div
        style={{
          position: "absolute",
          right: 72,
          top: "50%",
          transform: "translateY(-50%)",
        }}
      >
        <PhoneFrame
          imageSrc={staticFile("media/static_b6_browse.png")}
          width={228}
          height={456}
          tiltDeg={1.5}
          label="友達の視聴画面"
        />
      </div>
    </SplitStageLayout>
  );
};

// Beat 7: Referrer Result — Static portal earnings in phone frame + Red ring on ¥2,000
const Beat7ReferrerReward: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const cardIn = spring({
    frame,
    fps,
    config: { damping: 14, stiffness: 160 },
  });
  const count = Math.round(
    interpolate(frame, [10, 56], [0, 2000], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    })
  );
  const ringPop = spring({
    frame: Math.max(0, frame - 16),
    fps,
    config: { damping: 12, stiffness: 190 },
  });

  return (
    <SplitStageLayout
      roleLabel="あなた（紹介者）の結果"
      accentColor={YELLOW}
      mainLine="あなたのポータルに毎月 ¥200/人 が加算"
      subLine="継続中は毎月ずっと自動反映（10名継続で毎月 ¥2,000）"
    >
      <OffthreadVideo
        src={staticFile("media/cut5.mp4")}
        startFrom={45}
        muted
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          filter: "brightness(0.75)",
        }}
      />

      <div
        style={{
          position: "absolute",
          left: 68,
          top: "50%",
          transform: `translateY(-50%) scale(${0.92 + 0.08 * cardIn})`,
          opacity: cardIn,
          width: 390,
          padding: "24px 28px",
          borderRadius: 20,
          background: "#ffffff",
          boxShadow: "0 20px 50px rgba(0,0,0,0.48)",
          borderTop: `6px solid ${YELLOW}`,
        }}
      >
        <div
          style={{
            display: "inline-block",
            padding: "4px 12px",
            borderRadius: 999,
            background: YELLOW,
            color: "#0b0c10",
            fontSize: 13,
            fontWeight: 900,
          }}
        >
          紹介者ポータル自動反映
        </div>
        <div
          style={{
            color: "#334155",
            fontSize: 17,
            fontWeight: 800,
            marginTop: 12,
          }}
        >
          継続紹介報酬（月額イメージ）
        </div>
        <div
          style={{
            color: "#0f172a",
            fontSize: 56,
            fontWeight: 900,
            lineHeight: 1.08,
            marginTop: 4,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          ¥{count.toLocaleString()}
          <span style={{ fontSize: 22, color: "#475569", marginLeft: 4 }}>
            /月
          </span>
        </div>
        <div
          style={{
            color: "#475569",
            fontSize: 15,
            fontWeight: 700,
            marginTop: 10,
            paddingTop: 10,
            borderTop: "1px solid #e2e8f0",
          }}
        >
          10名継続中 × ¥200/人（解約されない限り毎月発生）
        </div>
      </div>

      <div
        style={{
          position: "absolute",
          right: 72,
          top: "50%",
          transform: "translateY(-50%)",
        }}
      >
        <PhoneFrame
          imageSrc={staticFile("media/static_b7_earnings.png")}
          width={228}
          height={456}
          tiltDeg={-1.5}
          label="あなたのポータル画面"
          overlay={
            <div
              style={{
                position: "absolute",
                left: "24%",
                top: "19.5%",
                width: 78,
                height: 30,
                transform: `translate(-50%, -50%) scale(${interpolate(
                  ringPop,
                  [0, 1],
                  [1.3, 1]
                )})`,
                opacity: ringPop,
                borderRadius: 999,
                border: `3.5px solid ${RED}`,
                boxShadow: "0 0 12px rgba(239,68,68,0.55)",
                boxSizing: "border-box",
              }}
            />
          }
        />
      </div>
    </SplitStageLayout>
  );
};

// Beat 8: Closing Vision
const Beat8Closing: React.FC = () => {
  return (
    <SplitStageLayout
      roleLabel="AIueo TV"
      accentColor={YELLOW}
      mainLine="みんなで盛り上げて、みんなでチャンスを作る。"
      subLine="視聴者・プレイヤー・紹介者がつながる動画プラットフォーム"
    >
      <OffthreadVideo
        src={staticFile("media/cut6.mp4")}
        startFrom={15}
        muted
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
        }}
      />
    </SplitStageLayout>
  );
};

// Beat 9: Endcard with clear 3-step summary & URL
const Beat9Endcard: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({
    frame,
    fps,
    config: { damping: 14, stiffness: 150 },
  });

  return (
    <AbsoluteFill
      style={{
        background: BAND_BG,
        fontFamily: FONT_STACK,
        position: "relative",
        overflow: "hidden",
      }}
    >
      <OffthreadVideo
        src={staticFile("media/cut6.mp4")}
        startFrom={81}
        muted
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          filter: "brightness(0.24)",
        }}
      />

      <AbsoluteFill
        style={{
          background:
            "radial-gradient(circle at center, rgba(11,12,16,0.25) 0%, rgba(11,12,16,0.88) 100%)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: "0 48px",
          transform: `scale(${0.94 + 0.06 * pop})`,
          opacity: pop,
        }}
      >
        <div
          style={{
            color: "#ffffff",
            fontSize: 78,
            fontWeight: 900,
            letterSpacing: "0.06em",
            lineHeight: 1.05,
          }}
        >
          AIueo TV
        </div>

        <div
          style={{
            marginTop: 22,
            padding: "14px 36px",
            borderRadius: 999,
            background: YELLOW,
            color: "#0b0c10",
            fontSize: 30,
            fontWeight: 900,
            boxShadow: "0 10px 30px rgba(254,234,59,0.28)",
          }}
        >
          あなたの操作は「招待QR」を出すだけ
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 14,
            marginTop: 28,
          }}
        >
          <div
            style={{
              padding: "8px 18px",
              borderRadius: 999,
              border: `2px solid ${YELLOW}`,
              background: "rgba(11,12,16,0.85)",
              color: YELLOW,
              fontSize: 18,
              fontWeight: 800,
            }}
          >
            ① あなたがQR提示
          </div>
          <span style={{ color: "#94a3b8", fontSize: 22, fontWeight: 900 }}>
            →
          </span>
          <div
            style={{
              padding: "8px 18px",
              borderRadius: 999,
              border: `2px solid ${CYAN}`,
              background: "rgba(11,12,16,0.85)",
              color: CYAN,
              fontSize: 18,
              fontWeight: 800,
            }}
          >
            ② 友達が登録・視聴
          </div>
          <span style={{ color: "#94a3b8", fontSize: 22, fontWeight: 900 }}>
            →
          </span>
          <div
            style={{
              padding: "8px 18px",
              borderRadius: 999,
              border: `2px solid ${YELLOW}`,
              background: "rgba(11,12,16,0.85)",
              color: YELLOW,
              fontSize: 18,
              fontWeight: 800,
            }}
          >
            ③ 毎月 ¥200/人 が加算
          </div>
        </div>

        <div
          style={{
            marginTop: 28,
            color: "#f8fafc",
            fontSize: 24,
            fontWeight: 700,
            letterSpacing: "0.03em",
            fontFamily: "ui-monospace, Consolas, monospace",
          }}
        >
          https://aiueotv.vercel.app/partner
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export const AiueoReferrerPromo: React.FC = () => {
  const T = 8;
  const TOTAL_FRAMES = 822;

  return (
    <AbsoluteFill style={{ background: BAND_BG }}>
      {/* 127 BPM BGM: startFrom=569 (18.97s) so 34.07s chorus lands on Beat 6 (frame 453, bar 9) */}
      <Audio
        src={staticFile("media/bgm_source.m4a")}
        startFrom={569}
        volume={(f) => {
          const fadeIn = interpolate(f, [0, 12], [0, 0.88], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          });
          const fadeOut = interpolate(
            f,
            [TOTAL_FRAMES - 30, TOTAL_FRAMES],
            [0.88, 0],
            {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }
          );
          return Math.min(fadeIn, fadeOut);
        }}
      />

      <TransitionSeries>
        {/* Beat 1: Bar 1 (4 beats, net 57f, starts f=0) */}
        <TransitionSeries.Sequence durationInFrames={65}>
          <Beat1Hook />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition
          presentation={wipe({ direction: "from-right" })}
          timing={linearTiming({ durationInFrames: T })}
        />

        {/* Beat 2: Bars 2-3 (8 beats, net 113f, starts f=57) */}
        <TransitionSeries.Sequence durationInFrames={121}>
          <Beat2ReferrerOpenQR />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition
          presentation={wipe({ direction: "from-right" })}
          timing={linearTiming({ durationInFrames: T })}
        />

        {/* Beat 3: Bars 4-5 (8 beats, net 113f, starts f=170) */}
        <TransitionSeries.Sequence durationInFrames={121}>
          <Beat3ReferrerShare />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition
          presentation={slide({ direction: "from-bottom" })}
          timing={linearTiming({ durationInFrames: T })}
        />

        {/* Beat 4: Bar 6 (4 beats, net 57f, starts f=283) */}
        <TransitionSeries.Sequence durationInFrames={65}>
          <Beat4Handoff />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition
          presentation={wipe({ direction: "from-right" })}
          timing={linearTiming({ durationInFrames: T })}
        />

        {/* Beat 5: Bars 7-8 (8 beats, net 113f, starts f=340) */}
        <TransitionSeries.Sequence durationInFrames={121}>
          <Beat5FriendSignup />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition
          presentation={slide({ direction: "from-bottom" })}
          timing={linearTiming({ durationInFrames: T })}
        />

        {/* Beat 6 (CHORUS 34.07s): Bars 9-10 (8 beats, net 114f, starts f=453) */}
        <TransitionSeries.Sequence durationInFrames={122}>
          <Beat6FriendWatches />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition
          presentation={wipe({ direction: "from-right" })}
          timing={linearTiming({ durationInFrames: T })}
        />

        {/* Beat 7: Bars 11-12 (8 beats, net 113f, starts f=567) */}
        <TransitionSeries.Sequence durationInFrames={121}>
          <Beat7ReferrerReward />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition
          presentation={wipe({ direction: "from-right" })}
          timing={linearTiming({ durationInFrames: T })}
        />

        {/* Beat 8: Bar 13 (4 beats, net 57f, starts f=680) */}
        <TransitionSeries.Sequence durationInFrames={65}>
          <Beat8Closing />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition
          presentation={slide({ direction: "from-bottom" })}
          timing={linearTiming({ durationInFrames: T })}
        />

        {/* Beat 9: Bars 14-15.5 (6 beats, 85f, starts f=737, ends f=822) */}
        <TransitionSeries.Sequence durationInFrames={85}>
          <Beat9Endcard />
        </TransitionSeries.Sequence>
      </TransitionSeries>
    </AbsoluteFill>
  );
};
