export interface PlayerProfile {
  id: string;
  name: string;
  handle: string;
  roleTitle: string;
  avatarColor: string;
  bio: string;
  followerCount: number; // まだ売れていない段階のリアルな数値
  joinedStep: string;
}

export interface ProgramItem {
  id: string;
  title: string;
  subtitle: string;
  playerId: string;
  playerName: string;
  playerRole: string;
  category: "バラエティ・企画" | "トーク・深掘り" | "音楽・パフォーマンス" | "ドキュメンタリー" | "スキル・実践";
  durationMinutes: number;
  previewHook: string;
  completionRate: number; // 完走率（無名でも面白い番組を発掘する指標）
  totalWatchMinutes: number;
  gradientBg: string;
  accentColor: string;
  tags: string[];
  danmuSamples: string[];
  isNewChallenger?: boolean;
}

export interface ReferralRecord {
  id: string;
  viewerName: string;
  entryProgramTitle: string;
  referrerId: string;
  referrerName: string;
  joinedDate: string;
  status: "継続課金中" | "今月新規";
  monthlyFee: number; // 1000
  playerPoolCut: number; // 600
  referrerCut: number; // 200
  operatorCut: number; // 200
  monthsActive: number;
}

export const INITIAL_PLAYERS: PlayerProfile[] = [
  {
    id: "pl-01",
    name: "劇団ノーネーム・タカシ",
    handle: "@takashi_noname",
    roleTitle: "小劇場コント作家 / プレイヤー",
    avatarColor: "#FF4D4D",
    bio: "下北沢で観客15人のコントライブを続ける31歳。テレビには出られない尖った企画コントを週2本配信中。",
    followerCount: 142,
    joinedStep: "第1期チャレンジャー",
  },
  {
    id: "pl-02",
    name: "深夜ラジオのミナミ",
    handle: "@minami_nightwave",
    roleTitle: "インディーズ語り手 / プレイヤー",
    avatarColor: "#38BDF8",
    bio: "まだ何者でもない若者たちのリアルな夜を取材するドキュメンタリー＆独り語り番組。",
    followerCount: 89,
    joinedStep: "第1期チャレンジャー",
  },
  {
    id: "pl-03",
    name: "町工場バンド『鉄と火花』",
    handle: "@iron_spark_band",
    roleTitle: "実演ライブ＆制作密着 / プレイヤー",
    avatarColor: "#F59E0B",
    bio: "昼は東大阪の旋盤工、夜はガレージロック。工場の音をサンプリングした楽曲制作の裏側を番組化。",
    followerCount: 215,
    joinedStep: "第1期チャレンジャー",
  },
  {
    id: "pl-04",
    name: "料理研究見習い・ハルカ",
    handle: "@haruka_300yen",
    roleTitle: "限界突破レシピ / プレイヤー",
    avatarColor: "#10B981",
    bio: "原価150円で居酒屋超えの一品を作る実験料理バラエティ。失敗も含めてノーカットで公開。",
    followerCount: 64,
    joinedStep: "今月参加チャレンジャー",
  },
  {
    id: "pl-05",
    name: "路地裏マジック・KEN",
    handle: "@ken_streetmagic",
    roleTitle: "クロースアップ奇術 / プレイヤー",
    avatarColor: "#A855F7",
    bio: "タネ明かしなし、CGなし。居酒屋のカウンターだけで人を驚かせる超至近距離ストリートマジック番組。",
    followerCount: 118,
    joinedStep: "第1期チャレンジャー",
  },
];

