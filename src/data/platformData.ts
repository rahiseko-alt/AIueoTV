export interface PlayerProfile {
  id: string;
  name: string;
  handle: string;
  roleTitle: string;
  avatarColor: string;
  bio: string;
  followerCount: number;
  joinedStep: string;
}

export interface ProgramItem {
  id: string;
  title: string;
  englishLogoTitle?: string;
  subtitle: string;
  playerId: string;
  playerName: string;
  playerRole: string;
  category: "バラエティ・企画" | "トーク・深掘り" | "音楽・パフォーマンス" | "ドキュメンタリー" | "スキル・実践";
  durationMinutes: number;
  durationSeconds?: number;
  durationTimestamp: string; // e.g. "40:08"
  seasonsCount?: string; // e.g. "3 seasons"
  previewHook: string;
  completionRate: number;
  /** 報酬分配対象の有効視聴時間（分） */
  totalWatchMinutes: number;
  /** 報酬分配対象の有効視聴時間（秒） */
  validWatchSeconds?: number;
  /** 無料視聴（非カウント）の視聴時間（分） */
  freeWatchMinutes: number;
  /** 無料視聴（非カウント）の視聴時間（秒） */
  freeWatchSeconds?: number;
  thumbnailUrl: string; // 16:9 real photographic thumbnail
  posterUrl: string; // 2:3 tall vertical poster thumbnail
  heroBannerUrl: string; // Wide hero banner photograph
  videoUrl: string; // Real playable HTML5 MP4 video or embed URL
  gradientBg: string;
  accentColor: string;
  tags: string[];
  danmuSamples: string[];
  isNewRelease?: boolean;
  hasNewEpisodeBadge?: boolean;
  isDemo?: boolean;
}

export interface ReferralRecord {
  id: string;
  viewerName: string;
  entryProgramTitle: string;
  referrerId: string;
  referrerName: string;
  joinedDate: string;
  status: "継続課金中" | "今月新規";
  monthlyFee: number;
  playerPoolCut: number;
  referrerCut: number;
  operatorCut: number;
  monthsActive: number;
}

export const INITIAL_PLAYERS: PlayerProfile[] = [
  {
    id: "pl-01",
    name: "劇団ノーネーム・タカシ",
    handle: "@takashi_noname",
    roleTitle: "小劇場コント作家 / プレイヤー",
    avatarColor: "#feea3b",
    bio: "下北沢で観客15人のコントライブを続ける31歳。テレビには出られない尖った企画コントを週2本配信中。",
    followerCount: 142,
    joinedStep: "第1期プレイヤー",
  },
  {
    id: "pl-02",
    name: "深夜ラジオのミナミ",
    handle: "@minami_nightwave",
    roleTitle: "インディーズ語り手 / プレイヤー",
    avatarColor: "#38BDF8",
    bio: "まだ何者でもない若者たちのリアルな夜を取材するドキュメンタリー＆独り語り番組。",
    followerCount: 89,
    joinedStep: "第1期プレイヤー",
  },
  {
    id: "pl-03",
    name: "町工場バンド『鉄と火花』",
    handle: "@iron_spark_band",
    roleTitle: "実演ライブ＆制作密着 / プレイヤー",
    avatarColor: "#F59E0B",
    bio: "昼は東大阪の旋盤工、夜はガレージロック。工場の音をサンプリングした楽曲制作の裏側を番組化。",
    followerCount: 215,
    joinedStep: "第1期プレイヤー",
  },
  {
    id: "pl-04",
    name: "料理研究見習い・ハルカ",
    handle: "@haruka_300yen",
    roleTitle: "限界突破レシピ / プレイヤー",
    avatarColor: "#10B981",
    bio: "原価150円で居酒屋超えの一品を作る実験料理バラエティ。失敗も含めてノーカットで公開。",
    followerCount: 64,
    joinedStep: "今月参加プレイヤー",
  },
  {
    id: "pl-05",
    name: "路地裏マジック・KEN",
    handle: "@ken_streetmagic",
    roleTitle: "クロースアップ奇術 / プレイヤー",
    avatarColor: "#A855F7",
    bio: "タネ明かしなし、CGなし。居酒屋のカウンターだけで人を驚かせる超至近距離ストリートマジック番組。",
    followerCount: 118,
    joinedStep: "第1期プレイヤー",
  },
];

