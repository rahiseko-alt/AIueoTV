export type RequiredRole = "viewer" | "player" | "referrer" | "admin";

export type SubscriptionStatus = "継続中" | "支払い失敗" | "解約済" | "未契約";

export type FreeAccessType = "none" | "two_weeks" | "unlimited";

export type BillingSource = "none" | "stripe" | "manual_comp" | "manual_test";

export const FREE_ACCESS_LABELS: Record<FreeAccessType, string> = {
  none: "無し",
  two_weeks: "2週間",
  unlimited: "無期限",
};

export const MAX_DEVICES_PER_ACCOUNT = 2;

export const FREE_MEMBER_MONTHLY_WATCH_LIMIT_MINUTES = 600; // 月10時間

export const TWO_WEEKS_MS = 14 * 24 * 60 * 60 * 1000;

export interface UserDeviceRecord {
  deviceId: string;
  deviceLabel: string;
  firstSeenAt: string;
  lastSeenAt: string;
  ipHash?: string | null;
}

export interface UserSessionSummary {
  activeSessionId?: string | null;
  hasActiveSession?: boolean;
  activeDeviceId?: string | null;
  activeDeviceLabel?: string | null;
  lastHeartbeatAt?: string | null;
  switchCount24h: number;
  suspiciousSharingFlag: boolean;
}

export interface UserAccount {
  id: string;
  crmCode: string;
  name: string;
  email: string;
  avatarUrl?: string | null;
  // 1-ID Multi-Role Flags
  isPlayer: boolean;
  isReferrer: boolean;
  isAdmin: boolean;
  // Linked player profile ID (if isPlayer === true)
  playerProfileId?: string;
  // Referral tracking (immutable once assigned at signup)
  referralCode?: string;
  referredByUserId: string | null;
  // Billing & Free Access (支払無し権限: 無し / 2週間 / 無期限)
  subscriptionStatus: SubscriptionStatus;
  billingSource?: BillingSource;
  freeAccessType: FreeAccessType;
  freeAccessExpiresAt: string | null;
  /** 原則 false（非カウント）。true にすると無料視聴分もプレイヤー報酬の有効視聴時間に算入 */
  countFreeWatchForPayout: boolean;
  monthlyWatchMinutes: number;
  joinedDate: string;
  bankStatus: "登録済" | "未登録";
  // Anti-sharing & device registry (最大2台 + 同時接続監視)
  registeredDevices?: UserDeviceRecord[];
  sessionSummary?: UserSessionSummary;
}

export function computeTwoWeekExpiryIso(from: Date = new Date()): string {
  return new Date(from.getTime() + TWO_WEEKS_MS).toISOString();
}

export function isFreeAccessActive(user: UserAccount | null, nowMs: number = Date.now()): boolean {
  if (!user) return false;
  if (user.freeAccessType === "unlimited") return true;
  if (user.freeAccessType === "two_weeks") {
    if (!user.freeAccessExpiresAt) return false;
    const exp = Date.parse(user.freeAccessExpiresAt);
    return Number.isFinite(exp) && exp > nowMs;
  }
  return false;
}

export function getFreeAccessRemainingDays(user: UserAccount | null, nowMs: number = Date.now()): number {
  if (!user || user.freeAccessType !== "two_weeks" || !user.freeAccessExpiresAt) return 0;
  const exp = Date.parse(user.freeAccessExpiresAt);
  if (!Number.isFinite(exp) || exp <= nowMs) return 0;
  return Math.max(1, Math.ceil((exp - nowMs) / (24 * 60 * 60 * 1000)));
}

export function getWatchBillingMode(
  user: UserAccount | null,
  nowMs: number = Date.now()
): "paid" | "free" | "locked" {
  if (!user) return "locked";
  if (user.subscriptionStatus === "継続中") return "paid";
  if (isFreeAccessActive(user, nowMs)) return "free";
  return "locked";
}

export function hasWatchAccess(user: UserAccount | null, nowMs: number = Date.now()): boolean {
  return getWatchBillingMode(user, nowMs) !== "locked";
}

export function isWatchCountedForPayout(
  user: UserAccount | null,
  nowMs: number = Date.now()
): boolean {
  const mode = getWatchBillingMode(user, nowMs);
  if (mode === "paid") return true;
  if (mode === "free") return Boolean(user?.countFreeWatchForPayout);
  return false;
}

