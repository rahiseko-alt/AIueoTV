"use client";

import React, { useState, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Eye, EyeOff, ArrowLeft } from "lucide-react";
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

  // "email" = Netflix-style Step 1 (email + 今すぐ始める >)
  // "signup" = Step 2 (displayName + password)
  // "login" = Login mode (email + password)
  const initialStep: "email" | "signup" | "login" =
    variant === "login"
      ? initialMode === "signup"
        ? "signup"
        : "login"
      : initialMode === "login"
        ? "login"
        : "email";

  const [step, setStep] = useState<"email" | "signup" | "login">(initialStep);
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const emailInputRef = useRef<HTMLInputElement | null>(null);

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

  const handleEmailStepSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes("@")) {
      setErrorMsg("有効なメールアドレスを入力してください");
      return;
    }
    if (!displayName.trim()) {
      setDisplayName(trimmed.split("@")[0] || "");
    }
    setStep("signup");
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setIsSubmitting(true);

    try {
      if (step === "signup") {
        const finalName = displayName.trim() || email.trim().split("@")[0] || "ユーザー";
        const res = await signUpWithEmail(
          email,
          password,
          finalName,
          effectiveRefCode,
          isVerifiedAdminFreeInvite ? "free" : "standard"
        );
        if (res.error) {
          setErrorMsg(res.error);
          setIsSubmitting(false);
          return;
        }
        if (res.needsEmailConfirmation) {
          setInfoMsg("確認メールを送信しました。メール内リンクを開いてからログインしてください。");
          setStep("login");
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

  const previewPrograms = programs.slice(0, 8);

  return (
    <div className="nf-root">
      {/* Full-bleed Netflix-style Hero with Tilted Poster Wall */}
      <section className="nf-hero">
        {/* Tilted Poster Collage Background */}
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

        {/* Transparent Floating Top Bar (Logo + Login Button) */}
        <header className="nf-header">
          <Link href="/" className="nf-logo">
            AIueo TV
          </Link>
          <button
            type="button"
            className="nf-header-btn"
            onClick={() => {
              setErrorMsg(null);
              setInfoMsg(null);
              setStep(step === "login" ? "email" : "login");
            }}
          >
            {step === "login" ? "新規登録" : "ログイン"}
          </button>
        </header>

        {/* Centered Foreground Content (Floating directly over poster wall, NO box on Step 1) */}
        <div className="nf-content">
          {step === "email" && (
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

              <form onSubmit={handleEmailStepSubmit} className="nf-email-form">
                <input
                  ref={emailInputRef}
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="メールアドレス"
                  required
                  autoComplete="email"
                  className="nf-input"
                />
                {errorMsg && <div className="nf-error">{errorMsg}</div>}
                {infoMsg && <div className="nf-info">{infoMsg}</div>}
                <button type="submit" className="nf-cta">
                  <span>{isVerifiedAdminFreeInvite ? "無料で始める" : "今すぐ始める"}</span>
                  <ChevronRight size={20} strokeWidth={2.8} />
                </button>
              </form>
            </>
          )}

          {step === "signup" && (
            <div className="nf-auth-panel">
              <button
                type="button"
                className="nf-back-btn"
                onClick={() => {
                  setErrorMsg(null);
                  setStep("email");
                }}
              >
                <ArrowLeft size={15} />
                <span>戻る</span>
              </button>

              <h1 className="nf-panel-title">パスワードを設定して開始</h1>
              {isVerifiedAdminFreeInvite && (
                <div className="nf-vip-pill" style={{ marginBottom: "14px" }}>
                  無料招待適用中（無期限）
                </div>
              )}

              <form onSubmit={handleAuthSubmit} className="nf-stack-form">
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
                    placeholder="パスワード（6文字以上）"
                    minLength={6}
                    required
                    autoComplete="new-password"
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
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="表示名"
                  required
                  className="nf-input"
                />

                {errorMsg && <div className="nf-error">{errorMsg}</div>}
                {infoMsg && <div className="nf-info">{infoMsg}</div>}

                <button type="submit" disabled={isSubmitting} className="nf-cta nf-cta-full">
                  {isSubmitting
                    ? "処理中..."
                    : isVerifiedAdminFreeInvite
                      ? "無料で登録して視聴する"
                      : "登録して視聴を始める"}
                </button>
              </form>
            </div>
          )}

          {step === "login" && (
            <div className="nf-auth-panel">
              <h1 className="nf-panel-title">ログイン</h1>

              <form onSubmit={handleAuthSubmit} className="nf-stack-form">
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
                {infoMsg && <div className="nf-info">{infoMsg}</div>}

                <button type="submit" disabled={isSubmitting} className="nf-cta nf-cta-full">
                  {isSubmitting ? "ログイン中..." : "ログイン"}
                </button>
              </form>

              <button
                type="button"
                className="nf-switch-link"
                onClick={() => {
                  setErrorMsg(null);
                  setStep("email");
                }}
              >
                初めての方はこちら（新規登録）
              </button>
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
                    setStep("email");
                    window.scrollTo({ top: 0, behavior: "smooth" });
                    setTimeout(() => emailInputRef.current?.focus(), 350);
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
