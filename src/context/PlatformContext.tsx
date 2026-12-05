"use client";

import React, { createContext, useContext, useState, useMemo, useEffect, useCallback, useRef } from "react";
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
import { isUuid } from "@/lib/supabase/mappers";

const STORAGE_USER_KEY = "aiueo_tv_current_user_id";
const PENDING_REF_KEY = "aiueo_tv_pending_ref";

export interface ProgramCommentItem {
  id: string | number;
  body: string;
  created_at: string;
  authorName: string;
}

interface RegisterProgramInput {
  title: string;
  subtitle: string;
  durationMinutes: number;
  durationSeconds?: number;
  durationTimestamp: string;
  videoUrl?: string;
  thumbnailUrl?: string;
}

export interface AccountProfilePatch {
  name?: string;
  bankStatus?: "登録済" | "未登録";
  subscriptionStatus?: SubscriptionStatus;
}

interface PlatformContextValue {
  // Unified CRM & RBAC accounts
  accounts: UserAccount[];
  currentUser: UserAccount | null;
  isAuthLoading: boolean;
  isAccountsLoading: boolean;
  pendingReferralCode: string | null;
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
  updateAccountProfile: (
    userId: string,
    patch: AccountProfilePatch,
    options?: { selfService?: boolean }
  ) => Promise<UserAccount | null>;
  // Programs & players
  programs: ProgramItem[];
  players: PlayerProfile[];
  currentPlayer: PlayerProfile;
  setCurrentPlayerId: (id: string) => void;
  referralRecords: ReferralRecord[];
  viewerWatchMap: Record<string, number>;
  addWatchMinutes: (programId: string, mins: number) => void;
  registerProgram: (prog: RegisterProgramInput) => Promise<ProgramItem>;
  deleteProgram: (programId: string) => void;
  addComment: (programId: string, text: string) => Promise<ProgramCommentItem | null>;
}

const PlatformContext = createContext<PlatformContextValue | null>(null);

