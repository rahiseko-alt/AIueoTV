"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ShieldCheck, KeyRound, Trash2 } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { LocalQrCode } from "@/components/LocalQrCode";

interface TotpFactor {
  id: string;
  friendly_name?: string;
  status: string;
}

/**
 * Admin TOTP Multi-Factor Authentication (MFA) enrollment & verification panel.
 * Uses Supabase Auth MFA (TOTP) and renders the enrollment QR code strictly locally
 * via LocalQrCode so the TOTP secret never leaves the browser.
 */
export function AdminMfaPanel() {
  const [loading, setLoading] = useState(true);
  const [aal, setAal] = useState<string>("aal1");
  const [factors, setFactors] = useState<TotpFactor[]>([]);
  const [enrollingFactorId, setEnrollingFactorId] = useState<string | null>(null);
  const [enrollUri, setEnrollUri] = useState<string | null>(null);
  const [verifyCode, setVerifyCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refreshMfaState = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [aalRes, factorsRes] = await Promise.all([
        supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
        supabase.auth.mfa.listFactors(),
      ]);
      if (aalRes.data?.currentLevel) {
        setAal(aalRes.data.currentLevel);
      }
      if (factorsRes.data?.totp) {
        setFactors(
          factorsRes.data.totp.map((f) => ({
            id: f.id,
            friendly_name: f.friendly_name,
            status: f.status,
          }))
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshMfaState();
  }, [refreshMfaState]);

  const handleStartEnroll = async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const { data, error: enrollErr } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "AIueo TV 管理者TOTP",
      });
      if (enrollErr || !data) {
        setError(enrollErr?.message || "MFAの開始に失敗しました");
        return;
      }
      setEnrollingFactorId(data.id);
      setEnrollUri(data.totp.uri);
      setVerifyCode("");
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyFactor = async (factorId: string) => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const code = verifyCode.replace(/\s+/g, "");
    if (!/^\d{6}$/.test(code)) {
      setError("認証アプリの6桁コードを入力してください");
      return;
    }
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const { data: challenge, error: chErr } = await supabase.auth.mfa.challenge({
        factorId,
      });
      if (chErr || !challenge) {
        setError(chErr?.message || "MFAチャレンジの作成に失敗しました");
        return;
      }
      const { error: verErr } = await supabase.auth.mfa.verify({
        factorId,
        challengeId: challenge.id,
        code,
      });
      if (verErr) {
        setError("コードが一致しません。最新の6桁コードを入力してください。");
        return;
      }
      setEnrollingFactorId(null);
      setEnrollUri(null);
      setVerifyCode("");
      setNotice("二段階認証（AAL2）が完了しました");
      await refreshMfaState();
    } finally {
      setBusy(false);
    }
  };

  const handleUnenroll = async (factorId: string) => {
    if (!window.confirm("この二段階認証（TOTP）を解除しますか？")) return;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const { error: unErr } = await supabase.auth.mfa.unenroll({ factorId });
      if (unErr) {
        setError(unErr.message);
        return;
      }
      setNotice("二段階認証を解除しました");
      await refreshMfaState();
    } finally {
      setBusy(false);
    }
  };

  const verifiedFactors = factors.filter((f) => f.status === "verified");

  return (
    <div
      className="account-card"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "12px",
        border: "1px solid #334155",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 800, fontSize: "14px" }}>
          <ShieldCheck size={16} color={aal === "aal2" ? "#4ade80" : "#facc15"} />
          <span>運営管理者 二段階認証（MFA / TOTP）</span>
        </div>
        <span
          style={{
            fontSize: "11.5px",
            fontWeight: 700,
            padding: "3px 8px",
            borderRadius: "999px",
            backgroundColor: aal === "aal2" ? "rgba(74, 222, 128, 0.15)" : "rgba(250, 204, 21, 0.15)",
            color: aal === "aal2" ? "#4ade80" : "#fde047",
          }}
        >
          {aal === "aal2" ? "認証済 (AAL2)" : "未昇格 (AAL1)"}
        </span>
      </div>

      <p style={{ fontSize: "12.5px", color: "#aaaaaa", lineHeight: 1.6, margin: 0 }}>
        Google Authenticator などの認証アプリを登録すると、管理操作に二段階認証（AAL2）が必須となりアカウント乗っ取りを防止できます。
      </p>

      {error && (
        <div style={{ fontSize: "12.5px", color: "#fca5a5", fontWeight: 600 }}>{error}</div>
      )}
      {notice && (
        <div style={{ fontSize: "12.5px", color: "#86efac", fontWeight: 600 }}>{notice}</div>
      )}

      {loading ? (
        <div style={{ fontSize: "12.5px", color: "#888888" }}>MFA状態を確認中...</div>
      ) : enrollUri && enrollingFactorId ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <div
            style={{
              width: "180px",
              height: "180px",
              padding: "12px",
              borderRadius: "8px",
              backgroundColor: "#ffffff",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <LocalQrCode value={enrollUri} size={156} alt="管理者MFA登録用QRコード" />
          </div>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              placeholder="6桁コード"
              value={verifyCode}
              onChange={(e) => setVerifyCode(e.target.value)}
              style={{
                width: "140px",
                padding: "8px 10px",
                borderRadius: "6px",
                border: "1px solid #444444",
                backgroundColor: "#0f0f0f",
                color: "#ffffff",
                fontSize: "15px",
                letterSpacing: "0.15em",
              }}
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleVerifyFactor(enrollingFactorId)}
              style={{
                padding: "8px 14px",
                borderRadius: "6px",
                border: "none",
                backgroundColor: "#feea3b",
                color: "#000000",
                fontSize: "12.5px",
                fontWeight: 800,
                cursor: busy ? "wait" : "pointer",
              }}
            >
              認証して有効化
            </button>
          </div>
        </div>
      ) : verifiedFactors.length > 0 ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          {verifiedFactors.map((f) => (
            <div
              key={f.id}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "8px",
                padding: "8px 10px",
                borderRadius: "6px",
                backgroundColor: "#141414",
                border: "1px solid #2c2c2c",
                fontSize: "12.5px",
              }}
            >
              <span>{f.friendly_name || "TOTP認証アプリ"}（登録済）</span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleUnenroll(f.id)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                  padding: "4px 8px",
                  borderRadius: "5px",
                  border: "1px solid #7f1d1d",
                  backgroundColor: "transparent",
                  color: "#fca5a5",
                  fontSize: "11.5px",
                  cursor: "pointer",
                }}
              >
                <Trash2 size={12} />
                <span>解除</span>
              </button>
            </div>
          ))}

          {aal !== "aal2" && (
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="6桁コード"
                value={verifyCode}
                onChange={(e) => setVerifyCode(e.target.value)}
                style={{
                  width: "140px",
                  padding: "8px 10px",
                  borderRadius: "6px",
                  border: "1px solid #444444",
                  backgroundColor: "#0f0f0f",
                  color: "#ffffff",
                  fontSize: "15px",
                  letterSpacing: "0.15em",
                }}
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleVerifyFactor(verifiedFactors[0].id)}
                style={{
                  padding: "8px 14px",
                  borderRadius: "6px",
                  border: "none",
                  backgroundColor: "#feea3b",
                  color: "#000000",
                  fontSize: "12.5px",
                  fontWeight: 800,
                  cursor: busy ? "wait" : "pointer",
                }}
              >
                今すぐAAL2認証する
              </button>
            </div>
          )}
        </div>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleStartEnroll()}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            alignSelf: "flex-start",
            padding: "9px 14px",
            borderRadius: "7px",
            border: "none",
            backgroundColor: "#feea3b",
            color: "#000000",
            fontSize: "12.5px",
            fontWeight: 800,
            cursor: busy ? "wait" : "pointer",
          }}
        >
          <KeyRound size={14} />
          <span>二段階認証（TOTP）を設定する</span>
        </button>
      )}
    </div>
  );
}
