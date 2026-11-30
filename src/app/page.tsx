"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import { usePlatform } from "@/context/PlatformContext";
import { ProgramItem } from "@/data/platformData";

export default function DropoutStyleBrowsePage() {
  const { programs, addWatchMinutes, addComment } = usePlatform();

  const [showPromoBanner, setShowPromoBanner] = useState(true);
  const [heroIndex, setHeroIndex] = useState(0);
  const [activeNav, setActiveNav] = useState<string>("BROWSE");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeVideoProgram, setActiveVideoProgram] = useState<ProgramItem | null>(null);
  const [videoMode, setVideoMode] = useState<"preview30" | "full">("full");
  const [commentText, setCommentText] = useState("");
  const [shareMsg, setShareMsg] = useState<string | null>(null);
  const [row1Offset, setRow1Offset] = useState(0);

  const heroProgram = programs[heroIndex % programs.length] || programs[0];

  const filteredBySearch = useMemo(() => {
    if (!searchQuery.trim()) return programs;
    const q = searchQuery.toLowerCase();
    return programs.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.playerName.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
    );
  }, [programs, searchQuery]);

  const row1Programs = useMemo(() => {
    const list = [...filteredBySearch];
    if (list.length <= 4) return list;
    const rotated = [...list.slice(row1Offset % list.length), ...list.slice(0, row1Offset % list.length)];
    return rotated.slice(0, 4);
  }, [filteredBySearch, row1Offset]);

  const trendingPosters = useMemo(() => programs.slice(0, 4), [programs]);
  const challengerOriginals = useMemo(() => programs.slice(4, 8).concat(programs.slice(0, 2)).slice(0, 4), [programs]);

  const handleOpenPlayer = (prog: ProgramItem) => {
    setActiveVideoProgram(prog);
    addWatchMinutes(prog.id, 5);
  };

  const handleShare = (prog: ProgramItem) => {
    const url = `${typeof window !== "undefined" ? window.location.origin : "https://site-1120.vercel.app"}/?show=${prog.id}&ref=member`;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(url).catch(() => {});
    }
    setShareMsg(`紹介URLをコピーしました: ${url}`);
    setTimeout(() => setShareMsg(null), 3500);
  };

  const handleCommentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeVideoProgram || !commentText.trim()) return;
    addComment(activeVideoProgram.id, commentText.trim());
    setCommentText("");
  };

  return (
    <div style={{ minHeight: "100vh", backgroundColor: "#141414", color: "#ffffff" }}>
      {/* Top Dropout.tv Yellow Promo Banner */}
      {showPromoBanner && (
        <div className="dropout-promo-banner">
          <div>GET 20% REFERRAL REWARD &amp; 60% CREATOR SHARE!</div>
          <div style={{ fontWeight: 600 }}>
            みんなで盛り上げて、みんなでチャンスを作る - use promo code:{" "}
            <span className="dropout-promo-code-box">AIUEO2026</span> at checkout（月額1,000円見放題）
          </div>
          <button
            type="button"
            className="dropout-promo-close"
            onClick={() => setShowPromoBanner(false)}
            aria-label="Close banner"
          >
            &times;
          </button>
        </div>
      )}

      {/* Pure Black Sticky Header */}
      <header className="dropout-header">
        <div className="dropout-header-inner">
          <div style={{ display: "flex", alignItems: "center", minWidth: 0 }}>
            <Link
              href="/"
              className="dropout-logo"
              onClick={() => {
                setActiveNav("BROWSE");
                setSearchOpen(false);
                setActiveVideoProgram(null);
              }}
            >
              :AIUEOTV
            </Link>

            <nav className="dropout-nav-links" aria-label="Primary">
              {[
                { key: "BROWSE", label: "BROWSE" },
                { key: "CHALLENGERS", label: "CHALLENGERS" },
                { key: "LIVE247", label: "AIUEO 24/7" },
                { key: "SEARCH", label: "SEARCH" },
                { key: "SERIES", label: "SERIES" },
              ].map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setActiveNav(item.key);
                    if (item.key === "SEARCH") {
                      setSearchOpen((prev) => !prev);
                    } else {
                      setSearchOpen(false);
                    }
                    if (item.key === "LIVE247") {
                      handleOpenPlayer(programs[0]);
                    }
                  }}
                  className={`dropout-nav-item ${activeNav === item.key ? "active" : ""}`}
                >
                  {item.label}
                </button>
              ))}
            </nav>
          </div>

          <div className="dropout-header-right">
            <button
              type="button"
              onClick={() => handleOpenPlayer(heroProgram)}
              className="dropout-nav-item"
              style={{ fontWeight: 800 }}
            >
              START FREE TRIAL
            </button>
            <Link href="/studio" className="dropout-nav-item">
              SIGN IN
            </Link>
          </div>
        </div>
      </header>

      {/* Instant Search Bar Overlay */}
      {searchOpen && (
        <div
          style={{
            backgroundColor: "#0a0a0a",
            borderBottom: "1px solid #2e2e2e",
            padding: "16px 46px",
          }}
        >
          <div style={{ maxWidth: "1348px", margin: "0 auto", display: "flex", gap: "12px" }}>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="番組タイトル・プレイヤー名・ジャンルで検索..."
              autoFocus
              style={{
                width: "100%",
                padding: "10px 16px",
                backgroundColor: "#1c1c1c",
                border: "1px solid #3a3a3a",
                color: "#ffffff",
                fontSize: "15px",
              }}
            />
          </div>
        </div>
      )}

      {/* Active HTML5 Video Player Theater Modal (when a show is clicked) */}
      {activeVideoProgram && (
        <div
          style={{
            backgroundColor: "#030000",
            borderBottom: "1px solid #2e2e2e",
            padding: "24px 46px 32px",
          }}
        >
          <div style={{ maxWidth: "1348px", margin: "0 auto" }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "12px",
                flexWrap: "wrap",
                gap: "10px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                <span
                  style={{
                    backgroundColor: "#feea3b",
                    color: "#000",
                    padding: "2px 10px",
                    borderRadius: "12px",
                    fontSize: "12px",
                    fontWeight: 800,
                  }}
                >
                  NOW PLAYING
                </span>
                <span style={{ color: "#feea3b", fontSize: "14px", fontWeight: 700 }}>
                  {activeVideoProgram.playerName}
                </span>
                <span style={{ color: "#7c7c7c", fontSize: "13px" }}>
                  ({activeVideoProgram.durationTimestamp})
                </span>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <button
                  type="button"
                  onClick={() => setVideoMode("preview30")}
                  style={{
                    padding: "5px 12px",
                    backgroundColor: videoMode === "preview30" ? "#feea3b" : "#262626",
                    color: videoMode === "preview30" ? "#000" : "#fff",
                    border: "none",
                    fontSize: "12.5px",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  30秒無料予告
                </button>
                <button
                  type="button"
                  onClick={() => setVideoMode("full")}
                  style={{
                    padding: "5px 12px",
                    backgroundColor: videoMode === "full" ? "#feea3b" : "#262626",
                    color: videoMode === "full" ? "#000" : "#fff",
                    border: "none",
                    fontSize: "12.5px",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  本編フル再生
                </button>
                <button
                  type="button"
                  onClick={() => handleShare(activeVideoProgram)}
                  style={{
                    padding: "5px 14px",
                    backgroundColor: "#323232",
                    color: "#fff",
                    border: "1px solid #4a4a4a",
                    fontSize: "12.5px",
                    fontWeight: 700,
                    cursor: "pointer",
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
                }}
              >
                {shareMsg}
              </div>
            )}

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 340px",
                gap: "24px",
                alignItems: "start",
              }}
            >
              {/* Real HTML5 Video Element */}
              <div>
                <div style={{ position: "relative", width: "100%", aspectRatio: "16 / 9", backgroundColor: "#000" }}>
                  <video
                    key={activeVideoProgram.videoUrl}
                    src={activeVideoProgram.videoUrl}
                    poster={activeVideoProgram.heroBannerUrl}
                    controls
                    autoPlay
                    muted
                    playsInline
                    style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                  />
                </div>
                <h2 style={{ fontSize: "22px", fontWeight: 700, marginTop: "14px" }}>
                  {activeVideoProgram.title}
                </h2>
                <p style={{ fontSize: "14px", color: "#bebebb", marginTop: "4px" }}>
                  {activeVideoProgram.subtitle} — {activeVideoProgram.previewHook}
                </p>
              </div>

              {/* Episode Comments Rail */}
              <div
                style={{
                  backgroundColor: "#141414",
                  border: "1px solid #2e2e2e",
                  padding: "16px",
                  height: "100%",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                }}
              >
                <div>
                  <div
                    style={{
                      fontSize: "14px",
                      fontWeight: 700,
                      color: "#feea3b",
                      marginBottom: "12px",
                      textTransform: "uppercase",
                    }}
                  >
                    Episode Comments ({activeVideoProgram.danmuSamples.length})
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: "8px", maxHeight: "280px", overflowY: "auto" }}>
                    {activeVideoProgram.danmuSamples.map((c, idx) => (
                      <div
                        key={idx}
                        style={{
                          padding: "8px 10px",
                          backgroundColor: "#1f1f1f",
                          fontSize: "13px",
                          color: "#e5e5e5",
                          borderLeft: "2px solid #feea3b",
                        }}
                      >
                        {c}
                      </div>
                    ))}
                  </div>
                </div>

                <form onSubmit={handleCommentSubmit} style={{ display: "flex", gap: "6px", marginTop: "14px" }}>
                  <input
                    type="text"
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder="コメントを投稿..."
                    style={{
                      flex: 1,
                      padding: "8px 10px",
                      backgroundColor: "#0a0a0a",
                      border: "1px solid #323232",
                      color: "#fff",
                      fontSize: "13px",
                    }}
                  />
                  <button
                    type="submit"
                    style={{
                      padding: "8px 14px",
                      backgroundColor: "#feea3b",
                      color: "#000",
                      border: "none",
                      fontWeight: 700,
                      fontSize: "13px",
                      cursor: "pointer",
                    }}
                  >
                    送信
                  </button>
                </form>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Dropout.tv Framed Hero Billboard Carousel */}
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
            onClick={(e) => {
              e.stopPropagation();
              setHeroIndex((prev) => (prev - 1 + programs.length) % programs.length);
            }}
            aria-label="Previous slide"
            style={{
              position: "absolute",
              left: "14px",
              top: "50%",
              transform: "translateY(-50%)",
              background: "transparent",
              border: "none",
              color: "rgba(255,255,255,0.55)",
              fontSize: "38px",
              cursor: "pointer",
              zIndex: 10,
            }}
          >
            &#8249;
          </button>

          {/* Right Carousel Arrow */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setHeroIndex((prev) => (prev + 1) % programs.length);
            }}
            aria-label="Next slide"
            style={{
              position: "absolute",
              right: "14px",
              top: "50%",
              transform: "translateY(-50%)",
              background: "transparent",
              border: "none",
              color: "rgba(255,255,255,0.55)",
              fontSize: "38px",
              cursor: "pointer",
              zIndex: 10,
            }}
          >
            &#8250;
          </button>

          {/* Left Typography Overlay (A :AIUEOTV ORIGINAL + Serif Giant Title) */}
          <div
            style={{
              position: "absolute",
              left: "5%",
              top: "26%",
              maxWidth: "660px",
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
              A <span style={{ color: "#feea3b", fontWeight: 900 }}>:AIUEOTV</span> ORIGINAL
            </div>

            <div
              style={{
                fontFamily: "'Playfair Display', Georgia, serif",
                fontStyle: "italic",
                fontSize: "clamp(32px, 5.2vw, 72px)",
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
                fontSize: "clamp(14px, 1.3vw, 18px)",
                fontWeight: 700,
                color: "#f3f4f6",
              }}
            >
              {heroProgram.title} — {heroProgram.playerName}
            </div>
          </div>

          {/* Bottom-Left :D / :A Signature Mark + Release Cadence */}
          <div
            style={{
              position: "absolute",
              left: "3.2%",
              bottom: "24px",
              display: "flex",
              alignItems: "center",
              gap: "12px",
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
            style={{
              position: "absolute",
              bottom: "18px",
              left: "50%",
              transform: "translateX(-50%)",
              display: "flex",
              gap: "8px",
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
                    {prog.isNewChallenger && <span className="dropout-badge-new">New</span>}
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

            {/* Right Row Carousel Arrow */}
            <button
              type="button"
              onClick={() => setRow1Offset((prev) => prev + 1)}
              aria-label="Next items"
              style={{
                position: "absolute",
                right: "-34px",
                top: "38%",
                transform: "translateY(-50%)",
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

                    {/* Dark Poster Vignette & Stylized Show Title at bottom of poster */}
                    <div
                      style={{
                        position: "absolute",
                        inset: 0,
                        background:
                          "linear-gradient(180deg, rgba(0,0,0,0.15) 0%, rgba(0,0,0,0.1) 50%, rgba(0,0,0,0.88) 100%)",
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "flex-end",
                        padding: "20px 16px",
                      }}
                    >
                      <div
                        style={{
                          fontFamily: "'Playfair Display', Georgia, serif",
                          fontSize: "24px",
                          fontWeight: 700,
                          lineHeight: 1.05,
                          letterSpacing: "0.02em",
                          color: "#ffffff",
                          textTransform: "uppercase",
                          textAlign: "center",
                        }}
                      >
                        {prog.englishLogoTitle}
                      </div>
                    </div>

                    {prog.hasNewEpisodeBadge && (
                      <span className="dropout-badge-new-episode">New Episode</span>
                    )}

                    {/* White Hover Popover Card (matches Dropout.tv Trending hover card) */}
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

        {/* ROW 3: Challenger Originals (4-Column 16:9 Landscape Row) */}
        <section className="dropout-row-section">
          <div className="dropout-row-header">
            <h2 className="dropout-row-title">Challenger Originals</h2>
            <span className="dropout-view-all">View all</span>
          </div>

          <div className="dropout-grid-16-9">
            {challengerOriginals.map((prog) => (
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

      {/* Dropout.tv Minimal Dark Footer with Separate Links to /studio, /partner, /admin */}
      <footer
        style={{
          borderTop: "1px solid #2e2e2e",
          backgroundColor: "#141414",
          padding: "28px 46px",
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
          <div style={{ display: "flex", gap: "24px", flexWrap: "wrap" }}>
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
            :AIUEOTV — Independent. Funny. Creator &amp; Referrer Powered.
          </div>
        </div>
      </footer>
    </div>
  );
}