export const INITIAL_PROGRAMS: ProgramItem[] = [
  {
    id: "prog-01",
    title: "売れない芸人3人が予算3,000円で24時間テレビを完全再現してみた",
    subtitle: "第1話：マラソンランナーが開始15分で銭湯に入った理由",
    playerId: "pl-01",
    playerName: "劇団ノーネーム・タカシ",
    playerRole: "小劇場コント作家",
    category: "バラエティ・企画",
    durationMinutes: 24,
    previewHook: "「武道館は借りられないので、アパートの6畳間を黄色いTシャツで埋め尽くしました」",
    completionRate: 94,
    totalWatchMinutes: 1840,
    gradientBg: "linear-gradient(135deg, #1e1b4b 0%, #7f1d1d 55%, #f97316 100%)",
    accentColor: "#F97316",
    tags: ["インディーズ企画", "完走率94%", "30秒無料プレビュー"],
    danmuSamples: [
      "開始30秒で腹筋崩壊したwww",
      "これで月額1000円の元とれた",
      "紹介リンクで友達3人呼んできた！",
      "600円枠ぜんぶタカシさんに届け！",
      "地上波より攻めてて最高",
    ],
    isNewChallenger: true,
  },
  {
    id: "prog-02",
    title: "終電後の高円寺で「今年一番の後悔」を100人に聞く夜",
    subtitle: "EP.04：夢を諦める前夜のバンドマンが語った本音",
    playerId: "pl-02",
    playerName: "深夜ラジオのミナミ",
    playerRole: "インディーズ語り手",
    category: "ドキュメンタリー",
    durationMinutes: 18,
    previewHook: "「最後にステージに立つ明日、客席には誰も来ないかもしれない。でも…」",
    completionRate: 91,
    totalWatchMinutes: 1420,
    gradientBg: "linear-gradient(135deg, #090d16 0%, #0f172a 50%, #0284c7 100%)",
    accentColor: "#38BDF8",
    tags: ["深夜ドキュメンタリー", "高完走率", "作業用にも"],
    danmuSamples: [
      "声が良すぎる、深夜2時に刺さる",
      "無名の人たちの熱量がリアル",
      "こういう番組が見たかった",
      "ミナミさんの番組もっと伸びろ！",
    ],
    isNewChallenger: true,
  },
  {
    id: "prog-03",
    title: "旋盤と溶接の火花だけでBPM140のロック曲を作る密着ドキュメント",
    subtitle: "工場長にバレずに夜間工場でMV撮影までやり切る3日間",
    playerId: "pl-03",
    playerName: "町工場バンド『鉄と火花』",
    playerRole: "実演ライブ＆制作密着",
    category: "音楽・パフォーマンス",
    durationMinutes: 21,
    previewHook: "「鉄を削るキーンという高音、実はF#のコードに完璧にハモるんです」",
    completionRate: 89,
    totalWatchMinutes: 1650,
    gradientBg: "linear-gradient(135deg, #1c1917 0%, #78350f 55%, #f59e0b 100%)",
    accentColor: "#F59E0B",
    tags: ["音楽制作", "東大阪発", "熱量MAX"],
    danmuSamples: [
      "工場の音が楽器になる瞬間鳥肌！！",
      "サビの疾走感えぐい",
      "Xで紹介リンク貼ったら2人入会してくれた！",
      "日本のインディーズまだ捨てたもんじゃない",
    ],
  },
  {
    id: "prog-04",
    title: "所持金150円・コンビニ食材3つで『ミシュラン風コース料理』錬金術",
    subtitle: "第2回：うまい棒と豆腐がフレンチの前菜に化ける瞬間",
    playerId: "pl-04",
    playerName: "料理研究見習い・ハルカ",
    playerRole: "限界突破レシピ",
    category: "スキル・実践",
    durationMinutes: 15,
    previewHook: "「まず、うまい棒を粉砕して焦がしバターで炒めます。笑わないで見ててください！」",
    completionRate: 96,
    totalWatchMinutes: 980,
    gradientBg: "linear-gradient(135deg, #064e3b 0%, #047857 50%, #34d399 100%)",
    accentColor: "#10B981",
    tags: ["参加初月チャレンジャー", "完走率No.1", "今すぐ試せる"],
    danmuSamples: [
      "本当に美味そうで夜中に飯テロされた",
      "ハルカちゃん喋りのテンポ最高！",
      "フォロワー60人とは思えないクオリティ",
    ],
    isNewChallenger: true,
  },
  {
    id: "prog-05",
    title: "初対面の観客から借りたレシートの合計金額を1円単位で書き換える夜",
    subtitle: "仕込みゼロ・1カメノーカットで挑む居酒屋ストリート奇術",
    playerId: "pl-05",
    playerName: "路地裏マジック・KEN",
    playerRole: "クロースアップ奇術",
    category: "トーク・深掘り",
    durationMinutes: 19,
    previewHook: "「0.5倍速で再生しても構いません。どの瞬間にインクが変わったか当ててみてください」",
    completionRate: 92,
    totalWatchMinutes: 1310,
    gradientBg: "linear-gradient(135deg, #2e1065 0%, #581c87 55%, #c084fc 100%)",
    accentColor: "#C084FC",
    tags: ["ノーカット1カメ", "リピート視聴率1位", "SNS拡散向き"],
    danmuSamples: [
      "3回巻き戻したけど全く分からん！？",
      "これ30秒プレビューだけで友達釣れるぞ",
      "紹介コンバージョン率一番高い番組！",
    ],
  },
];

