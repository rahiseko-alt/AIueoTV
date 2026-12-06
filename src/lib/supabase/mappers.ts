import type {
  FreeAccessType,
  SubscriptionStatus,
  UserAccount,
  UserDeviceRecord,
  UserSessionSummary,
} from "@/lib/rbac";
import type { ProgramItem } from "@/data/platformData";

export interface ProfileRow {
  id: string;
  email: string;
  display_name: string;
  avatar_url?: string | null;
  is_player: boolean;
  is_referrer: boolean;
  is_admin: boolean;
  referral_code: string | null;
  referred_by_user_id: string | null;
  subscription_status: string;
  free_access_type?: string | null;
  free_access_expires_at?: string | null;
  count_free_watch_for_payout?: boolean | null;
  bank_status: string;
  joined_at: string;
}

export interface ProgramRow {
  id: string;
  player_id: string;
  title: string;
  video_url: string;
  thumbnail_url: string | null;
  duration_seconds: number;
  is_published: boolean;
  created_at: string;
}

const DEFAULT_THUMB_URL =
  "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=900&q=85";

export function getCurrentBillingMonthJst(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
  })
    .format(new Date())
    .slice(0, 7);
}

export function mapProgramRowToProgramItem(
  row: ProgramRow,
  playerName: string,
  totalWatchMinutes = 0,
  freeWatchMinutes = 0
): ProgramItem {
  const sec = Math.max(1, Math.round(row.duration_seconds || 60));
  const mins = Math.floor(sec / 60);
  const remSec = sec % 60;
  const thumb = row.thumbnail_url || DEFAULT_THUMB_URL;

  return {
    id: row.id,
    title: row.title,
    englishLogoTitle: row.title.slice(0, 18).toUpperCase(),
    subtitle: playerName,
    playerId: row.player_id,
    playerName,
    playerRole: "プレイヤー",
    category: "バラエティ・企画",
    durationMinutes: Math.max(1, Math.round(sec / 60)),
    durationTimestamp: `${String(mins).padStart(2, "0")}:${String(remSec).padStart(2, "0")}`,
    seasonsCount: "1 season",
    previewHook: playerName,
    completionRate: 95,
    totalWatchMinutes,
    freeWatchMinutes,
    thumbnailUrl: thumb,
    posterUrl: thumb,
    heroBannerUrl: thumb,
    videoUrl: row.video_url,
    gradientBg: "linear-gradient(135deg, #141414 0%, #262626 100%)",
    accentColor: "#feea3b",
    tags: ["New"],
    danmuSamples: [],
    isNewRelease: true,
    hasNewEpisodeBadge: true,
  };
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_REGEX.test(value);
}

export function dbStatusToApp(status: string): SubscriptionStatus {
  if (status === "active") return "継続中";
  if (status === "canceled" || status === "past_due") return "解約済";
  return "未契約";
}

export function appStatusToDb(
  status: SubscriptionStatus
): "active" | "canceled" | "none" {
  if (status === "継続中") return "active";
  if (status === "解約済") return "canceled";
  return "none";
}

export function dbFreeAccessToApp(value: string | null | undefined): FreeAccessType {
  if (value === "unlimited") return "unlimited";
  if (value === "two_weeks") return "two_weeks";
  return "none";
}

export function mapProfileRowToUserAccount(
  row: ProfileRow,
  extras?: {
    registeredDevices?: UserDeviceRecord[];
    sessionSummary?: UserSessionSummary;
  }
): UserAccount {
  return {
    id: row.id,
    crmCode: `USR-${row.id.slice(0, 6).toUpperCase()}`,
    name: row.display_name || row.email.split("@")[0] || "ユーザー",
    email: row.email,
    avatarUrl: row.avatar_url ?? null,
    isPlayer: Boolean(row.is_player),
    isReferrer: Boolean(row.is_referrer),
    isAdmin: Boolean(row.is_admin),
    referralCode: row.referral_code ?? undefined,
    referredByUserId: row.referred_by_user_id ?? null,
    subscriptionStatus: dbStatusToApp(row.subscription_status),
    freeAccessType: dbFreeAccessToApp(row.free_access_type),
    freeAccessExpiresAt: row.free_access_expires_at ?? null,
    countFreeWatchForPayout: Boolean(row.count_free_watch_for_payout),
    monthlyWatchMinutes: 0,
    joinedDate: String(row.joined_at || new Date().toISOString()).slice(0, 10),
    bankStatus: row.bank_status === "registered" ? "登録済" : "未登録",
    ...(extras?.registeredDevices ? { registeredDevices: extras.registeredDevices } : {}),
    ...(extras?.sessionSummary ? { sessionSummary: extras.sessionSummary } : {}),
  };
}
