"use client";

import React, { useState, useMemo, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import {
  Search,
  X,
  User,
  History,
  CreditCard,
  QrCode,
  Film,
  ShieldCheck,
  LogOut,
  ChevronDown,
  Lock,
} from "lucide-react";
import { usePlatform, ProgramCommentItem } from "@/context/PlatformContext";
import { ProgramItem } from "@/data/platformData";
import { isUuid } from "@/lib/supabase/mappers";
import {
  getAccountAccessSummary,
  getWatchBillingMode,
  hasWatchAccess,
} from "@/lib/rbac";
import { AuthGateView } from "@/components/AuthGateView";
import { UserAvatar } from "@/components/UserAvatar";
import { MotionLoader } from "@/components/MotionLoader";

const POPULAR_SEARCH_KEYWORDS = [
  "24時間テレビ",
  "劇団ノーネーム・タカシ",
  "高円寺",
  "深夜ラジオのミナミ",
  "鉄と火花",
  "150円",
  "ハルカ",
  "マジック",
  "即興コント",
  "特殊メイク",
  "脱出ゲーム",
];

const TOP_ANNOUNCEMENTS: {
  tag: string;
  text: string;
  bg: string;
  accent: string;
  tagBg: string;
  tagBorder: string;
}[] = [
  {
    tag: "プレイヤー向け",
    text: "月額売上の60%を、視聴時間に応じてプレイヤーへ直接分配します",
    bg: "linear-gradient(90deg, #0f172a 0%, #1e3a8a 52%, #1d4ed8 100%)",
    accent: "#7dd3fc",
    tagBg: "rgba(56, 189, 248, 0.16)",
    tagBorder: "rgba(125, 211, 252, 0.55)",
  },
  {
    tag: "紹介者向け",
    text: "招待QRから入会・継続するごとに、毎月200円の紹介報酬を受け取れます",
    bg: "linear-gradient(90deg, #042f2e 0%, #065f46 52%, #047857 100%)",
    accent: "#6ee7b7",
    tagBg: "rgba(52, 211, 153, 0.16)",
    tagBorder: "rgba(110, 231, 183, 0.55)",
  },
  {
    tag: "視聴者向け",
    text: "初回2週間無料・月額1,000円で、すべてのオリジナル番組が見放題です",
    bg: "linear-gradient(90deg, #1c1917 0%, #78350f 52%, #b45309 100%)",
    accent: "#feea3b",
    tagBg: "rgba(254, 234, 59, 0.16)",
    tagBorder: "rgba(254, 234, 59, 0.55)",
  },
];

export default function DropoutStyleBrowsePage() {
  const {
    programs,
    currentUser,
    isAuthLoading,
    pendingReferralCode,
    sessionConflict,
    deviceLimitError,
    requestProgramPlayback,
    reportVerifiedWatchHeartbeat,
    addComment,
    logout,
  } = usePlatform();

  const [showPromoBanner, setShowPromoBanner] = useState(true);
  const [promoSlide, setPromoSlide] = useState(0);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);
  const [heroIndex, setHeroIndex] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchSort, setSearchSort] = useState<"relevance" | "newest" | "watchtime">("relevance");
  const [activeVideoProgram, setActiveVideoProgram] = useState<ProgramItem | null>(null);
  const [playbackUrl, setPlaybackUrl] = useState<string | null>(null);
  const [watchSessionToken, setWatchSessionToken] = useState<string | null>(null);
  const [isLoadingPlayback, setIsLoadingPlayback] = useState(false);
  const [isPlayerBuffering, setIsPlayerBuffering] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [playbackRetryKey, setPlaybackRetryKey] = useState(0);
  const [commentText, setCommentText] = useState("");
  const [programComments, setProgramComments] = useState<ProgramCommentItem[]>([]);
  const [shareMsg, setShareMsg] = useState<string | null>(null);
  const [row1Offset, setRow1Offset] = useState(0);
  const hasOpenedDeepLinkRef = useRef(false);

  const htmlVideoRef = useRef<HTMLVideoElement | null>(null);
  const bunnyIframeRef = useRef<HTMLIFrameElement | null>(null);
  const isActuallyPlayingRef = useRef<boolean>(false);
  const unsentPlayedSecondsRef = useRef<number>(0);
  const totalWatchedInSessionRef = useRef<number>(0);
  const seqRef = useRef<number>(0);
  const lastHeartbeatSentAtMsRef = useRef<number>(0);
  const heartbeatInFlightRef = useRef<boolean>(false);
  const lastIframeTimeSecondsRef = useRef<number | null>(null);
  const flushWatchRef = useRef<((minSeconds: number) => void) | null>(null);

  const canWatch = hasWatchAccess(currentUser);
  const watchBillingMode = getWatchBillingMode(currentUser);

  // Auto-slide top 3-audience announcement banner (プレイヤー向け / 紹介者向け / 視聴者向け)
  useEffect(() => {
    if (!showPromoBanner) return;
    const id = window.setInterval(() => {
      setPromoSlide((prev) => (prev + 1) % TOP_ANNOUNCEMENTS.length);
    }, 4500);
    return () => window.clearInterval(id);
  }, [showPromoBanner]);

  // Immediately stop playback if another device takes over the session or device limit is hit
  useEffect(() => {
    if (sessionConflict || deviceLimitError) {
      setActiveVideoProgram(null);
      setPlaybackUrl(null);
      setWatchSessionToken(null);
      isActuallyPlayingRef.current = false;
    }
  }, [sessionConflict, deviceLimitError]);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    if (window.innerWidth <= 640) {
      document.body.style.overflow = "hidden";
    }
    const onPointerDown = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAccountMenuOpen(false);
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [accountMenuOpen]);

  useEffect(() => {
    if (hasOpenedDeepLinkRef.current || programs.length === 0 || !currentUser) return;
    try {
      const showId = new URLSearchParams(window.location.search).get("show");
      if (!showId) return;
      const matched = programs.find((p) => p.id === showId);
      if (matched) {
        hasOpenedDeepLinkRef.current = true;
        setActiveVideoProgram(matched);
      }
    } catch {
      // Ignore query access error
    }
  }, [programs, currentUser]);

  const activeProgramId = activeVideoProgram?.id || null;
  const activeProgramMaxDurationSec = Math.max(
    1,
    activeVideoProgram?.durationSeconds || (activeVideoProgram?.durationMinutes || 1) * 60
  );

  // Fetch comments & signed playback URL + watchSessionToken when program modal opens
  useEffect(() => {
    setProgramComments([]);
    setPlaybackUrl(null);
    setWatchSessionToken(null);
    setPlaybackError(null);
    setIsLoadingPlayback(false);
    setIsPlayerBuffering(false);

    if (!activeProgramId) return;

    let cancelled = false;
    if (isUuid(activeProgramId)) {
      fetch(`/api/comments?programId=${encodeURIComponent(activeProgramId)}`, {
        cache: "no-store",
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { comments?: ProgramCommentItem[] } | null) => {
          if (!cancelled && data?.comments) {
            setProgramComments(data.comments);
          }
        })
        .catch(() => {});
    }

    const shouldLoadPlayback = canWatch && !sessionConflict && !deviceLimitError;
    if (!shouldLoadPlayback) {
      return () => {
        cancelled = true;
      };
    }

    setIsLoadingPlayback(true);
    requestProgramPlayback(activeProgramId)
      .then((res) => {
        if (cancelled) return;
        if (res.error || !res.playbackUrl) {
          setPlaybackError(res.error || "再生URLを取得できませんでした");
          setPlaybackUrl(null);
          setWatchSessionToken(null);
          return;
        }
        setIsPlayerBuffering(true);
        setPlaybackUrl(res.playbackUrl);
        setWatchSessionToken(res.watchSessionToken || null);
      })
      .catch(() => {
        if (!cancelled) {
          setPlaybackError("再生URLの取得に失敗しました");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingPlayback(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    activeProgramId,
    canWatch,
    sessionConflict,
    deviceLimitError,
    playbackRetryKey,
    requestProgramPlayback,
  ]);

  useEffect(() => {
    if (!isPlayerBuffering) return;
    const timer = window.setTimeout(() => {
      setIsPlayerBuffering(false);
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [isPlayerBuffering]);

  const subscribeBunnyIframeEvents = useCallback(() => {
    const win = bunnyIframeRef.current?.contentWindow;
    if (!win) return;
    const events = ["play", "playing", "pause", "ended", "error", "timeupdate"];
    for (const ev of events) {
      try {
        win.postMessage(
          JSON.stringify({
            context: "player.js",
            version: "0.0.11",
            method: "addEventListener",
            value: ev,
          }),
          "https://iframe.mediadelivery.net"
        );
      } catch {
        // Ignore postMessage failure
      }
    }
  }, []);

  // Verified real-playback watch tracking (HTML5 <video> & Bunny <iframe> + visibilitychange)
  useEffect(() => {
    isActuallyPlayingRef.current = false;
    unsentPlayedSecondsRef.current = 0;
    totalWatchedInSessionRef.current = 0;
    seqRef.current = 0;
    lastIframeTimeSecondsRef.current = null;

    const shouldTrack =
      Boolean(activeProgramId) &&
      Boolean(playbackUrl) &&
      Boolean(watchSessionToken) &&
      isUuid(activeProgramId) &&
      canWatch &&
      !sessionConflict &&
      !deviceLimitError;

    if (!shouldTrack || !activeProgramId || !watchSessionToken) {
      return;
    }

    const trackedProgramId = activeProgramId;
    const trackedToken = watchSessionToken;
    const maxDurationSec = activeProgramMaxDurationSec;

    if (
      htmlVideoRef.current &&
      !htmlVideoRef.current.paused &&
      !htmlVideoRef.current.ended &&
      htmlVideoRef.current.readyState >= 3 &&
      document.visibilityState === "visible"
    ) {
      isActuallyPlayingRef.current = true;
    }

    if (bunnyIframeRef.current) {
      subscribeBunnyIframeEvents();
    }

    let effectDisposed = false;
    heartbeatInFlightRef.current = false;

    const flushWatch = (minSeconds: number) => {
      const nowMs = Date.now();
      if (heartbeatInFlightRef.current) return;
      if (unsentPlayedSecondsRef.current < minSeconds) return;
      if (nowMs - lastHeartbeatSentAtMsRef.current < 26_000) return;

      const playedSeconds = Math.min(60, unsentPlayedSecondsRef.current);
      const prevHeartbeatAt = lastHeartbeatSentAtMsRef.current;
      const nextSeq = seqRef.current + 1;
      seqRef.current = nextSeq;
      unsentPlayedSecondsRef.current = Math.max(
        0,
        unsentPlayedSecondsRef.current - playedSeconds
      );
      lastHeartbeatSentAtMsRef.current = nowMs;
      heartbeatInFlightRef.current = true;

      void reportVerifiedWatchHeartbeat({
        programId: trackedProgramId,
        watchSessionToken: trackedToken,
        playedSeconds,
        seq: nextSeq,
      })
        .then((res) => {
          if (effectDisposed) return;
          if (res.reason === "free-monthly-limit-exceeded" || res.freeLimitReached) {
            isActuallyPlayingRef.current = false;
            if (htmlVideoRef.current && !htmlVideoRef.current.paused) {
              try {
                htmlVideoRef.current.pause();
              } catch {
                // Ignore pause error
              }
            }
            const win = bunnyIframeRef.current?.contentWindow;
            if (win) {
              try {
                win.postMessage(
                  JSON.stringify({
                    context: "player.js",
                    version: "0.0.11",
                    method: "pause",
                  }),
                  "https://iframe.mediadelivery.net"
                );
              } catch {
                // Ignore postMessage failure
              }
            }
            setPlaybackUrl(null);
            setWatchSessionToken(null);
            setPlaybackError(
              res.limitMessage ||
                res.error ||
                "今月の無料視聴上限（10時間）に達しました。翌月1日にリセットされます。"
            );
            return;
          }
          if (
            !res.persisted &&
            (res.status === 429 || res.status === 500 || res.status === 503 || !res.status)
          ) {
            unsentPlayedSecondsRef.current = Math.min(
              60,
              unsentPlayedSecondsRef.current + playedSeconds
            );
            lastHeartbeatSentAtMsRef.current = prevHeartbeatAt;
          }
        })
        .finally(() => {
          if (!effectDisposed) {
            heartbeatInFlightRef.current = false;
          }
        });
    };
    flushWatchRef.current = flushWatch;

    const handleVisibilityChange = () => {
      if (document.visibilityState !== "visible") {
        isActuallyPlayingRef.current = false;
        if (htmlVideoRef.current && !htmlVideoRef.current.paused) {
          try {
            htmlVideoRef.current.pause();
          } catch {
            // Ignore pause error
          }
        }
        const win = bunnyIframeRef.current?.contentWindow;
        if (win) {
          try {
            win.postMessage(
              JSON.stringify({
                context: "player.js",
                version: "0.0.11",
                method: "pause",
              }),
              "https://iframe.mediadelivery.net"
            );
          } catch {
            // Ignore postMessage failure
          }
        }
      }
    };

    const handleBunnyMessage = (event: MessageEvent) => {
      if (event.origin !== "https://iframe.mediadelivery.net") return;
      type BunnyMessagePayload = {
        event?: unknown;
        value?: { seconds?: unknown; duration?: unknown } | unknown;
      };
      const parsed: BunnyMessagePayload | null = (() => {
        if (typeof event.data === "string") {
          try {
            return JSON.parse(event.data) as BunnyMessagePayload;
          } catch {
            return null;
          }
        }
        if (event.data && typeof event.data === "object") {
          return event.data as BunnyMessagePayload;
        }
        return null;
      })();
      if (!parsed || typeof parsed.event !== "string") return;

      const evName = parsed.event.toLowerCase();
      if (evName === "ready") {
        subscribeBunnyIframeEvents();
        return;
      }
      if (evName === "play" || evName === "playing") {
        if (
          document.visibilityState === "visible" &&
          totalWatchedInSessionRef.current < maxDurationSec
        ) {
          isActuallyPlayingRef.current = true;
        }
        return;
      }
      if (evName === "pause" || evName === "ended" || evName === "error") {
        isActuallyPlayingRef.current = false;
        if (evName === "ended") {
          flushWatch(15);
        }
        return;
      }
      if (evName === "timeupdate") {
        if (
          document.visibilityState !== "visible" ||
          totalWatchedInSessionRef.current >= maxDurationSec
        ) {
          isActuallyPlayingRef.current = false;
          return;
        }
        const val = parsed.value as { seconds?: unknown } | undefined;
        if (val && typeof val.seconds === "number" && Number.isFinite(val.seconds)) {
          if (
            lastIframeTimeSecondsRef.current !== null &&
            val.seconds > lastIframeTimeSecondsRef.current &&
            val.seconds - lastIframeTimeSecondsRef.current < 5
          ) {
            isActuallyPlayingRef.current = true;
          }
          lastIframeTimeSecondsRef.current = val.seconds;
        }
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("message", handleBunnyMessage);

    const tickId = window.setInterval(() => {
      if (
        htmlVideoRef.current &&
        (htmlVideoRef.current.paused || htmlVideoRef.current.ended)
      ) {
        isActuallyPlayingRef.current = false;
      }
      if (!isActuallyPlayingRef.current || document.visibilityState !== "visible") {
        return;
      }
      if (totalWatchedInSessionRef.current >= maxDurationSec) {
        isActuallyPlayingRef.current = false;
        flushWatch(15);
        return;
      }

      unsentPlayedSecondsRef.current += 1;
      totalWatchedInSessionRef.current += 1;

      if (totalWatchedInSessionRef.current >= maxDurationSec) {
        isActuallyPlayingRef.current = false;
        flushWatch(15);
        return;
      }

      if (unsentPlayedSecondsRef.current >= 30) {
        flushWatch(30);
      }
    }, 1000);

    return () => {
      window.clearInterval(tickId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("message", handleBunnyMessage);
      isActuallyPlayingRef.current = false;
      flushWatch(15);
      effectDisposed = true;
      flushWatchRef.current = null;
      heartbeatInFlightRef.current = false;
      unsentPlayedSecondsRef.current = 0;
      totalWatchedInSessionRef.current = 0;
      seqRef.current = 0;
      lastIframeTimeSecondsRef.current = null;
    };
  }, [
    activeProgramId,
    playbackUrl,
    watchSessionToken,
    activeProgramMaxDurationSec,
    canWatch,
    sessionConflict,
    deviceLimitError,
    reportVerifiedWatchHeartbeat,
    subscribeBunnyIframeEvents,
  ]);

  const heroProgram = programs.length > 0 ? programs[heroIndex % programs.length] || programs[0] : null;
  const isSearching = searchQuery.trim().length > 0;

  // Multi-keyword full-text search across title, subtitle, hook/description, player name, and comments
  const searchResults = useMemo(() => {
    const raw = searchQuery.trim().toLowerCase();
    if (!raw) return programs;
    const tokens = raw.split(/\s+/).filter(Boolean);

    const matched = programs
      .map((p) => {
        const haystack = [
          p.title,
          p.englishLogoTitle || "",
          p.subtitle,
          p.previewHook,
          p.playerName,
          p.playerRole,
          ...p.tags,
          ...p.danmuSamples,
        ]
          .join(" ")
          .toLowerCase();

        const matchesAll = tokens.every((tk) => haystack.includes(tk));
        if (!matchesAll) return null;

        // Relevance score: title match > player match > description match
        let score = 0;
        for (const tk of tokens) {
          if (p.title.toLowerCase().includes(tk)) score += 10;
          if (p.playerName.toLowerCase().includes(tk)) score += 8;
          if (p.subtitle.toLowerCase().includes(tk) || p.previewHook.toLowerCase().includes(tk)) score += 4;
        }
        return { program: p, score };
      })
      .filter((item): item is { program: ProgramItem; score: number } => item !== null);

    if (searchSort === "watchtime") {
      return matched.sort((a, b) => b.program.totalWatchMinutes - a.program.totalWatchMinutes).map((x) => x.program);
    }
    if (searchSort === "newest") {
      return matched.map((x) => x.program);
    }
    return matched.sort((a, b) => b.score - a.score).map((x) => x.program);
  }, [programs, searchQuery, searchSort]);

  const row1Programs = useMemo(() => {
    const list = [...programs];
    if (list.length <= 4) return list;
    const rotated = [...list.slice(row1Offset % list.length), ...list.slice(0, row1Offset % list.length)];
    return rotated.slice(0, 4);
  }, [programs, row1Offset]);

  const trendingPosters = useMemo(() => programs.slice(0, 4), [programs]);
  const originalPrograms = useMemo(
    () => programs.slice(4, 8).concat(programs.slice(0, 2)).slice(0, 4),
    [programs]
  );

  const handleOpenPlayer = (prog: ProgramItem) => {
    setActiveVideoProgram(prog);
  };

  const handleShare = (prog: ProgramItem) => {
    const origin = typeof window !== "undefined" ? window.location.origin : "https://aiueotv.vercel.app";
    const refQuery = currentUser?.referralCode
      ? `&ref=${encodeURIComponent(currentUser.referralCode)}`
      : "";
    const url = `${origin}/?show=${encodeURIComponent(prog.id)}${refQuery}`;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(url).catch(() => {});
    }
    setShareMsg(`紹介URLをコピーしました: ${url}`);
    setTimeout(() => setShareMsg(null), 3500);
  };

  const handleCommentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = commentText.trim();
    if (!activeVideoProgram || !text) return;
    const created = await addComment(activeVideoProgram.id, text);
    if (created) {
      setCommentText("");
      setProgramComments((prev) => [created, ...prev]);
    } else {
      setShareMsg("コメントを送信できませんでした（文字数・連投間隔・ログイン状態をご確認ください）");
      setTimeout(() => setShareMsg(null), 3500);
    }
  };

  if (isAuthLoading) {
    return (
      <div
        style={{
          minHeight: "100vh",
          backgroundColor: "#0e0e0e",
          color: "#9ca3af",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: "14px",
          fontWeight: 700,
        }}
      >
        読み込み中...
      </div>
    );
  }

  if (!currentUser) {
    return <AuthGateView variant="top" programs={programs} />;
  }

  const accessSummary = getAccountAccessSummary(currentUser);

  return (
    <div style={{ minHeight: "100vh", backgroundColor: "#141414", color: "#ffffff" }}>
      {/* Top Auto-Sliding Announcement Banner (3 distinct gradient themes) */}
      {showPromoBanner && (
        <div
          className="dropout-promo-banner"
          style={{
            overflow: "hidden",
            background: TOP_ANNOUNCEMENTS[promoSlide].bg,
            color: "#ffffff",
            borderBottom: "1px solid rgba(255, 255, 255, 0.12)",
            transition: "background 0.45s ease",
            fontFamily:
              '-apple-system, BlinkMacSystemFont, "Hiragino Sans", "Hiragino Kaku Gothic ProN", Meiryo, sans-serif',
          }}
        >
          <div style={{ overflow: "hidden", width: "100%" }}>
            <div
              style={{
                display: "flex",
                transform: `translateX(-${promoSlide * 100}%)`,
                transition: "transform 0.45s cubic-bezier(0.22, 1, 0.36, 1)",
              }}
            >
              {TOP_ANNOUNCEMENTS.map((item) => (
                <div
                  key={item.tag}
                  style={{
                    minWidth: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "8px",
                    flexWrap: "wrap",
                    padding: "2px 4px",
                  }}
                >
                  <span
                    style={{
                      backgroundColor: item.tagBg,
                      border: `1px solid ${item.tagBorder}`,
                      color: item.accent,
                      padding: "2px 9px",
                      borderRadius: "999px",
                      fontSize: "11.5px",
                      fontWeight: 700,
                      letterSpacing: "0.02em",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {item.tag}
                  </span>
                  <span style={{ fontWeight: 600, color: "#f8fafc" }}>{item.text}</span>
                </div>
              ))}
            </div>
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "center",
              gap: "6px",
              marginTop: "6px",
            }}
          >
            {TOP_ANNOUNCEMENTS.map((item, idx) => (
              <button
                key={item.tag}
                type="button"
                aria-label={item.tag}
                onClick={() => setPromoSlide(idx)}
                style={{
                  width: promoSlide === idx ? "18px" : "6px",
                  height: "5px",
                  borderRadius: "999px",
                  border: "none",
                  backgroundColor:
                    promoSlide === idx ? item.accent : "rgba(255, 255, 255, 0.3)",
                  cursor: "pointer",
                  padding: 0,
                  transition: "width 0.25s ease",
                }}
              />
            ))}
          </div>

          <button
            type="button"
            className="dropout-promo-close"
            onClick={() => setShowPromoBanner(false)}
            aria-label="お知らせを閉じる"
            style={{ color: "rgba(255, 255, 255, 0.78)" }}
          >
            &times;
          </button>
        </div>
      )}

      {/* Pure Black Sticky Header with Prominent Built-in Search Engine */}
      <header className="dropout-header" style={{ height: "auto", minHeight: "62px", padding: "10px 0" }}>
        <div className="site-header-inner">
          <div className="site-header-brand">
            <Link
              href="/"
              className="dropout-logo"
              style={{ marginRight: 0 }}
              onClick={() => {
                setSearchQuery("");
                setActiveVideoProgram(null);
              }}
            >
              AIueo TV
            </Link>

            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setActiveVideoProgram(null);
              }}
              className={`dropout-nav-item site-header-browse ${!isSearching ? "active" : ""}`}
            >
              番組一覧
            </button>
          </div>

          {/* Center: Always-Visible Powerful Instant Search Bar */}
          <div className="site-header-search">
            <Search
              size={17}
              color="#feea3b"
              style={{
                position: "absolute",
                left: "14px",
                top: "50%",
                transform: "translateY(-50%)",
                pointerEvents: "none",
              }}
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="番組タイトル・プレイヤー名・企画キーワードで検索..."
              aria-label="サイト内検索"
              style={{
                width: "100%",
                padding: "9px 38px 9px 40px",
                backgroundColor: "#181818",
                border: isSearching ? "1.5px solid #feea3b" : "1px solid #383838",
                color: "#ffffff",
                fontSize: "14px",
                fontWeight: 600,
                outline: "none",
              }}
            />
            {isSearching && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="検索をクリア"
                style={{
                  position: "absolute",
                  right: "10px",
                  top: "50%",
                  transform: "translateY(-50%)",
                  background: "transparent",
                  border: "none",
                  color: "#bebebb",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                }}
              >
                <X size={16} />
              </button>
            )}
          </div>

          <div className="dropout-header-right site-header-right-wrap">
            {currentUser ? (
              <>
                {(currentUser.isReferrer || currentUser.isAdmin) && (
                  <Link
                    href="/partner"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                      padding: "7px 13px",
                      borderRadius: "999px",
                      backgroundColor: "#feea3b",
                      color: "#000000",
                      fontFamily:
                        '-apple-system, BlinkMacSystemFont, "Hiragino Sans", "Hiragino Kaku Gothic ProN", Meiryo, sans-serif',
                      fontSize: "13.5px",
                      fontWeight: 700,
                      letterSpacing: "0.03em",
                      lineHeight: 1.2,
                      whiteSpace: "nowrap",
                    }}
                  >
                    <QrCode size={15} />
                    <span>招待QR</span>
                  </Link>
                )}

                <div ref={accountMenuRef} style={{ position: "relative" }}>
                  <button
                    type="button"
                    onClick={() => setAccountMenuOpen((prev) => !prev)}
                    aria-label="アカウントメニュー"
                    aria-expanded={accountMenuOpen}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                      padding: "4px 9px 4px 4px",
                      borderRadius: "999px",
                      border: "1px solid #303030",
                      backgroundColor: "#181818",
                      color: "#ffffff",
                      cursor: "pointer",
                    }}
                  >
                    <UserAvatar
                      name={currentUser.name}
                      email={currentUser.email}
                      avatarUrl={currentUser.avatarUrl}
                      size={30}
                    />
                    <ChevronDown size={14} color="#aaaaaa" />
                  </button>

                  {accountMenuOpen && (
                    <>
                      <div
                        className="site-account-backdrop"
                        onClick={() => setAccountMenuOpen(false)}
                      />
                      <div className="site-account-menu">
                        <div className="site-account-handle" />
                        <div
                          style={{
                            padding: "14px 16px",
                            borderBottom: "1px solid #333333",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              alignItems: "flex-start",
                              justifyContent: "space-between",
                              gap: "10px",
                            }}
                          >
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div
                                style={{
                                  fontSize: "14.5px",
                                  fontWeight: 800,
                                  color: "#ffffff",
                                  overflowWrap: "anywhere",
                                  whiteSpace: "normal",
                                }}
                              >
                                {currentUser.name}
                              </div>
                              <div
                                style={{
                                  fontSize: "12px",
                                  color: "#aaaaaa",
                                  marginTop: "2px",
                                  overflowWrap: "anywhere",
                                  whiteSpace: "normal",
                                }}
                              >
                                {currentUser.email}
                              </div>
                            </div>
                            <button
                              type="button"
                              className="site-account-close"
                              aria-label="メニューを閉じる"
                              onClick={() => setAccountMenuOpen(false)}
                            >
                              <X size={16} />
                            </button>
                          </div>
                          <div
                            style={{
                              display: "inline-block",
                              marginTop: "6px",
                              padding: "2px 8px",
                              borderRadius: "999px",
                              fontSize: "11px",
                              fontWeight: 800,
                              backgroundColor:
                                accessSummary.tone === "paid"
                                  ? "rgba(34,197,94,0.18)"
                                  : accessSummary.tone === "free"
                                    ? "rgba(254,234,59,0.18)"
                                    : "rgba(255,255,255,0.1)",
                              color:
                                accessSummary.tone === "paid"
                                  ? "#4ade80"
                                  : accessSummary.tone === "free"
                                    ? "#feea3b"
                                    : "#aaaaaa",
                            }}
                          >
                            {accessSummary.label}
                          </div>
                        </div>

                        <div style={{ padding: "6px 0" }}>
                          <Link
                            href="/account"
                            onClick={() => setAccountMenuOpen(false)}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "12px",
                              padding: "11px 16px",
                              fontSize: "13.5px",
                              fontWeight: 700,
                              color: "#f1f1f1",
                            }}
                          >
                            <User size={16} color="#aaaaaa" />
                            <span>マイページ</span>
                          </Link>
                          <Link
                            href="/account?tab=history"
                            onClick={() => setAccountMenuOpen(false)}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "12px",
                              padding: "11px 16px",
                              fontSize: "13.5px",
                              fontWeight: 700,
                              color: "#f1f1f1",
                            }}
                          >
                            <History size={16} color="#aaaaaa" />
                            <span>視聴履歴</span>
                          </Link>
                          <Link
                            href="/account?tab=plan"
                            onClick={() => setAccountMenuOpen(false)}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "12px",
                              padding: "11px 16px",
                              fontSize: "13.5px",
                              fontWeight: 700,
                              color: "#f1f1f1",
                            }}
                          >
                            <CreditCard size={16} color="#aaaaaa" />
                            <span>プラン・お支払い</span>
                          </Link>
                        </div>

                        {(currentUser.isReferrer || currentUser.isPlayer || currentUser.isAdmin) && (
                          <div style={{ padding: "6px 0", borderTop: "1px solid #333333" }}>
                            {(currentUser.isReferrer || currentUser.isAdmin) && (
                              <Link
                                href="/partner"
                                onClick={() => setAccountMenuOpen(false)}
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: "12px",
                                  padding: "11px 16px",
                                  fontSize: "13.5px",
                                  fontWeight: 700,
                                  color: "#feea3b",
                                }}
                              >
                                <QrCode size={16} color="#feea3b" />
                                <span>招待QR・紹介報酬</span>
                              </Link>
                            )}
                            {(currentUser.isPlayer || currentUser.isAdmin) && (
                              <Link
                                href="/studio"
                                onClick={() => setAccountMenuOpen(false)}
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: "12px",
                                  padding: "11px 16px",
                                  fontSize: "13.5px",
                                  fontWeight: 700,
                                  color: "#f1f1f1",
                                }}
                              >
                                <Film size={16} color="#aaaaaa" />
                                <span>動画投稿スタジオ</span>
                              </Link>
                            )}
                            {currentUser.isAdmin && (
                              <Link
                                href="/admin"
                                onClick={() => setAccountMenuOpen(false)}
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: "12px",
                                  padding: "11px 16px",
                                  fontSize: "13.5px",
                                  fontWeight: 700,
                                  color: "#f1f1f1",
                                }}
                              >
                                <ShieldCheck size={16} color="#aaaaaa" />
                                <span>運営管理（CRM）</span>
                              </Link>
                            )}
                          </div>
                        )}

                        <div style={{ padding: "6px 0", borderTop: "1px solid #333333" }}>
                          <button
                            type="button"
                            onClick={() => {
                              setAccountMenuOpen(false);
                              logout();
                            }}
                            style={{
                              width: "100%",
                              display: "flex",
                              alignItems: "center",
                              gap: "12px",
                              padding: "11px 16px",
                              border: "none",
                              backgroundColor: "transparent",
                              fontSize: "13.5px",
                              fontWeight: 700,
                              color: "#aaaaaa",
                              cursor: "pointer",
                              textAlign: "left",
                            }}
                          >
                            <LogOut size={16} />
                            <span>ログアウト</span>
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (heroProgram) handleOpenPlayer(heroProgram);
                  }}
                  className="dropout-nav-item"
                  style={{ fontWeight: 800, fontSize: "13px" }}
                >
                  無料で試す
                </button>
                <Link
                  href={
                    pendingReferralCode
                      ? `/login?ref=${encodeURIComponent(pendingReferralCode)}`
                      : "/login"
                  }
                  style={{
                    padding: "6px 14px",
                    borderRadius: "999px",
                    border: "1px solid #feea3b",
                    color: "#feea3b",
                    fontSize: "13px",
                    fontWeight: 800,
                    whiteSpace: "nowrap",
                  }}
                >
                  ログイン
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Quick Search Keyword Bar (Always accessible below header for 1-click search discovery) */}
      <div className="dropout-keyword-bar">
        <div className="dropout-keyword-track">
          <span style={{ fontSize: "12px", color: "#7c7c7c", fontWeight: 700, marginRight: "4px" }}>
            急上昇ワード:
          </span>
          {POPULAR_SEARCH_KEYWORDS.map((kw) => {
            const active = searchQuery.toLowerCase() === kw.toLowerCase();
            return (
              <button
                key={kw}
                type="button"
                onClick={() => setSearchQuery(active ? "" : kw)}
                style={{
                  padding: "3px 11px",
                  backgroundColor: active ? "#feea3b" : "#1c1c1c",
                  color: active ? "#000000" : "#bebebb",
                  border: active ? "1px solid #feea3b" : "1px solid #2e2e2e",
                  fontSize: "12px",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                #{kw}
              </button>
            );
          })}
        </div>
      </div>

      {/* Active HTML5 Video Player Theater Modal (Opens immediately in viewport on any scroll position) */}
      {activeVideoProgram && (
        <div
          className="dropout-theater-wrap"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1000,
            backgroundColor: "rgba(3, 0, 0, 0.96)",
            overflowY: "auto",
            WebkitOverflowScrolling: "touch",
            borderBottom: "none",
          }}
        >
          <div className="theater-inner" style={{ maxWidth: "960px", margin: "0 auto", paddingTop: "8px", paddingBottom: "40px" }}>
            <div
              className="theater-head"
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "12px",
                flexWrap: "wrap",
                gap: "10px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                <span
                  style={{
                    backgroundColor: "#feea3b",
                    color: "#000",
                    padding: "2px 10px",
                    borderRadius: "12px",
                    fontSize: "12px",
                    fontWeight: 800,
                    whiteSpace: "nowrap",
                    flexShrink: 0,
                  }}
                >
                  NOW PLAYING
                </span>
                <span
                  onClick={() => setSearchQuery(activeVideoProgram.playerName)}
                  style={{ color: "#feea3b", fontSize: "14px", fontWeight: 700, cursor: "pointer" }}
                  title="このプレイヤーの番組を検索"
                >
                  投稿者：{activeVideoProgram.playerName}
                </span>
                <span style={{ color: "#7c7c7c", fontSize: "13px", whiteSpace: "nowrap" }}>
                  ({activeVideoProgram.durationTimestamp})
                </span>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={() => handleShare(activeVideoProgram)}
                  style={{
                    padding: "5px 14px",
                    backgroundColor: "#feea3b",
                    color: "#000",
                    border: "none",
                    fontSize: "12.5px",
                    fontWeight: 800,
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  友達に紹介リンクをシェア
                </button>
                <button
                  type="button"
                  onClick={() => setActiveVideoProgram(null)}
                  style={{
                    padding: "5px 12px",
                    backgroundColor: "transparent",
                    color: "#bebebb",
                    border: "1px solid #323232",
                    fontSize: "12.5px",
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  閉じる &times;
                </button>
              </div>
            </div>

            {shareMsg && (
              <div
                style={{
                  marginBottom: "12px",
                  padding: "8px 14px",
                  backgroundColor: "#feea3b",
                  color: "#000",
                  fontSize: "13px",
                  fontWeight: 700,
                  wordBreak: "break-all",
                }}
              >
                {shareMsg}
              </div>
            )}

            <div className="player-outer" style={{ maxWidth: "960px", margin: "0 auto" }}>
              <div className="player-box" style={{ position: "relative", width: "100%", aspectRatio: "16 / 9", backgroundColor: "#000", overflow: "hidden" }}>
                {!canWatch ? (
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      justifyContent: "center",
                      padding: "20px",
                      textAlign: "center",
                      background:
                        "linear-gradient(180deg, rgba(14,14,14,0.88) 0%, rgba(14,14,14,0.96) 100%)",
                    }}
                  >
                    <Lock size={34} color="#feea3b" style={{ marginBottom: "10px" }} />
                    <div style={{ fontSize: "clamp(16px, 3vw, 20px)", fontWeight: 900, color: "#ffffff", marginBottom: "6px" }}>
                      {accessSummary.tone === "expired"
                        ? "無料視聴期間が終了しています"
                        : "この番組は会員見放題プラン限定です"}
                    </div>
                    <p style={{ fontSize: "13px", color: "#bebebb", maxWidth: "420px", lineHeight: 1.6, margin: "0 0 16px" }}>
                      月額 ¥1,000（税込）の見放題プランを開始すると、すべてのオリジナル番組をすぐに視聴できます。
                    </p>
                    <Link
                      href="/account?tab=plan"
                      onClick={() => setActiveVideoProgram(null)}
                      style={{
                        padding: "11px 22px",
                        borderRadius: "999px",
                        backgroundColor: "#feea3b",
                        color: "#000000",
                        fontSize: "14px",
                        fontWeight: 900,
                      }}
                    >
                      見放題プランを見る（月額 ¥1,000）
                    </Link>
                  </div>
                ) : isLoadingPlayback ? (
                  <MotionLoader
                    seed={`${activeProgramId || "prog"}-${playbackRetryKey}`}
                  />
                ) : playbackError || !playbackUrl ? (
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      justifyContent: "center",
                      padding: "20px",
                      textAlign: "center",
                      backgroundColor: "#0a0a0a",
                      gap: "12px",
                    }}
                  >
                    <div style={{ fontSize: "14px", fontWeight: 700, color: "#f87171" }}>
                      {playbackError || "動画を読み込めませんでした"}
                    </div>
                    <button
                      type="button"
                      onClick={() => setPlaybackRetryKey((prev) => prev + 1)}
                      style={{
                        padding: "8px 18px",
                        borderRadius: "999px",
                        border: "1px solid #323232",
                        backgroundColor: "#1f1f1f",
                        color: "#ffffff",
                        fontSize: "13px",
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      再試行
                    </button>
                  </div>
                ) : playbackUrl.includes("iframe.mediadelivery.net") ? (
                  <>
                    <iframe
                      ref={bunnyIframeRef}
                      key={playbackUrl}
                      src={playbackUrl}
                      loading="eager"
                      onLoad={() => {
                        subscribeBunnyIframeEvents();
                        setIsPlayerBuffering(false);
                      }}
                      allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture;"
                      allowFullScreen
                      style={{
                        border: 0,
                        position: "absolute",
                        inset: 0,
                        width: "100%",
                        height: "100%",
                      }}
                    />
                    {isPlayerBuffering && (
                      <MotionLoader
                        seed={`${activeProgramId || "prog"}-${playbackRetryKey}`}
                      />
                    )}
                  </>
                ) : (
                  <>
                    <video
                      ref={htmlVideoRef}
                      key={playbackUrl}
                      src={playbackUrl}
                      poster={activeVideoProgram.heroBannerUrl}
                      controls
                      autoPlay
                      muted
                      playsInline
                      onCanPlay={() => {
                        setIsPlayerBuffering(false);
                      }}
                      onPlaying={() => {
                        setIsPlayerBuffering(false);
                        if (
                          document.visibilityState === "visible" &&
                          totalWatchedInSessionRef.current < activeProgramMaxDurationSec
                        ) {
                          isActuallyPlayingRef.current = true;
                        }
                      }}
                      onPause={() => {
                        isActuallyPlayingRef.current = false;
                      }}
                      onWaiting={() => {
                        isActuallyPlayingRef.current = false;
                      }}
                      onEnded={() => {
                        isActuallyPlayingRef.current = false;
                        flushWatchRef.current?.(15);
                      }}
                      onError={() => {
                        isActuallyPlayingRef.current = false;
                        setIsPlayerBuffering(false);
                      }}
                      style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                    />
                    {isPlayerBuffering && (
                      <MotionLoader
                        seed={`${activeProgramId || "prog"}-${playbackRetryKey}`}
                      />
                    )}
                  </>
                )}
              </div>
              {watchBillingMode === "free" && (
                <div
                  style={{
                    marginTop: "10px",
                    padding: "7px 12px",
                    borderRadius: "8px",
                    backgroundColor: "rgba(254, 234, 59, 0.1)",
                    border: "1px solid rgba(254, 234, 59, 0.28)",
                    fontSize: "12px",
                    color: "#fde68a",
                    fontWeight: 700,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: "8px",
                  }}
                >
                  <span>{accessSummary.label}</span>
                  <span style={{ color: "#9ca3af", fontWeight: 600 }}>
                    {currentUser.countFreeWatchForPayout
                      ? "プレイヤー報酬カウント：ON"
                      : "無料視聴（プレイヤー報酬は原則非カウント）"}
                  </span>
                </div>
              )}
              <h2 style={{ fontSize: "clamp(18px, 3vw, 22px)", fontWeight: 700, marginTop: "14px", lineHeight: 1.35 }}>
                {activeVideoProgram.title}
              </h2>
              <p style={{ fontSize: "14px", color: "#bebebb", marginTop: "6px", lineHeight: 1.6 }}>
                {activeVideoProgram.subtitle} — {activeVideoProgram.previewHook}
              </p>

              <form onSubmit={handleCommentSubmit} style={{ display: "flex", gap: "8px", marginTop: "16px" }}>
                <input
                  type="text"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="コメントを入力..."
                  style={{
                    flex: 1,
                    minWidth: 0,
                    padding: "10px 12px",
                    backgroundColor: "#141414",
                    border: "1px solid #323232",
                    color: "#ffffff",
                    fontSize: "14px",
                  }}
                />
                <button
                  type="submit"
                  style={{
                    padding: "10px 18px",
                    backgroundColor: "#feea3b",
                    color: "#000000",
                    border: "none",
                    fontWeight: 800,
                    fontSize: "13.5px",
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                    flexShrink: 0,
                  }}
                >
                  送信
                </button>
              </form>

              {programComments.length > 0 && (
                <div
                  style={{
                    marginTop: "12px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                    maxHeight: "180px",
                    overflowY: "auto",
                  }}
                >
                  {programComments.map((c) => (
                    <div
                      key={c.id}
                      style={{
                        padding: "7px 10px",
                        backgroundColor: "#141414",
                        border: "1px solid #262626",
                        fontSize: "13px",
                        lineHeight: 1.45,
                      }}
                    >
                      <span style={{ color: "#feea3b", fontWeight: 700, marginRight: "8px" }}>
                        {c.authorName}
                      </span>
                      <span style={{ color: "#f3f4f6" }}>{c.body}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          SEARCH RESULTS VIEW (When user is searching by keyword)
         ===================================================================== */}
      {isSearching ? (
        <main className="dropout-browse-main">
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: "12px",
              marginBottom: "24px",
              paddingBottom: "14px",
              borderBottom: "1px solid #2e2e2e",
            }}
          >
            <div>
              <h1 style={{ fontSize: "24px", fontWeight: 800 }}>
                「<span style={{ color: "#feea3b" }}>{searchQuery}</span>」の検索結果（{searchResults.length}件）
              </h1>
              <p style={{ fontSize: "13px", color: "#8c8c8c", marginTop: "2px" }}>
                番組タイトル・プレイヤー名・番組概要・コメントから一致する番組を表示しています
              </p>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <span style={{ fontSize: "12.5px", color: "#8c8c8c" }}>並び替え:</span>
              {[
                { key: "relevance", label: "関連度順" },
                { key: "watchtime", label: "視聴時間順" },
                { key: "newest", label: "新着順" },
              ].map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => setSearchSort(s.key as "relevance" | "newest" | "watchtime")}
                  style={{
                    padding: "5px 12px",
                    backgroundColor: searchSort === s.key ? "#feea3b" : "#1f1f1f",
                    color: searchSort === s.key ? "#000" : "#fff",
                    border: "1px solid #323232",
                    fontSize: "12.5px",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {searchResults.length === 0 ? (
            <div style={{ padding: "64px 20px", textAlign: "center", color: "#8c8c8c" }}>
              <div style={{ fontSize: "18px", fontWeight: 700, color: "#fff", marginBottom: "8px" }}>
                「{searchQuery}」に一致する番組が見つかりませんでした
              </div>
              <p style={{ fontSize: "14px", marginBottom: "18px" }}>
                別のキーワードまたは上の急上昇ワードでお試しください。
              </p>
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                style={{
                  padding: "8px 18px",
                  backgroundColor: "#feea3b",
                  color: "#000",
                  border: "none",
                  fontWeight: 800,
                  cursor: "pointer",
                }}
              >
                すべての番組を表示
              </button>
            </div>
          ) : (
            <div className="dropout-grid-16-9">
              {searchResults.map((prog) => (
                <div
                  key={prog.id}
                  className="dropout-card-16-9"
                  onClick={() => handleOpenPlayer(prog)}
                >
                  <div className="dropout-thumb-16-9">
                    <img src={prog.thumbnailUrl} alt={prog.title} loading="lazy" />
                    {prog.isNewRelease && <span className="dropout-badge-new">New</span>}
                    <span className="dropout-badge-lock">
                      <svg width="12" height="14" viewBox="0 0 12 14" fill="currentColor">
                        <path d="M10 5H9V3.5C9 1.84 7.66 0.5 6 0.5C4.34 0.5 3 1.84 3 3.5V5H2C1.17 5 0.5 5.67 0.5 6.5V12C0.5 12.83 1.17 13.5 2 13.5H10C10.83 13.5 11.5 12.83 11.5 12V6.5C11.5 5.67 10.83 5 10 5ZM4.5 3.5C4.5 2.67 5.17 2 6 2C6.83 2 7.5 2.67 7.5 3.5V5H4.5V3.5Z" />
                      </svg>
                    </span>
                    <span className="dropout-badge-duration">{prog.durationTimestamp}</span>
                  </div>
                  <div className="dropout-card-title">{prog.title}</div>
                  <div style={{ fontSize: "13px", color: "#feea3b", marginTop: "3px", fontWeight: 700 }}>
                    投稿者：{prog.playerName}
                  </div>
                  <div style={{ fontSize: "12.5px", color: "#8c8c8c", marginTop: "2px" }}>
                    {prog.subtitle}
                  </div>
                </div>
              ))}
            </div>
          )}
        </main>
      ) : (
        /* =====================================================================
           DEFAULT BROWSE VIEW (Dropout.tv Hero + Swimlanes)
           ===================================================================== */
        <>
          {/* Dropout.tv Framed Hero Billboard Carousel */}
          {heroProgram && (
          <section className="dropout-hero-outer">
            <div
              className="dropout-hero-stage"
              onClick={() => handleOpenPlayer(heroProgram)}
            >
              <img
                src={heroProgram.heroBannerUrl}
                alt={heroProgram.title}
                className="dropout-hero-img"
              />
              <div className="dropout-hero-gradient" />

              {/* Left Carousel Arrow */}
              <button
                type="button"
                className="hero-arrow-left"
                onClick={(e) => {
                  e.stopPropagation();
                  setHeroIndex((prev) => (prev - 1 + programs.length) % programs.length);
                }}
                aria-label="Previous slide"
                style={{
                  background: "transparent",
                  border: "none",
                  color: "rgba(255,255,255,0.55)",
                  cursor: "pointer",
                  zIndex: 10,
                }}
              >
                &#8249;
              </button>

              {/* Right Carousel Arrow */}
              <button
                type="button"
                className="hero-arrow-right"
                onClick={(e) => {
                  e.stopPropagation();
                  setHeroIndex((prev) => (prev + 1) % programs.length);
                }}
                aria-label="Next slide"
                style={{
                  background: "transparent",
                  border: "none",
                  color: "rgba(255,255,255,0.55)",
                  cursor: "pointer",
                  zIndex: 10,
                }}
              >
                &#8250;
              </button>

              {/* Left Typography Overlay */}
              <div
                className="hero-content"
                style={{
                  zIndex: 5,
                }}
              >
                <div
                  style={{
                    fontSize: "clamp(14px, 1.5vw, 21px)",
                    letterSpacing: "0.1em",
                    fontWeight: 600,
                    color: "#ffffff",
                    marginBottom: "4px",
                  }}
                >
                  A <span style={{ color: "#feea3b", fontWeight: 900 }}>AIueo TV</span> ORIGINAL
                </div>

                <div
                  style={{
                    fontFamily: "'Playfair Display', Georgia, serif",
                    fontStyle: "italic",
                    fontSize: "clamp(22px, 5.2vw, 72px)",
                    fontWeight: 700,
                    lineHeight: 0.98,
                    letterSpacing: "-0.02em",
                    color: "#ffffff",
                    textShadow: "0 6px 24px rgba(0,0,0,0.45)",
                  }}
                >
                  {heroProgram.englishLogoTitle || "SMARTYPANTS"}
                </div>

                <div
                  style={{
                    marginTop: "14px",
                    fontSize: "clamp(12.5px, 1.3vw, 18px)",
                    fontWeight: 700,
                    color: "#f3f4f6",
                  }}
                >
                  {heroProgram.title} — 投稿者：{heroProgram.playerName}
                </div>
              </div>

              {/* Bottom-Left :A Signature Mark + Release Cadence */}
              <div
                className="hero-cadence"
                style={{
                  zIndex: 5,
                }}
              >
                <span
                  style={{
                    color: "#feea3b",
                    fontSize: "clamp(34px, 3.6vw, 52px)",
                    fontWeight: 900,
                    lineHeight: 1,
                    letterSpacing: "-0.03em",
                  }}
                >
                  :A
                </span>
                <div style={{ lineHeight: 1.15 }}>
                  <div style={{ fontSize: "clamp(15px, 1.4vw, 21px)", fontWeight: 700, color: "#ffffff" }}>
                    new episodes
                  </div>
                  <div style={{ fontSize: "clamp(15px, 1.4vw, 21px)", fontWeight: 400, color: "#e5e5e5" }}>
                    every other Friday
                  </div>
                </div>
              </div>

              {/* Bottom-Center Pagination Dots */}
              <div
                className="hero-dots"
                style={{
                  zIndex: 6,
                }}
              >
                {programs.map((p, idx) => (
                  <button
                    key={p.id}
                    type="button"
                    aria-label={`Slide ${idx + 1}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setHeroIndex(idx);
                    }}
                    style={{
                      width: "8px",
                      height: "8px",
                      borderRadius: "50%",
                      border: "none",
                      backgroundColor: idx === heroIndex % programs.length ? "#ffffff" : "rgba(255,255,255,0.4)",
                      cursor: "pointer",
                    }}
                  />
                ))}
              </div>
            </div>
          </section>
          )}

          {/* Main Swimlanes Container */}
          <main className="dropout-browse-main">
            {/* ROW 1: New Releases (4-Column 16:9 Landscape Row) */}
            <section className="dropout-row-section">
              <div className="dropout-row-header">
                <h2 className="dropout-row-title">New Releases</h2>
                <span
                  className="dropout-view-all"
                  onClick={() => setRow1Offset((prev) => prev + 1)}
                >
                  View all
                </span>
              </div>

              <div className="dropout-row-track-wrap">
                <div className="dropout-grid-16-9">
                  {row1Programs.map((prog) => (
                    <div
                      key={prog.id}
                      className="dropout-card-16-9"
                      onClick={() => handleOpenPlayer(prog)}
                    >
                      <div className="dropout-thumb-16-9">
                        <img src={prog.thumbnailUrl} alt={prog.title} loading="lazy" />
                        {prog.isNewRelease && <span className="dropout-badge-new">New</span>}
                        <span className="dropout-badge-lock" title="月額1,000円見放題対象">
                          <svg width="12" height="14" viewBox="0 0 12 14" fill="currentColor">
                            <path d="M10 5H9V3.5C9 1.84 7.66 0.5 6 0.5C4.34 0.5 3 1.84 3 3.5V5H2C1.17 5 0.5 5.67 0.5 6.5V12C0.5 12.83 1.17 13.5 2 13.5H10C10.83 13.5 11.5 12.83 11.5 12V6.5C11.5 5.67 10.83 5 10 5ZM4.5 3.5C4.5 2.67 5.17 2 6 2C6.83 2 7.5 2.67 7.5 3.5V5H4.5V3.5Z" />
                          </svg>
                        </span>
                        <span className="dropout-badge-duration">{prog.durationTimestamp}</span>
                      </div>
                      <div className="dropout-card-title">{prog.title}</div>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  className="dropout-row-next-btn"
                  onClick={() => setRow1Offset((prev) => prev + 1)}
                  aria-label="Next items"
                  style={{
                    background: "transparent",
                    border: "none",
                    color: "#ffffff",
                    fontSize: "34px",
                    cursor: "pointer",
                  }}
                >
                  &#8250;
                </button>
              </div>
            </section>

            {/* ROW 2: Trending (4-Column 2:3 Tall Vertical Posters with Hover Popover) */}
            <section className="dropout-row-section">
              <div className="dropout-row-header">
                <h2 className="dropout-row-title">Trending</h2>
                <span className="dropout-view-all">View all</span>
              </div>

              <div className="dropout-row-track-wrap">
                <div className="dropout-grid-2-3">
                  {trendingPosters.map((prog) => (
                    <div
                      key={prog.id}
                      className="dropout-card-2-3"
                      onClick={() => handleOpenPlayer(prog)}
                    >
                      <div className="dropout-poster-2-3">
                        <img src={prog.posterUrl} alt={prog.title} loading="lazy" />

                        <div className="dropout-poster-overlay">
                          <div className="dropout-poster-title">
                            {prog.englishLogoTitle}
                          </div>
                        </div>

                        {prog.hasNewEpisodeBadge && (
                          <span className="dropout-badge-new-episode">New Episode</span>
                        )}

                        <div className="dropout-poster-hover-popover">
                          <div style={{ fontSize: "15px", fontWeight: 700, marginBottom: "4px", color: "#141414" }}>
                            {prog.title}
                          </div>
                          <p style={{ fontSize: "12.5px", lineHeight: 1.4, color: "#323232", fontWeight: 600 }}>
                            {prog.previewHook}
                          </p>
                        </div>
                      </div>

                      <div className="dropout-card-title">{prog.title}</div>
                      <div className="dropout-seasons-meta">{prog.seasonsCount || "1 season"}</div>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* ROW 3: AIueo TV Originals */}
            <section className="dropout-row-section">
              <div className="dropout-row-header">
                <h2 className="dropout-row-title">AIueo TV Originals</h2>
                <span className="dropout-view-all">View all</span>
              </div>

              <div className="dropout-grid-16-9">
                {originalPrograms.map((prog) => (
                  <div
                    key={`orig-${prog.id}`}
                    className="dropout-card-16-9"
                    onClick={() => handleOpenPlayer(prog)}
                  >
                    <div className="dropout-thumb-16-9">
                      <img src={prog.heroBannerUrl} alt={prog.title} loading="lazy" />
                      <span className="dropout-badge-new">New</span>
                      <span className="dropout-badge-lock">
                        <svg width="12" height="14" viewBox="0 0 12 14" fill="currentColor">
                          <path d="M10 5H9V3.5C9 1.84 7.66 0.5 6 0.5C4.34 0.5 3 1.84 3 3.5V5H2C1.17 5 0.5 5.67 0.5 6.5V12C0.5 12.83 1.17 13.5 2 13.5H10C10.83 13.5 11.5 12.83 11.5 12V6.5C11.5 5.67 10.83 5 10 5ZM4.5 3.5C4.5 2.67 5.17 2 6 2C6.83 2 7.5 2.67 7.5 3.5V5H4.5V3.5Z" />
                        </svg>
                      </span>
                      <span className="dropout-badge-duration">{prog.durationTimestamp}</span>
                    </div>
                    <div className="dropout-card-title">{prog.title}</div>
                  </div>
                ))}
              </div>
            </section>
          </main>
        </>
      )}

      {/* Minimal Dark Footer */}
      <footer
        className="site-footer"
        style={{
          borderTop: "1px solid #2e2e2e",
          backgroundColor: "#141414",
          fontSize: "13.5px",
          color: "#bebebb",
        }}
      >
        <div
          style={{
            maxWidth: "1348px",
            margin: "0 auto",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "16px",
          }}
        >
          <div className="site-footer-links">
            <Link href="/account" style={{ color: "#bebebb" }}>
              マイページ (/account)
            </Link>
            <Link href="/studio" style={{ color: "#bebebb" }}>
              Player Studio (番組登録)
            </Link>
            <Link href="/partner" style={{ color: "#bebebb" }}>
              Referral Partner (紹介者ポータル)
            </Link>
            <Link href="/admin" style={{ color: "#bebebb" }}>
              Operator Admin (運営管理)
            </Link>
            <a href="#help" style={{ color: "#7c7c7c" }}>
              Help
            </a>
            <a href="#terms" style={{ color: "#7c7c7c" }}>
              Terms
            </a>
            <a href="#privacy" style={{ color: "#7c7c7c" }}>
              Privacy
            </a>
          </div>

          <div style={{ color: "#7c7c7c" }}>
            AIueo TV — Independent. Funny. Creator &amp; Referrer Powered.
          </div>
        </div>
      </footer>
    </div>
  );
}