export const INITIAL_REFERRAL_RECORDS: ReferralRecord[] = [
  {
    id: "ref-101",
    viewerName: "佐藤 健太（視聴者）",
    entryProgramTitle: "売れない芸人3人が予算3,000円で24時間テレビを完全再現してみた",
    referrerId: "intro-suzuki",
    referrerName: "鈴木 アオイ（紹介専門メンバー）",
    joinedDate: "2026-11-02",
    status: "継続課金中",
    monthlyFee: 1000,
    playerPoolCut: 600,
    referrerCut: 200,
    operatorCut: 200,
    monthsActive: 3,
  },
  {
    id: "ref-102",
    viewerName: "高橋 翔（視聴者）",
    entryProgramTitle: "旋盤と溶接の火花だけでBPM140のロック曲を作る密着ドキュメント",
    referrerId: "pl-03",
    referrerName: "町工場バンド『鉄と火花』（プレイヤー兼紹介者）",
    joinedDate: "2026-11-10",
    status: "継続課金中",
    monthlyFee: 1000,
    playerPoolCut: 600,
    referrerCut: 200,
    operatorCut: 200,
    monthsActive: 2,
  },
  {
    id: "ref-103",
    viewerName: "伊藤 美咲（視聴者）",
    entryProgramTitle: "終電後の高円寺で「今年一番の後悔」を100人に聞く夜",
    referrerId: "intro-suzuki",
    referrerName: "鈴木 アオイ（紹介専門メンバー）",
    joinedDate: "2026-11-18",
    status: "今月新規",
    monthlyFee: 1000,
    playerPoolCut: 600,
    referrerCut: 200,
    operatorCut: 200,
    monthsActive: 1,
  },
  {
    id: "ref-104",
    viewerName: "渡辺 裕太（視聴者）",
    entryProgramTitle: "初対面の観客から借りたレシートの合計金額を1円単位で書き換える夜",
    referrerId: "intro-tanaka",
    referrerName: "田中 キュレーター（紹介専門メンバー）",
    joinedDate: "2026-11-24",
    status: "今月新規",
    monthlyFee: 1000,
    playerPoolCut: 600,
    referrerCut: 200,
    operatorCut: 200,
    monthsActive: 1,
  },
];

export const GLOBAL_BENCHMARKS = [
  {
    name: "SoundCloud (Fan-Powered Royalties)",
    country: "ドイツ / アメリカ",
    category: "UCPS（ユーザー単位収益分配）",
    metric: "無名〜中堅層の収益 +20〜30%（最大2倍）",
    insight:
      "全会員の会費を1つの巨大な釜（Pro-Rata）に入れると、有名人が無名プレイヤーのファンの会費まで吸い上げてしまう。視聴者1人ごとの600円を『その視聴者が見た番組の視聴時間比率』だけで分けるUCPS方式が、無名プレイヤーが自力でファンを呼ぶ最強の動機になる。",
    appliedTo: "プレイヤー60%（600円）の分配アルゴリズム",
  },
  {
    name: "Nebula",
    country: "アメリカ",
    category: "インディーズ共同サブスク配信",
    metric: "有料会員65万人超・売上50%を視聴時間按分",
    insight:
      "YouTubeのアルゴリズムや広告審査に頼らず、クリエイター同士が共同で『場』を持ち、視聴時間（Watch Time）ベースでサブスク収益を分配。再生回数ではなく『視聴時間』を基準にすることで釣りサムネを排除。",
    appliedTo: "視聴履歴の記録単位（秒・分単位の視聴時間計測）",
  },
  {
    name: "Dropout.tv (旧CollegeHumor)",
    country: "アメリカ",
    category: "インディーズ番組SVOD＋切り抜き導線",
    metric: "広告費ほぼゼロで有料会員100万人突破（月額$6.99）",
    insight:
      "無名番組が新規客を獲得する最大の武器は『30〜60秒の無料ハイライト（Clip Economy）』。SNSで30秒の無料プレビューを見せて笑わせ、そのまま紹介リンク付きで月額本編へ誘導する導線で爆発的に成長。",
    appliedTo: "30秒無料プレビュー再生＋紹介リンク一体型プレイヤーUI",
  },
  {
    name: "Whop & Skool",
    country: "アメリカ",
    category: "ネイティブ紹介ループ＆継続報酬",
    metric: "紹介継続報酬 20〜40%・1クリック紹介リンク生成",
    insight:
      "外部アフィリエイトASPを使わず、プラットフォーム標準機能として全番組カードに『1タップで紹介リンク発行（毎月20%継続）』を内蔵。番組を持たない紹介専門メンバーも、プレイヤー自身も即座に集客エンジンになれる。",
    appliedTo: "紹介者20%（200円）のワンタップ紹介リンク＆継続報酬台帳",
  },
  {
    name: "Bilibili（ビリビリ）",
    country: "中国",
    category: "録画番組先行＋弾幕による過疎感ゼロUI",
    metric: "MAU 3.4億人・新人クリエイター発掘率トップクラス",
    insight:
      "まだ売れていない人がいきなり生配信をすると『同時視聴0人』の過疎部屋になり心が折れる。まずは『録画番組（オンデマンド）』として棚を揃え、画面上に応援コメント（弾幕）が流れるUIにすることで、少人数でも圧倒的な熱量と盛り上がりを作れる。",
    appliedTo: "立ち上げステップ3『番組を揃えてから客を呼ぶ』録画先行＋弾幕UI",
  },
];
