"use client";

import React, { createContext, useContext, useState, useMemo, useEffect } from "react";
import {
  INITIAL_PROGRAMS,
  INITIAL_PLAYERS,
  INITIAL_REFERRAL_RECORDS,
  ProgramItem,
  PlayerProfile,
  ReferralRecord,
} from "@/data/platformData";
import {
  INITIAL_ACCOUNTS,
  UserAccount,
  SubscriptionStatus,
} from "@/lib/rbac";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const STORAGE_USER_KEY = "aiueo_tv_current_user_id";

interface RegisterProgramInput {
  title: string;
  subtitle: string;
  durationMinutes: number;
  durationTimestamp: string;
  videoUrl?: string;
  thumbnailUrl?: string;
}

interface PlatformContextValue {
  // Unified CRM & RBAC accounts
  accounts: UserAccount[];
  currentUser: UserAccount | null;
  loginAs: (userId: string) => void;
  loginByEmail: (email: string) => UserAccount | null;
  signUpWithEmail: (
    email: string,
    password: string,
    displayName: string,
    referralCode?: string
  ) => Promise<{
    account: UserAccount | null;
    needsEmailConfirmation: boolean;
    error?: string;
  }>;
  signInWithPassword: (
    email: string,
    password: string
  ) => Promise<{
    account: UserAccount | null;
    error?: string;
  }>;
  logout: () => void;
  toggleUserRole: (userId: string, role: "isPlayer" | "isReferrer" | "isAdmin") => void;
  setSubscriptionStatus: (userId: string, status: SubscriptionStatus) => void;
  // Programs & players
  programs: ProgramItem[];
  players: PlayerProfile[];
  currentPlayer: PlayerProfile;
  setCurrentPlayerId: (id: string) => void;
  referralRecords: ReferralRecord[];
  viewerWatchMap: Record<string, number>;
  addWatchMinutes: (programId: string, mins: number) => void;
  registerProgram: (prog: RegisterProgramInput) => ProgramItem;
  deleteProgram: (programId: string) => void;
  addComment: (programId: string, text: string) => void;
}

const PlatformContext = createContext<PlatformContextValue | null>(null);