export function getAccountAccessSummary(
  user: UserAccount,
  nowMs: number = Date.now()
): { label: string; shortLabel: string; tone: "paid" | "free" | "expired" | "none" } {
  if (user.subscriptionStatus === "継続中") {
    return {
      label: "見放題プラン利用中（月額 ¥1,000）",
      shortLabel: "見放題（有料）",
      tone: "paid",
    };
  }
  if (user.freeAccessType === "unlimited") {
    return {
      label: "無料視聴権限（無期限・支払不要）",
      shortLabel: "無料（無期限）",
      tone: "free",
    };
  }
  if (user.freeAccessType === "two_weeks") {
    const remaining = getFreeAccessRemainingDays(user, nowMs);
    if (remaining > 0) {
      return {
        label: `2週間無料視聴中（残り ${remaining}日）`,
        shortLabel: `無料（残${remaining}日）`,
        tone: "free",
      };
    }
    return {
      label: "2週間無料期間が終了しました",
      shortLabel: "無料期限切れ",
      tone: "expired",
    };
  }
  if (user.subscriptionStatus === "支払い失敗") {
    return {
      label: "お支払い失敗（再請求中・視聴一時停止）",
      shortLabel: "支払い失敗",
      tone: "expired",
    };
  }
  if (user.subscriptionStatus === "解約済") {
    return {
      label: "プラン解約済（視聴ロック中）",
      shortLabel: "解約済",
      tone: "expired",
    };
  }
  return {
    label: "無料アカウント（視聴権限なし）",
    shortLabel: "未契約",
    tone: "none",
  };
}

export function hasRole(user: UserAccount | null, role: RequiredRole): boolean {
  if (!user) return false;
  if (role === "viewer") return true;
  if (role === "player") return user.isPlayer || user.isAdmin;
  if (role === "referrer") return user.isReferrer || user.isAdmin;
  if (role === "admin") return user.isAdmin;
  return false;
}

export function getRoleBadges(user: UserAccount): string[] {
  const badges: string[] = [];
  if (user.isAdmin) badges.push("運営");
  if (user.isPlayer) badges.push("プレイヤー");
  if (user.isReferrer) badges.push("紹介者");
  if (badges.length === 0) badges.push("視聴者");
  return badges;
}

/** 保有する権利を「運営 + プレイヤー + 紹介者 + 視聴者」の形で返す（視聴者は全員に付く） */
export function getLicenseText(user: UserAccount): string {
  const parts: string[] = [];
  if (user.isAdmin) parts.push("運営");
  if (user.isPlayer) parts.push("プレイヤー");
  if (user.isReferrer) parts.push("紹介者");
  parts.push("視聴者");
  return `ライセンス：${parts.join(" + ")}`;
}

const DEMO_11_DAYS_LATER = new Date(Date.now() + 11 * 24 * 60 * 60 * 1000).toISOString();
const DEMO_EXPIRED_2_DAYS_AGO = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();

