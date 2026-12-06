"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, ArrowLeft } from "lucide-react";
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

function GoogleLogoSvg() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

export function AuthGateView({
  variant,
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
    signInWithGoogle,
    signInWithPassword,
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

  // "google" = Primary 1-tap Google account authentication
  // "emailLogin" = Secondary fallback for existing email/password accounts
  const [step, setStep] = useState<"google" | "emailLogin">("google");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Build 12-tile dark entertainment poster wall (exclude chef/cooking stock photo from hero collage)
  const posterTiles = (() => {
    const base = programs
      .filter((p) => p.id !== "prog-04")
      .map((p) => p.posterUrl || p.thumbnailUrl)
      .filter((url) => Boolean(url) && !url.includes("1577219491135") && !url.includes("1556910103"));
    if (base.length === 0) return [];
    const out: string[] = [];
    for (let i = 0; i < 12; i++) {
      out.push(base[i % base.length]);
    }
    return out;
  })();

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      const res = await signInWithGoogle({
        nextPath,
        referralCode: effectiveRefCode,
        inviteMode: isVerifiedAdminFreeInvite ? "free" : "standard",
      });
      if (res.error) {
        setErrorMsg(res.error);
        setIsSubmitting(false);
      }
    } catch {
      setErrorMsg("Google認証の起動に失敗しました");
      setIsSubmitting(false);
    }
  };

  const handleEmailLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsSubmitting(true);

    try {
      const res = await signInWithPassword(email, password);
      if (res.error || !res.account) {
        setErrorMsg(res.error || "メールアドレスまたはパスワードが正しくありません");
        setIsSubmitting(false);
        return;
      }
      if (variant === "login") {
        router.push(nextPath);
      }
    } catch {
      setErrorMsg("通信エラーが発生しました");
    }
    setIsSubmitting(false);
  };

  const previewPrograms = programs.slice(0, 8);

  return (
    <div className="nf-root">
      {/* Full-bleed Netflix-style Hero with Tilted Poster Wall */}
      <section className="nf-hero">
        <div className="nf-wall" aria-hidden="true">
          <div className="nf-wall-grid">
            {posterTiles.map((src, i) => (
              <div key={i} className="nf-wall-tile">
                <img src={src} alt="" loading="eager" />
              </div>
            ))}
          </div>
        </div>
        <div className="nf-scrim" aria-hidden="true" />

        {/* Transparent Floating Top Bar */}
        <header className="nf-header">
          <Link href="/" className="nf-logo">
            AIueo TV
          </Link>
          <button
            type="button"
            className="nf-header-btn"
            disabled={isSubmitting}
            onClick={() => {
              if (step === "emailLogin") {
                setErrorMsg(null);
                setStep("google");
              } else {
                void handleGoogleSignIn();
              }
            }}
          >
            {step === "emailLogin" ? "Googleログイン" : "ログイン"}
          </button>
        </header>

        {/* Centered Foreground Content */}
        <div className="nf-content">
          {step === "google" && (
            <>
              {isVerifiedAdminFreeInvite && (
                <div className="nf-vip-pill">無料招待適用中（無期限）</div>
              )}

              <h1 className="nf-title">オリジナル番組が見放題</h1>

              <p className="nf-price">
                {isVerifiedAdminFreeInvite ? (
                  <>
                    支払不要・無期限。
                    <br />
                    いつでもご視聴いただけます。
                  </>
                ) : (
                  <>
                    月額 ¥1,000。初回2週間無料。
                    <br />
                    いつでもキャンセルできます。
                  </>
                )}
              </p>

              <div
                style={{
                  width: "100%",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                }}
              >
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleGoogleSignIn}
                  className="nf-google-btn"
                >
                  <GoogleLogoSvg />
                  <span>
                    {isSubmitting
                      ? "Googleへ移動中..."
                      : isVerifiedAdminFreeInvite
                        ? "Googleアカウントで無料で始める"
                        : variant === "login"
                          ? "Googleアカウントでログイン"
                          : "Googleアカウントで始める"}
                  </span>
                </button>

                {errorMsg && (
                  <div className="nf-error" style={{ maxWidth: "340px", marginTop: "12px" }}>
                    {errorMsg}
                  </div>
                )}

                <button
                  type="button"
                  className="nf-email-fallback-link"
                  onClick={() => {
                    setErrorMsg(null);
                    setStep("emailLogin");
                  }}
                >
                  メールアドレスでログイン（既存アカウント）
                </button>
              </div>
            </>
          )}

          {step === "emailLogin" && (
            <div className="nf-auth-panel">
              <button
                type="button"
                className="nf-back-btn"
                onClick={() => {
                  setErrorMsg(null);
                  setStep("google");
                }}
              >
                <ArrowLeft size={15} />
                <span>Google認証に戻る</span>
              </button>

              <h1 className="nf-panel-title">メールアドレスでログイン</h1>

              <form onSubmit={handleEmailLoginSubmit} className="nf-stack-form">
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="メールアドレス"
                  required
                  autoComplete="email"
                  className="nf-input"
                />
                <div style={{ position: "relative" }}>
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="パスワード"
                    minLength={6}
                    required
                    autoComplete="current-password"
                    className="nf-input"
                    style={{ paddingRight: "44px" }}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "パスワードを隠す" : "パスワードを表示"}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="nf-eye-btn"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>

                {errorMsg && <div className="nf-error">{errorMsg}</div>}

                <button type="submit" disabled={isSubmitting} className="nf-cta nf-cta-full">
                  {isSubmitting ? "ログイン中..." : "ログイン"}
                </button>
              </form>
            </div>
          )}
        </div>
      </section>

      {/* Below the fold: Featured Programs */}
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
                  onClick={() => {
                    setStep("google");
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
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
    </div>
  );
}