export function PlatformProvider({ children }: { children: React.ReactNode }) {
  const [accounts, setAccounts] = useState<UserAccount[]>(INITIAL_ACCOUNTS);
  const [currentUserId, setCurrentUserId] = useState<string | null>("usr-admin-01");
  const [programs, setPrograms] = useState<ProgramItem[]>(INITIAL_PROGRAMS);
  const [players] = useState<PlayerProfile[]>(INITIAL_PLAYERS);
  const [currentPlayerId, setCurrentPlayerId] = useState<string>(INITIAL_PLAYERS[0].id);
  const [referralRecords] = useState<ReferralRecord[]>(INITIAL_REFERRAL_RECORDS);
  const [viewerWatchMap, setViewerWatchMap] = useState<Record<string, number>>({
    "prog-01": 24,
    "prog-02": 12,
    "prog-03": 14,
    "prog-04": 10,
    "prog-05": 0,
  });

  const upsertAccountInState = (account: UserAccount) => {
    setAccounts((prev) => [account, ...prev.filter((a) => a.id !== account.id)]);
  };

  const bootstrapSupabaseUser = async (
    accessToken: string,
    options?: { referralCode?: string; displayName?: string }
  ): Promise<UserAccount | null> => {
    try {
      const res = await fetch("/api/auth/bootstrap", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          referralCode: options?.referralCode,
          displayName: options?.displayName,
        }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { account?: UserAccount };
      if (data.account) {
        upsertAccountInState(data.account);
        setCurrentUserId(data.account.id);
        try {
          window.localStorage.setItem(STORAGE_USER_KEY, data.account.id);
        } catch {
          // Ignore
        }
        return data.account;
      }
      return null;
    } catch {
      return null;
    }
  };

  // Restore persisted session, Supabase auth/CRM accounts & cloud programs on mount
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_USER_KEY);
      if (saved === "__LOGGED_OUT__") {
        setCurrentUserId(null);
      } else if (saved) {
        setCurrentUserId(saved);
      }
    } catch {
      // Ignore storage access errors
    }

    fetch("/api/crm/accounts", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { accounts?: UserAccount[] } | null) => {
        if (data?.accounts && data.accounts.length > 0) {
          setAccounts((prev) => {
            const dbIds = new Set(data.accounts!.map((a) => a.id));
            return [...data.accounts!, ...prev.filter((a) => !dbIds.has(a.id))];
          });
        }
      })
      .catch(() => {});

    fetch("/api/programs", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { programs?: ProgramItem[] } | null) => {
        if (data?.programs && data.programs.length > 0) {
          setPrograms((prev) => {
            const uploadedIds = new Set(data.programs!.map((p) => p.id));
            return [...data.programs!, ...prev.filter((p) => !uploadedIds.has(p.id))];
          });
        }
      })
      .catch(() => {
        // Fallback to initial programs if offline
      });

    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    supabase.auth.getSession().then(({ data }) => {
      if (data.session?.access_token) {
        void bootstrapSupabaseUser(data.session.access_token);
      }
    });

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if ((event === "SIGNED_IN" || event === "TOKEN_REFRESHED") && session?.access_token) {
        void bootstrapSupabaseUser(session.access_token);
      }
    });

    return () => {
      authListener.subscription.unsubscribe();
    };
  }, []);

  const currentUser = useMemo(
    () => (currentUserId ? accounts.find((a) => a.id === currentUserId) || null : null),
    [accounts, currentUserId]
  );

  // Sync active player profile with logged-in player account when applicable
  const currentPlayer = useMemo(() => {
    if (currentUser?.playerProfileId) {
      const linked = players.find((p) => p.id === currentUser.playerProfileId);
      if (linked) return linked;
    }
    return players.find((p) => p.id === currentPlayerId) || players[0];
  }, [currentUser, players, currentPlayerId]);

  const loginAs = (userId: string) => {
    setCurrentUserId(userId);
    try {
      window.localStorage.setItem(STORAGE_USER_KEY, userId);
    } catch {
      // Ignore
    }
  };

  const loginByEmail = (email: string): UserAccount | null => {
    const normalized = email.trim().toLowerCase();
    const found = accounts.find((a) => a.email.toLowerCase() === normalized) || null;
    if (found) {
      loginAs(found.id);
    }
    return found;
  };

  const signUpWithEmail: PlatformContextValue["signUpWithEmail"] = async (
    email,
    password,
    displayName,
    referralCode
  ) => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      return { account: null, needsEmailConfirmation: false, error: "Supabase が未設定です" };
    }
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo:
          typeof window !== "undefined" ? `${window.location.origin}/login` : undefined,
        data: { display_name: displayName.trim() },
      },
    });
    if (error) {
      return { account: null, needsEmailConfirmation: false, error: error.message };
    }
    if (!data.session?.access_token) {
      return { account: null, needsEmailConfirmation: true };
    }
    const account = await bootstrapSupabaseUser(data.session.access_token, {
      referralCode,
      displayName,
    });
    return { account, needsEmailConfirmation: false };
  };

  const signInWithPassword: PlatformContextValue["signInWithPassword"] = async (
    email,
    password
  ) => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      return { account: null, error: "Supabase が未設定です" };
    }
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) {
      return { account: null, error: error.message };
    }
    if (!data.session?.access_token) {
      return { account: null, error: "ログインに失敗しました" };
    }
    const account = await bootstrapSupabaseUser(data.session.access_token);
    return { account };
  };

  const logout = () => {
    setCurrentUserId(null);
    const supabase = getSupabaseBrowserClient();
    if (supabase) {
      void supabase.auth.signOut().catch(() => {});
    }
    try {
      window.localStorage.setItem(STORAGE_USER_KEY, "__LOGGED_OUT__");
    } catch {
      // Ignore
    }
  };

  const toggleUserRole = (userId: string, role: "isPlayer" | "isReferrer" | "isAdmin") => {
    let nextRoleVal: boolean | null = null;
    setAccounts((prev) =>
      prev.map((acc) => {
        if (acc.id !== userId) return acc;
        const nextVal = !acc[role];
        nextRoleVal = nextVal;
        const nextReferralCode =
          role === "isReferrer" && nextVal && !acc.referralCode
            ? `ref-${acc.crmCode.toLowerCase()}`
            : acc.referralCode;
        return {
          ...acc,
          [role]: nextVal,
          referralCode: nextReferralCode,
        };
      })
    );
    if (nextRoleVal !== null) {
      fetch("/api/crm/accounts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, [role]: nextRoleVal }),
      }).catch(() => {});
    }
  };

  const setSubscriptionStatus = (userId: string, status: SubscriptionStatus) => {
    setAccounts((prev) =>
      prev.map((acc) => (acc.id === userId ? { ...acc, subscriptionStatus: status } : acc))
    );
    fetch("/api/crm/accounts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, subscriptionStatus: status }),
    }).catch(() => {});
  };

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
    if (currentUserId) {
      setAccounts((prev) =>
        prev.map((acc) =>
          acc.id === currentUserId
            ? { ...acc, monthlyWatchMinutes: acc.monthlyWatchMinutes + mins }
            : acc
        )
      );
    }
  };

  const registerProgram: PlatformContextValue["registerProgram"] = (input) => {
    const newId = `prog-${Date.now()}`;
    const thumb =
      input.thumbnailUrl ||
      "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=900&q=85";
    const ownerName = currentUser?.isPlayer ? currentUser.name : currentPlayer.name;
    const ownerId = currentUser?.playerProfileId || currentPlayer.id;

    const newProg: ProgramItem = {
      id: newId,
      title: input.title,
      englishLogoTitle: input.title.slice(0, 18).toUpperCase(),
      subtitle: input.subtitle,
      playerId: ownerId,
      playerName: ownerName,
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
      danmuSamples: [],
      isNewChallenger: true,
      hasNewEpisodeBadge: true,
    };
    setPrograms((prev) => [newProg, ...prev]);
    setViewerWatchMap((prev) => ({ ...prev, [newId]: 1 }));

    // Persist to Vercel Blob catalog so all devices see the uploaded program
    fetch("/api/programs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newProg),
    }).catch(() => {});

    return newProg;
  };

  const deleteProgram = (programId: string) => {
    setPrograms((prev) => prev.filter((p) => p.id !== programId));
    fetch(`/api/programs?id=${encodeURIComponent(programId)}`, {
      method: "DELETE",
    }).catch(() => {});
  };

  const addComment = (programId: string, text: string) => {
    setPrograms((prev) =>
      prev.map((p) =>
        p.id === programId
          ? { ...p, danmuSamples: [text, ...p.danmuSamples.slice(0, 8)] }
          : p
      )
    );
    fetch("/api/comments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        programId,
        userId: currentUserId,
        body: text,
      }),
    }).catch(() => {});
  };

  const value = useMemo(
    () => ({
      accounts,
      currentUser,
      loginAs,
      loginByEmail,
      signUpWithEmail,
      signInWithPassword,
      logout,
      toggleUserRole,
      setSubscriptionStatus,
      programs,
      players,
      currentPlayer,
      setCurrentPlayerId,
      referralRecords,
      viewerWatchMap,
      addWatchMinutes,
      registerProgram,
      deleteProgram,
      addComment,
    }),
    [accounts, currentUser, programs, players, currentPlayer, referralRecords, viewerWatchMap]
  );

  return <PlatformContext.Provider value={value}>{children}</PlatformContext.Provider>;
}

export function usePlatform() {
  const ctx = useContext(PlatformContext);
  if (!ctx) throw new Error("usePlatform must be used within PlatformProvider");
  return ctx;
}
