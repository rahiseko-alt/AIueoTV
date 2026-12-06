"use client";

import React, {
  createContext,
  useContext,
  useState,
  useMemo,
  useEffect,
  useCallback,
  useRef,
} from "react";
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
  FreeAccessType,
  UserDeviceRecord,
  UserSessionSummary,
  MAX_DEVICES_PER_ACCOUNT,
  computeTwoWeekExpiryIso,
  hasWatchAccess,
  isWatchCountedForPayout,
} from "@/lib/rbac";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { isUuid } from "@/lib/supabase/mappers";

const STORAGE_USER_KEY = "aiueo_tv_current_user_id";
const PENDING_REF_KEY = "aiueo_tv_pending_ref";
const PENDING_INVITE_MODE_KEY = "aiueo_tv_pending_invite_mode";
const DEVICE_ID_KEY = "aiueo_tv_device_id";
const SESSION_ID_KEY = "aiueo_tv_tab_session_id";
const LOCAL_ACTIVE_SESSION_KEY = "aiueo_tv_active_session_lock";
const SESSION_CHANNEL_NAME = "aiueo_tv_session_channel";

function detectDeviceLabel(): string {
  if (typeof navigator === "undefined") return "ブラウザ";
  const ua = navigator.userAgent || "";
  let os = "PC";
  if (/iPhone/i.test(ua)) os = "iPhone";
  else if (/iPad/i.test(ua)) os = "iPad";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/Mac OS X|Macintosh/i.test(ua)) os = "macOS";
  else if (/Windows/i.test(ua)) os = "Windows";
  else if (/Linux/i.test(ua)) os = "Linux";

  let browser = "Browser";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = "Chrome";
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = "Safari";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";

  return `${os} / ${browser}`;
}