export const INITIAL_PROGRAMS: ProgramItem[] = [
  {
    id: "prog-01",
    title: "予算3,000円の24時間テレビ完全再現",
    englishLogoTitle: "SMARTYPANTS // 6畳間の武道館",
    subtitle: "第1話：マラソンランナーが開始15分で銭湯に入った理由",
    playerId: "pl-01",
    playerName: "劇団ノーネーム・タカシ",
    playerRole: "小劇場コント作家",
    category: "バラエティ・企画",
    durationMinutes: 40,
    durationTimestamp: "40:08",
    seasonsCount: "3 seasons",
    previewHook: "売れない芸人3人がアパートの6畳間を黄色いTシャツで埋め尽くし、予算3,000円で24時間生耐久企画に挑む。",
    completionRate: 94,
    totalWatchMinutes: 1840,
    freeWatchMinutes: 420,
    thumbnailUrl: "https://images.unsplash.com/photo-1514306191717-452ec28c7814?auto=format&fit=crop&w=900&q=85",
    posterUrl: "https://images.unsplash.com/photo-1507676184212-d03ab07a01bf?auto=format&fit=crop&w=700&q=85",
    heroBannerUrl: "https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?auto=format&fit=crop&w=1800&q=85",
    videoUrl: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4",
    gradientBg: "linear-gradient(135deg, #5c191e 0%, #7d2329 100%)",
    accentColor: "#feea3b",
    tags: ["New", "オリジナル企画"],
    danmuSamples: [
      "開始30秒で腹筋崩壊したwww",
      "これで月額1000円の元とれた",
      "紹介リンクで友達3人呼んできた！",
    ],
    isNewRelease: true,
    hasNewEpisodeBadge: true,
    isDemo: true,
  },
  {
    id: "prog-02",
    title: "終電後の高円寺で「今年一番の後悔」を聞く夜",
    englishLogoTitle: "MIDNIGHT CONFESSIONS",
    subtitle: "EP.04：夢を諦める前夜のバンドマンが語った本音",
    playerId: "pl-02",
    playerName: "深夜ラジオのミナミ",
    playerRole: "インディーズ語り手",
    category: "ドキュメンタリー",
    durationMinutes: 18,
    durationTimestamp: "18:16",
    seasonsCount: "2 seasons",
    previewHook: "終電を逃した高円寺の路地裏。まだ何者でもない若者たちにマイクを向け、誰にも言えなかった本音を記録する。",
    completionRate: 91,
    totalWatchMinutes: 1420,
    freeWatchMinutes: 310,
    thumbnailUrl: "https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?auto=format&fit=crop&w=900&q=85",
    posterUrl: "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=700&q=85",
    heroBannerUrl: "https://images.unsplash.com/photo-1470225620780-dba8ba36b745?auto=format&fit=crop&w=1800&q=85",
    videoUrl: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4",
    gradientBg: "linear-gradient(135deg, #090d16 0%, #0f172a 100%)",
    accentColor: "#feea3b",
    tags: ["New", "深夜ドキュメント"],
    danmuSamples: [
      "声が良すぎる、深夜2時に刺さる",
      "無名の人たちの熱量がリアル",
    ],
    isNewRelease: true,
    hasNewEpisodeBadge: true,
    isDemo: true,
  },
  {
    id: "prog-03",
    title: "旋盤と溶接の火花だけでBPM140のロックを作る",
    englishLogoTitle: "IRON & SPARKS",
    subtitle: "工場長にバレずに夜間工場でMV撮影までやり切る3日間",
    playerId: "pl-03",
    playerName: "町工場バンド『鉄と火花』",
    playerRole: "実演ライブ＆制作密着",
    category: "音楽・パフォーマンス",
    durationMinutes: 42,
    durationTimestamp: "42:38",
    seasonsCount: "1 season",
    previewHook: "東大阪の町工場。鉄を削る旋盤の高音とプレス機の重低音だけをサンプリングしてロックナンバーを完成させる。",
    completionRate: 89,
    totalWatchMinutes: 1650,
    freeWatchMinutes: 380,
    thumbnailUrl: "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=900&q=85",
    posterUrl: "https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?auto=format&fit=crop&w=700&q=85",
    heroBannerUrl: "https://images.unsplash.com/photo-1501386761578-eac5c94b800a?auto=format&fit=crop&w=1800&q=85",
    videoUrl: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4",
    gradientBg: "linear-gradient(135deg, #1c1917 0%, #78350f 100%)",
    accentColor: "#feea3b",
    tags: ["New", "音楽密着"],
    danmuSamples: [
      "工場の音が楽器になる瞬間鳥肌！！",
      "サビの疾走感えぐい",
    ],
    isNewRelease: true,
    hasNewEpisodeBadge: false,
    isDemo: true,
  },
  {
    id: "prog-04",
    title: "所持金150円・コンビニ食材3つで三ツ星フレンチ",
    englishLogoTitle: "150 YEN BISTRO",
    subtitle: "第2回：うまい棒と豆腐がフレンチの前菜に化ける瞬間",
    playerId: "pl-04",
    playerName: "料理研究見習い・ハルカ",
    playerRole: "限界突破レシピ",
    category: "スキル・実践",
    durationMinutes: 15,
    durationTimestamp: "15:29",
    seasonsCount: "5 seasons",
    previewHook: "原価150円以内・コンビニで買える食材3つだけを使い、本格フレンチのコース前菜をノーカットで再現する。",
    completionRate: 96,
    totalWatchMinutes: 980,
    freeWatchMinutes: 215,
    thumbnailUrl: "https://images.unsplash.com/photo-1556910103-1c02745aae4d?auto=format&fit=crop&w=900&q=85",
    posterUrl: "https://images.unsplash.com/photo-1577219491135-ce391730fb2c?auto=format&fit=crop&w=700&q=85",
    heroBannerUrl: "https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=1800&q=85",
    videoUrl: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoy.mp4",
    gradientBg: "linear-gradient(135deg, #064e3b 0%, #047857 100%)",
    accentColor: "#feea3b",
    tags: ["完走率No.1"],
    danmuSamples: [
      "本当に美味そうで夜中に飯テロされた",
      "ハルカちゃん喋りのテンポ最高！",
    ],
    isNewRelease: false,
    hasNewEpisodeBadge: true,
    isDemo: true,
  },
  {
    id: "prog-05",
    title: "観客のレシート合計金額を1円単位で書き換える夜",
    englishLogoTitle: "CROWD CONTROL MAGIC",
    subtitle: "仕込みゼロ・1カメノーカットで挑む居酒屋ストリート奇術",
    playerId: "pl-05",
    playerName: "路地裏マジック・KEN",
    playerRole: "クロースアップ奇術",
    category: "トーク・深掘り",
    durationMinutes: 27,
    durationTimestamp: "27:44",
    seasonsCount: "2 seasons",
    previewHook: "0.5倍速再生歓迎。居酒屋で隣り合った初対面の客から借りたレシートの印字を、目の前で書き換える。",
    completionRate: 92,
    totalWatchMinutes: 1310,
    freeWatchMinutes: 290,
    thumbnailUrl: "https://images.unsplash.com/photo-1517457373958-b7bdd4587205?auto=format&fit=crop&w=900&q=85",
    posterUrl: "https://images.unsplash.com/photo-1534447677768-be436bb09401?auto=format&fit=crop&w=700&q=85",
    heroBannerUrl: "https://images.unsplash.com/photo-1492684223066-81342ee5ff30?auto=format&fit=crop&w=1800&q=85",
    videoUrl: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerMeltdowns.mp4",
    gradientBg: "linear-gradient(135deg, #2e1065 0%, #581c87 100%)",
    accentColor: "#feea3b",
    tags: ["ノーカット1カメ"],
    danmuSamples: [
      "3回巻き戻したけど全く分からん！？",
      "これ30秒プレビューだけで友達釣れるぞ",
    ],
    isNewRelease: true,
    hasNewEpisodeBadge: true,
    isDemo: true,
  },
  {
    id: "prog-06",
    title: "台本なし・小道具100個だけで即興コント10本勝負",
    englishLogoTitle: "MAKE SOME NOISE JP",
    subtitle: "お題が出た3秒後に幕が開く、若手コント師4人の極限バトル",
    playerId: "pl-01",
    playerName: "劇団ノーネーム・タカシ",
    playerRole: "小劇場コント作家",
    category: "バラエティ・企画",
    durationMinutes: 34,
    durationTimestamp: "34:12",
    seasonsCount: "4 seasons",
    previewHook: "事前打ち合わせ一切なし。ステージ上に置かれた謎の小道具とお題だけで即興コントを成立させられるか。",
    completionRate: 95,
    totalWatchMinutes: 1590,
    freeWatchMinutes: 350,
    thumbnailUrl: "https://images.unsplash.com/photo-1527224857830-43a7acc85260?auto=format&fit=crop&w=900&q=85",
    posterUrl: "https://images.unsplash.com/photo-1485846234645-a62644f84728?auto=format&fit=crop&w=700&q=85",
    heroBannerUrl: "https://images.unsplash.com/photo-1527224857830-43a7acc85260?auto=format&fit=crop&w=1800&q=85",
    videoUrl: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4",
    gradientBg: "linear-gradient(135deg, #141414 0%, #262626 100%)",
    accentColor: "#feea3b",
    tags: ["New", "即興コント"],
    danmuSamples: [
      "3本目のオチが天才すぎる",
      "毎週これのために契約してる",
    ],
    isNewRelease: true,
    hasNewEpisodeBadge: false,
    isDemo: true,
  },
  {
    id: "prog-07",
    title: "特殊メイクで変身した自分が誰なのか当てる密室インタビュー",
    englishLogoTitle: "VERY IMPORTANT PEOPLE",
    subtitle: "鏡を見せないまま2時間の特殊メイクを施された芸人が、即興でキャラを演じ切る",
    playerId: "pl-02",
    playerName: "深夜ラジオのミナミ",
    playerRole: "インディーズ語り手",
    category: "バラエティ・企画",
    durationMinutes: 22,
    durationTimestamp: "22:05",
    seasonsCount: "2 seasons",
    previewHook: "自分がどんな姿にメイクされたか知らない状態でインタビュー開始。質問のヒントから自分の正体を推理しながらボケ倒す。",
    completionRate: 93,
    totalWatchMinutes: 1210,
    freeWatchMinutes: 245,
    thumbnailUrl: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=900&q=85",
    posterUrl: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=700&q=85",
    heroBannerUrl: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=1800&q=85",
    videoUrl: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4",
    gradientBg: "linear-gradient(135deg, #141414 0%, #262626 100%)",
    accentColor: "#feea3b",
    tags: ["New"],
    danmuSamples: [
      "鏡を見た瞬間のリアクション最高www",
    ],
    isNewRelease: true,
    hasNewEpisodeBadge: true,
    isDemo: true,
  },
  {
    id: "prog-08",
    title: "毎回ルールが変わる脱出ゲーム型クイズショー",
    englishLogoTitle: "GAME CHANGER TOKYO",
    subtitle: "プレイヤーは開始するまでゲームのルールを知らない。唯一の攻略法はやりながら気づくこと",
    playerId: "pl-05",
    playerName: "路地裏マジック・KEN",
    playerRole: "クロースアップ奇術",
    category: "トーク・深掘り",
    durationMinutes: 38,
    durationTimestamp: "38:50",
    seasonsCount: "6 seasons",
    previewHook: "ブザーを押すと減点？正解すると退場？開始0秒までルール非公開の心理戦バラエティ。",
    completionRate: 97,
    totalWatchMinutes: 2100,
    freeWatchMinutes: 480,
    thumbnailUrl: "https://images.unsplash.com/photo-1511512578047-dfb367046420?auto=format&fit=crop&w=900&q=85",
    posterUrl: "https://images.unsplash.com/photo-1511512578047-dfb367046420?auto=format&fit=crop&w=700&q=85",
    heroBannerUrl: "https://images.unsplash.com/photo-1511512578047-dfb367046420?auto=format&fit=crop&w=1800&q=85",
    videoUrl: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4",
    gradientBg: "linear-gradient(135deg, #141414 0%, #262626 100%)",
    accentColor: "#feea3b",
    tags: ["New"],
    danmuSamples: [
      "ルールに気づいた瞬間の鳥肌やばい",
    ],
    isNewRelease: false,
    hasNewEpisodeBadge: true,
    isDemo: true,
  },
];

