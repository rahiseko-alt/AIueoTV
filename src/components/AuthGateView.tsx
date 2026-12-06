"use client";

import React, { useState, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { usePlatform } from "@/context/PlatformContext";
import { ProgramItem } from "@/data/platformData";

interface AuthGateViewProps {
  variant: "top" | "login";
  initialMode?: "login" | "signup";
  nextPath?: string;
  refCodeParam?: string;
  inviteModeParam?: "standard" | "free";
  programs?: ProgramItem[];
}

export function AuthGateView({
  variant,
  initialMode,
  nextPath = "/",
  refCodeParam,
  inviteModeParam,
  programs = [],
}: AuthGateViewProps) {
  const router = useRouter();
  const {
    accounts,
    pendingReferralCode,
    pendingInviteMode,
    signInWithPassword,
    signUpWithEmail,
  } = usePlatform();

  const effectiveRefCode = refCodeParam?.trim() || pendingReferralCode || undefined;
  const effectiveInviteMode: "standard" | "free" =
    inviteModeParam === "free" || pendingInviteMode === "free" ? "free" : "standard";

  const isVerifiedAdminFreeInvite = Boolean(
    effectiveInviteMode === "free" &&
      effectiveRefCode &&
      (accounts.length === 0 ||
        accounts.some(
          (a) =>
            a.isAdmin &&
            (a.referralCode || "").toLowerCase() === effectiveRefCode.toLowerCase()
        ))
  );

  const defaultMode: "login" | "signup" =
    initialMode ||
    (variant === "top" || effectiveRefCode || isVerifiedAdminFreeInvite ? "signup" : "login");

  const [mode, setMode] = useState<"login" | "signup">(defaultMode);
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const formCardRef = useRef<HTMLDivElement | null>(null);
  const featuredBackdrop =
    programs[0]?.heroBannerUrl ||
    "https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?auto=format&fit=crop&w=1800&q=85";
  const previewPrograms = programs.slice(0, 8);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setIsSubmitting(true);

    try {
      if (mode === "signup") {
        if (!displayName.trim()) {
          setErrorMsg("表示名を入力してください");
          setIsSubmitting(false);
          return;
        }
        const res = await signUpWithEmail(
          email,
          password,
          displayName,
          effectiveRefCode,
          isVerifiedAdminFreeInvite ? "free" : "standard"
        );
        if (res.error) {
          setErrorMsg(res.error);
          setIsSubmitting(false);
          return;
        }
        if (res.needsEmailConfirmation) {
          setInfoMsg("確認メールを送信しました。メール内のリンクから完了してください。");
          setMode("login");
          setIsSubmitting(false);
          return;
        }
        if (res.account && variant === "login") {
          router.push(nextPath);
        }
      } else {
        const res = await signInWithPassword(email, password);
        if (res.error || !res.account) {
          setErrorMsg(res.error || "メールアドレスまたはパスワードが正しくありません");
          setIsSubmitting(false);
          return;
        }
        if (variant === "login") {
          router.push(nextPath);
        }
      }
    } catch {
      setErrorMsg("通信エラーが発生しました");
    }
    setIsSubmitting(false);
  };

  const handlePreviewClick = () => {
    formCardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  return (
    <div className="auth-gate-root">
      {/* Minimal Header (Logo + Login/Signup button) */}
      <header className="auth-gate-header">
        <div className="auth-gate-header-inner">
          <Link
            href="/"
            style={{
              fontFamily: "'Archivo Black', 'Impact', sans-serif",
              fontWeight: 900,
              fontSize: "22px",
              letterSpacing: "-0.03em",
              color: "#feea3b",
              whiteSpace: "nowrap",
            }}
          >
            AIueo TV
          </Link>
          <button
            type="button"
            onClick={() => {
              setMode(mode === "login" ? "signup" : "login");
              setErrorMsg(null);
              setInfoMsg(null);
            }}
            style={{
              padding: "7px 16px",
              borderRadius: "6px",
              border: "none",
              backgroundColor: "#feea3b",
              color: "#000000",
              fontSize: "13px",
              fontWeight: 800,
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            {mode === "login" ? "新規登録" : "ログイン"}
          </button>
        </div>
      </header>

      {/* Netflix-Style Clean Centered Hero + Form (Zero bloat, fits in 1 screen) */}
      <section className="auth-gate-hero">
        <div
          className="auth-gate-backdrop"
          style={{ backgroundImage: `url(${featuredBackdrop})` }}
        />
        <div className="auth-gate-scrim" />

        <div className="auth-gate-center">
          {isVerifiedAdminFreeInvite && (
            <div className="auth-gate-badge auth-gate-badge-vip">
              無料招待適用中（無期限）
            </div>
          )}

          <h1 className="auth-gate-title">オリジナル番組が見放題。</h1>
          <p className="auth-gate-subline">
            {isVerifiedAdminFreeInvite
              ? "支払不要・無期限で視聴できます。"
              : "初回2週間無料。月額 ¥1,000。"}
          </p>

          <div ref={formCardRef} id="auth-gate-form" className="auth-gate-card">
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "4px",
                padding: "4px",
                borderRadius: "8px",
                backgroundColor: "#121212",
                border: "1px solid #2a2a2a",
                marginBottom: "14px",
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setMode("signup");
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                style={{
                  padding: "9px 8px",
                  borderRadius: "6px",
                  border: "none",
                  backgroundColor: mode === "signup" ? "#feea3b" : "transparent",
                  color: mode === "signup" ? "#000000" : "#9ca3af",
                  fontSize: "13.5px",
                  fontWeight: 800,
                  cursor: "pointer",
                }}
              >
                新規登録
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                style={{
                  padding: "9px 8px",
                  borderRadius: "6px",
                  border: "none",
                  backgroundColor: mode === "login" ? "#feea3b" : "transparent",
                  color: mode === "login" ? "#000000" : "#9ca3af",
                  fontSize: "13.5px",
                  fontWeight: 800,
                  cursor: "pointer",
                }}
              >
                ログイン
              </button>
            </div>

            <form
              onSubmit={handleSubmit}
              style={{ display: "flex", flexDirection: "column", gap: "10px" }}
            >
              {mode === "signup" && (
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="表示名"
                  required
                  style={{
                    width: "100%",
                    padding: "12px 14px",
                    borderRadius: "6px",
                    border: "1px solid #3a3a3a",
                    backgroundColor: "rgba(18, 18, 18, 0.9)",
                    color: "#ffffff",
                    fontSize: "16px",
                  }}
                />
              )}

              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="メールアドレス"
                required
                autoComplete="email"
                style={{
                  width: "100%",
                  padding: "12px 14px",
                  borderRadius: "6px",
                  border: "1px solid #3a3a3a",
                  backgroundColor: "rgba(18, 18, 18, 0.9)",
                  color: "#ffffff",
                  fontSize: "16px",
                }}
              />

              <div style={{ position: "relative" }}>
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === "signup" ? "パスワード（6文字以上）" : "パスワード"}
                  minLength={6}
                  required
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                  style={{
                    width: "100%",
                    padding: "12px 42px 12px 14px",
                    borderRadius: "6px",
                    border: "1px solid #3a3a3a",
                    backgroundColor: "rgba(18, 18, 18, 0.9)",
                    color: "#ffffff",
                    fontSize: "16px",
                  }}
                />
                <button
                  type="button"
                  aria-label={showPassword ? "パスワードを隠す" : "パスワードを表示"}
                  onClick={() => setShowPassword((prev) => !prev)}
                  style={{
                    position: "absolute",
                    right: "10px",
                    top: "50%",
                    transform: "translateY(-50%)",
                    background: "transparent",
                    border: "none",
                    color: "#9ca3af",
                    cursor: "pointer",
                    padding: "4px",
                    display: "inline-flex",
                    alignItems: "center",
                  }}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>

              {errorMsg && (
                <div
                  style={{
                    fontSize: "12.5px",
                    color: "#fca5a5",
                    fontWeight: 700,
                    textAlign: "left",
                  }}
                >
                  {errorMsg}
                </div>
              )}

              {infoMsg && (
                <div
                  style={{
                    fontSize: "12.5px",
                    color: "#86efac",
                    fontWeight: 700,
                    textAlign: "left",
                  }}
                >
                  {infoMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                style={{
                  marginTop: "4px",
                  padding: "13px 16px",
                  borderRadius: "6px",
                  border: "none",
                  backgroundColor: isSubmitting ? "#6b7280" : "#feea3b",
                  color: "#000000",
                  fontSize: "15px",
                  fontWeight: 900,
                  cursor: isSubmitting ? "wait" : "pointer",
                }}
              >
                {isSubmitting
                  ? "処理中..."
                  : mode === "signup"
                    ? isVerifiedAdminFreeInvite
                      ? "無料で始める"
                      : "2週間無料で始める"
                    : "ログイン"}
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* Visual-only Featured Programs Grid */}
      {variant === "top" && previewPrograms.length > 0 && (
        <section className="auth-gate-preview">
          <div className="auth-gate-container">
            <h2
              style={{
                fontSize: "18px",
                fontWeight: 800,
                color: "#ffffff",
                margin: "0 0 14px",
              }}
            >
              配信中の番組
            </h2>

            <div className="auth-gate-preview-grid">
              {previewPrograms.map((prog) => (
                <button
                  key={prog.id}
                  type="button"
                  onClick={handlePreviewClick}
                  className="auth-gate-preview-card"
                >
                  <div className="auth-gate-preview-thumb">
                    <img src={prog.thumbnailUrl} alt={prog.title} loading="lazy" />
                    <span className="dropout-badge-duration">{prog.durationTimestamp}</span>
                  </div>
                  <div className="auth-gate-preview-title">{prog.title}</div>
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      <footer
        className="site-footer"
        style={{
          borderTop: "1px solid #222222",
          backgroundColor: "#0e0e0e",
          fontSize: "12px",
          color: "#6b7280",
          textAlign: "center",
        }}
      >
        AIueo TV
      </footer>
    </div>
  );
}
