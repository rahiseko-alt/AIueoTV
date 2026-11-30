"use client";

import React, { useState, useRef } from "react";
import Link from "next/link";
import { Upload, CheckCircle2, ArrowLeft, Film, Trash2 } from "lucide-react";
import { usePlatform } from "@/context/PlatformContext";

function formatSecondsToTimestamp(totalSec: number): { timestamp: string; minutes: number } {
  const sec = Math.max(1, Math.round(totalSec));
  const mins = Math.floor(sec / 60);
  const remSec = sec % 60;
  return {
    timestamp: `${String(mins).padStart(2, "0")}:${String(remSec).padStart(2, "0")}`,
    minutes: Math.max(1, Math.round(sec / 60)),
  };
}

export default function PlayerStudioPage() {
  const { programs, players, currentPlayer, setCurrentPlayerId, registerProgram } = usePlatform();

  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [attachedFileName, setAttachedFileName] = useState<string | null>(null);
  const [attachedVideoUrl, setAttachedVideoUrl] = useState<string | null>(null);
  const [autoThumbnailUrl, setAutoThumbnailUrl] = useState<string | null>(null);
  const [autoDurationTimestamp, setAutoDurationTimestamp] = useState<string | null>(null);
  const [autoDurationMinutes, setAutoDurationMinutes] = useState<number>(0);
  const [isReadingMeta, setIsReadingMeta] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const myPrograms = programs.filter((p) => p.playerId === currentPlayer.id);
  const myTotalWatchMinutes = myPrograms.reduce((acc, p) => acc + p.totalWatchMinutes, 0);

  // Extract duration & thumbnail frame automatically from attached video file
  const handleVideoFileChange = (file: File | undefined) => {
    if (!file) return;
    setIsReadingMeta(true);
    setAttachedFileName(file.name);
    const objectUrl = URL.createObjectURL(file);
    setAttachedVideoUrl(objectUrl);

    const tempVideo = document.createElement("video");
    tempVideo.preload = "metadata";
    tempVideo.src = objectUrl;
    tempVideo.muted = true;
    tempVideo.playsInline = true;

    tempVideo.onloadedmetadata = () => {
      const dur = Number.isFinite(tempVideo.duration) && tempVideo.duration > 0 ? tempVideo.duration : 120;
      const { timestamp, minutes } = formatSecondsToTimestamp(dur);
      setAutoDurationTimestamp(timestamp);
      setAutoDurationMinutes(minutes);

      // Seek to 1 second (or 10% of duration) to auto-capture thumbnail frame
      tempVideo.currentTime = Math.min(1, dur * 0.1);
    };

    tempVideo.onseeked = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = tempVideo.videoWidth || 640;
        canvas.height = tempVideo.videoHeight || 360;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(tempVideo, 0, 0, canvas.width, canvas.height);
          setAutoThumbnailUrl(canvas.toDataURL("image/jpeg", 0.82));
        }
      } catch {
        // Fallback thumbnail if cross-origin/codec blocks canvas capture
      } finally {
        setIsReadingMeta(false);
      }
    };

    tempVideo.onerror = () => {
      // Fallback if a dummy/non-video file was selected during testing
      setAutoDurationTimestamp("15:00");
      setAutoDurationMinutes(15);
      setIsReadingMeta(false);
    };
  };

  const handleClearAttachment = () => {
    setAttachedFileName(null);
    setAttachedVideoUrl(null);
    setAutoThumbnailUrl(null);
    setAutoDurationTimestamp(null);
    setAutoDurationMinutes(0);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !attachedFileName) return;

    const created = registerProgram({
      title: newTitle.trim(),
      subtitle: newDescription.trim() || `${currentPlayer.name} の新着番組`,
      durationMinutes: autoDurationMinutes || 15,
      durationTimestamp: autoDurationTimestamp || "15:00",
      videoUrl: attachedVideoUrl || undefined,
      thumbnailUrl: autoThumbnailUrl || undefined,
    });

    setNewTitle("");
    setNewDescription("");
    handleClearAttachment();
    setToast(`「${created.title}」（尺 ${created.durationTimestamp}）を公開しました`);
    setTimeout(() => setToast(null), 4000);
  };

  return (
    <div className="app-shell">
      {toast && (
        <div
          style={{
            position: "fixed",
            bottom: "1.5rem",
            right: "1.5rem",
            zIndex: 100,
            background: "#feea3b",
            color: "#000000",
            padding: "0.8rem 1.2rem",
            borderRadius: "4px",
            fontWeight: 800,
            fontSize: "0.86rem",
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
          }}
        >
          <CheckCircle2 size={18} />
          <span>{toast}</span>
        </div>
      )}

      {/* Header with Logged-In Player Account */}
      <header className="dropout-header">
        <div className="dropout-header-inner">
          <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
            <Link href="/" className="dropout-logo" style={{ marginRight: "8px" }}>
              :AIUEOTV
            </Link>
            <span
              style={{
                fontSize: "13px",
                fontWeight: 700,
                color: "#bebebb",
                borderLeft: "1px solid #2e2e2e",
                paddingLeft: "16px",
              }}
            >
              PLAYER STUDIO
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "14px", flexWrap: "wrap" }}>
            {/* Logged-in Player Account Selector (Account pulls player name automatically) */}
            <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "13px" }}>
              <span style={{ color: "#7c7c7c" }}>ログイン中アカウント:</span>
              <select
                value={currentPlayer.id}
                onChange={(e) => setCurrentPlayerId(e.target.value)}
                aria-label="ログイン中プレイヤーアカウント"
                style={{
                  backgroundColor: "#1c1c1c",
                  color: "#feea3b",
                  border: "1px solid #323232",
                  padding: "5px 10px",
                  fontSize: "13px",
                  fontWeight: 700,
                }}
              >
                {players.map((pl) => (
                  <option key={pl.id} value={pl.id}>
                    {pl.name} ({pl.handle})
                  </option>
                ))}
              </select>
            </div>

            <Link
              href="/"
              style={{
                padding: "6px 14px",
                border: "1px solid #323232",
                backgroundColor: "#1c1c1c",
                fontSize: "13px",
                fontWeight: 700,
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
              }}
            >
              <ArrowLeft size={14} />
              <span>視聴トップへ</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="main-container" style={{ maxWidth: "1180px" }}>
        <div className="two-col-grid">
          {/* Left: Minimal, Zero-Waste Program Upload Form */}
          <div className="card-panel">
            <div style={{ marginBottom: "1.1rem" }}>
              <h1 style={{ fontSize: "1.2rem", fontWeight: 800 }}>番組をアップロード</h1>
              <p style={{ fontSize: "0.82rem", color: "#8c8c8c", marginTop: "0.2rem" }}>
                プレイヤー名（<strong style={{ color: "#feea3b" }}>{currentPlayer.name}</strong>
                ）はアカウントから自動連携され、動画尺も添付ファイルから自動取得されます。
              </p>
            </div>

            <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "1.1rem" }}>
              {/* 1. Video File Attachment (Auto-extracts duration & frame) */}
              <div>
                <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 700, marginBottom: "0.4rem" }}>
                  1. 動画ファイル添付（動画尺を自動取得）
                </label>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/*"
                  onChange={(e) => handleVideoFileChange(e.target.files?.[0])}
                  style={{ display: "none" }}
                />

                {!attachedFileName ? (
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleVideoFileChange(e.dataTransfer.files?.[0]);
                    }}
                    style={{
                      border: "1.5px dashed #4a4a4a",
                      backgroundColor: "#141414",
                      padding: "2rem 1.2rem",
                      textAlign: "center",
                      cursor: "pointer",
                    }}
                  >
                    <Upload size={26} color="#feea3b" style={{ margin: "0 auto 0.5rem" }} />
                    <div style={{ fontSize: "0.9rem", fontWeight: 700 }}>
                      クリックまたはドラッグ＆ドロップで動画を選択
                    </div>
                    <div style={{ fontSize: "0.76rem", color: "#7c7c7c", marginTop: "0.25rem" }}>
                      MP4 / WebM / MOV 対応 — ファイル添付時に動画尺を自動解析します
                    </div>
                  </div>
                ) : (
                  <div
                    style={{
                      border: "1px solid #323232",
                      backgroundColor: "#141414",
                      padding: "0.9rem 1rem",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "1rem",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", minWidth: 0 }}>
                      <Film size={20} color="#feea3b" style={{ flexShrink: 0 }} />
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: "0.86rem",
                            fontWeight: 700,
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {attachedFileName}
                        </div>
                        <div style={{ fontSize: "0.78rem", color: "#feea3b", fontWeight: 700, marginTop: "2px" }}>
                          {isReadingMeta
                            ? "動画尺を解析中..."
                            : `自動取得された動画尺: ${autoDurationTimestamp}`}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleClearAttachment}
                      style={{
                        background: "transparent",
                        border: "1px solid #323232",
                        color: "#bebebb",
                        padding: "0.35rem 0.65rem",
                        fontSize: "0.75rem",
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "4px",
                        flexShrink: 0,
                      }}
                    >
                      <Trash2 size={13} />
                      <span>変更</span>
                    </button>
                  </div>
                )}
              </div>

              {/* 2. Program Title */}
              <div>
                <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 700, marginBottom: "0.35rem" }}>
                  2. 番組タイトル
                </label>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="番組タイトルを入力"
                  required
                  style={{
                    width: "100%",
                    padding: "0.7rem 0.9rem",
                    border: "1px solid #323232",
                    backgroundColor: "#141414",
                    color: "#ffffff",
                    fontSize: "0.9rem",
                  }}
                />
              </div>

              {/* 3. Description / Search Keywords */}
              <div>
                <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 700, marginBottom: "0.35rem" }}>
                  3. 番組内容・検索キーワード（視聴者がサイト内検索で探す際の対象になります）
                </label>
                <textarea
                  rows={3}
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="出演者、企画内容、検索されたいキーワードを入力..."
                  style={{
                    width: "100%",
                    padding: "0.7rem 0.9rem",
                    border: "1px solid #323232",
                    backgroundColor: "#141414",
                    color: "#ffffff",
                    fontSize: "0.88rem",
                    resize: "vertical",
                  }}
                />
              </div>

              <button
                type="submit"
                disabled={!attachedFileName || !newTitle.trim() || isReadingMeta}
                style={{
                  padding: "0.8rem 1.2rem",
                  border: "none",
                  backgroundColor:
                    !attachedFileName || !newTitle.trim() || isReadingMeta ? "#323232" : "#feea3b",
                  color: !attachedFileName || !newTitle.trim() || isReadingMeta ? "#7c7c7c" : "#000000",
                  fontWeight: 800,
                  fontSize: "0.92rem",
                  cursor: !attachedFileName || !newTitle.trim() || isReadingMeta ? "not-allowed" : "pointer",
                }}
              >
                番組を公開する
              </button>
            </form>
          </div>

          {/* Right: Current Player's Uploaded Programs & Performance */}
          <div className="card-panel">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "baseline",
                marginBottom: "1rem",
                borderBottom: "1px solid #2e2e2e",
                paddingBottom: "0.75rem",
              }}
            >
              <div>
                <div style={{ fontSize: "0.76rem", color: "#7c7c7c" }}>アカウント</div>
                <h2 style={{ fontSize: "1.08rem", fontWeight: 800, color: "#feea3b" }}>
                  {currentPlayer.name}
                </h2>
              </div>
              <div style={{ textAlign: "right" }}>
                <div style={{ fontSize: "0.76rem", color: "#7c7c7c" }}>累計視聴時間（60%分配基準）</div>
                <div style={{ fontSize: "1.2rem", fontWeight: 900 }}>
                  {myTotalWatchMinutes.toLocaleString()} 分
                </div>
              </div>
            </div>

            <div style={{ fontSize: "0.82rem", fontWeight: 700, marginBottom: "0.65rem", color: "#bebebb" }}>
              あなたの公開番組（{myPrograms.length}件）
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
              {myPrograms.map((prog) => (
                <div
                  key={prog.id}
                  style={{
                    display: "flex",
                    gap: "0.85rem",
                    padding: "0.75rem",
                    backgroundColor: "#141414",
                    border: "1px solid #2e2e2e",
                    alignItems: "center",
                  }}
                >
                  <div
                    style={{
                      width: "110px",
                      aspectRatio: "16 / 9",
                      backgroundColor: "#000",
                      position: "relative",
                      flexShrink: 0,
                      overflow: "hidden",
                    }}
                  >
                    <img
                      src={prog.thumbnailUrl}
                      alt={prog.title}
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
                    <span
                      style={{
                        position: "absolute",
                        bottom: "4px",
                        right: "4px",
                        backgroundColor: "rgba(0,0,0,0.85)",
                        color: "#fff",
                        fontSize: "10.5px",
                        fontWeight: 700,
                        padding: "1px 5px",
                      }}
                    >
                      {prog.durationTimestamp}
                    </span>
                  </div>

                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: "0.9rem", color: "#ffffff" }}>
                      {prog.title}
                    </div>
                    <div
                      style={{
                        fontSize: "0.78rem",
                        color: "#8c8c8c",
                        marginTop: "2px",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {prog.subtitle}
                    </div>
                    <div style={{ fontSize: "0.76rem", color: "#feea3b", fontWeight: 700, marginTop: "4px" }}>
                      視聴時間: {prog.totalWatchMinutes.toLocaleString()}分
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
