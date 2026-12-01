export type RequiredRole = "viewer" | "player" | "referrer" | "admin";

export type SubscriptionStatus = "継続中" | "解約済" | "未契約";

export interface UserAccount {
  id: string;
  crmCode: string;
  name: string;
  email: string;
  // 1-ID Multi-Role Flags
  isPlayer: boolean;
  isReferrer: boolean;
  isAdmin: boolean;
  // Linked player profile ID (if isPlayer === true)
  playerProfileId?: string;
  // Referral tracking (immutable once assigned at signup)
  referralCode?: string;
  referredByUserId: string | null;
  // Billing & CRM fields
  subscriptionStatus: SubscriptionStatus;
  monthlyWatchMinutes: number;
  joinedDate: string;
  bankStatus: "登録済" | "未登録";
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

export const INITIAL_ACCOUNTS: UserAccount[] = [
  // Operator Admin (CRM)
  {
    id: "usr-admin-01",
    crmCode: "ADM-0001",
    name: "運営管理者",
    email: "admin@aiueo.tv",
    isPlayer: false,
    isReferrer: false,
    isAdmin: true,
    referredByUserId: null,
    subscriptionStatus: "未契約",
    monthlyWatchMinutes: 0,
    joinedDate: "2026-08-01",
    bankStatus: "登録済",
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
    monthlyWatchMinutes: 0,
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
    monthlyWatchMinutes: 142,
    joinedDate: "2026-09-02",
    bankStatus: "未登録",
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
    monthlyWatchMinutes: 98,
    joinedDate: "2026-10-10",
    bankStatus: "未登録",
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
    monthlyWatchMinutes: 85,
    joinedDate: "2026-11-29",
    bankStatus: "未登録",
  },
  {
    id: "usr-cus-07",
    crmCode: "CUS-1007",
    name: "小林 直樹",
    email: "n.kobayashi@example.jp",
    isPlayer: false,
    isReferrer: false,
    isAdmin: false,
    referredByUserId: "usr-ref-01",
    subscriptionStatus: "解約済",
    monthlyWatchMinutes: 12,
    joinedDate: "2026-08-14",
    bankStatus: "未登録",
  },
];