export function PlatformProvider({ children }: { children: React.ReactNode }) {
  const [accounts, setAccounts] = useState<UserAccount[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);
  const [isAccountsLoading, setIsAccountsLoading] = useState<boolean>(true);
  const [pendingReferralCode, setPendingReferralCode] = useState<string | null>(null);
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
  const currentUserIdRef = useRef<string | null>(currentUserId);
  useEffect(() => {
    currentUserIdRef.current = currentUserId;
  }, [currentUserId]);

  const upsertAccountInState = (account: UserAccount) => {
    setAccounts((prev) => [account, ...prev.filter((a) => a.id !== account.id)]);
  };

  const bootstrapSupabaseUser = async (
    accessToken: string,
    options?: { referralCode?: string; displayName?: string }
  ): Promise<UserAccount | null> => {
    let storedRef = "";
    try {
      storedRef = window.localStorage.getItem(PENDING_REF_KEY)?.trim() || "";
    } catch {
      storedRef = "";
    }
    const effectiveRef = options?.referralCode?.trim() || storedRef || undefined;

    try {
      const res = await fetch("/api/auth/bootstrap", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          referralCode: effectiveRef,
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
          const ownCode = data.account.referralCode?.toLowerCase();
          if (
            data.account.referredByUserId ||
            (effectiveRef && ownCode && effectiveRef.toLowerCase() === ownCode)
          ) {
            window.localStorage.removeItem(PENDING_REF_KEY);
            setPendingReferralCode(null);
          }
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

  // Restore persisted session, pending ?ref= code, Supabase auth/CRM accounts & cloud programs on mount
  useEffect(() => {
    try {
      const urlRef = new URLSearchParams(window.location.search).get("ref")?.trim();
      if (urlRef) {
        window.localStorage.setItem(PENDING_REF_KEY, urlRef);
        setPendingReferralCode(urlRef);
      } else {
        const savedRef = window.localStorage.getItem(PENDING_REF_KEY)?.trim();
        if (savedRef) {
          setPendingReferralCode(savedRef);
        }
      }
    } catch {
      // Ignore storage/query access errors
    }

    fetch("/api/crm/accounts", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { accounts?: UserAccount[]; source?: string } | null) => {
        if (data?.source === "supabase") {
          const dbAccounts = data.accounts || [];
          setAccounts((prev) => {
            const dbIds = new Set(dbAccounts.map((a) => a.id));
            return [...dbAccounts, ...prev.filter((a) => isUuid(a.id) && !dbIds.has(a.id))];
          });
        } else if (data?.source === "mock") {
          setAccounts(INITIAL_ACCOUNTS);
        }
      })
      .catch(() => {})
      .finally(() => {
        setIsAccountsLoading(false);
      });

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
    if (!supabase) {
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
      setIsAuthLoading(false);
      return;
    }

    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (data.session?.access_token) {
          await bootstrapSupabaseUser(data.session.access_token);
        }
      })
      .catch(() => {})
      .finally(() => {
        setIsAuthLoading(false);
      });

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if ((event === "SIGNED_IN" || event === "TOKEN_REFRESHED") && session?.access_token) {
        void bootstrapSupabaseUser(session.access_token);
      } else if (event === "SIGNED_OUT") {
        setCurrentUserId(null);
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
    let storedRef = "";
    try {
      storedRef = window.localStorage.getItem(PENDING_REF_KEY)?.trim() || "";
    } catch {
      storedRef = "";
    }
    const effectiveRef = referralCode?.trim() || storedRef || undefined;
    if (effectiveRef) {
      try {
        window.localStorage.setItem(PENDING_REF_KEY, effectiveRef);
        setPendingReferralCode(effectiveRef);
      } catch {
        // Ignore
      }
    }

    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo:
          typeof window !== "undefined" ? `${window.location.origin}/login` : undefined,
        data: {
          display_name: displayName.trim(),
          ...(effectiveRef ? { referred_by_code: effectiveRef } : {}),
        },
      },
    });
    if (error) {
      return { account: null, needsEmailConfirmation: false, error: error.message };
    }
    if (!data.session?.access_token) {
      return { account: null, needsEmailConfirmation: true };
    }
    const account = await bootstrapSupabaseUser(data.session.access_token, {
      referralCode: effectiveRef,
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

  const updateAccountProfile: PlatformContextValue["updateAccountProfile"] = async (
    userId,
    patch,
    options
  ) => {
    const cleanName =
      typeof patch.name === "string" ? patch.name.trim().slice(0, 60) : undefined;
    const normalizedPatch: AccountProfilePatch = {
      ...(cleanName ? { name: cleanName } : {}),
      ...(patch.bankStatus ? { bankStatus: patch.bankStatus } : {}),
      ...(patch.subscriptionStatus ? { subscriptionStatus: patch.subscriptionStatus } : {}),
    };
    if (Object.keys(normalizedPatch).length === 0) return null;

    setAccounts((prev) =>
      prev.map((acc) => (acc.id === userId ? { ...acc, ...normalizedPatch } : acc))
    );

    if (!isUuid(userId)) {
      return null;
    }

    try {
      if (options?.selfService) {
        const supabase = getSupabaseBrowserClient();
        const { data: sessionData } = supabase
          ? await supabase.auth.getSession()
          : { data: { session: null } };
        const token = sessionData.session?.access_token;
        if (token) {
          const res = await fetch("/api/account", {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify(normalizedPatch),
          });
          if (res.ok) {
            const data = (await res.json()) as { account?: UserAccount };
            if (data.account) {
              upsertAccountInState(data.account);
              return data.account;
            }
          }
          return null;
        }
      }

      const res = await fetch("/api/crm/accounts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, ...normalizedPatch }),
      });
      if (res.ok) {
        const data = (await res.json()) as { account?: UserAccount };
        if (data.account) {
          upsertAccountInState(data.account);
          return data.account;
        }
      }
    } catch {
      // Keep optimistic state if offline
    }
    return null;
  };

  const addWatchMinutes = useCallback((programId: string, mins: number) => {
    const activeUserId = currentUserIdRef.current;
    setViewerWatchMap((prev) => ({
      ...prev,
      [programId]: (prev[programId] || 0) + mins,
    }));
    setPrograms((prev) =>
      prev.map((p) =>
        p.id === programId ? { ...p, totalWatchMinutes: p.totalWatchMinutes + mins } : p
      )
    );
    if (activeUserId) {
      setAccounts((prev) =>
        prev.map((acc) =>
          acc.id === activeUserId
            ? { ...acc, monthlyWatchMinutes: acc.monthlyWatchMinutes + mins }
            : acc
        )
      );
    }
    fetch("/api/watch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        programId,
        viewerId: activeUserId,
        watchedSeconds: Math.max(1, Math.round(mins * 60)),
      }),
    }).catch(() => {});
  }, []);

  const registerProgram: PlatformContextValue["registerProgram"] = async (input) => {
    const newId = `prog-${Date.now()}`;
    const thumb =
      input.thumbnailUrl ||
      "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=900&q=85";
    const isRealUser = Boolean(currentUser && isUuid(currentUser.id));
    const ownerName = isRealUser
      ? currentUser!.name
      : currentUser?.isPlayer
        ? currentUser.name
        : currentPlayer.name;
    const ownerId = isRealUser
      ? currentUser!.id
      : currentUser?.playerProfileId || currentPlayer.id;

    const fallbackProg: ProgramItem = {
      id: newId,
      title: input.title,
      englishLogoTitle: input.title.slice(0, 18).toUpperCase(),
      subtitle: input.subtitle || ownerName,
      playerId: ownerId,
      playerName: ownerName,
      playerRole: isRealUser ? "プレイヤー" : currentPlayer.roleTitle,
      category: "バラエティ・企画",
      durationMinutes: input.durationMinutes,
      durationTimestamp: input.durationTimestamp,
      seasonsCount: "1 season",
      previewHook: input.subtitle || ownerName,
      completionRate: 95,
      totalWatchMinutes: 0,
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
      isNewRelease: true,
      hasNewEpisodeBadge: true,
    };

    try {
      const res = await fetch("/api/programs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...fallbackProg,
          durationSeconds:
            input.durationSeconds || Math.max(1, Math.round((input.durationMinutes || 1) * 60)),
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { program?: ProgramItem };
        if (data.program) {
          setPrograms((prev) => [data.program!, ...prev.filter((p) => p.id !== data.program!.id)]);
          setViewerWatchMap((prev) => ({ ...prev, [data.program!.id]: 0 }));
          return data.program;
        }
      }
    } catch {
      // Fallback to local state if network fails
    }

    setPrograms((prev) => [fallbackProg, ...prev]);
    setViewerWatchMap((prev) => ({ ...prev, [newId]: 0 }));
    return fallbackProg;
  };

  const deleteProgram = (programId: string) => {
    setPrograms((prev) => prev.filter((p) => p.id !== programId));
    fetch(`/api/programs?id=${encodeURIComponent(programId)}`, {
      method: "DELETE",
    }).catch(() => {});
  };

  const addComment: PlatformContextValue["addComment"] = async (programId, text) => {
    setPrograms((prev) =>
      prev.map((p) =>
        p.id === programId
          ? { ...p, danmuSamples: [text, ...p.danmuSamples.slice(0, 8)] }
          : p
      )
    );
    const optimistic: ProgramCommentItem = {
      id: `local-${Date.now()}`,
      body: text,
      created_at: new Date().toISOString(),
      authorName: currentUser?.name || "ゲスト",
    };
    try {
      const res = await fetch("/api/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          programId,
          userId: currentUserIdRef.current,
          body: text,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          persisted?: boolean;
          comment?: ProgramCommentItem;
        };
        if (data.persisted && data.comment) {
          return data.comment;
        }
      }
    } catch {
      // Ignore network failure and keep optimistic item
    }
    return optimistic;
  };

  const value = useMemo(
    () => ({
      accounts,
      currentUser,
      isAuthLoading,
      isAccountsLoading,
      pendingReferralCode,
      loginAs,
      loginByEmail,
      signUpWithEmail,
      signInWithPassword,
      logout,
      toggleUserRole,
      setSubscriptionStatus,
      updateAccountProfile,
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
    [accounts, currentUser, isAuthLoading, isAccountsLoading, pendingReferralCode, programs, players, currentPlayer, referralRecords, viewerWatchMap]
  );

  return <PlatformContext.Provider value={value}>{children}</PlatformContext.Provider>;
}

export function usePlatform() {
  const ctx = useContext(PlatformContext);
  if (!ctx) throw new Error("usePlatform must be used within PlatformProvider");
  return ctx;
}
