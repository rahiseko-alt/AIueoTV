"use client";

import React, { useEffect, useState } from "react";

interface UserAvatarProps {
  name: string;
  email?: string;
  avatarUrl?: string | null;
  size?: number;
}

const GOOGLE_PALETTE = [
  "#1a73e8", // Google Blue
  "#188038", // Google Green
  "#e37400", // Google Amber
  "#d93025", // Google Red
  "#9334e6", // Purple
  "#007b83", // Teal
];

function pickColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return GOOGLE_PALETTE[hash % GOOGLE_PALETTE.length];
}

export function UserAvatar({ name, email, avatarUrl, size = 40 }: UserAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [avatarUrl]);

  const initial = (name || email || "U").trim().slice(0, 1).toUpperCase();
  const bg = pickColor(email || name || "aiueo");
  const showPhoto = Boolean(avatarUrl && !imgFailed);

  return (
    <span
      style={{
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: "50%",
        overflow: "hidden",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: showPhoto ? "#262626" : bg,
        color: "#ffffff",
        fontFamily:
          '-apple-system, BlinkMacSystemFont, "Hiragino Sans", "Noto Sans JP", sans-serif',
        fontSize: `${Math.round(size * 0.44)}px`,
        fontWeight: 700,
        flexShrink: 0,
        userSelect: "none",
      }}
    >
      {showPhoto ? (
        <img
          src={avatarUrl!}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            display: "block",
          }}
        />
      ) : (
        initial
      )}
    </span>
  );
}
