import React from "react";
import { Img, OffthreadVideo, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";

interface PhoneFrameProps {
  videoSrc?: string;
  imageSrc?: string;
  overlay?: React.ReactNode;
  startFrom?: number;
  playbackRate?: number;
  width?: number;
  height?: number;
  enterDelay?: number;
  tiltDeg?: number;
  scanlineHighlight?: boolean;
  label?: string;
}

export const PhoneFrame: React.FC<PhoneFrameProps> = ({
  videoSrc,
  imageSrc,
  overlay,
  startFrom = 0,
  playbackRate = 1,
  width = 290,
  height = 580,
  enterDelay = 0,
  tiltDeg = 0,
  scanlineHighlight = false,
  label,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enter = spring({
    frame: Math.max(0, frame - enterDelay),
    fps,
    config: { damping: 14, stiffness: 150, mass: 0.85 },
  });

  const translateY = interpolate(enter, [0, 1], [70, 0]);
  const scale = interpolate(enter, [0, 1], [0.9, 1]);
  const opacity = interpolate(enter, [0, 0.35], [0, 1], {
    extrapolateRight: "clamp",
  });

  // Animated golden laser scanline over QR area
  const scanProgress = (frame % 48) / 48;
  const scanTop = interpolate(scanProgress, [0, 0.5, 1], [95, 270, 95]);

  return (
    <div
      style={{
        position: "relative",
        width,
        height,
        transform: `translateY(${translateY}px) scale(${scale}) rotate(${tiltDeg}deg)`,
        opacity,
        borderRadius: 42,
        padding: 11,
        background: "linear-gradient(145deg, #2b2b2f 0%, #111114 55%, #232328 100%)",
        boxShadow:
          "0 28px 65px rgba(0,0,0,0.62), 0 0 0 1.5px rgba(255,255,255,0.18), 0 0 40px rgba(254,234,59,0.16)",
        display: "flex",
        flexDirection: "column",
        flexShrink: 0,
      }}
    >
      {/* Dynamic Island Notch */}
      <div
        style={{
          position: "absolute",
          top: 12,
          left: "50%",
          transform: "translateX(-50%)",
          width: 68,
          height: 15,
          borderRadius: 10,
          backgroundColor: "#0a0a0c",
          zIndex: 20,
          boxShadow: "0 1px 2px rgba(255,255,255,0.08)",
        }}
      />

      {/* Screen Container with safe top bezel padding */}
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          borderRadius: 32,
          overflow: "hidden",
          backgroundColor: "#141414",
          paddingTop: 22,
          boxSizing: "border-box",
        }}
      >
        <div style={{ position: "relative", width: "100%", height: "100%" }}>
          {imageSrc ? (
            <Img
              src={imageSrc}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                objectPosition: "top center",
                display: "block",
              }}
            />
          ) : (
            <OffthreadVideo
              src={videoSrc ?? ""}
              startFrom={startFrom}
              playbackRate={playbackRate}
              muted
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                objectPosition: "top center",
              }}
            />
          )}

          {overlay && (
            <div
              style={{
                position: "absolute",
                inset: 0,
                zIndex: 16,
                pointerEvents: "none",
              }}
            >
              {overlay}
            </div>
          )}
        </div>

        {scanlineHighlight && (
          <div
            style={{
              position: "absolute",
              left: 34,
              right: 34,
              top: scanTop,
              height: 4,
              borderRadius: 4,
              background:
                "linear-gradient(90deg, rgba(254,234,59,0) 0%, #feea3b 50%, rgba(254,234,59,0) 100%)",
              boxShadow: "0 0 16px 4px rgba(254,234,59,0.75)",
              zIndex: 15,
            }}
          />
        )}
      </div>

      {label && (
        <div
          style={{
            position: "absolute",
            bottom: -16,
            left: "50%",
            transform: "translateX(-50%)",
            backgroundColor: "#feea3b",
            color: "#0a0a0a",
            fontWeight: 900,
            fontSize: 15,
            padding: "5px 16px",
            borderRadius: 999,
            whiteSpace: "nowrap",
            boxShadow: "0 8px 20px rgba(0,0,0,0.45)",
            fontFamily: '"BIZ UDPGothic", "Yu Gothic UI", "Meiryo", sans-serif',
          }}
        >
          {label}
        </div>
      )}
    </div>
  );
};
