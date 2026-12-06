"use client";

import React, { useState, useRef } from "react";
import Link from "next/link";
import * as tus from "tus-js-client";
import { Upload, CheckCircle2, ArrowLeft, Film, Trash2 } from "lucide-react";
import { usePlatform } from "@/context/PlatformContext";
import { RoleGuard } from "@/components/RoleGuard";
import { INITIAL_PROGRAMS } from "@/data/platformData";
import { isUuid } from "@/lib/supabase/mappers";

const INITIAL_PROGRAM_IDS = new Set(INITIAL_PROGRAMS.map((p) => p.id));

function formatSecondsToTimestamp(totalSec: number): { timestamp: string; minutes: number; seconds: number } {
  const sec = Math.max(1, Math.round(totalSec));
  const mins = Math.floor(sec / 60);
  const remSec = sec % 60;
  return {
    timestamp: `${String(mins).padStart(2, "0")}:${String(remSec).padStart(2, "0")}`,
    minutes: Math.max(1, Math.round(sec / 60)),
    seconds: sec,
  };
}

function PlayerStudioContent() {
  const {
    programs,
    players,
    currentPlayer,
    currentUser,
    setCurrentPlayerId,
    fetchWithAuth,
    registerProgram,
    deleteProgram,
  } = usePlatform();

  const [newTitle, setNewTitle] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [attachedFileName, setAttachedFileName] = useState<string | null>(null);
  const [thumbnailBlob, setThumbnailBlob] = useState<Blob | null>(null);
  const [autoDurationTimestamp, setAutoDurationTimestamp] = useState<string | null>(null);
  const [autoDurationMinutes, setAutoDurationMinutes] = useState<number>(0);
  const [autoDurationSeconds, setAutoDurationSeconds] = useState<number>(0);
  const [isReadingMeta, setIsReadingMeta] = useState<boolean>(false);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [uploadPercent, setUploadPercent] = useState<number>(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isRealUser = Boolean(currentUser && isUuid(currentUser.id));
  const activePlayerName = isRealUser ? currentUser!.name : currentPlayer.name;
  const myPrograms = isRealUser
    ? programs.filter(
        (p) =>
          p.playerId === currentUser!.id ||
          (currentUser!.isAdmin && !p.isDemo && !INITIAL_PROGRAM_IDS.has(p.id))
      )
    : programs.filter((p) => p.playerId === currentPlayer.id);
  const myValidWatchMinutes = myPrograms.reduce((acc, p) => acc + p.totalWatchMinutes, 0);
  const myFreeWatchMinutes = myPrograms.reduce((acc, p) => acc + (p.freeWatchMinutes || 0), 0);

  const handleVideoFileChange = (file: File | undefined) => {
    if (!file) return;
    setUploadError(null);
    setIsReadingMeta(true);
    setSelectedFile(file);
    setAttachedFileName(file.name);
    const objectUrl = URL.createObjectURL(file);

    const tempVideo = document.createElement("video");
    tempVideo.preload = "metadata";
    tempVideo.src = objectUrl;
    tempVideo.muted = true;
    tempVideo.playsInline = true;

    tempVideo.onloadedmetadata = () => {
      const dur = Number.isFinite(tempVideo.duration) && tempVideo.duration > 0 ? tempVideo.duration : 120;
      const { timestamp, minutes, seconds } = formatSecondsToTimestamp(dur);
      setAutoDurationTimestamp(timestamp);
      setAutoDurationMinutes(minutes);
      setAutoDurationSeconds(seconds);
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
          canvas.toBlob(
            (blob) => {
              if (blob) setThumbnailBlob(blob);
              setIsReadingMeta(false);
              URL.revokeObjectURL(objectUrl);
            },
            "image/jpeg",
            0.82
          );
          return;
        }
      } catch {
        // Fallback if canvas capture fails
      }
      setIsReadingMeta(false);
      URL.revokeObjectURL(objectUrl);
    };

    tempVideo.onerror = () => {
      setAutoDurationTimestamp("01:00");
      setAutoDurationMinutes(1);
      setAutoDurationSeconds(60);
      setIsReadingMeta(false);
      URL.revokeObjectURL(objectUrl);
    };
  };

  const handleClearAttachment = () => {
    setSelectedFile(null);
    setAttachedFileName(null);
    setThumbnailBlob(null);
    setAutoDurationTimestamp(null);
    setAutoDurationMinutes(0);
    setAutoDurationSeconds(0);
    setUploadPercent(0);
    setUploadError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !selectedFile || isUploading) return;

    setIsUploading(true);
    setUploadPercent(0);
    setUploadError(null);

    try {
      // 1. Create video in Bunny Stream and receive signed TUS upload credentials
      const initRes = await fetchWithAuth("/api/bunny/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: newTitle.trim() }),
      });

      const initData = (await initRes.json().catch(() => ({}))) as {
        libraryId?: string;
        videoId?: string;
        expirationTime?: number;
        signature?: string;
        embedUrl?: string;
        thumbnailUrl?: string;
        error?: string;
      };

      if (!initRes.ok || !initData.videoId || !initData.signature || !initData.libraryId || !initData.embedUrl) {
        throw new Error(initData.error || "Bunny Stream の初期化に失敗しました");
      }

      // 2. Direct browser-to-Bunny TUS upload (supports large files + auto HLS transcoding)
      await new Promise<void>((resolve, reject) => {
        const upload = new tus.Upload(selectedFile, {
          endpoint: "https://video.bunnycdn.com/tusupload",
          chunkSize: 5 * 1024 * 1024,
          removeFingerprintOnSuccess: true,
          retryDelays: [0, 3000, 5000, 10000],
          headers: {
            AuthorizationSignature: initData.signature!,
            AuthorizationExpire: String(initData.expirationTime!),
            VideoId: initData.videoId!,
            LibraryId: initData.libraryId!,
          },
          metadata: {
            filetype: selectedFile.type || "video/mp4",
            title: newTitle.trim(),
          },
          onError: (error) => reject(error),
          onProgress: (bytesUploaded, bytesTotal) => {
            if (bytesTotal > 0) {
              setUploadPercent(Math.round((bytesUploaded / bytesTotal) * 100));
            }
          },
          onSuccess: () => resolve(),
        });
        upload.start();
      });

      // 3. Upload instant thumbnail frame to Blob via authenticated FormData POST (prevents blank thumb during initial 10s HLS encode)
      let finalThumbUrl: string | undefined = initData.thumbnailUrl;
      if (thumbnailBlob) {
        try {
          const formData = new FormData();
          formData.append("file", thumbnailBlob, "thumbnail.jpg");
          const thumbRes = await fetchWithAuth("/api/blob/upload", {
            method: "POST",
            body: formData,
          });
          if (thumbRes.ok) {
            const thumbResult = (await thumbRes.json()) as { url?: string };
            if (thumbResult.url) {
              finalThumbUrl = thumbResult.url;
            }
          }
        } catch {
          // Fallback to Bunny Stream auto-generated thumbnail
        }
      }

      const created = await registerProgram({
        title: newTitle.trim(),
        subtitle: activePlayerName,
        durationMinutes: autoDurationMinutes || 1,
        durationSeconds: autoDurationSeconds || 60,
        durationTimestamp: autoDurationTimestamp || "01:00",
        videoUrl: initData.embedUrl,
        thumbnailUrl: finalThumbUrl,
      });

      setNewTitle("");
      handleClearAttachment();
      setToast(`公開しました（HLS変換中・数十秒で爆速再生可）: ${created.title}`);
      setTimeout(() => setToast(null), 5000);
    } catch (err) {
      setUploadError(
        err instanceof Error ? `アップロード失敗: ${err.message}` : "アップロードに失敗しました"
      );
    } finally {
      setIsUploading(false);
    }
  };

  const isSubmitDisabled = !selectedFile || !newTitle.trim() || isReadingMeta || isUploading;

  return (
    <div className="app-shell">
      {toast && (
        <div
          style={{
            position: "fixed",
            bottom: "1.25rem",
            right: "1.25rem",
            left: "1.25rem",
            maxWidth: "360px",
            marginLeft: "auto",
            zIndex: 100,
            background: "#feea3b",
            color: "#000000",
            padding: "0.75rem 1rem",
            borderRadius: "4px",
            fontWeight: 800,
            fontSize: "0.85rem",
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
          }}
        >
          <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{toast}</span>
        </div>
      )}

      {/* Compact Responsive Header */}
      <header
        className="dropout-header"
        style={{ height: "auto", minHeight: "56px", padding: "10px 0" }}
      >
        <div
          className="dropout-header-inner"
          style={{ gap: "10px", flexWrap: "wrap", minWidth: 0 }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
            <Link
              href="/"
              className="dropout-logo"
              style={{ marginRight: 0, fontSize: "20px" }}
            >
              AIueo TV
            </Link>
            <span
              style={{
                fontSize: "12px",
                fontWeight: 700,
                color: "#bebebb",
                borderLeft: "1px solid #2e2e2e",
                paddingLeft: "10px",
                whiteSpace: "nowrap",
              }}
            >
              STUDIO
            </span>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              flexWrap: "wrap",
              maxWidth: "100%",
              minWidth: 0,
            }}
          >
            {!isRealUser && (
              <select
                value={currentPlayer.id}
                onChange={(e) => setCurrentPlayerId(e.target.value)}
                aria-label="アカウント"
                style={{
                  backgroundColor: "#1c1c1c",
                  color: "#feea3b",
                  border: "1px solid #323232",
                  padding: "5px 8px",
                  fontSize: "12.5px",
                  fontWeight: 700,
                  maxWidth: "180px",
                  minWidth: 0,
                }}
              >
                {players.map((pl) => (
                  <option key={pl.id} value={pl.id}>
                    {pl.name}
                  </option>
                ))}
              </select>
            )}

            <Link
              href="/account"
              style={{
                padding: "5px 10px",
                border: "1px solid #323232",
                backgroundColor: "#1c1c1c",
                color: "#ffffff",
                fontSize: "12.5px",
                fontWeight: 700,
                whiteSpace: "nowrap",
                flexShrink: 0,
              }}
            >
              マイページ
            </Link>

            <Link
              href="/"
              style={{
                padding: "5px 10px",
                border: "1px solid #323232",
                backgroundColor: "#1c1c1c",
                fontSize: "12.5px",
                fontWeight: 700,
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                whiteSpace: "nowrap",
                flexShrink: 0,
              }}
            >
              <ArrowLeft size={13} />
              <span>トップ</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="main-container" style={{ maxWidth: "1120px", padding: "1.25rem 1rem 3rem" }}>
        <div className="two-col-grid">
          {/* Left: Minimal Upload Form (Video + Title only) */}
          <div className="card-panel" style={{ minWidth: 0 }}>
            <h1 style={{ fontSize: "1.1rem", fontWeight: 800, marginBottom: "1rem" }}>
              番組アップロード
            </h1>

            <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
              <div>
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
                      padding: "2rem 1rem",
                      textAlign: "center",
                      cursor: "pointer",
                    }}
                  >
                    <Upload size={24} color="#feea3b" style={{ margin: "0 auto 0.5rem" }} />
                    <div style={{ fontSize: "0.9rem", fontWeight: 700 }}>動画を選択</div>
                  </div>
                ) : (
                  <div
                    style={{
                      border: "1px solid #323232",
                      backgroundColor: "#141414",
                      padding: "0.85rem",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "0.75rem",
                      minWidth: 0,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "0.65rem", minWidth: 0 }}>
                      <Film size={18} color="#feea3b" style={{ flexShrink: 0 }} />
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: "0.84rem",
                            fontWeight: 700,
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {attachedFileName}
                        </div>
                        <div style={{ fontSize: "0.76rem", color: "#feea3b", fontWeight: 700, marginTop: "2px" }}>
                          {isReadingMeta ? "読込中..." : autoDurationTimestamp}
                        </div>
                      </div>
                    </div>

                    {!isUploading && (
                      <button
                        type="button"
                        onClick={handleClearAttachment}
                        style={{
                          background: "transparent",
                          border: "1px solid #323232",
                          color: "#bebebb",
                          padding: "0.3rem 0.6rem",
                          fontSize: "0.75rem",
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                          flexShrink: 0,
                          whiteSpace: "nowrap",
                        }}
                      >
                        <Trash2 size={13} />
                        <span>変更</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 700, marginBottom: "0.35rem" }}>
                  タイトル
                </label>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="タイトル"
                  required
                  disabled={isUploading}
                  style={{
                    width: "100%",
                    padding: "0.7rem 0.85rem",
                    border: "1px solid #323232",
                    backgroundColor: "#141414",
                    color: "#ffffff",
                    fontSize: "0.9rem",
                  }}
                />
              </div>

              {uploadError && (
                <div style={{ fontSize: "0.8rem", color: "#f87171", fontWeight: 700 }}>
                  {uploadError}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitDisabled}
                style={{
                  padding: "0.78rem 1rem",
                  border: "none",
                  backgroundColor: isSubmitDisabled ? "#323232" : "#feea3b",
                  color: isSubmitDisabled ? "#7c7c7c" : "#000000",
                  fontWeight: 800,
                  fontSize: "0.9rem",
                  cursor: isSubmitDisabled ? "not-allowed" : "pointer",
                }}
              >
                {isUploading ? `アップロード中... ${uploadPercent}%` : "公開"}
              </button>
            </form>
          </div>

          {/* Right: Current Player's Uploaded Programs */}
          <div className="card-panel" style={{ minWidth: 0 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "baseline",
                gap: "12px",
                flexWrap: "wrap",
                marginBottom: "0.85rem",
              }}
            >
              <h2 style={{ fontSize: "1rem", fontWeight: 800, color: "#feea3b", margin: 0 }}>
                {activePlayerName}
              </h2>
              <div style={{ fontSize: "0.78rem", color: "#9ca3af", fontWeight: 700 }}>
                合計 {(myValidWatchMinutes + myFreeWatchMinutes).toLocaleString()} 分
              </div>
            </div>

            {/* 有効視聴時間 vs 無料視聴時間 サマリー */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                gap: "8px",
                marginBottom: "1rem",
                paddingBottom: "0.9rem",
                borderBottom: "1px solid #2e2e2e",
              }}
            >
              <div
                style={{
                  backgroundColor: "#141414",
                  border: "1px solid rgba(254, 234, 59, 0.35)",
                  borderRadius: "8px",
                  padding: "10px 12px",
                }}
              >
                <div style={{ fontSize: "11px", color: "#fde68a", fontWeight: 700 }}>
                  有効視聴時間（報酬対象）
                </div>
                <div style={{ fontSize: "1.2rem", fontWeight: 900, color: "#feea3b", marginTop: "3px" }}>
                  {myValidWatchMinutes.toLocaleString()} 分
                </div>
              </div>
              <div
                style={{
                  backgroundColor: "#141414",
                  border: "1px solid #2e2e2e",
                  borderRadius: "8px",
                  padding: "10px 12px",
                }}
              >
                <div style={{ fontSize: "11px", color: "#9ca3af", fontWeight: 700 }}>
                  無料視聴時間（非カウント）
                </div>
                <div style={{ fontSize: "1.2rem", fontWeight: 900, color: "#d4d4d4", marginTop: "3px" }}>
                  {myFreeWatchMinutes.toLocaleString()} 分
                </div>
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "0.7rem" }}>
              {myPrograms.map((prog) => (
                <div
                  key={prog.id}
                  style={{
                    display: "flex",
                    gap: "0.75rem",
                    padding: "0.65rem",
                    backgroundColor: "#141414",
                    border: "1px solid #2e2e2e",
                    alignItems: "center",
                    minWidth: 0,
                  }}
                >
                  <div
                    style={{
                      width: "96px",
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
                      style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                    />
                    <span
                      style={{
                        position: "absolute",
                        bottom: "3px",
                        right: "3px",
                        backgroundColor: "rgba(0,0,0,0.85)",
                        color: "#fff",
                        fontSize: "10px",
                        fontWeight: 700,
                        padding: "1px 4px",
                      }}
                    >
                      {prog.durationTimestamp}
                    </span>
                  </div>

                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: "0.86rem",
                        color: "#ffffff",
                        lineHeight: 1.35,
                        wordBreak: "break-word",
                      }}
                    >
                      {prog.title}
                    </div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                        flexWrap: "wrap",
                        marginTop: "5px",
                      }}
                    >
                      <span style={{ fontSize: "0.76rem", color: "#feea3b", fontWeight: 800 }}>
                        有効 {prog.totalWatchMinutes.toLocaleString()}分
                      </span>
                      <span
                        style={{
                          fontSize: "0.72rem",
                          color: "#9ca3af",
                          fontWeight: 700,
                          padding: "1px 6px",
                          borderRadius: "4px",
                          backgroundColor: "#222222",
                        }}
                      >
                        無料 {(prog.freeWatchMinutes || 0).toLocaleString()}分
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    aria-label={`${prog.title}を削除`}
                    onClick={async () => {
                      if (window.confirm(`「${prog.title}」を削除しますか？`)) {
                        const ok = await deleteProgram(prog.id);
                        setToast(ok ? "削除しました" : "削除に失敗しました");
                        setTimeout(() => setToast(null), 3000);
                      }
                    }}
                    style={{
                      background: "transparent",
                      border: "1px solid #323232",
                      color: "#9ca3af",
                      padding: "6px",
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

export default function PlayerStudioPage() {
  return (
    <RoleGuard requiredRole="player" theme="dark" nextPath="/studio">
      <PlayerStudioContent />
    </RoleGuard>
  );
}