export const INITIAL_REFERRAL_RECORDS: ReferralRecord[] = [
  {
    id: "ref-101",
    viewerName: "佐藤 健太（視聴者）",
    entryProgramTitle: "予算3,000円の24時間テレビ完全再現",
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
    entryProgramTitle: "旋盤と溶接の火花だけでBPM140のロックを作る",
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
    entryProgramTitle: "終電後の高円寺で「今年一番の後悔」を聞く夜",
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
    entryProgramTitle: "観客のレシート合計金額を1円単位で書き換える夜",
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
    name: "Dropout.tv (旧CollegeHumor)",
    country: "アメリカ",
    category: "インディーズ番組SVOD（UI/UX完全ベンチマーク）",
    metric: "広告費ほぼゼロで有料会員100万人突破（月額$6.99）",
    insight:
      "#141414のダーク背景に#FEEA3Bのシグネチャーイエロー、フルワイドのオリジナル番組ビルボード、16:9の新着エピソード棚と2:3の縦型シリーズポスター棚を組み合わせたOTT標準UI。",
    appliedTo: "トップ画面（/）のビジュアルデザイン・配色・番組棚レイアウト全般",
  },
  {
    name: "SoundCloud (Fan-Powered Royalties)",
    country: "ドイツ / アメリカ",
    category: "UCPS（ユーザー単位収益分配）",
    metric: "無名〜中堅層の収益 +20〜30%（最大2倍）",
    insight:
      "視聴者1人ごとの600円を『その視聴者が見た番組の視聴時間比率』だけで分けるUCPS方式により、無名プレイヤーが自力でファンを呼ぶ動機を最大化。",
    appliedTo: "プレイヤー60%（600円）の分配アルゴリズム",
  },
  {
    name: "Nebula",
    country: "アメリカ",
    category: "インディーズ共同サブスク配信",
    metric: "有料会員65万人超・売上50%を視聴時間按分",
    insight:
      "再生回数（クリック数）ではなく『視聴時間（Watch Time）』ベースでサブスク収益を分配し、釣りサムネを排除。",
    appliedTo: "視聴履歴の記録単位（秒・分単位の視聴時間計測）",
  },
  {
    name: "Whop & Skool",
    country: "アメリカ",
    category: "ネイティブ紹介ループ＆継続報酬",
    metric: "紹介継続報酬 20〜40%・1クリック紹介リンク生成",
    insight:
      "プラットフォーム標準機能として『1タップで紹介リンク発行（毎月20%継続）』を内蔵。番組を持たない紹介専門メンバーも即座に集客エンジンになれる。",
    appliedTo: "紹介者ポータル（/partner）の20%（200円）継続報酬システム",
  },
];
