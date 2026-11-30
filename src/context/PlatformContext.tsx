"use client";

import React, { createContext, useContext, useState, useMemo } from "react";
import {
  INITIAL_PROGRAMS,
  INITIAL_PLAYERS,
  INITIAL_REFERRAL_RECORDS,
  ProgramItem,
  PlayerProfile,
  ReferralRecord,
} from "@/data/platformData";

interface RegisterProgramInput {
  title: string;
  subtitle: string;
  durationMinutes: number;
  durationTimestamp: string;
  videoUrl?: string;
  thumbnailUrl?: string;
}

interface PlatformContextValue {
  programs: ProgramItem[];
  players: PlayerProfile[];
  currentPlayer: PlayerProfile;
  setCurrentPlayerId: (id: string) => void;
  referralRecords: ReferralRecord[];
  viewerWatchMap: Record<string, number>;
  addWatchMinutes: (programId: string, mins: number) => void;
  registerProgram: (prog: RegisterProgramInput) => ProgramItem;
  addReferralConversion: (programId: string, referrerType: "only_referrer" | "player_referrer") => void;
  addComment: (programId: string, text: string) => void;
}

const PlatformContext = createContext<PlatformContextValue | null>(null);

export function PlatformProvider({ children }: { children: React.ReactNode }) {
  const [programs, setPrograms] = useState<ProgramItem[]>(INITIAL_PROGRAMS);
  const [players] = useState<PlayerProfile[]>(INITIAL_PLAYERS);
  const [currentPlayerId, setCurrentPlayerId] = useState<string>(INITIAL_PLAYERS[0].id);
  const [referralRecords, setReferralRecords] = useState<ReferralRecord[]>(INITIAL_REFERRAL_RECORDS);
  const [viewerWatchMap, setViewerWatchMap] = useState<Record<string, number>>({
    "prog-01": 24,
    "prog-02": 12,
    "prog-03": 14,
    "prog-04": 10,
    "prog-05": 0,
  });

  const currentPlayer = useMemo(
    () => players.find((p) => p.id === currentPlayerId) || players[0],
    [players, currentPlayerId]
  );

  const addWatchMinutes = (programId: string, mins: number) => {
    setViewerWatchMap((prev) => ({
      ...prev,
      [programId]: (prev[programId] || 0) + mins,
    }));
    setPrograms((prev) =>
      prev.map((p) =>
        p.id === programId ? { ...p, totalWatchMinutes: p.totalWatchMinutes + mins } : p
      )
    );
  };

  // Pulls player name & ID automatically from the logged-in account, and duration from the attached video file
  const registerProgram: PlatformContextValue["registerProgram"] = (input) => {
    const newId = `prog-0${programs.length + 1}`;
    const thumb =
      input.thumbnailUrl ||
      "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=900&q=85";
    const newProg: ProgramItem = {
      id: newId,
      title: input.title,
      englishLogoTitle: input.title.slice(0, 18).toUpperCase(),
      subtitle: input.subtitle,
      playerId: currentPlayer.id,
      playerName: currentPlayer.name,
      playerRole: currentPlayer.roleTitle,
      category: "バラエティ・企画",
      durationMinutes: input.durationMinutes,
      durationTimestamp: input.durationTimestamp,
      seasonsCount: "1 season",
      previewHook: input.subtitle,
      completionRate: 95,
      totalWatchMinutes: 1,
      thumbnailUrl: thumb,
      posterUrl: thumb,
      heroBannerUrl: thumb,
      videoUrl:
        input.videoUrl ||
        "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4",
      gradientBg: "linear-gradient(135deg, #141414 0%, #262626 100%)",
      accentColor: "#feea3b",
      tags: ["New"],
      danmuSamples: ["新着待ってました！", "面白い！"],
      isNewChallenger: true,
      hasNewEpisodeBadge: true,
    };
    setPrograms((prev) => [newProg, ...prev]);
    setViewerWatchMap((prev) => ({ ...prev, [newId]: 1 }));
    return newProg;
  };

  const addReferralConversion = (programId: string, referrerType: "only_referrer" | "player_referrer") => {
    const targetProg = programs.find((p) => p.id === programId) || programs[0];
    const newRecord: ReferralRecord = {
      id: `ref-${Date.now().toString().slice(-3)}`,
      viewerName: `新規会員 #${referralRecords.length + 101}`,
      entryProgramTitle: targetProg.title,
      referrerId: referrerType === "player_referrer" ? targetProg.playerId : "intro-suzuki",
      referrerName:
        referrerType === "player_referrer"
          ? `${targetProg.playerName}（プレイヤー兼紹介）`
          : "鈴木 アオイ（紹介パートナー）",
      joinedDate: "2026-12-01",
      status: "今月新規",
      monthlyFee: 1000,
      playerPoolCut: 600,
      referrerCut: 200,
      operatorCut: 200,
      monthsActive: 1,
    };
    setReferralRecords((prev) => [newRecord, ...prev]);
  };

  const addComment = (programId: string, text: string) => {
    setPrograms((prev) =>
      prev.map((p) =>
        p.id === programId
          ? { ...p, danmuSamples: [text, ...p.danmuSamples.slice(0, 8)] }
          : p
      )
    );
  };

  const value = useMemo(
    () => ({
      programs,
      players,
      currentPlayer,
      setCurrentPlayerId,
      referralRecords,
      viewerWatchMap,
      addWatchMinutes,
      registerProgram,
      addReferralConversion,
      addComment,
    }),
    [programs, players, currentPlayer, referralRecords, viewerWatchMap]
  );

  return <PlatformContext.Provider value={value}>{children}</PlatformContext.Provider>;
}

export function usePlatform() {
  const ctx = useContext(PlatformContext);
  if (!ctx) throw new Error("usePlatform must be used within PlatformProvider");
  return ctx;
}
