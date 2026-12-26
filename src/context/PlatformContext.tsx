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
import { sanitizeInternalNextPath } from "@/lib/security/redirect";

const STORAGE_USER_KEY = "aiueo_tv_current_user_id";
const PENDING_REF_KEY = "aiueo_tv_pending_ref";
const PENDING_FREE_TOKEN_KEY = "aiueo_tv_pending_free_token";
const DEVICE_ID_KEY = "aiueo_tv_device_id";
const SESSION_ID_KEY = "aiueo_tv_tab_session_id";
const LOCAL_ACTIVE_SESSION_KEY = "aiueo_tv_active_session_lock";
const SESSION_CHANNEL_NAME = "aiueo_tv_session_channel";

const ZEROED_DEMO_PROGRAMS: ProgramItem[] = INITIAL_PROGRAMS.map((p) => ({
  ...p,
  isDemo: true,
  totalWatchMinutes: 0,
  freeWatchMinutes: 0,
  validWatchSeconds: 0,
  freeWatchSeconds: 0,
}));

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

export interface ReferralSummary {
  activeCount: number;
  monthlyScheduledRevenue: number;
}

export interface PlaybackAuthResult {
  playbackUrl?: string;
  watchSessionToken?: string;
  heartbeatIntervalSec?: number;
  tokenSigned?: boolean;
  error?: string;
  reason?: string;
}

export interface VerifiedWatchResult {
  persisted: boolean;
  creditedSeconds?: number;
  isCountedForPayout?: boolean;
  status?: number;
  error?: string;
  reason?: string;
  freeLimitReached?: boolean;
  remainingSeconds?: number;
  limitSeconds?: number;
  limitMessage?: string;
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
  // Unified CRM & RBAC accounts (populated ONLY for verified admins in Supabase mode)
  accounts: UserAccount[];
  currentUser: UserAccount | null;
  referrerName: string | null;
  referralSummary: ReferralSummary | null;
  isAuthLoading: boolean;
  isAccountsLoading: boolean;
  pendingReferralCode: string | null;
  pendingFreeInviteToken: string | null;
  isValidAdminFreeInvite: boolean;
  // Authenticated API helpers
  getAccessToken: () => Promise<string | null>;
  fetchWithAuth: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  refreshAccount: () => Promise<UserAccount | null>;
  requestProgramPlayback: (programId: string) => Promise<PlaybackAuthResult>;
  reportVerifiedWatchHeartbeat: (params: {
    programId: string;
    watchSessionToken: string;
    playedSeconds: number;
    seq: number;
  }) => Promise<VerifiedWatchResult>;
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
    freeInviteToken?: string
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
    freeInviteToken?: string;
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
  deleteProgram: (programId: string) => Promise<boolean>;
  addComment: (programId: string, text: string) => Promise<ProgramCommentItem | null>;
}

const PlatformContext = createContext<PlatformContextValue | null>(null);