export const INITIAL_ACCOUNTS: UserAccount[] = [
  // Operator Admin (CRM)
  {
    id: "usr-admin-01",
    crmCode: "ADM-0001",
    name: "運営管理者",
    email: "admin@aiueo.tv",
    isPlayer: false,
    isReferrer: true,
    isAdmin: true,
    referralCode: "admin-aiueo",
    referredByUserId: null,
    subscriptionStatus: "未契約",
    freeAccessType: "unlimited",
    freeAccessExpiresAt: null,
    countFreeWatchForPayout: false,
    monthlyWatchMinutes: 0,
    joinedDate: "2026-08-01",
    bankStatus: "登録済",
    registeredDevices: [
      {
        deviceId: "dev-admin-mac",
        deviceLabel: "macOS / Chrome",
        firstSeenAt: "2026-11-01T10:00:00.000Z",
        lastSeenAt: "2026-12-05T08:00:00.000Z",
      },
    ],
    sessionSummary: {
      activeDeviceId: "dev-admin-mac",
      activeDeviceLabel: "macOS / Chrome",
      lastHeartbeatAt: "2026-12-05T08:00:00.000Z",
      switchCount24h: 0,
      suspiciousSharingFlag: false,
    },
  },
  // Players (pl-01 ~ pl-05; pl-03 also holds Referrer role)
  {
    id: "usr-pl-01",
    crmCode: "PL-0001",
    name: "劇団ノーネーム・タカシ",
    email: "takashi@aiueo.tv",
    isPlayer: true,
    isReferrer: false,
    isAdmin: false,
    playerProfileId: "pl-01",
    referredByUserId: null,
    subscriptionStatus: "未契約",
    freeAccessType: "unlimited",
    freeAccessExpiresAt: null,
    countFreeWatchForPayout: false,
    monthlyWatchMinutes: 0,
    joinedDate: "2026-08-10",
    bankStatus: "登録済",
  },
  {
    id: "usr-pl-02",
    crmCode: "PL-0002",
    name: "深夜ラジオのミナミ",
    email: "minami@aiueo.tv",
    isPlayer: true,
    isReferrer: false,
    isAdmin: false,
    playerProfileId: "pl-02",
    referredByUserId: null,
    subscriptionStatus: "未契約",
    freeAccessType: "unlimited",
    freeAccessExpiresAt: null,
    countFreeWatchForPayout: false,
    monthlyWatchMinutes: 0,
    joinedDate: "2026-08-12",
    bankStatus: "登録済",
  },
  {
    id: "usr-pl-03",
    crmCode: "PL-0003",
    name: "町工場バンド『鉄と火花』",
    email: "ironspark@aiueo.tv",
    isPlayer: true,
    isReferrer: true,
    isAdmin: false,
    playerProfileId: "pl-03",
    referralCode: "ref-ironspark",
    referredByUserId: null,
    subscriptionStatus: "未契約",
    freeAccessType: "unlimited",
    freeAccessExpiresAt: null,
    countFreeWatchForPayout: false,
    monthlyWatchMinutes: 0,
    joinedDate: "2026-08-15",
    bankStatus: "登録済",
  },
  {
    id: "usr-pl-04",
    crmCode: "PL-0004",
    name: "料理研究見習い・ハルカ",
    email: "haruka@aiueo.tv",
    isPlayer: true,
    isReferrer: false,
    isAdmin: false,
    playerProfileId: "pl-04",
    referredByUserId: null,
    subscriptionStatus: "未契約",
    freeAccessType: "unlimited",
    freeAccessExpiresAt: null,
    countFreeWatchForPayout: false,
    monthlyWatchMinutes: 0,
    joinedDate: "2026-09-01",
    bankStatus: "登録済",
  },
  {
    id: "usr-pl-05",
    crmCode: "PL-0005",
    name: "路地裏マジック・KEN",
    email: "ken@aiueo.tv",
    isPlayer: true,
    isReferrer: false,
    isAdmin: false,
    playerProfileId: "pl-05",
    referredByUserId: null,
    subscriptionStatus: "未契約",
    freeAccessType: "unlimited",
    freeAccessExpiresAt: null,
    countFreeWatchForPayout: false,
    monthlyWatchMinutes: 0,
    joinedDate: "2026-09-05",
    bankStatus: "登録済",
  },
  // Referrer-only partners
  {
    id: "usr-ref-01",
    crmCode: "REF-0001",
    name: "鈴木 アオイ",
    email: "aoi.suzuki@example.jp",
    isPlayer: false,
    isReferrer: true,
    isAdmin: false,
    referralCode: "intro-suzuki",
    referredByUserId: null,
    subscriptionStatus: "未契約",
    freeAccessType: "two_weeks",
    freeAccessExpiresAt: DEMO_11_DAYS_LATER,
    countFreeWatchForPayout: false,
    monthlyWatchMinutes: 25,
    joinedDate: "2026-08-20",
    bankStatus: "登録済",
  },
  {
    id: "usr-ref-02",
    crmCode: "REF-0002",
    name: "田中 キュレーター",
    email: "tanaka.c@example.jp",
    isPlayer: false,
    isReferrer: true,
    isAdmin: false,
    referralCode: "intro-tanaka",
    referredByUserId: null,
    subscriptionStatus: "未契約",
    freeAccessType: "none",
    freeAccessExpiresAt: null,
    countFreeWatchForPayout: false,
    monthlyWatchMinutes: 0,
    joinedDate: "2026-09-10",
    bankStatus: "登録済",
  },
  // Paid Viewers (Customers in CRM)
  {
    id: "usr-cus-01",
    crmCode: "CUS-1001",
    name: "佐藤 健太",
    email: "k.sato@example.jp",
    isPlayer: false,
    isReferrer: false,
    isAdmin: false,
    referredByUserId: "usr-ref-01",
    subscriptionStatus: "継続中",
    freeAccessType: "none",
    freeAccessExpiresAt: null,
    countFreeWatchForPayout: false,
    monthlyWatchMinutes: 142,
    joinedDate: "2026-09-02",
    bankStatus: "未登録",
    registeredDevices: [
      {
        deviceId: "dev-cus01-iphone",
        deviceLabel: "iPhone / Safari",
        firstSeenAt: "2026-10-01T12:00:00.000Z",
        lastSeenAt: "2026-12-04T22:15:00.000Z",
      },
    ],
    sessionSummary: {
      activeDeviceId: "dev-cus01-iphone",
      activeDeviceLabel: "iPhone / Safari",
      lastHeartbeatAt: "2026-12-04T22:15:00.000Z",
      switchCount24h: 1,
      suspiciousSharingFlag: false,
    },
  },
  {
    id: "usr-cus-02",
    crmCode: "CUS-1002",
    name: "高橋 翔",
    email: "sho.takahashi@example.jp",
    isPlayer: false,
    isReferrer: false,
    isAdmin: false,
    referredByUserId: "usr-pl-03",
    subscriptionStatus: "継続中",
    freeAccessType: "none",
    freeAccessExpiresAt: null,
    countFreeWatchForPayout: false,
    monthlyWatchMinutes: 98,
    joinedDate: "2026-10-10",
    bankStatus: "未登録",
    registeredDevices: [
      {
        deviceId: "dev-cus02-ios",
        deviceLabel: "iPhone / Safari",
        firstSeenAt: "2026-10-10T10:00:00.000Z",
        lastSeenAt: "2026-12-05T04:10:00.000Z",
      },
      {
        deviceId: "dev-cus02-win",
        deviceLabel: "Windows / Chrome",
        firstSeenAt: "2026-11-28T18:30:00.000Z",
        lastSeenAt: "2026-12-05T06:45:00.000Z",
      },
    ],
    sessionSummary: {
      activeDeviceId: "dev-cus02-win",
      activeDeviceLabel: "Windows / Chrome",
      lastHeartbeatAt: "2026-12-05T06:45:00.000Z",
      switchCount24h: 5,
      suspiciousSharingFlag: true,
    },
  },
  {
    id: "usr-cus-03",
    crmCode: "CUS-1003",
    name: "山本 彩花",
    email: "ayaka.y@example.jp",
    isPlayer: false,
    isReferrer: false,
    isAdmin: false,
    referredByUserId: null,
    subscriptionStatus: "継続中",
    freeAccessType: "none",
    freeAccessExpiresAt: null,
    countFreeWatchForPayout: false,
    monthlyWatchMinutes: 215,
    joinedDate: "2026-10-19",
    bankStatus: "未登録",
  },
  {
    id: "usr-cus-04",
    crmCode: "CUS-1004",
    name: "伊藤 美咲",
    email: "misaki.ito@example.jp",
    isPlayer: false,
    isReferrer: false,
    isAdmin: false,
    referredByUserId: "usr-ref-01",
    subscriptionStatus: "継続中",
    freeAccessType: "none",
    freeAccessExpiresAt: null,
    countFreeWatchForPayout: false,
    monthlyWatchMinutes: 64,
    joinedDate: "2026-11-18",
    bankStatus: "未登録",
  },
  {
    id: "usr-cus-05",
    crmCode: "CUS-1005",
    name: "渡辺 裕太",
    email: "y.watanabe@example.jp",
    isPlayer: false,
    isReferrer: false,
    isAdmin: false,
    referredByUserId: "usr-ref-02",
    subscriptionStatus: "継続中",
    freeAccessType: "none",
    freeAccessExpiresAt: null,
    countFreeWatchForPayout: false,
    monthlyWatchMinutes: 110,
    joinedDate: "2026-11-24",
    bankStatus: "未登録",
  },
  {
    id: "usr-cus-06",
    crmCode: "CUS-1006",
    name: "中村 恒一",
    email: "k.nakamura@example.jp",
    isPlayer: false,
    isReferrer: false,
    isAdmin: false,
    referredByUserId: null,
    subscriptionStatus: "継続中",
    freeAccessType: "none",
    freeAccessExpiresAt: null,
    countFreeWatchForPayout: false,
    monthlyWatchMinutes: 85,
    joinedDate: "2026-11-29",
    bankStatus: "未登録",
  },
  {
    id: "usr-cus-07",
    crmCode: "CUS-1007",
    name: "小林 蓮",
    email: "ren.k@example.jp",
    isPlayer: false,
    isReferrer: false,
    isAdmin: false,
    referredByUserId: "usr-ref-01",
    subscriptionStatus: "解約済",
    freeAccessType: "two_weeks",
    freeAccessExpiresAt: DEMO_EXPIRED_2_DAYS_AGO,
    countFreeWatchForPayout: false,
    monthlyWatchMinutes: 0,
    joinedDate: "2026-09-12",
    bankStatus: "未登録",
  },
];
