"use client";

import React, { useState, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Eye,
  EyeOff,
  Lock,
  Sparkles,
  ShieldCheck,
  Smartphone,
  CheckCircle2,
  Play,
} from "lucide-react";
import { usePlatform } from "@/context/PlatformContext";
import { ProgramItem } from "@/data/platformData";
import { MAX_DEVICES_PER_ACCOUNT } from "@/lib/rbac";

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

  // Verify admin-only free QR invite against loaded accounts (server also strictly validates)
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
  const [previewPrompt, setPreviewPrompt] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const formCardRef = useRef<HTMLDivElement | null>(null);
  const featuredBackdrop = programs[0]?.heroBannerUrl ||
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
          setInfoMsg("確認メールを送信しました。メール内リンクを開いてからログインしてください。");
          setMode("login");
          setIsSubmitting(false);
          return;
        }
        if (res.account) {
          if (variant === "login") {
            router.push(nextPath);
          }
          setIsSubmitting(false);
          return;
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
        setIsSubmitting(false);
        return;
      }
    } catch {
      setErrorMsg("通信エラーが発生しました。もう一度お試しください。");
    }
    setIsSubmitting(false);
  };

  const handlePreviewClick = (prog: ProgramItem) => {
    setPreviewPrompt(`「${prog.title}」を視聴するには、上からアカウント登録またはログインしてください。`);
    formCardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  return (
    <div className="auth-gate-root">
      {/* Sticky Minimal Top Header */}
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
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <button
              type="button"
              onClick={() => {
                setMode(mode === "login" ? "signup" : "login");
                setErrorMsg(null);
                setInfoMsg(null);
              }}
              style={{
                padding: "8px 16px",
                borderRadius: "999px",
                border: "1px solid #feea3b",
                backgroundColor: mode === "login" ? "#feea3b" : "transparent",
                color: mode === "login" ? "#000000" : "#feea3b",
                fontSize: "13px",
                fontWeight: 800,
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              {mode === "login" ? "新規登録へ" : "ログイン"}
            </button>
          </div>
        </div>
      </header>

      {/* Cinematic Split Hero + Password Registration / Login Form */}
      <section className="auth-gate-hero">
        <div
          className="auth-gate-backdrop"
          style={{ backgroundImage: `url(${featuredBackdrop})` }}
        />
        <div className="auth-gate-scrim" />

        <div className="auth-gate-container">
          <div className="auth-gate-grid">
            {/* Left: Pitch & Invite Banner */}
            <div className="auth-gate-copy">
              {isVerifiedAdminFreeInvite ? (
                <div className="auth-gate-badge auth-gate-badge-vip">
                  <Sparkles size={14} />
                  <span>運営特別招待（無料QR）— 支払不要・無期限見放題</span>
                </div>
              ) : effectiveRefCode ? (
                <div className="auth-gate-badge">
                  <Sparkles size={14} />
                  <span>招待リンク適用中（{effectiveRefCode}）— 初回2週間無料</span>
                </div>
              ) : (
                <div className="auth-gate-badge">
                  <Sparkles size={14} />
                  <span>初回登録で 2週間無料視聴つき</span>
                </div>
              )}

              <h1 className="auth-gate-title">
                ここでしか見られない番組を、
                <span style={{ color: "#feea3b", whiteSpace: "nowrap" }}>いますぐ。</span>
              </h1>

              <p className="auth-gate-desc">
                {isVerifiedAdminFreeInvite
                  ? "運営からの特別無料招待QRが適用されています。アカウントとパスワードを登録すると、支払い不要・無期限で全オリジナル番組を視聴できます。"
                  : "アカウント登録するだけで、すべてのオリジナル番組を2週間無料で見放題。月額 ¥1,000 の60%は視聴した番組のクリエイターへ直接還元されます。"}
              </p>

              <div className="auth-gate-points">
                <div className="auth-gate-point">
                  <CheckCircle2 size={15} color="#feea3b" />
                  <span>
                    {isVerifiedAdminFreeInvite
                      ? "無期限無料アクセス（支払不要）"
                      : "初回2週間無料・期限後は自動ロック（無断課金なし）"}
                  </span>
                </div>
                <div className="auth-gate-point">
                  <ShieldCheck size={15} color="#feea3b" />
                  <span>1アカウントにつき同時視聴は1台まで</span>
                </div>
                <div className="auth-gate-point">
                  <Smartphone size={15} color="#feea3b" />
                  <span>登録端末は最大 {MAX_DEVICES_PER_ACCOUNT} 台（スマホ・PC対応）</span>
                </div>
              </div>
            </div>

            {/* Right: Password Signup / Login Card */}
            <div ref={formCardRef} id="auth-gate-form" className="auth-gate-card">
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "6px",
                  padding: "4px",
                  borderRadius: "10px",
                  backgroundColor: "#141414",
                  border: "1px solid #2e2e2e",
                  marginBottom: "18px",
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
                    padding: "10px 8px",
                    borderRadius: "7px",
                    border: "none",
                    backgroundColor: mode === "signup" ? "#feea3b" : "transparent",
                    color: mode === "signup" ? "#000000" : "#aaaaaa",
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
                    padding: "10px 8px",
                    borderRadius: "7px",
                    border: "none",
                    backgroundColor: mode === "login" ? "#feea3b" : "transparent",
                    color: mode === "login" ? "#000000" : "#aaaaaa",
                    fontSize: "13.5px",
                    fontWeight: 800,
                    cursor: "pointer",
                  }}
                >
                  ログイン
                </button>
              </div>

              <div style={{ marginBottom: "16px" }}>
                <div style={{ fontSize: "18px", fontWeight: 900, color: "#ffffff" }}>
                  {mode === "signup"
                    ? isVerifiedAdminFreeInvite
                      ? "特別無料アカウント登録"
                      : "パスワードを登録して始める"
                    : "アカウントにログイン"}
                </div>
                <div style={{ fontSize: "12.5px", color: "#9ca3af", marginTop: "4px" }}>
                  {mode === "signup"
                    ? "メールアドレスとパスワードを設定するとすぐ視聴できます"
                    : "登録済みのメールアドレスとパスワードを入力してください"}
                </div>
              </div>

              {previewPrompt && (
                <div
                  style={{
                    padding: "10px 12px",
                    borderRadius: "8px",
                    backgroundColor: "rgba(254, 234, 59, 0.12)",
                    border: "1px solid rgba(254, 234, 59, 0.35)",
                    color: "#fde68a",
                    fontSize: "12.5px",
                    fontWeight: 700,
                    marginBottom: "14px",
                    lineHeight: 1.5,
                  }}
                >
                  {previewPrompt}
                </div>
              )}

              <form
                onSubmit={handleSubmit}
                style={{ display: "flex", flexDirection: "column", gap: "12px" }}
              >
                {mode === "signup" && (
                  <div>
                    <label
                      style={{
                        display: "block",
                        fontSize: "12px",
                        fontWeight: 700,
                        color: "#d4d4d4",
                        marginBottom: "5px",
                      }}
                    >
                      表示名（ニックネーム）
                    </label>
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="例：山田 タロウ"
                      required
                      style={{
                        width: "100%",
                        padding: "11px 13px",
                        borderRadius: "8px",
                        border: "1px solid #383838",
                        backgroundColor: "#121212",
                        color: "#ffffff",
                        fontSize: "16px",
                      }}
                    />
                  </div>
                )}

                <div>
                  <label
                    style={{
                      display: "block",
                      fontSize: "12px",
                      fontWeight: 700,
                      color: "#d4d4d4",
                      marginBottom: "5px",
                    }}
                  >
                    メールアドレス
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    required
                    autoComplete="email"
                    style={{
                      width: "100%",
                      padding: "11px 13px",
                      borderRadius: "8px",
                      border: "1px solid #383838",
                      backgroundColor: "#121212",
                      color: "#ffffff",
                      fontSize: "16px",
                    }}
                  />
                </div>

                <div>
                  <label
                    style={{
                      display: "block",
                      fontSize: "12px",
                      fontWeight: 700,
                      color: "#d4d4d4",
                      marginBottom: "5px",
                    }}
                  >
                    パスワード{mode === "signup" ? "（6文字以上）" : ""}
                  </label>
                  <div style={{ position: "relative" }}>
                    <input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === "signup" ? "6文字以上で設定" : "パスワードを入力"}
                      minLength={6}
                      required
                      autoComplete={mode === "signup" ? "new-password" : "current-password"}
                      style={{
                        width: "100%",
                        padding: "11px 42px 11px 13px",
                        borderRadius: "8px",
                        border: "1px solid #383838",
                        backgroundColor: "#121212",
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
                </div>

                {errorMsg && (
                  <div
                    style={{
                      padding: "9px 12px",
                      borderRadius: "8px",
                      backgroundColor: "rgba(239, 68, 68, 0.14)",
                      border: "1px solid rgba(239, 68, 68, 0.35)",
                      fontSize: "12.5px",
                      color: "#fca5a5",
                      fontWeight: 700,
                    }}
                  >
                    {errorMsg}
                  </div>
                )}

                {infoMsg && (
                  <div
                    style={{
                      padding: "9px 12px",
                      borderRadius: "8px",
                      backgroundColor: "rgba(34, 197, 94, 0.14)",
                      border: "1px solid rgba(34, 197, 94, 0.35)",
                      fontSize: "12.5px",
                      color: "#86efac",
                      fontWeight: 700,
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
                    borderRadius: "8px",
                    border: "none",
                    backgroundColor: isSubmitting ? "#6b7280" : "#feea3b",
                    color: "#000000",
                    fontSize: "15px",
                    fontWeight: 900,
                    cursor: isSubmitting ? "wait" : "pointer",
                    letterSpacing: "0.02em",
                  }}
                >
                  {isSubmitting
                    ? "処理中..."
                    : mode === "signup"
                      ? isVerifiedAdminFreeInvite
                        ? "無料アカウントを作成して視聴する"
                        : "2週間無料で登録して視聴する"
                      : "ログインして視聴する"}
                </button>
              </form>

              <div
                style={{
                  marginTop: "14px",
                  fontSize: "11.5px",
                  color: "#8c8c8c",
                  lineHeight: 1.55,
                  textAlign: "center",
                }}
              >
                {mode === "signup"
                  ? isVerifiedAdminFreeInvite
                    ? "※ 運営特別招待（無料QR）のため、支払い登録は不要です。"
                    : "※ 2週間経過後は自動で視聴ロックされ、自動課金は発生しません。"
                  : "初めての方は上の「新規登録」から2週間無料で始められます。"}
              </div>

              {variant === "login" && (
                <div style={{ marginTop: "12px", textAlign: "center" }}>
                  <Link
                    href="/"
                    style={{ fontSize: "12.5px", fontWeight: 700, color: "#bebebb" }}
                  >
                    ← トップページへ戻る
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Bottom Featured Programs Preview (Netflix-style teaser below the fold) */}
      {variant === "top" && previewPrograms.length > 0 && (
        <section className="auth-gate-preview">
          <div className="auth-gate-container">
            <div
              style={{
                display: "flex",
                alignItems: "baseline",
                justifyContent: "space-between",
                gap: "12px",
                marginBottom: "18px",
                flexWrap: "wrap",
              }}
            >
              <div>
                <h2 style={{ fontSize: "20px", fontWeight: 900, color: "#ffffff", margin: 0 }}>
                  配信中の注目番組
                </h2>
                <p style={{ fontSize: "13px", color: "#9ca3af", marginTop: "4px", marginBottom: 0 }}>
                  登録するとすぐに全エピソードを視聴できます
                </p>
              </div>
              <span
                style={{
                  fontSize: "12px",
                  fontWeight: 700,
                  color: "#feea3b",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "5px",
                }}
              >
                <Lock size={13} />
                <span>会員限定見放題</span>
              </span>
            </div>

            <div className="auth-gate-preview-grid">
              {previewPrograms.map((prog) => (
                <button
                  key={prog.id}
                  type="button"
                  onClick={() => handlePreviewClick(prog)}
                  className="auth-gate-preview-card"
                >
                  <div className="auth-gate-preview-thumb">
                    <img src={prog.thumbnailUrl} alt={prog.title} loading="lazy" />
                    <span className="dropout-badge-duration">{prog.durationTimestamp}</span>
                    <span
                      style={{
                        position: "absolute",
                        top: "8px",
                        left: "8px",
                        padding: "3px 8px",
                        borderRadius: "999px",
                        backgroundColor: "rgba(0,0,0,0.72)",
                        color: "#feea3b",
                        fontSize: "10.5px",
                        fontWeight: 800,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "4px",
                      }}
                    >
                      <Play size={10} fill="#feea3b" />
                      <span>会員限定</span>
                    </span>
                  </div>
                  <div className="auth-gate-preview-title">{prog.title}</div>
                  <div style={{ fontSize: "12px", color: "#9ca3af", marginTop: "3px" }}>
                    {prog.playerName}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Minimal Footer */}
      <footer
        className="site-footer"
        style={{
          borderTop: "1px solid #262626",
          backgroundColor: "#0e0e0e",
          fontSize: "12.5px",
          color: "#8c8c8c",
        }}
      >
        <div
          style={{
            maxWidth: "1200px",
            margin: "0 auto",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "12px",
          }}
        >
          <div>AIueo TV — 会員制オリジナル動画配信</div>
          <div style={{ display: "flex", gap: "16px", flexWrap: "wrap" }}>
            <Link href="/login" style={{ color: "#bebebb" }}>
              ログイン / 新規登録
            </Link>
            <span>同時接続：1台まで</span>
            <span>端末登録：最大{MAX_DEVICES_PER_ACCOUNT}台</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