export function PlatformProvider({ children }: { children: React.ReactNode }) {
  const [accounts, setAccounts] = useState<UserAccount[]>([]);
  const [currentUserState, setCurrentUserState] = useState<UserAccount | null>(null);
  const [referrerName, setReferrerName] = useState<string | null>(null);
  const [referralSummary, setReferralSummary] = useState<ReferralSummary | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);
  const [isAccountsLoading, setIsAccountsLoading] = useState<boolean>(false);
  const [pendingReferralCode, setPendingReferralCode] = useState<string | null>(null);
  const [pendingFreeInviteToken, setPendingFreeInviteToken] = useState<string | null>(null);
  const [isValidAdminFreeInvite, setIsValidAdminFreeInvite] = useState<boolean>(false);
  const [programs, setPrograms] = useState<ProgramItem[]>([]);
  const [players] = useState<PlayerProfile[]>(INITIAL_PLAYERS);
  const [currentPlayerId, setCurrentPlayerId] = useState<string>(INITIAL_PLAYERS[0].id);
  const [referralRecords] = useState<ReferralRecord[]>(INITIAL_REFERRAL_RECORDS);
  const [viewerWatchMap, setViewerWatchMap] = useState<Record<string, number>>({});

  // Single-session & device tracking state
  const [currentDeviceId, setCurrentDeviceId] = useState<string>("");
  const [currentDeviceLabel, setCurrentDeviceLabel] = useState<string>("ブラウザ");
  const [sessionId, setSessionId] = useState<string>("");
  const [sessionConflict, setSessionConflict] = useState<SessionConflictInfo | null>(null);
  const [deviceLimitError, setDeviceLimitError] = useState<DeviceLimitErrorInfo | null>(null);

  // Refs for synchronous access in async callbacks
  const accountsRef = useRef<UserAccount[]>(accounts);
  const currentUserRef = useRef<UserAccount | null>(null);
  const currentUserIdRef = useRef<string | null>(null);
  const currentDeviceIdRef = useRef<string>(currentDeviceId);
  const currentDeviceLabelRef = useRef<string>(currentDeviceLabel);
  const sessionIdRef = useRef<string>(sessionId);
  const programsRef = useRef<ProgramItem[]>(programs);
  const viewerWatchMapRef = useRef<Record<string, number>>(viewerWatchMap);
  const viewerWatchSecondsRef = useRef<Record<string, number>>({});
  const monthlyWatchSecondsRef = useRef<number>(0);
  const bootstrapInFlightRef = useRef<{
    token: string;
    promise: Promise<UserAccount | null>;
  } | null>(null);
  const claimInFlightRef = useRef<Promise<boolean> | null>(null);

  useEffect(() => {
    accountsRef.current = accounts;
  }, [accounts]);

  useEffect(() => {
    programsRef.current = programs;
  }, [programs]);

  useEffect(() => {
    viewerWatchMapRef.current = viewerWatchMap;
  }, [viewerWatchMap]);

  useEffect(() => {
    currentDeviceIdRef.current = currentDeviceId;
  }, [currentDeviceId]);

  useEffect(() => {
    currentDeviceLabelRef.current = currentDeviceLabel;
  }, [currentDeviceLabel]);

  useEffect(() => {
    sessionIdRef.current = sessionId;
  }, [sessionId]);

  useEffect(() => {
    setCurrentDeviceId(getOrCreateClientDeviceId());
    setCurrentDeviceLabel(detectDeviceLabel());
    setSessionId(getOrCreateTabSessionId());
  }, []);

  const currentUser = useMemo(() => {
    if (!currentUserState) return null;
    if (!getSupabaseBrowserClient()) {
      return accounts.find((a) => a.id === currentUserState.id) || currentUserState;
    }
    return currentUserState;
  }, [currentUserState, accounts]);

  useEffect(() => {
    currentUserRef.current = currentUser;
    currentUserIdRef.current = currentUser?.id ?? null;
  }, [currentUser]);

  // =========================================================================
  // Authenticated API helpers
  // =========================================================================
  const getAccessToken = useCallback(async (): Promise<string | null> => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return null;
    try {
      const { data, error } = await supabase.auth.getSession();
      if (error || !data.session?.access_token) return null;
      const expiresAt = data.session.expires_at;
      if (typeof expiresAt === "number" && expiresAt * 1000 < Date.now() + 30_000) {
        const { data: refreshed } = await supabase.auth.refreshSession();
        if (refreshed.session?.access_token) {
          return refreshed.session.access_token;
        }
      }
      return data.session.access_token;
    } catch {
      return null;
    }
  }, []);

  const fetchWithAuth = useCallback(
    async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const token = await getAccessToken();
      const headers = new Headers(init?.headers);
      if (token && !headers.has("Authorization")) {
        headers.set("Authorization", `Bearer ${token}`);
      }
      return fetch(input, {
        ...init,
        headers,
      });
    },
    [getAccessToken]
  );

  const applySelfAccountPayload = useCallback(
    (data: {
      account?: UserAccount;
      referrerName?: string | null;
      referralSummary?: ReferralSummary | null;
    }): UserAccount | null => {
      if (!data.account) return null;
      const acc = data.account;
      if (acc.isAdmin && getSupabaseBrowserClient() && accountsRef.current.length === 0) {
        setIsAccountsLoading(true);
      }
      setCurrentUserState(acc);
      monthlyWatchSecondsRef.current = Math.max(
        0,
        Math.round((acc.monthlyWatchMinutes || 0) * 60)
      );
      if (data.referrerName !== undefined) {
        setReferrerName(data.referrerName ?? null);
      }
      if (data.referralSummary !== undefined) {
        setReferralSummary(data.referralSummary ?? null);
      }
      setAccounts((prev) => {
        if (!getSupabaseBrowserClient()) {
          return [acc, ...prev.filter((a) => a.id !== acc.id)];
        }
        if (prev.length === 0) return prev;
        return prev.some((a) => a.id === acc.id)
          ? prev.map((a) => (a.id === acc.id ? acc : a))
          : prev;
      });
      return acc;
    },
    []
  );

  const upsertAccountInState = useCallback((account: UserAccount) => {
    setAccounts((prev) => {
      if (!getSupabaseBrowserClient()) {
        return [account, ...prev.filter((a) => a.id !== account.id)];
      }
      if (prev.length === 0) return prev;
      return prev.some((a) => a.id === account.id)
        ? prev.map((a) => (a.id === account.id ? account : a))
        : [account, ...prev];
    });
    if (currentUserIdRef.current === account.id) {
      setCurrentUserState(account);
      monthlyWatchSecondsRef.current = Math.max(
        0,
        Math.round((account.monthlyWatchMinutes || 0) * 60)
      );
    }
  }, []);

  const bootstrapSupabaseUser = useCallback(
    async (
      accessToken: string,
      options?: {
        referralCode?: string;
        freeInviteToken?: string;
        displayName?: string;
      }
    ): Promise<UserAccount | null> => {
      if (bootstrapInFlightRef.current?.token === accessToken) {
        return bootstrapInFlightRef.current.promise;
      }

      const run = async (): Promise<UserAccount | null> => {
        let storedRef = "";
        let storedFreeToken = "";
        try {
          storedRef = window.localStorage.getItem(PENDING_REF_KEY)?.trim() || "";
          storedFreeToken = window.localStorage.getItem(PENDING_FREE_TOKEN_KEY)?.trim() || "";
        } catch {
          storedRef = "";
          storedFreeToken = "";
        }
        const effectiveRef = options?.referralCode?.trim() || storedRef || undefined;
        const effectiveFreeToken = options?.freeInviteToken?.trim() || storedFreeToken || undefined;

        try {
          const res = await fetch("/api/auth/bootstrap", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify({
              referralCode: effectiveRef,
              freeInviteToken: effectiveFreeToken,
              displayName: options?.displayName,
            }),
          });
          if (!res.ok) return null;
          const data = (await res.json()) as {
            account?: UserAccount;
            referrerName?: string | null;
            referralSummary?: ReferralSummary | null;
          };
          const mapped = applySelfAccountPayload(data);
          if (mapped) {
            try {
              window.localStorage.setItem(STORAGE_USER_KEY, mapped.id);
              const ownCode = mapped.referralCode?.toLowerCase();
              if (
                mapped.referredByUserId ||
                mapped.freeAccessType === "unlimited" ||
                (effectiveRef && ownCode && effectiveRef.toLowerCase() === ownCode)
              ) {
                window.localStorage.removeItem(PENDING_REF_KEY);
                window.localStorage.removeItem(PENDING_FREE_TOKEN_KEY);
                setPendingReferralCode(null);
                setPendingFreeInviteToken(null);
              }
            } catch {
              // Ignore
            }
            return mapped;
          }
          return null;
        } catch {
          return null;
        }
      };

      const promise = run().finally(() => {
        if (bootstrapInFlightRef.current?.promise === promise) {
          bootstrapInFlightRef.current = null;
        }
      });
      bootstrapInFlightRef.current = { token: accessToken, promise };
      return promise;
    },
    [applySelfAccountPayload]
  );

  const refreshAccount = useCallback(async (): Promise<UserAccount | null> => {
    if (!getSupabaseBrowserClient()) {
      return currentUserRef.current;
    }
    try {
      const res = await fetchWithAuth("/api/account", { cache: "no-store" });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        account?: UserAccount;
        referrerName?: string | null;
        referralSummary?: ReferralSummary | null;
      };
      return applySelfAccountPayload(data);
    } catch {
      return null;
    }
  }, [fetchWithAuth, applySelfAccountPayload]);

  // Restore persisted session, pending ?ref= & ?freeToken=, Supabase auth & public programs
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const urlRef = params.get("ref")?.trim();
      const urlFreeToken = params.get("freeToken")?.trim();

      if (urlRef) {
        window.localStorage.setItem(PENDING_REF_KEY, urlRef);
        setPendingReferralCode(urlRef);
      } else {
        const savedRef = window.localStorage.getItem(PENDING_REF_KEY)?.trim();
        if (savedRef) {
          setPendingReferralCode(savedRef);
        }
      }

      if (urlFreeToken) {
        window.localStorage.setItem(PENDING_FREE_TOKEN_KEY, urlFreeToken);
        setPendingFreeInviteToken(urlFreeToken);
      } else {
        const savedFreeToken = window.localStorage.getItem(PENDING_FREE_TOKEN_KEY)?.trim();
        if (savedFreeToken) {
          setPendingFreeInviteToken(savedFreeToken);
        }
      }
    } catch {
      // Ignore storage/query access errors
    }

    fetch("/api/programs", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { programs?: ProgramItem[]; source?: string } | null) => {
        if (data?.source === "supabase") {
          if (Array.isArray(data.programs) && data.programs.length > 0) {
            setPrograms(data.programs);
          } else {
            setPrograms(ZEROED_DEMO_PROGRAMS);
          }
        } else if (data?.source === "mock") {
          if (Array.isArray(data.programs) && data.programs.length > 0) {
            setPrograms(data.programs);
          } else {
            setPrograms(INITIAL_PROGRAMS);
          }
        }
      })
      .catch(() => {});

    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      if (process.env.NODE_ENV === "production") {
        setAccounts([]);
        setCurrentUserState(null);
        setReferrerName(null);
        setReferralSummary(null);
        setIsAccountsLoading(false);
        setIsAuthLoading(false);
        return;
      }
      setAccounts(INITIAL_ACCOUNTS);
      setIsAccountsLoading(false);
      try {
        const saved = window.localStorage.getItem(STORAGE_USER_KEY);
        if (saved === "__LOGGED_OUT__" || !saved) {
          setCurrentUserState(null);
          setReferrerName(null);
          setReferralSummary(null);
        } else {
          const matched = INITIAL_ACCOUNTS.find((a) => a.id === saved) || null;
          setCurrentUserState(matched);
          if (matched?.referredByUserId) {
            const ref = INITIAL_ACCOUNTS.find((a) => a.id === matched.referredByUserId);
            setReferrerName(ref?.name || null);
          } else {
            setReferrerName(null);
          }
          if (matched && (matched.isReferrer || matched.isAdmin)) {
            const activeCount = INITIAL_ACCOUNTS.filter(
              (a) => a.referredByUserId === matched.id && a.subscriptionStatus === "継続中"
            ).length;
            setReferralSummary({
              activeCount,
              monthlyScheduledRevenue: activeCount * 200,
            });
          } else {
            setReferralSummary(null);
          }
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
        setCurrentUserState(null);
        setReferrerName(null);
        setReferralSummary(null);
        setAccounts([]);
        setIsAccountsLoading(false);
        setViewerWatchMap({});
        viewerWatchSecondsRef.current = {};
        monthlyWatchSecondsRef.current = 0;
      }
    });

    return () => {
      authListener.subscription.unsubscribe();
    };
  }, [bootstrapSupabaseUser]);

  // Admin-only lazy loading of CRM accounts list (never called for non-admin or logged-out users)
  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    if (currentUserState?.isAdmin !== true) {
      setAccounts([]);
      setIsAccountsLoading(false);
      return;
    }

    let cancelled = false;
    setIsAccountsLoading(true);

    fetchWithAuth("/api/crm/accounts", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { accounts?: UserAccount[]; source?: string } | null) => {
        if (cancelled) return;
        if (data?.source === "supabase") {
          const dbAccounts = data.accounts || [];
          setAccounts((prev) => {
            const prevById = new Map(prev.map((a) => [a.id, a]));
            return dbAccounts.map((a) => {
              const existing = prevById.get(a.id);
              if (!a.avatarUrl && existing?.avatarUrl) {
                return { ...a, avatarUrl: existing.avatarUrl };
              }
              return a;
            });
          });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) {
          setIsAccountsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [currentUserState?.id, currentUserState?.isAdmin, fetchWithAuth]);

  // Public free-invite token validation (/api/invites/validate?freeToken=...)
  useEffect(() => {
    if (!pendingFreeInviteToken) {
      setIsValidAdminFreeInvite(false);
      return;
    }

    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setIsValidAdminFreeInvite(false);
      return;
    }

    let cancelled = false;
    setIsValidAdminFreeInvite(false);

    fetch(
      `/api/invites/validate?freeToken=${encodeURIComponent(pendingFreeInviteToken)}`,
      { cache: "no-store" }
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { valid?: boolean; validFreeInvite?: boolean } | null) => {
        if (!cancelled) {
          setIsValidAdminFreeInvite(Boolean(data?.validFreeInvite));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setIsValidAdminFreeInvite(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [pendingFreeInviteToken]);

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
      if (currentUserIdRef.current === userId) {
        setCurrentUserState((prev) =>
          prev && prev.id === userId
            ? {
                ...prev,
                ...(devices ? { registeredDevices: devices } : {}),
                ...(sessionSummary ? { sessionSummary } : {}),
              }
            : prev
        );
      }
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
    const devId = currentDeviceIdRef.current;
    const sessId = sessionIdRef.current;
    const devLabel = currentDeviceLabelRef.current;
    if (!uid || !devId || !sessId) return false;

    const run = async (): Promise<boolean> => {
      try {
        const payload = {
          type: "SESSION_CLAIMED",
          userId: uid,
          sessionId: sessId,
          deviceId: devId,
          deviceLabel: devLabel,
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

      if (!getSupabaseBrowserClient()) {
        setDeviceLimitError(null);
        setSessionConflict(null);
        return true;
      }

      try {
        const res = await fetchWithAuth("/api/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            deviceId: devId,
            sessionId: sessId,
            deviceLabel: devLabel,
            action: "claim",
          }),
        });

        const data = (await res.json().catch(() => ({}))) as {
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

        if (!res.ok) {
          return false;
        }

        setDeviceLimitError(null);
        setSessionConflict(null);
        syncSessionToAccountState(uid, data.devices, data.sessionSummary);
        return true;
      } catch {
        return false;
      }
    };

    const promise = run().finally(() => {
      if (claimInFlightRef.current === promise) {
        claimInFlightRef.current = null;
      }
    });
    claimInFlightRef.current = promise;
    return promise;
  }, [fetchWithAuth, syncSessionToAccountState]);

  const currentUserIdForEffect = currentUser?.id ?? null;

  // Claim session whenever logged-in user changes, and listen for cross-tab/cross-device takeover
  useEffect(() => {
    if (!currentUserIdForEffect || !currentDeviceId || !sessionId) {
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
        payload.userId === currentUserIdForEffect &&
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
      if (!getSupabaseBrowserClient()) return;

      try {
        const res = await fetchWithAuth("/api/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            deviceId: currentDeviceId,
            sessionId,
            deviceLabel: currentDeviceLabel,
            action: "heartbeat",
          }),
        });
        if (cancelled) return;
        const data = (await res.json().catch(() => ({}))) as {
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
        } else if (res.ok && data.status === "ok") {
          syncSessionToAccountState(currentUserIdForEffect, data.devices, data.sessionSummary);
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
    currentUserIdForEffect,
    currentDeviceId,
    currentDeviceLabel,
    sessionId,
    claimCurrentSession,
    fetchWithAuth,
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

  const loginAs = useCallback((userId: string) => {
    setSessionConflict(null);
    setDeviceLimitError(null);
    const found = accountsRef.current.find((a) => a.id === userId) || null;
    setCurrentUserState(found);
    if (found?.referredByUserId) {
      const ref = accountsRef.current.find((a) => a.id === found.referredByUserId);
      setReferrerName(ref?.name || null);
    } else {
      setReferrerName(null);
    }
    if (found && (found.isReferrer || found.isAdmin)) {
      const activeCount = accountsRef.current.filter(
        (a) => a.referredByUserId === found.id && a.subscriptionStatus === "継続中"
      ).length;
      setReferralSummary({
        activeCount,
        monthlyScheduledRevenue: activeCount * 200,
      });
    } else {
      setReferralSummary(null);
    }
    try {
      window.localStorage.setItem(STORAGE_USER_KEY, userId);
    } catch {
      // Ignore
    }
  }, []);

  const loginByEmail = useCallback(
    (email: string): UserAccount | null => {
      const normalized = email.trim().toLowerCase();
      const found = accountsRef.current.find((a) => a.email.toLowerCase() === normalized) || null;
      if (found) {
        loginAs(found.id);
      }
      return found;
    },
    [loginAs]
  );

  const signUpWithEmail: PlatformContextValue["signUpWithEmail"] = async (
    email,
    password,
    displayName,
    referralCode,
    freeInviteToken
  ) => {
    let storedRef = "";
    let storedFreeToken = "";
    try {
      storedRef = window.localStorage.getItem(PENDING_REF_KEY)?.trim() || "";
      storedFreeToken = window.localStorage.getItem(PENDING_FREE_TOKEN_KEY)?.trim() || "";
    } catch {
      storedRef = "";
      storedFreeToken = "";
    }
    const effectiveRef = referralCode?.trim() || storedRef || undefined;
    const effectiveFreeToken = freeInviteToken?.trim() || storedFreeToken || undefined;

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
      const normalizedEmail = email.trim().toLowerCase();
      if (accountsRef.current.some((a) => a.email.toLowerCase() === normalizedEmail)) {
        return {
          account: null,
          needsEmailConfirmation: false,
          error: "このメールアドレスは既に登録されています",
        };
      }
      const matchedReferrer = effectiveRef
        ? accountsRef.current.find(
            (a) => (a.referralCode || "").toLowerCase() === effectiveRef.toLowerCase()
          ) || null
        : null;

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
        freeAccessType: "two_weeks",
        freeAccessExpiresAt: computeTwoWeekExpiryIso(),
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
        window.localStorage.removeItem(PENDING_FREE_TOKEN_KEY);
        setPendingReferralCode(null);
        setPendingFreeInviteToken(null);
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
          ...(effectiveFreeToken ? { free_invite_token: effectiveFreeToken } : {}),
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
      freeInviteToken: effectiveFreeToken,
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
      if (options?.freeInviteToken?.trim()) {
        window.localStorage.setItem(PENDING_FREE_TOKEN_KEY, options.freeInviteToken.trim());
        setPendingFreeInviteToken(options.freeInviteToken.trim());
      }
    } catch {
      // Ignore storage errors
    }

    const safeNext = sanitizeInternalNextPath(options?.nextPath, "/");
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

  const logout = useCallback(() => {
    const uid = currentUserIdRef.current;
    const devId = currentDeviceIdRef.current;
    const sessId = sessionIdRef.current;
    const devLabel = currentDeviceLabelRef.current;

    const supabase = getSupabaseBrowserClient();

    setCurrentUserState(null);
    setReferrerName(null);
    setReferralSummary(null);
    setSessionConflict(null);
    setDeviceLimitError(null);
    setViewerWatchMap({});
    viewerWatchSecondsRef.current = {};
    monthlyWatchSecondsRef.current = 0;

    if (supabase) {
      setAccounts([]);
      setIsAccountsLoading(false);
    }

    try {
      window.localStorage.setItem(STORAGE_USER_KEY, "__LOGGED_OUT__");
    } catch {
      // Ignore
    }

    if (supabase) {
      void (async () => {
        try {
          if (uid && devId && sessId) {
            await fetchWithAuth("/api/session", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                deviceId: devId,
                sessionId: sessId,
                deviceLabel: devLabel,
                action: "release",
              }),
            });
          }
        } catch {
          // Ignore release failure
        } finally {
          await supabase.auth.signOut().catch(() => {});
        }
      })();
    }
  }, [fetchWithAuth]);

  // =========================================================================
  // Admin CRM mutations (authenticated via fetchWithAuth)
  // =========================================================================
  const patchCrmAccount = useCallback(
    async (payload: Record<string, unknown>, onRollback?: () => void) => {
      if (!getSupabaseBrowserClient()) return;
      try {
        const res = await fetchWithAuth("/api/crm/accounts", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          onRollback?.();
          return;
        }
        const data = (await res.json().catch(() => null)) as { account?: UserAccount } | null;
        if (data?.account) {
          upsertAccountInState(data.account);
        }
      } catch {
        onRollback?.();
      }
    },
    [fetchWithAuth, upsertAccountInState]
  );

  const toggleUserRole = (userId: string, role: "isPlayer" | "isReferrer" | "isAdmin") => {
    const prevSnapshot = accountsRef.current.find((a) => a.id === userId) || null;
    let nextRoleVal: boolean | null = null;
    const applyToggle = (acc: UserAccount): UserAccount => {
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
    };

    setAccounts((prev) => prev.map((acc) => (acc.id === userId ? applyToggle(acc) : acc)));
    if (currentUserIdRef.current === userId) {
      setCurrentUserState((prev) => (prev && prev.id === userId ? applyToggle(prev) : prev));
    }
    if (nextRoleVal !== null) {
      void patchCrmAccount({ userId, [role]: nextRoleVal }, () => {
        if (prevSnapshot) upsertAccountInState(prevSnapshot);
      });
    }
  };

  const setSubscriptionStatus = (userId: string, status: SubscriptionStatus) => {
    const prevSnapshot = accountsRef.current.find((a) => a.id === userId) || null;
    setAccounts((prev) =>
      prev.map((acc) => (acc.id === userId ? { ...acc, subscriptionStatus: status } : acc))
    );
    if (currentUserIdRef.current === userId) {
      setCurrentUserState((prev) =>
        prev && prev.id === userId ? { ...prev, subscriptionStatus: status } : prev
      );
    }
    void patchCrmAccount({ userId, subscriptionStatus: status }, () => {
      if (prevSnapshot) upsertAccountInState(prevSnapshot);
    });
  };

  const setFreeAccess = (userId: string, freeAccessType: FreeAccessType) => {
    const prevSnapshot = accountsRef.current.find((a) => a.id === userId) || null;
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
    if (currentUserIdRef.current === userId) {
      setCurrentUserState((prev) =>
        prev && prev.id === userId
          ? { ...prev, freeAccessType, freeAccessExpiresAt: nextExpiry }
          : prev
      );
    }
    void patchCrmAccount({ userId, freeAccessType }, () => {
      if (prevSnapshot) upsertAccountInState(prevSnapshot);
    });
  };

  const setCountFreeWatchForPayout = (userId: string, enabled: boolean) => {
    const prevSnapshot = accountsRef.current.find((a) => a.id === userId) || null;
    setAccounts((prev) =>
      prev.map((acc) =>
        acc.id === userId ? { ...acc, countFreeWatchForPayout: enabled } : acc
      )
    );
    if (currentUserIdRef.current === userId) {
      setCurrentUserState((prev) =>
        prev && prev.id === userId ? { ...prev, countFreeWatchForPayout: enabled } : prev
      );
    }
    void patchCrmAccount({ userId, countFreeWatchForPayout: enabled }, () => {
      if (prevSnapshot) upsertAccountInState(prevSnapshot);
    });
  };

  const resetUserDevices = async (userId: string) => {
    const prevSnapshot = accountsRef.current.find((a) => a.id === userId) || null;
    const applyReset = (acc: UserAccount): UserAccount => ({
      ...acc,
      registeredDevices: [],
      sessionSummary: acc.sessionSummary
        ? {
            ...acc.sessionSummary,
            switchCount24h: 0,
            suspiciousSharingFlag: false,
          }
        : undefined,
    });
    setAccounts((prev) => prev.map((acc) => (acc.id === userId ? applyReset(acc) : acc)));
    if (currentUserIdRef.current === userId) {
      setCurrentUserState((prev) => (prev && prev.id === userId ? applyReset(prev) : prev));
    }
    await patchCrmAccount({ userId, resetDevices: true }, () => {
      if (prevSnapshot) upsertAccountInState(prevSnapshot);
    });
  };

  const clearSharingAlert = async (userId: string) => {
    const prevSnapshot = accountsRef.current.find((a) => a.id === userId) || null;
    const applyClear = (acc: UserAccount): UserAccount => ({
      ...acc,
      sessionSummary: acc.sessionSummary
        ? {
            ...acc.sessionSummary,
            switchCount24h: 0,
            suspiciousSharingFlag: false,
          }
        : undefined,
    });
    setAccounts((prev) => prev.map((acc) => (acc.id === userId ? applyClear(acc) : acc)));
    if (currentUserIdRef.current === userId) {
      setCurrentUserState((prev) => (prev && prev.id === userId ? applyClear(prev) : prev));
    }
    await patchCrmAccount({ userId, clearSharingAlert: true }, () => {
      if (prevSnapshot) upsertAccountInState(prevSnapshot);
    });
  };

  const updateAccountProfile: PlatformContextValue["updateAccountProfile"] = async (
    userId,
    patch,
    options
  ) => {
    const cleanName =
      typeof patch.name === "string" ? patch.name.trim().slice(0, 60) : undefined;

    // Self-service profile updates MUST NEVER transmit subscriptionStatus or privilege fields
    const normalizedPatch: AccountProfilePatch = options?.selfService
      ? {
          ...(cleanName ? { name: cleanName } : {}),
          ...(patch.bankStatus ? { bankStatus: patch.bankStatus } : {}),
        }
      : {
          ...(cleanName ? { name: cleanName } : {}),
          ...(patch.bankStatus ? { bankStatus: patch.bankStatus } : {}),
          ...(patch.subscriptionStatus ? { subscriptionStatus: patch.subscriptionStatus } : {}),
          ...(patch.freeAccessType ? { freeAccessType: patch.freeAccessType } : {}),
          ...(typeof patch.countFreeWatchForPayout === "boolean"
            ? { countFreeWatchForPayout: patch.countFreeWatchForPayout }
            : {}),
        };

    if (Object.keys(normalizedPatch).length === 0) return null;

    const prevSnapshot =
      accountsRef.current.find((a) => a.id === userId) ||
      (currentUserRef.current?.id === userId ? currentUserRef.current : null);

    const applyLocalPatch = (acc: UserAccount): UserAccount => ({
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
    });

    setAccounts((prev) => prev.map((acc) => (acc.id === userId ? applyLocalPatch(acc) : acc)));
    if (currentUserIdRef.current === userId) {
      setCurrentUserState((prev) =>
        prev && prev.id === userId ? applyLocalPatch(prev) : prev
      );
    }

    if (!getSupabaseBrowserClient() || !isUuid(userId)) {
      return prevSnapshot ? applyLocalPatch(prevSnapshot) : null;
    }

    try {
      if (options?.selfService) {
        const res = await fetchWithAuth("/api/account", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(normalizedPatch),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            account?: UserAccount;
            referrerName?: string | null;
            referralSummary?: ReferralSummary | null;
          };
          return applySelfAccountPayload(data);
        }
        if (prevSnapshot) upsertAccountInState(prevSnapshot);
        return null;
      }

      const res = await fetchWithAuth("/api/crm/accounts", {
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
      } else if (prevSnapshot) {
        upsertAccountInState(prevSnapshot);
      }
    } catch {
      if (prevSnapshot) upsertAccountInState(prevSnapshot);
    }
    return null;
  };

  // =========================================================================
  // Signed Playback URL & Verified Real-Playback Watch Tracking
  // =========================================================================
  const requestProgramPlayback = useCallback(
    async (programId: string): Promise<PlaybackAuthResult> => {
      if (!isUuid(programId)) {
        if (!getSupabaseBrowserClient()) {
          const demoProg = programsRef.current.find((p) => p.id === programId);
          return demoProg?.videoUrl
            ? { playbackUrl: demoProg.videoUrl }
            : { error: "番組が見つかりません" };
        }
        return { error: "デモ番組は再生できません（投稿された番組を選択してください）" };
      }

      if (!getSupabaseBrowserClient()) {
        const localProg = programsRef.current.find((p) => p.id === programId);
        return localProg?.videoUrl
          ? { playbackUrl: localProg.videoUrl }
          : { error: "番組が見つかりません" };
      }

      if (claimInFlightRef.current) {
        const claimed = await claimInFlightRef.current;
        if (!claimed) {
          return { error: "視聴セッションの確認に失敗しました", reason: "session-claim-failed" };
        }
      }

      const devId = currentDeviceIdRef.current;
      const sessId = sessionIdRef.current;
      if (!devId || !sessId) {
        return { error: "端末セッション情報が初期化されていません" };
      }

      try {
        const res = await fetchWithAuth(`/api/programs/${encodeURIComponent(programId)}/playback`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId: sessId,
            deviceId: devId,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as PlaybackAuthResult;
        if (!res.ok) {
          return {
            error: data.error || "再生URLの取得に失敗しました",
            reason: data.reason,
          };
        }
        return data;
      } catch {
        return { error: "再生URLの取得中に通信エラーが発生しました" };
      }
    },
    [fetchWithAuth]
  );

  const reportVerifiedWatchHeartbeat = useCallback(
    async (params: {
      programId: string;
      watchSessionToken: string;
      playedSeconds: number;
      seq: number;
    }): Promise<VerifiedWatchResult> => {
      if (!getSupabaseBrowserClient() || !isUuid(params.programId)) {
        return { persisted: false };
      }
      const devId = currentDeviceIdRef.current;
      const sessId = sessionIdRef.current;
      if (!devId || !sessId || !params.watchSessionToken) {
        return { persisted: false };
      }

      try {
        const res = await fetchWithAuth("/api/watch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            programId: params.programId,
            watchSessionToken: params.watchSessionToken,
            sessionId: sessId,
            deviceId: devId,
            playedSeconds: params.playedSeconds,
            seq: params.seq,
          }),
        });

        const data = (await res.json().catch(() => ({}))) as VerifiedWatchResult;
        if (!res.ok || !data.persisted || !data.creditedSeconds || data.creditedSeconds <= 0) {
          return {
            persisted: false,
            status: res.status,
            error: data.error,
            reason: data.reason,
          };
        }

        const credited = data.creditedSeconds;
        const countedForPayout = Boolean(data.isCountedForPayout);

        const prevProgSec =
          viewerWatchSecondsRef.current[params.programId] ??
          (viewerWatchMapRef.current[params.programId] || 0) * 60;
        const nextProgSec = prevProgSec + credited;
        viewerWatchSecondsRef.current[params.programId] = nextProgSec;
        const nextProgMins = Math.max(1, Math.round(nextProgSec / 60));

        setViewerWatchMap((prev) => ({
          ...prev,
          [params.programId]: nextProgMins,
        }));

        setPrograms((prev) =>
          prev.map((p) => {
            if (p.id !== params.programId) return p;
            if (countedForPayout) {
              const nextValidSec = (p.validWatchSeconds ?? p.totalWatchMinutes * 60) + credited;
              return {
                ...p,
                validWatchSeconds: nextValidSec,
                totalWatchMinutes: Math.round(nextValidSec / 60),
              };
            }
            const nextFreeSec = (p.freeWatchSeconds ?? (p.freeWatchMinutes || 0) * 60) + credited;
            return {
              ...p,
              freeWatchSeconds: nextFreeSec,
              freeWatchMinutes: Math.round(nextFreeSec / 60),
            };
          })
        );

        const nextMonthlySec = monthlyWatchSecondsRef.current + credited;
        monthlyWatchSecondsRef.current = nextMonthlySec;
        const nextMonthlyMins = Math.round(nextMonthlySec / 60);

        const activeUserId = currentUserIdRef.current;
        if (activeUserId) {
          setCurrentUserState((prev) =>
            prev && prev.id === activeUserId
              ? { ...prev, monthlyWatchMinutes: nextMonthlyMins }
              : prev
          );
          setAccounts((prev) =>
            prev.map((acc) =>
              acc.id === activeUserId
                ? { ...acc, monthlyWatchMinutes: nextMonthlyMins }
                : acc
            )
          );
        }

        return {
          persisted: true,
          creditedSeconds: credited,
          isCountedForPayout: countedForPayout,
          status: res.status,
          freeLimitReached: Boolean(data.freeLimitReached),
          remainingSeconds: data.remainingSeconds,
          limitSeconds: data.limitSeconds,
          limitMessage: data.limitMessage,
        };
      } catch {
        return { persisted: false };
      }
    },
    [fetchWithAuth]
  );

  // Kept strictly for local mock-mode fallback only; never calls /api/watch without a signed token
  const addWatchMinutes = useCallback((programId: string, mins: number) => {
    if (getSupabaseBrowserClient()) return;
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
      setCurrentUserState((prev) =>
        prev && prev.id === activeUserId
          ? { ...prev, monthlyWatchMinutes: prev.monthlyWatchMinutes + mins }
          : prev
      );
      setAccounts((prev) =>
        prev.map((acc) =>
          acc.id === activeUserId
            ? { ...acc, monthlyWatchMinutes: acc.monthlyWatchMinutes + mins }
            : acc
        )
      );
    }
  }, []);

  const registerProgram: PlatformContextValue["registerProgram"] = async (input) => {
    const newId = `prog-${Date.now()}`;
    const thumb =
      input.thumbnailUrl ||
      "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=900&q=85";
    const activeUser = currentUserRef.current;
    const isRealUser = Boolean(activeUser && isUuid(activeUser.id));
    const ownerName = isRealUser
      ? activeUser!.name
      : activeUser?.isPlayer
        ? activeUser.name
        : currentPlayer.name;
    const ownerId = isRealUser
      ? activeUser!.id
      : activeUser?.playerProfileId || currentPlayer.id;

    const durationSeconds =
      input.durationSeconds || Math.max(1, Math.round((input.durationMinutes || 1) * 60));

    if (!getSupabaseBrowserClient()) {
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
        durationSeconds,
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
      setPrograms((prev) => [fallbackProg, ...prev.filter((p) => !p.isDemo)]);
      setViewerWatchMap((prev) => ({ ...prev, [newId]: 0 }));
      return fallbackProg;
    }

    const res = await fetchWithAuth("/api/programs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: input.title,
        videoUrl: input.videoUrl,
        thumbnailUrl: input.thumbnailUrl,
        durationSeconds,
        durationMinutes: input.durationMinutes,
      }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      program?: ProgramItem;
      error?: string;
    };

    if (!res.ok || !data.program) {
      throw new Error(data.error || "番組の登録に失敗しました");
    }

    const created = {
      ...data.program,
      freeWatchMinutes: data.program.freeWatchMinutes ?? 0,
    };
    setPrograms((prev) => [
      created,
      ...prev.filter((p) => !p.isDemo && p.id !== created.id),
    ]);
    setViewerWatchMap((prev) => ({ ...prev, [created.id]: 0 }));
    return created;
  };

  const deleteProgram = async (programId: string): Promise<boolean> => {
    if (!getSupabaseBrowserClient() || !isUuid(programId)) {
      setPrograms((prev) => prev.filter((p) => p.id !== programId));
      return true;
    }

    try {
      const res = await fetchWithAuth("/api/programs?id=" + encodeURIComponent(programId), {
        method: "DELETE",
      });
      if (!res.ok) {
        return false;
      }
      setPrograms((prev) => prev.filter((p) => p.id !== programId));
      return true;
    } catch {
      return false;
    }
  };

  const addComment: PlatformContextValue["addComment"] = async (programId, text) => {
    if (!getSupabaseBrowserClient() || !isUuid(programId)) {
      const optimistic: ProgramCommentItem = {
        id: `local-${Date.now()}`,
        body: text,
        created_at: new Date().toISOString(),
        authorName: currentUserRef.current?.name || "ゲスト",
      };
      setPrograms((prev) =>
        prev.map((p) =>
          p.id === programId
            ? { ...p, danmuSamples: [text, ...p.danmuSamples.slice(0, 8)] }
            : p
        )
      );
      return optimistic;
    }

    try {
      const res = await fetchWithAuth("/api/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          programId,
          body: text,
        }),
      });
      if (!res.ok) {
        return null;
      }
      const data = (await res.json()) as {
        persisted?: boolean;
        comment?: ProgramCommentItem;
      };
      if (data.persisted && data.comment) {
        setPrograms((prev) =>
          prev.map((p) =>
            p.id === programId
              ? { ...p, danmuSamples: [text, ...p.danmuSamples.slice(0, 8)] }
              : p
          )
        );
        return data.comment;
      }
      return null;
    } catch {
      return null;
    }
  };

  const value = useMemo(
    () => ({
      accounts,
      currentUser,
      referrerName,
      referralSummary,
      isAuthLoading,
      isAccountsLoading,
      pendingReferralCode,
      pendingFreeInviteToken,
      isValidAdminFreeInvite,
      getAccessToken,
      fetchWithAuth,
      refreshAccount,
      requestProgramPlayback,
      reportVerifiedWatchHeartbeat,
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
      referrerName,
      referralSummary,
      isAuthLoading,
      isAccountsLoading,
      pendingReferralCode,
      pendingFreeInviteToken,
      isValidAdminFreeInvite,
      getAccessToken,
      fetchWithAuth,
      refreshAccount,
      requestProgramPlayback,
      reportVerifiedWatchHeartbeat,
      currentDeviceId,
      currentDeviceLabel,
      sessionConflict,
      deviceLimitError,
      claimCurrentSession,
      loginAs,
      loginByEmail,
      logout,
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