function getOrCreateClientDeviceId(): string {
  if (typeof window === "undefined") return "ssr-device";
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_KEY);
    if (existing) return existing;
    const created = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(DEVICE_ID_KEY, created);
    return created;
  } catch {
    return `dev-ephemeral-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function getOrCreateTabSessionId(): string {
  if (typeof window === "undefined") return "ssr-session";
  try {
    const existing = window.sessionStorage.getItem(SESSION_ID_KEY);
    if (existing) return existing;
    const created = `sess-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(SESSION_ID_KEY, created);
    return created;
  } catch {
    return `sess-ephemeral-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export interface ProgramCommentItem {
  id: string | number;
  body: string;
  created_at: string;
  authorName: string;
}

export interface SessionConflictInfo {
  activeDeviceLabel: string;
  detectedAt: string;
}

export interface DeviceLimitErrorInfo {
  maxDevices: number;
  devices: UserDeviceRecord[];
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
  freeAccessType?: FreeAccessType;
  countFreeWatchForPayout?: boolean;
}

interface PlatformContextValue {
  // Unified CRM & RBAC accounts
  accounts: UserAccount[];
  currentUser: UserAccount | null;
  isAuthLoading: boolean;
  isAccountsLoading: boolean;
  pendingReferralCode: string | null;
  pendingInviteMode: "standard" | "free";
  isValidAdminFreeInvite: boolean;
  // Single-session & device cap
  currentDeviceId: string;
  currentDeviceLabel: string;
  sessionConflict: SessionConflictInfo | null;
  deviceLimitError: DeviceLimitErrorInfo | null;
  claimCurrentSession: () => Promise<boolean>;
  // Auth
  loginAs: (userId: string) => void;
  loginByEmail: (email: string) => UserAccount | null;
  signUpWithEmail: (
    email: string,
    password: string,
    displayName: string,
    referralCode?: string,
    inviteMode?: "standard" | "free"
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
  signInWithGoogle: (options?: {
    nextPath?: string;
    referralCode?: string;
    inviteMode?: "standard" | "free";
  }) => Promise<{ error?: string }>;
  logout: () => void;
  // Roles & Free Access Controls
  toggleUserRole: (userId: string, role: "isPlayer" | "isReferrer" | "isAdmin") => void;
  setSubscriptionStatus: (userId: string, status: SubscriptionStatus) => void;
  setFreeAccess: (userId: string, freeAccessType: FreeAccessType) => void;
  setCountFreeWatchForPayout: (userId: string, enabled: boolean) => void;
  resetUserDevices: (userId: string) => Promise<void>;
  clearSharingAlert: (userId: string) => Promise<void>;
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
  const [pendingInviteMode, setPendingInviteMode] = useState<"standard" | "free">("standard");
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

  // Single-session & device tracking state
  const [currentDeviceId, setCurrentDeviceId] = useState<string>("");
  const [currentDeviceLabel, setCurrentDeviceLabel] = useState<string>("ブラウザ");
  const [sessionId, setSessionId] = useState<string>("");
  const [sessionConflict, setSessionConflict] = useState<SessionConflictInfo | null>(null);
  const [deviceLimitError, setDeviceLimitError] = useState<DeviceLimitErrorInfo | null>(null);

  const currentUserIdRef = useRef<string | null>(currentUserId);
  const currentUserRef = useRef<UserAccount | null>(null);

  useEffect(() => {
    currentUserIdRef.current = currentUserId;
  }, [currentUserId]);

  useEffect(() => {
    setCurrentDeviceId(getOrCreateClientDeviceId());
    setCurrentDeviceLabel(detectDeviceLabel());
    setSessionId(getOrCreateTabSessionId());
  }, []);

  const upsertAccountInState = useCallback((account: UserAccount) => {
    setAccounts((prev) => [account, ...prev.filter((a) => a.id !== account.id)]);
  }, []);

  const bootstrapSupabaseUser = useCallback(
    async (
      accessToken: string,
      options?: {
        referralCode?: string;
        inviteMode?: "standard" | "free";
        displayName?: string;
      }
    ): Promise<UserAccount | null> => {
      let storedRef = "";
      let storedInvite: "standard" | "free" = "standard";
      try {
        storedRef = window.localStorage.getItem(PENDING_REF_KEY)?.trim() || "";
        storedInvite =
          window.localStorage.getItem(PENDING_INVITE_MODE_KEY) === "free" ? "free" : "standard";
      } catch {
        storedRef = "";
      }
      const effectiveRef = options?.referralCode?.trim() || storedRef || undefined;
      const effectiveInviteMode =
        options?.inviteMode === "free" || storedInvite === "free" ? "free" : "standard";

      try {
        const res = await fetch("/api/auth/bootstrap", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            referralCode: effectiveRef,
            inviteMode: effectiveInviteMode,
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
              window.localStorage.removeItem(PENDING_INVITE_MODE_KEY);
              setPendingReferralCode(null);
              setPendingInviteMode("standard");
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
    },
    [upsertAccountInState]
  );

  // Restore persisted session, pending ?ref= & ?invite=free, Supabase auth/CRM accounts & cloud programs
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const urlRef = params.get("ref")?.trim();
      const urlInvite = params.get("invite")?.trim().toLowerCase();

      if (urlRef) {
        window.localStorage.setItem(PENDING_REF_KEY, urlRef);
        setPendingReferralCode(urlRef);
      } else {
        const savedRef = window.localStorage.getItem(PENDING_REF_KEY)?.trim();
        if (savedRef) {
          setPendingReferralCode(savedRef);
        }
      }

      if (urlInvite === "free") {
        window.localStorage.setItem(PENDING_INVITE_MODE_KEY, "free");
        setPendingInviteMode("free");
      } else if (urlRef) {
        // Explicit standard ref link without invite=free resets invite mode to standard
        window.localStorage.setItem(PENDING_INVITE_MODE_KEY, "standard");
        setPendingInviteMode("standard");
      } else {
        const savedMode = window.localStorage.getItem(PENDING_INVITE_MODE_KEY);
        if (savedMode === "free") {
          setPendingInviteMode("free");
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
            const prevById = new Map(prev.map((a) => [a.id, a]));
            const mergedDbAccounts = dbAccounts.map((a) => {
              const existing = prevById.get(a.id);
              if (!a.avatarUrl && existing?.avatarUrl) {
                return { ...a, avatarUrl: existing.avatarUrl };
              }
              return a;
            });
            const dbIds = new Set(mergedDbAccounts.map((a) => a.id));
            return [...mergedDbAccounts, ...prev.filter((a) => isUuid(a.id) && !dbIds.has(a.id))];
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
      .catch(() => {});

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
  }, [bootstrapSupabaseUser]);

  const currentUser = useMemo(
    () => (currentUserId ? accounts.find((a) => a.id === currentUserId) || null : null),
    [accounts, currentUserId]
  );

  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  const isValidAdminFreeInvite = useMemo(() => {
    if (pendingInviteMode !== "free" || !pendingReferralCode) return false;
    const normalized = pendingReferralCode.trim().toLowerCase();
    // If accounts are loaded, verify the referrer is actually an operator admin
    if (accounts.length > 0) {
      return accounts.some(
        (a) => a.isAdmin && (a.referralCode || "").toLowerCase() === normalized
      );
    }
    // Before accounts finish loading on cold SSR hydration, allow preview if code is present
    return true;
  }, [pendingInviteMode, pendingReferralCode, accounts]);

  // =========================================================================
  // Single Active Session (Last-Writer-Wins) + Max-2-Device Enforcement
  // =========================================================================
  const syncSessionToAccountState = useCallback(
    (
      userId: string,
      devices?: UserDeviceRecord[],
      sessionSummary?: UserSessionSummary
    ) => {
      if (!devices && !sessionSummary) return;
      setAccounts((prev) =>
        prev.map((acc) =>
          acc.id === userId
            ? {
                ...acc,
                ...(devices ? { registeredDevices: devices } : {}),
                ...(sessionSummary ? { sessionSummary } : {}),
              }
            : acc
        )
      );
    },
    []
  );

  const claimCurrentSession = useCallback(async (): Promise<boolean> => {
    const uid = currentUserIdRef.current;
    if (!uid || !currentDeviceId || !sessionId) return true;

    // Broadcast claim to any other tabs in the same browser
    try {
      const payload = {
        type: "SESSION_CLAIMED",
        userId: uid,
        sessionId,
        deviceId: currentDeviceId,
        deviceLabel: currentDeviceLabel,
        at: new Date().toISOString(),
      };
      window.localStorage.setItem(LOCAL_ACTIVE_SESSION_KEY, JSON.stringify(payload));
      if (typeof BroadcastChannel !== "undefined") {
        const ch = new BroadcastChannel(SESSION_CHANNEL_NAME);
        ch.postMessage(payload);
        ch.close();
      }
    } catch {
      // Ignore BroadcastChannel / storage restrictions
    }

    try {
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: uid,
          deviceId: currentDeviceId,
          sessionId,
          deviceLabel: currentDeviceLabel,
          action: "claim",
        }),
      });
      const data = (await res.json()) as {
        status?: string;
        maxDevices?: number;
        devices?: UserDeviceRecord[];
        sessionSummary?: UserSessionSummary;
      };

      if (res.status === 403 && data.status === "device_limit_exceeded") {
        setDeviceLimitError({
          maxDevices: data.maxDevices || MAX_DEVICES_PER_ACCOUNT,
          devices: data.devices || [],
        });
        return false;
      }

      setDeviceLimitError(null);
      setSessionConflict(null);
      syncSessionToAccountState(uid, data.devices, data.sessionSummary);
      return true;
    } catch {
      setSessionConflict(null);
      return true;
    }
  }, [currentDeviceId, currentDeviceLabel, sessionId, syncSessionToAccountState]);

  // Claim session whenever logged-in user changes, and listen for cross-tab/cross-device takeover
  useEffect(() => {
    if (!currentUserId || !currentDeviceId || !sessionId) {
      setSessionConflict(null);
      setDeviceLimitError(null);
      return;
    }

    let cancelled = false;
    void claimCurrentSession();

    const handleTakeoverMessage = (payload: {
      type?: string;
      userId?: string;
      sessionId?: string;
      deviceLabel?: string;
      at?: string;
    }) => {
      if (
        payload?.type === "SESSION_CLAIMED" &&
        payload.userId === currentUserId &&
        payload.sessionId &&
        payload.sessionId !== sessionId
      ) {
        setSessionConflict({
          activeDeviceLabel: payload.deviceLabel || "別のブラウザタブ / 端末",
          detectedAt: payload.at || new Date().toISOString(),
        });
      }
    };

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        channel = new BroadcastChannel(SESSION_CHANNEL_NAME);
        channel.onmessage = (event) => {
          handleTakeoverMessage(event.data);
        };
      } catch {
        channel = null;
      }
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key === LOCAL_ACTIVE_SESSION_KEY && e.newValue) {
        try {
          handleTakeoverMessage(JSON.parse(e.newValue));
        } catch {
          // Ignore malformed JSON
        }
      }
    };
    window.addEventListener("storage", onStorage);

    const runHeartbeat = async () => {
      if (cancelled || document.visibilityState === "hidden") return;
      try {
        const res = await fetch("/api/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId: currentUserId,
            deviceId: currentDeviceId,
            sessionId,
            deviceLabel: currentDeviceLabel,
            action: "heartbeat",
          }),
        });
        if (cancelled) return;
        const data = (await res.json()) as {
          status?: string;
          activeDeviceLabel?: string;
          maxDevices?: number;
          devices?: UserDeviceRecord[];
          sessionSummary?: UserSessionSummary;
        };
        if (data.status === "kicked") {
          setSessionConflict({
            activeDeviceLabel: data.activeDeviceLabel || "別の端末",
            detectedAt: new Date().toISOString(),
          });
        } else if (res.status === 403 && data.status === "device_limit_exceeded") {
          setDeviceLimitError({
            maxDevices: data.maxDevices || MAX_DEVICES_PER_ACCOUNT,
            devices: data.devices || [],
          });
        } else if (data.status === "ok") {
          syncSessionToAccountState(currentUserId, data.devices, data.sessionSummary);
        }
      } catch {
        // Ignore transient network errors
      }
    };

    const intervalId = window.setInterval(() => {
      void runHeartbeat();
    }, 20000);

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void runHeartbeat();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisibility);
      if (channel) {
        try {
          channel.close();
        } catch {
          // Ignore
        }
      }
    };
  }, [
    currentUserId,
    currentDeviceId,
    currentDeviceLabel,
    sessionId,
    claimCurrentSession,
    syncSessionToAccountState,
  ]);

  // Sync active player profile with logged-in player account when applicable
  const currentPlayer = useMemo(() => {
    if (currentUser?.playerProfileId) {
      const linked = players.find((p) => p.id === currentUser.playerProfileId);
      if (linked) return linked;
    }
    return players.find((p) => p.id === currentPlayerId) || players[0];
  }, [currentUser, players, currentPlayerId]);

  const loginAs = (userId: string) => {
    setSessionConflict(null);
    setDeviceLimitError(null);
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
    referralCode,
    inviteMode
  ) => {
    let storedRef = "";
    let storedInvite: "standard" | "free" = "standard";
    try {
      storedRef = window.localStorage.getItem(PENDING_REF_KEY)?.trim() || "";
      storedInvite =
        window.localStorage.getItem(PENDING_INVITE_MODE_KEY) === "free" ? "free" : "standard";
    } catch {
      storedRef = "";
    }
    const effectiveRef = referralCode?.trim() || storedRef || undefined;
    const effectiveInviteMode =
      inviteMode === "free" || storedInvite === "free" ? "free" : "standard";

    if (effectiveRef) {
      try {
        window.localStorage.setItem(PENDING_REF_KEY, effectiveRef);
        setPendingReferralCode(effectiveRef);
      } catch {
        // Ignore
      }
    }

    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      // Local / Mock mode signup: creates realistic account with 2-week trial (or unlimited if verified admin free QR)
      const normalizedEmail = email.trim().toLowerCase();
      if (accounts.some((a) => a.email.toLowerCase() === normalizedEmail)) {
        return {
          account: null,
          needsEmailConfirmation: false,
          error: "このメールアドレスは既に登録されています",
        };
      }
      const matchedReferrer = effectiveRef
        ? accounts.find(
            (a) => (a.referralCode || "").toLowerCase() === effectiveRef.toLowerCase()
          ) || null
        : null;
      const grantUnlimitedFree =
        effectiveInviteMode === "free" && Boolean(matchedReferrer?.isAdmin);

      const newId = `usr-local-${Date.now()}`;
      const newAcc: UserAccount = {
        id: newId,
        crmCode: `CUS-${String(Math.floor(2000 + Math.random() * 7999))}`,
        name: displayName.trim() || normalizedEmail.split("@")[0] || "ユーザー",
        email: normalizedEmail,
        isPlayer: false,
        isReferrer: false,
        isAdmin: false,
        referralCode: `ref-${newId.slice(-6)}`,
        referredByUserId: matchedReferrer ? matchedReferrer.id : null,
        subscriptionStatus: "未契約",
        freeAccessType: grantUnlimitedFree ? "unlimited" : "two_weeks",
        freeAccessExpiresAt: grantUnlimitedFree ? null : computeTwoWeekExpiryIso(),
        countFreeWatchForPayout: false,
        monthlyWatchMinutes: 0,
        joinedDate: new Date().toISOString().slice(0, 10),
        bankStatus: "未登録",
        registeredDevices: [
          {
            deviceId: currentDeviceId || "dev-local",
            deviceLabel: currentDeviceLabel,
            firstSeenAt: new Date().toISOString(),
            lastSeenAt: new Date().toISOString(),
          },
        ],
        sessionSummary: {
          activeSessionId: sessionId,
          activeDeviceId: currentDeviceId || "dev-local",
          activeDeviceLabel: currentDeviceLabel,
          lastHeartbeatAt: new Date().toISOString(),
          switchCount24h: 0,
          suspiciousSharingFlag: false,
        },
      };
      upsertAccountInState(newAcc);
      loginAs(newAcc.id);
      try {
        window.localStorage.removeItem(PENDING_REF_KEY);
        window.localStorage.removeItem(PENDING_INVITE_MODE_KEY);
        setPendingReferralCode(null);
        setPendingInviteMode("standard");
      } catch {
        // Ignore
      }
      return { account: newAcc, needsEmailConfirmation: false };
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
          invite_mode: effectiveInviteMode,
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
      inviteMode: effectiveInviteMode,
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
      const found = loginByEmail(email);
      if (!found) {
        return {
          account: null,
          error: "メールアドレスが見つかりません（新規登録から作成できます）",
        };
      }
      return { account: found };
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

  const signInWithGoogle: PlatformContextValue["signInWithGoogle"] = async (options) => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      return {
        error: "Supabase が未設定のため Google ログインを起動できません",
      };
    }

    try {
      if (options?.referralCode?.trim()) {
        window.localStorage.setItem(PENDING_REF_KEY, options.referralCode.trim());
        setPendingReferralCode(options.referralCode.trim());
      }
      if (options?.inviteMode === "free") {
        window.localStorage.setItem(PENDING_INVITE_MODE_KEY, "free");
        setPendingInviteMode("free");
      }
    } catch {
      // Ignore storage errors
    }

    const safeNext =
      options?.nextPath && options.nextPath.startsWith("/") ? options.nextPath : "/";
    const redirectTo =
      typeof window !== "undefined" ? `${window.location.origin}${safeNext}` : undefined;

    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo,
        queryParams: {
          prompt: "select_account",
        },
      },
    });

    if (error) {
      return { error: error.message };
    }
    return {};
  };

  const logout = () => {
    const uid = currentUserIdRef.current;
    if (uid && currentDeviceId && sessionId) {
      fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: uid,
          deviceId: currentDeviceId,
          sessionId,
          deviceLabel: currentDeviceLabel,
          action: "release",
        }),
      }).catch(() => {});
    }
    setCurrentUserId(null);
    setSessionConflict(null);
    setDeviceLimitError(null);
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
          (role === "isReferrer" || role === "isAdmin") && nextVal && !acc.referralCode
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

  const setFreeAccess = (userId: string, freeAccessType: FreeAccessType) => {
    const nextExpiry = freeAccessType === "two_weeks" ? computeTwoWeekExpiryIso() : null;
    setAccounts((prev) =>
      prev.map((acc) =>
        acc.id === userId
          ? {
              ...acc,
              freeAccessType,
              freeAccessExpiresAt: nextExpiry,
            }
          : acc
      )
    );
    fetch("/api/crm/accounts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, freeAccessType }),
    }).catch(() => {});
  };

  const setCountFreeWatchForPayout = (userId: string, enabled: boolean) => {
    setAccounts((prev) =>
      prev.map((acc) =>
        acc.id === userId ? { ...acc, countFreeWatchForPayout: enabled } : acc
      )
    );
    fetch("/api/crm/accounts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, countFreeWatchForPayout: enabled }),
    }).catch(() => {});
  };

  const resetUserDevices = async (userId: string) => {
    setAccounts((prev) =>
      prev.map((acc) =>
        acc.id === userId
          ? {
              ...acc,
              registeredDevices: [],
              sessionSummary: acc.sessionSummary
                ? {
                    ...acc.sessionSummary,
                    switchCount24h: 0,
                    suspiciousSharingFlag: false,
                  }
                : undefined,
            }
          : acc
      )
    );
    try {
      await fetch("/api/crm/accounts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, resetDevices: true }),
      });
    } catch {
      // Keep optimistic state
    }
  };

  const clearSharingAlert = async (userId: string) => {
    setAccounts((prev) =>
      prev.map((acc) =>
        acc.id === userId
          ? {
              ...acc,
              sessionSummary: acc.sessionSummary
                ? {
                    ...acc.sessionSummary,
                    switchCount24h: 0,
                    suspiciousSharingFlag: false,
                  }
                : undefined,
            }
          : acc
      )
    );
    try {
      await fetch("/api/crm/accounts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, clearSharingAlert: true }),
      });
    } catch {
      // Keep optimistic state
    }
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
      ...(patch.freeAccessType ? { freeAccessType: patch.freeAccessType } : {}),
      ...(typeof patch.countFreeWatchForPayout === "boolean"
        ? { countFreeWatchForPayout: patch.countFreeWatchForPayout }
        : {}),
    };
    if (Object.keys(normalizedPatch).length === 0) return null;

    setAccounts((prev) =>
      prev.map((acc) =>
        acc.id === userId
          ? {
              ...acc,
              ...normalizedPatch,
              ...(normalizedPatch.freeAccessType
                ? {
                    freeAccessExpiresAt:
                      normalizedPatch.freeAccessType === "two_weeks"
                        ? computeTwoWeekExpiryIso()
                        : null,
                  }
                : {}),
            }
          : acc
      )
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
    const activeUser = currentUserRef.current;
    const activeUserId = currentUserIdRef.current;
    if (!hasWatchAccess(activeUser)) return;

    const countedForPayout = isWatchCountedForPayout(activeUser);

    setViewerWatchMap((prev) => ({
      ...prev,
      [programId]: (prev[programId] || 0) + mins,
    }));
    setPrograms((prev) =>
      prev.map((p) =>
        p.id === programId
          ? countedForPayout
            ? { ...p, totalWatchMinutes: p.totalWatchMinutes + mins }
            : { ...p, freeWatchMinutes: (p.freeWatchMinutes || 0) + mins }
          : p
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
      freeWatchMinutes: 0,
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
          setPrograms((prev) => [
            { ...data.program!, freeWatchMinutes: data.program!.freeWatchMinutes ?? 0 },
            ...prev.filter((p) => p.id !== data.program!.id),
          ]);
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
      pendingInviteMode,
      isValidAdminFreeInvite,
      currentDeviceId,
      currentDeviceLabel,
      sessionConflict,
      deviceLimitError,
      claimCurrentSession,
      loginAs,
      loginByEmail,
      signUpWithEmail,
      signInWithPassword,
      signInWithGoogle,
      logout,
      toggleUserRole,
      setSubscriptionStatus,
      setFreeAccess,
      setCountFreeWatchForPayout,
      resetUserDevices,
      clearSharingAlert,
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
    [
      accounts,
      currentUser,
      isAuthLoading,
      isAccountsLoading,
      pendingReferralCode,
      pendingInviteMode,
      isValidAdminFreeInvite,
      currentDeviceId,
      currentDeviceLabel,
      sessionConflict,
      deviceLimitError,
      claimCurrentSession,
      programs,
      players,
      currentPlayer,
      referralRecords,
      viewerWatchMap,
      addWatchMinutes,
    ]
  );

  return <PlatformContext.Provider value={value}>{children}</PlatformContext.Provider>;
}

export function usePlatform() {
  const ctx = useContext(PlatformContext);
  if (!ctx) throw new Error("usePlatform must be used within PlatformProvider");
  return ctx;
}
