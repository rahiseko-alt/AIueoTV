"use client";

import React, { useEffect, useState } from "react";
import QRCode from "qrcode";

interface LocalQrCodeProps {
  value: string;
  size?: number;
  alt: string;
}

/**
 * Generates QR codes entirely client-side via the `qrcode` library so sensitive
 * URLs (such as admin-only free invite tokens) are never sent to third-party servers.
 */
export function LocalQrCode({ value, size = 156, alt }: LocalQrCodeProps) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);

    if (!value) {
      setDataUrl(null);
      return;
    }

    QRCode.toDataURL(value, {
      width: size,
      margin: 1,
      errorCorrectionLevel: "M",
      color: {
        dark: "#111827",
        light: "#ffffff",
      },
    })
      .then((url) => {
        if (!cancelled) {
          setDataUrl(url);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDataUrl(null);
          setFailed(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [value, size]);

  if (failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        style={{
          width: `${size}px`,
          height: `${size}px`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: "11.5px",
          color: "#b91c1c",
          textAlign: "center",
          padding: "8px",
        }}
      >
        QRコードの生成に失敗しました
      </div>
    );
  }

  if (!dataUrl) {
    return (
      <div
        aria-label={alt}
        style={{
          width: `${size}px`,
          height: `${size}px`,
          backgroundColor: "#f3f4f6",
          borderRadius: "6px",
        }}
      />
    );
  }

  return (
    <img
      src={dataUrl}
      alt={alt}
      width={size}
      height={size}
      style={{ display: "block", width: `${size}px`, height: `${size}px` }}
    />
  );
}
