import type { SubscriptionStatus, UserAccount } from "@/lib/rbac";

export interface ProfileRow {
  id: string;
  email: string;
  display_name: string;
  is_player: boolean;
  is_referrer: boolean;
  is_admin: boolean;
  referral_code: string | null;
  referred_by_user_id: string | null;
  subscription_status: string;
  bank_status: string;
  joined_at: string;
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

export function mapProfileRowToUserAccount(row: ProfileRow): UserAccount {
  return {
    id: row.id,
    crmCode: `USR-${row.id.slice(0, 6).toUpperCase()}`,
    name: row.display_name || row.email.split("@")[0] || "ユーザー",
    email: row.email,
    isPlayer: Boolean(row.is_player),
    isReferrer: Boolean(row.is_referrer),
    isAdmin: Boolean(row.is_admin),
    referralCode: row.referral_code ?? undefined,
    referredByUserId: row.referred_by_user_id ?? null,
    subscriptionStatus: dbStatusToApp(row.subscription_status),
    monthlyWatchMinutes: 0,
    joinedDate: String(row.joined_at || new Date().toISOString()).slice(0, 10),
    bankStatus: row.bank_status === "registered" ? "登録済" : "未登録",
  };
}
