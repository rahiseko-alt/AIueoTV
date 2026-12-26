import test from "node:test";
import assert from "node:assert/strict";

import {
  allocatePoolLargestRemainder,
  calculatePlatformLedger,
  computeRecipientAdjustmentDeltas,
  filterPayoutEligiblePrograms,
} from "../src/lib/payouts.ts";
import { buildCsvString, escapeCsvCell } from "../src/lib/csv.ts";
import {
  buildSignedBunnyPlaybackUrl,
  issueWatchSessionToken,
  verifyWatchSessionToken,
} from "../src/lib/security/watchToken.ts";
import {
  isAllowedThumbnailUrl,
  isAllowedVideoUrl,
  normalizeReferralCode,
  sanitizeDisplayText,
} from "../src/lib/security/urlValidator.ts";
import {
  checkRateLimit,
  resetRateLimiterForTests,
} from "../src/lib/security/rateLimit.ts";
import { INITIAL_PROGRAMS } from "../src/data/platformData.ts";

test("payouts: largest remainder apportionment sums exactly to totalPoolJpy", () => {
  const weights = [
    { id: "p1", weight: 100 },
    { id: "p2", weight: 100 },
    { id: "p3", weight: 100 },
  ];
  const alloc = allocatePoolLargestRemainder(1000, weights);
  const total = Array.from(alloc.values()).reduce((a, b) => a + b, 0);
  assert.equal(total, 1000);
  assert.equal(alloc.get("p1"), 334);
  assert.equal(alloc.get("p2"), 333);
  assert.equal(alloc.get("p3"), 333);
});

test("payouts: excludes demo programs when real UUID accounts exist and prevents duplicate same-name matching", () => {
  const realPlayerA = {
    id: "11111111-1111-4111-8111-111111111111",
    crmCode: "USR-111111",
    name: "SameName",
    email: "a@example.com",
    isPlayer: true,
    isReferrer: false,
    isAdmin: false,
    referredByUserId: null,
    subscriptionStatus: "未契約",
    billingSource: "none",
    freeAccessType: "none",
    freeAccessExpiresAt: null,
    countFreeWatchForPayout: false,
    monthlyWatchMinutes: 0,
    joinedDate: "2026-12-01",
    bankStatus: "登録済",
  };
  const realPlayerB = {
    ...realPlayerA,
    id: "22222222-2222-4222-8222-222222222222",
    crmCode: "USR-222222",
    email: "b@example.com",
    // Intentionally identical display name to test anti-duplication
    name: "SameName",
  };
  const paidMember = {
    ...realPlayerA,
    id: "33333333-3333-4333-8333-333333333333",
    crmCode: "USR-333333",
    name: "Viewer",
    email: "v@example.com",
    isPlayer: false,
    subscriptionStatus: "継続中",
    billingSource: "stripe",
  };

  const realProgramForA = {
    ...INITIAL_PROGRAMS[0],
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    playerId: realPlayerA.id,
    playerName: "SameName",
    totalWatchMinutes: 10,
    validWatchSeconds: 600,
    freeWatchMinutes: 5,
    freeWatchSeconds: 300,
    isDemo: false,
  };

  const combinedPrograms = [...INITIAL_PROGRAMS, realProgramForA];
  const eligible = filterPayoutEligiblePrograms(combinedPrograms, { includeDemo: false });
  assert.equal(eligible.length, 1);
  assert.equal(eligible[0].id, realProgramForA.id);

  const ledger = calculatePlatformLedger(
    [realPlayerA, realPlayerB, paidMember],
    combinedPrograms
  );

  assert.equal(ledger.totalPlayerPool, 600);
  const rowA = ledger.playerPayoutRows.find((r) => r.id === realPlayerA.id);
  const rowB = ledger.playerPayoutRows.find((r) => r.id === realPlayerB.id);
  assert.equal(rowA?.watchPayout, 600);
  assert.equal(rowB?.watchPayout, 0);
  assert.equal(rowB?.programCount, 0);
  assert.equal(ledger.unallocatedPlayerPool, 0);
});

test("payouts: zero valid watch seconds leaves player payouts at 0 with unallocatedPool", () => {
  const player = {
    id: "11111111-1111-4111-8111-111111111111",
    crmCode: "USR-111111",
    name: "Creator",
    email: "c@example.com",
    isPlayer: true,
    isReferrer: false,
    isAdmin: false,
    referredByUserId: null,
    subscriptionStatus: "継続中",
    billingSource: "stripe",
    freeAccessType: "none",
    freeAccessExpiresAt: null,
    countFreeWatchForPayout: false,
    monthlyWatchMinutes: 0,
    joinedDate: "2026-12-01",
    bankStatus: "登録済",
  };
  const ledger = calculatePlatformLedger([player], []);
  assert.equal(ledger.totalPlayerPool, 600);
  assert.equal(ledger.playerPayoutRows[0]?.watchPayout, 0);
  assert.equal(ledger.unallocatedPlayerPool, 600);
});

test("payouts: referrerPayoutRows matches totalReferrerPool and credits admin-uploaded programs", () => {
  const adminReferrer = {
    id: "99999999-9999-4999-8999-999999999999",
    crmCode: "USR-999999",
    name: "Operator",
    email: "op@example.com",
    isPlayer: false,
    isReferrer: false,
    isAdmin: true,
    referredByUserId: null,
    subscriptionStatus: "未契約",
    billingSource: "none",
    freeAccessType: "unlimited",
    freeAccessExpiresAt: null,
    countFreeWatchForPayout: false,
    monthlyWatchMinutes: 0,
    joinedDate: "2026-12-01",
    bankStatus: "登録済",
  };
  const referredSubscriber = {
    ...adminReferrer,
    id: "88888888-8888-4888-8888-888888888888",
    crmCode: "USR-888888",
    name: "InvitedPaid",
    email: "inv@example.com",
    isAdmin: false,
    referredByUserId: adminReferrer.id,
    subscriptionStatus: "継続中",
    billingSource: "stripe",
    freeAccessType: "none",
  };
  const adminProgram = {
    ...INITIAL_PROGRAMS[0],
    id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    playerId: adminReferrer.id,
    playerName: "Operator",
    validWatchSeconds: 1200,
    totalWatchMinutes: 20,
    freeWatchSeconds: 0,
    freeWatchMinutes: 0,
    isDemo: false,
  };

  const ledger = calculatePlatformLedger(
    [adminReferrer, referredSubscriber],
    [adminProgram]
  );
  const referrerSum = ledger.referrerPayoutRows.reduce((s, r) => s + r.monthlyPayout, 0);
  assert.equal(ledger.totalReferrerPool, 200);
  assert.equal(referrerSum, ledger.totalReferrerPool);
  assert.equal(ledger.referrerPayoutRows[0]?.type, "運営・その他紹介");

  const playerRow = ledger.playerPayoutRows.find((r) => r.id === adminReferrer.id);
  assert.equal(playerRow?.watchPayout, 600);
});

test("csv: neutralizes formula injection and escapes double quotes + newlines", () => {
  assert.equal(escapeCsvCell("=CMD|'/C calc'!A0"), `"'=CMD|'/C calc'!A0"`);
  assert.equal(escapeCsvCell("+1+1"), `"'+1+1"`);
  assert.equal(escapeCsvCell("-2+3"), `"'-2+3"`);
  assert.equal(escapeCsvCell("@SUM(A1:A2)"), `"'@SUM(A1:A2)"`);
  assert.equal(escapeCsvCell('Hello "World"\nLine2'), '"Hello ""World"" Line2"');
  assert.equal(escapeCsvCell('a"b'), '"a""b"');

  const csv = buildCsvString(["名前", "式"], [["Alice", "=1+1"]]);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes(`"'=1+1"`));
});

test("watchToken: HMAC sign, verify, tamper rejection, expiry rejection, and Bunny signed URL", () => {
  const now = 1_700_000_000;
  const token = issueWatchSessionToken({
    uid: "11111111-1111-4111-8111-111111111111",
    pid: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    sid: "sess-12345678",
    did: "dev-12345678",
    dur: 600,
    nowSec: now,
  });

  const ok = verifyWatchSessionToken(
    token,
    {
      uid: "11111111-1111-4111-8111-111111111111",
      pid: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      sid: "sess-12345678",
      did: "dev-12345678",
    },
    now + 30
  );
  assert.equal(ok.valid, true);

  const tampered = `${token.slice(0, -1)}X`;
  const badSig = verifyWatchSessionToken(
    tampered,
    {
      uid: "11111111-1111-4111-8111-111111111111",
      pid: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      sid: "sess-12345678",
      did: "dev-12345678",
    },
    now + 30
  );
  assert.equal(badSig.valid, false);

  const wrongUser = verifyWatchSessionToken(
    token,
    {
      uid: "22222222-2222-4222-8222-222222222222",
      pid: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      sid: "sess-12345678",
      did: "dev-12345678",
    },
    now + 30
  );
  assert.equal(wrongUser.valid, false);

  const expired = verifyWatchSessionToken(
    token,
    {
      uid: "11111111-1111-4111-8111-111111111111",
      pid: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      sid: "sess-12345678",
      did: "dev-12345678",
    },
    now + 20000
  );
  assert.equal(expired.valid, false);

  const prevKey = process.env.BUNNY_STREAM_TOKEN_AUTH_KEY;
  process.env.BUNNY_STREAM_TOKEN_AUTH_KEY = "unit-test-bunny-secret";
  try {
    const signed = buildSignedBunnyPlaybackUrl(
      "https://iframe.mediadelivery.net/embed/12345/abcdef-1234",
      600,
      now
    );
    assert.equal(signed.tokenSigned, true);
    assert.ok(signed.playbackUrl.includes("token="));
    assert.ok(signed.playbackUrl.includes("expires="));
  } finally {
    if (prevKey === undefined) delete process.env.BUNNY_STREAM_TOKEN_AUTH_KEY;
    else process.env.BUNNY_STREAM_TOKEN_AUTH_KEY = prevKey;
  }
});

test("urlValidator & rateLimit: blocks dangerous schemes/wildcards and enforces rate limits", () => {
  assert.equal(isAllowedVideoUrl("javascript:alert(1)"), false);
  assert.equal(isAllowedVideoUrl("http://iframe.mediadelivery.net/embed/1/2"), false);
  assert.equal(isAllowedVideoUrl("https://evil.example.com/video.mp4"), false);
  assert.equal(
    isAllowedVideoUrl("https://iframe.mediadelivery.net/embed/12345/vid-001?autoplay=true"),
    true
  );

  assert.equal(isAllowedThumbnailUrl("https://evil.example.com/a.jpg"), false);
  assert.equal(
    isAllowedThumbnailUrl("https://abc.public.blob.vercel-storage.com/thumbnails/1.jpg"),
    true
  );

  assert.equal(normalizeReferralCode("abc%def"), null);
  assert.equal(normalizeReferralCode("REF_01-ok"), "REF_01-ok");

  assert.equal(sanitizeDisplayText("x".repeat(501), 500), null);
  assert.equal(sanitizeDisplayText("hello\x00world", 500), "helloworld");

  resetRateLimiterForTests();
  assert.equal(checkRateLimit("test:1", 2, 10_000, 1000).allowed, true);
  assert.equal(checkRateLimit("test:1", 2, 10_000, 2000).allowed, true);
  assert.equal(checkRateLimit("test:1", 2, 10_000, 3000).allowed, false);
});

test("P0 watchToken: refuses unsigned playback URLs when signing is required", () => {
  const now = 1_700_000_000;
  const prevKey = process.env.BUNNY_STREAM_TOKEN_AUTH_KEY;
  delete process.env.BUNNY_STREAM_TOKEN_AUTH_KEY;
  try {
    const noKey = buildSignedBunnyPlaybackUrl(
      "https://iframe.mediadelivery.net/embed/12345/abcdef-1234",
      600,
      now,
      { requireSigned: true }
    );
    assert.equal(noKey.playbackUrl, null);
    assert.equal(noKey.tokenSigned, false);
    assert.equal(noKey.reason, "signing-key-missing");

    process.env.BUNNY_STREAM_TOKEN_AUTH_KEY = "unit-test-bunny-secret";
    const unsupportedHost = buildSignedBunnyPlaybackUrl(
      "https://cdn.example.com/video.mp4",
      600,
      now,
      { requireSigned: true }
    );
    assert.equal(unsupportedHost.playbackUrl, null);
    assert.equal(unsupportedHost.tokenSigned, false);
    assert.equal(unsupportedHost.reason, "unsupported-video-host");

    const signed = buildSignedBunnyPlaybackUrl(
      "https://iframe.mediadelivery.net/embed/12345/abcdef-1234",
      600,
      now,
      { requireSigned: true }
    );
    assert.equal(signed.tokenSigned, true);
    assert.ok(signed.playbackUrl && signed.playbackUrl.includes("token="));
    // TTL should be duration (600) + 900 = 1500s (tighter than old 3600s minimum)
    assert.equal(signed.expiresAt, now + 1500);
  } finally {
    if (prevKey === undefined) delete process.env.BUNNY_STREAM_TOKEN_AUTH_KEY;
    else process.env.BUNNY_STREAM_TOKEN_AUTH_KEY = prevKey;
  }
});

test("P0 freeInviteToken: generates high-entropy tokens, hashes deterministically, and rejects malformed inputs", async () => {
  const {
    generateFreeInviteToken,
    hashFreeInviteToken,
    normalizeFreeInviteToken,
  } = await import("../src/lib/security/freeInviteToken.ts");

  const t1 = generateFreeInviteToken();
  const t2 = generateFreeInviteToken();
  assert.notEqual(t1.rawToken, t2.rawToken);
  assert.notEqual(t1.tokenHash, t2.tokenHash);
  assert.equal(t1.tokenHash.length, 64);
  assert.equal(t1.tokenPrefix, t1.rawToken.slice(0, 8));
  assert.equal(hashFreeInviteToken(t1.rawToken), t1.tokenHash);

  assert.equal(normalizeFreeInviteToken("short"), null);
  assert.equal(normalizeFreeInviteToken("bad token with spaces!!"), null);
  assert.equal(hashFreeInviteToken("too-short"), null);
});

test("P0 bunny verifier: parses valid mediadelivery embed URLs and rejects invalid ones", async () => {
  const { extractBunnyEmbedInfo } = await import("../src/lib/bunny/verifyVideo.ts");

  const ok = extractBunnyEmbedInfo(
    "https://iframe.mediadelivery.net/embed/123456/abcd-ef01-2345?autoplay=true"
  );
  assert.deepEqual(ok, { libraryId: "123456", videoId: "abcd-ef01-2345" });

  assert.equal(extractBunnyEmbedInfo("http://iframe.mediadelivery.net/embed/123/abcd-ef01"), null);
  assert.equal(extractBunnyEmbedInfo("https://evil.example.com/embed/123/abcd-ef01"), null);
  assert.equal(extractBunnyEmbedInfo("https://iframe.mediadelivery.net/play/123/abcd-ef01"), null);
});

test("P0 distributedRateLimit: uses Supabase RPC result and enforces limit", async () => {
  const { checkDistributedRateLimit } = await import("../src/lib/security/rateLimit.ts");

  let callCount = 0;
  const mockSupabase = {
    rpc: async (fn, args) => {
      assert.equal(fn, "check_distributed_rate_limit");
      assert.equal(args.p_key, "k:1");
      callCount += 1;
      if (callCount <= 2) {
        return { data: { allowed: true, retryAfterSec: 0, remaining: 2 - callCount }, error: null };
      }
      return { data: { allowed: false, retryAfterSec: 42, remaining: 0 }, error: null };
    },
  };

  const r1 = await checkDistributedRateLimit(mockSupabase, "k:1", 2, 60_000);
  const r2 = await checkDistributedRateLimit(mockSupabase, "k:1", 2, 60_000);
  const r3 = await checkDistributedRateLimit(mockSupabase, "k:1", 2, 60_000);
  assert.equal(r1.allowed, true);
  assert.equal(r1.distributed, true);
  assert.equal(r2.allowed, true);
  assert.equal(r3.allowed, false);
  assert.equal(r3.retryAfterSec, 42);
});

test("P1 payouts: strictly excludes manual_comp/manual_test from revenue, player pool, and referrer payouts by default", () => {
  const referrer = {
    id: "11111111-1111-4111-8111-111111111111",
    crmCode: "USR-111111",
    name: "Referrer",
    email: "ref@example.com",
    isPlayer: false,
    isReferrer: true,
    isAdmin: false,
    referredByUserId: null,
    subscriptionStatus: "未契約",
    billingSource: "none",
    freeAccessType: "none",
    freeAccessExpiresAt: null,
    countFreeWatchForPayout: false,
    monthlyWatchMinutes: 0,
    joinedDate: "2026-12-01",
    bankStatus: "登録済",
  };
  const stripePaid = {
    ...referrer,
    id: "22222222-2222-4222-8222-222222222222",
    crmCode: "USR-222222",
    name: "StripePaid",
    email: "stripe@example.com",
    isReferrer: false,
    referredByUserId: referrer.id,
    subscriptionStatus: "継続中",
    billingSource: "stripe",
  };
  const manualComp = {
    ...stripePaid,
    id: "33333333-3333-4333-8333-333333333333",
    crmCode: "USR-333333",
    name: "ManualComp",
    email: "comp@example.com",
    billingSource: "manual_comp",
  };
  const manualTest = {
    ...stripePaid,
    id: "44444444-4444-4444-8444-444444444444",
    crmCode: "USR-444444",
    name: "ManualTest",
    email: "test@example.com",
    billingSource: "manual_test",
  };

  const ledger = calculatePlatformLedger([referrer, stripePaid, manualComp, manualTest], []);
  assert.equal(ledger.allActiveCount, 3);
  assert.equal(ledger.stripeVerifiedActiveCount, 1);
  assert.equal(ledger.manualActiveCount, 2);
  assert.equal(ledger.totalRevenue, 1000);
  assert.equal(ledger.totalPlayerPool, 600);
  assert.equal(ledger.totalReferrerPool, 200);
  assert.equal(ledger.referrerPayoutRows[0]?.activeCount, 1);
  assert.equal(ledger.referrerPayoutRows[0]?.monthlyPayout, 200);
});

test("P1 payouts: preserves earnings from soft-deleted programs via direct watchSecondsByPlayer aggregation", () => {
  const player = {
    id: "11111111-1111-4111-8111-111111111111",
    crmCode: "USR-111111",
    name: "DeletedProgPlayer",
    email: "p@example.com",
    isPlayer: true,
    isReferrer: false,
    isAdmin: false,
    referredByUserId: null,
    subscriptionStatus: "継続中",
    billingSource: "stripe",
    freeAccessType: "none",
    freeAccessExpiresAt: null,
    countFreeWatchForPayout: false,
    monthlyWatchMinutes: 0,
    joinedDate: "2026-12-01",
    bankStatus: "登録済",
  };

  // Published programs list is empty (e.g. player deleted program mid-month),
  // but direct monthly watch_logs still has 1800 valid seconds for this player.
  const ledger = calculatePlatformLedger([player], [], {
    watchSecondsByPlayer: {
      [player.id]: { validSeconds: 1800, freeSeconds: 600 },
    },
    anomalyHoldPlayerIds: new Set([player.id]),
  });

  assert.equal(ledger.totalValidWatchSeconds, 1800);
  assert.equal(ledger.playerPayoutRows[0]?.watchSeconds, 1800);
  assert.equal(ledger.playerPayoutRows[0]?.watchPayout, 600);
  assert.equal(ledger.playerPayoutRows[0]?.payoutHold, true);
});

test("P1 watchAnomaly: flags automated playback farming and single-player concentration", async () => {
  const { detectWatchAnomalies } = await import("../src/lib/security/watchAnomaly.ts");

  const summary = detectWatchAnomalies([
    {
      viewer_id: "v-farmer",
      player_id: "p-target",
      program_id: "prog-1",
      watched_seconds: 45 * 3600, // 45 hours from one viewer on one player
      is_counted_for_payout: true,
    },
    {
      viewer_id: "v-normal",
      player_id: "p-normal",
      program_id: "prog-2",
      watched_seconds: 1200, // 20 mins normal watching
      is_counted_for_payout: true,
    },
  ]);

  assert.ok(summary.flaggedPlayerIds.includes("p-target"));
  assert.ok(!summary.flaggedPlayerIds.includes("p-normal"));
  assert.ok(summary.alerts.some((a) => a.type === "high_monthly_volume"));
  assert.ok(summary.alerts.some((a) => a.type === "single_player_concentration"));
});

test("P1 stripeWebhook: verifies valid HMAC-SHA256 signature and rejects tampered/expired signatures", async () => {
  const crypto = await import("node:crypto");
  const { verifyStripeWebhookSignature } = await import("../src/lib/stripe/server.ts");

  const secret = "whsec_unit_test_secret_12345";
  const nowSec = 1_700_000_000;
  const payload = JSON.stringify({ id: "evt_1", type: "invoice.paid" });
  const sig = crypto
    .createHmac("sha256", secret)
    .update(`${nowSec}.${payload}`, "utf8")
    .digest("hex");

  const ok = verifyStripeWebhookSignature(payload, `t=${nowSec},v1=${sig}`, secret, nowSec + 10);
  assert.equal(ok.valid, true);

  const tampered = verifyStripeWebhookSignature(
    payload + " ",
    `t=${nowSec},v1=${sig}`,
    secret,
    nowSec + 10
  );
  assert.equal(tampered.valid, false);
  assert.equal(tampered.reason, "signature-mismatch");

  const replayed = verifyStripeWebhookSignature(
    payload,
    `t=${nowSec - 600},v1=${sig}`,
    secret,
    nowSec
  );
  assert.equal(replayed.valid, false);
  assert.equal(replayed.reason, "timestamp-outside-tolerance");
});

test("BS-07 evaluateWatchAccess: only Stripe-billed active accounts get paid payout watch weight", async () => {
  const { evaluateWatchAccess } = await import("../src/lib/auth/watchAccess.ts");

  const stripeActive = evaluateWatchAccess({
    subscription_status: "active",
    billing_source: "stripe",
    free_access_type: "none",
    free_access_expires_at: null,
    count_free_watch_for_payout: false,
  });
  assert.deepEqual(stripeActive, { allowed: true, watchType: "paid", isCountedForPayout: true });

  const manualTestActive = evaluateWatchAccess({
    subscription_status: "active",
    billing_source: "manual_test",
    free_access_type: "none",
    free_access_expires_at: null,
    count_free_watch_for_payout: false,
  });
  assert.deepEqual(manualTestActive, { allowed: true, watchType: "free", isCountedForPayout: false });

  const manualCompActive = evaluateWatchAccess({
    subscription_status: "active",
    billing_source: "manual_comp",
    free_access_type: "none",
    free_access_expires_at: null,
    count_free_watch_for_payout: false,
  });
  assert.deepEqual(manualCompActive, { allowed: true, watchType: "free", isCountedForPayout: false });
});

test("P0 payouts: partial refund net amount (¥500) scales revenue, player pool, referrer payout, and operator pool accurately", () => {
  const referrer = {
    id: "11111111-1111-4111-8111-111111111111",
    crmCode: "USR-111111",
    name: "Referrer",
    email: "ref@example.com",
    isPlayer: false,
    isReferrer: true,
    isAdmin: false,
    referredByUserId: null,
    subscriptionStatus: "未契約",
    billingSource: "none",
    freeAccessType: "none",
    freeAccessExpiresAt: null,
    countFreeWatchForPayout: false,
    monthlyWatchMinutes: 0,
    joinedDate: "2026-11-01",
    bankStatus: "登録済",
  };
  const player = {
    ...referrer,
    id: "22222222-2222-4222-8222-222222222222",
    crmCode: "USR-222222",
    name: "Player",
    email: "player@example.com",
    isPlayer: true,
    isReferrer: false,
  };
  const partialRefundMember = {
    ...referrer,
    id: "33333333-3333-4333-8333-333333333333",
    crmCode: "USR-333333",
    name: "PartialMember",
    email: "partial@example.com",
    isReferrer: false,
    referredByUserId: referrer.id,
    subscriptionStatus: "継続中",
    billingSource: "stripe",
  };

  // ¥1,000 paid minus ¥500 refunded = ¥500 net
  const ledger = calculatePlatformLedger([referrer, player, partialRefundMember], [], {
    includeDemo: false,
    includeManualForSimulation: false,
    netPaidAmountByUser: {
      [partialRefundMember.id]: 500,
    },
    watchSecondsByPlayer: {
      [player.id]: { validSeconds: 600, freeSeconds: 0 },
    },
  });

  assert.equal(ledger.totalRevenue, 500);
  assert.equal(ledger.totalPlayerPool, 300);
  assert.equal(ledger.totalReferrerPool, 100);
  assert.equal(ledger.totalOperatorPool, 100);
  assert.equal(
    ledger.totalPlayerPool + ledger.totalReferrerPool + ledger.totalOperatorPool,
    ledger.totalRevenue
  );
  const refRow = ledger.referrerPayoutRows.find((r) => r.id === referrer.id);
  assert.equal(refRow?.monthlyPayout, 100);
  const playerRow = ledger.playerPayoutRows.find((r) => r.id === player.id);
  assert.equal(playerRow?.watchPayout, 300);
});

test("P0 payouts: retains historical paid month revenue even if member canceled in a later month", () => {
  const player = {
    id: "22222222-2222-4222-8222-222222222222",
    crmCode: "USR-222222",
    name: "Player",
    email: "player@example.com",
    isPlayer: true,
    isReferrer: false,
    isAdmin: false,
    referredByUserId: null,
    subscriptionStatus: "未契約",
    billingSource: "none",
    freeAccessType: "none",
    freeAccessExpiresAt: null,
    countFreeWatchForPayout: false,
    monthlyWatchMinutes: 0,
    joinedDate: "2026-11-01",
    bankStatus: "登録済",
  };
  const laterCanceledMember = {
    ...player,
    id: "44444444-4444-4444-8444-444444444444",
    crmCode: "USR-444444",
    name: "CanceledInJan",
    email: "canceled@example.com",
    isPlayer: false,
    // Currently canceled, but paid ¥1,000 in the target historical billing month
    subscriptionStatus: "解約済",
    billingSource: "stripe",
  };

  const ledger = calculatePlatformLedger([player, laterCanceledMember], [], {
    includeDemo: false,
    includeManualForSimulation: false,
    netPaidAmountByUser: {
      [laterCanceledMember.id]: 1000,
    },
    watchSecondsByPlayer: {
      [player.id]: { validSeconds: 1200, freeSeconds: 0 },
    },
  });

  assert.equal(ledger.activeCustomers.length, 1);
  assert.equal(ledger.totalRevenue, 1000);
  assert.equal(ledger.totalPlayerPool, 600);
  assert.equal(ledger.totalOperatorPool, 400);
});

test("P0 payouts: odd net amounts preserve exact yen conservation across pools", () => {
  const referrer = {
    id: "11111111-1111-4111-8111-111111111111",
    crmCode: "USR-111111",
    name: "Ref",
    email: "r@example.com",
    isPlayer: false,
    isReferrer: true,
    isAdmin: false,
    referredByUserId: null,
    subscriptionStatus: "未契約",
    billingSource: "none",
    freeAccessType: "none",
    freeAccessExpiresAt: null,
    countFreeWatchForPayout: false,
    monthlyWatchMinutes: 0,
    joinedDate: "2026-11-01",
    bankStatus: "登録済",
  };
  const member = {
    ...referrer,
    id: "55555555-5555-4555-8555-555555555555",
    crmCode: "USR-555555",
    name: "OddNet",
    email: "odd@example.com",
    isReferrer: false,
    referredByUserId: referrer.id,
    subscriptionStatus: "継続中",
    billingSource: "stripe",
  };

  const ledger = calculatePlatformLedger([referrer, member], [], {
    includeDemo: false,
    includeManualForSimulation: false,
    netPaidAmountByUser: {
      [member.id]: 333,
    },
  });

  assert.equal(ledger.totalRevenue, 333);
  assert.equal(
    ledger.totalPlayerPool + ledger.totalReferrerPool + ledger.totalOperatorPool,
    333
  );
});

test("P0 payouts: post-close refund & chargeback_won adjustments offset per-recipient payouts accurately", () => {
  const referrer = {
    id: "11111111-1111-4111-8111-111111111111",
    crmCode: "USR-111111",
    name: "Referrer",
    email: "ref@example.com",
    isPlayer: false,
    isReferrer: true,
    isAdmin: false,
    referredByUserId: null,
    subscriptionStatus: "未契約",
    billingSource: "none",
    freeAccessType: "none",
    freeAccessExpiresAt: null,
    countFreeWatchForPayout: false,
    monthlyWatchMinutes: 0,
    joinedDate: "2026-10-01",
    bankStatus: "登録済",
  };
  const playerA = {
    ...referrer,
    id: "22222222-2222-4222-8222-222222222222",
    name: "PlayerA",
    isPlayer: true,
    isReferrer: false,
  };
  const playerB = {
    ...referrer,
    id: "33333333-3333-4333-8333-333333333333",
    name: "PlayerB",
    isPlayer: true,
    isReferrer: false,
  };
  const member1 = {
    ...referrer,
    id: "44444444-4444-4444-8444-444444444444",
    name: "Member1",
    isReferrer: false,
    referredByUserId: referrer.id,
    subscriptionStatus: "継続中",
    billingSource: "stripe",
  };
  const member2 = {
    ...member1,
    id: "55555555-5555-4555-8555-555555555555",
    name: "Member2",
  };

  // Original closed month 2026-10 had 75% watch on PlayerA and 25% on PlayerB
  const closedSnapshots = new Map([
    [
      "2026-10",
      {
        playerPayoutRows: [
          { id: playerA.id, watchSeconds: 750 },
          { id: playerB.id, watchSeconds: 250 },
        ],
      },
    ],
  ]);

  // ¥1,000 chargeback debit + ¥400 partial win credit = net -¥600 adjustment (-¥360 player, -¥120 ref, -¥120 op)
  const adjSummary = computeRecipientAdjustmentDeltas(
    [
      {
        id: "adj-1",
        original_billing_month: "2026-10",
        user_id: member1.id,
        direction: "debit",
        reason: "chargeback_dispute",
        amount_jpy: 1000,
        status: "pending",
      },
      {
        id: "adj-2",
        original_billing_month: "2026-10",
        user_id: member1.id,
        direction: "credit",
        reason: "chargeback_won",
        amount_jpy: 400,
        status: "pending",
      },
    ],
    [referrer, playerA, playerB, member1, member2],
    closedSnapshots
  );

  // PlayerA: 75% of -600 = -450, + 75% of 240 = +180 => -270
  // PlayerB: 25% of -600 = -150, + 25% of 240 = +60  => -90
  assert.equal(adjSummary.playerDeltas[playerA.id], -270);
  assert.equal(adjSummary.playerDeltas[playerB.id], -90);
  assert.equal(adjSummary.referrerDeltas[referrer.id], -120);
  assert.equal(adjSummary.operatorDelta, -120);

  // Next month has ¥2,000 gross revenue (¥1,200 player pool split 50/50 -> ¥600 each; ¥400 referrer pool)
  const ledger = calculatePlatformLedger(
    [referrer, playerA, playerB, member1, member2],
    [],
    {
      includeDemo: false,
      includeManualForSimulation: false,
      netPaidAmountByUser: {
        [member1.id]: 1000,
        [member2.id]: 1000,
      },
      watchSecondsByPlayer: {
        [playerA.id]: { validSeconds: 500, freeSeconds: 0 },
        [playerB.id]: { validSeconds: 500, freeSeconds: 0 },
      },
      recipientAdjustments: adjSummary,
    }
  );

  const rowA = ledger.playerPayoutRows.find((r) => r.id === playerA.id);
  const rowB = ledger.playerPayoutRows.find((r) => r.id === playerB.id);
  const rowRef = ledger.referrerPayoutRows.find((r) => r.id === referrer.id);
  assert.equal(rowA?.watchPayout, 330); // 600 - 270
  assert.equal(rowB?.watchPayout, 510); // 600 - 90
  assert.equal(rowRef?.monthlyPayout, 280); // 400 - 120
  assert.equal(ledger.totalPlayerPool, 840);
  assert.equal(ledger.totalReferrerPool, 280);
  assert.equal(ledger.totalUnrecoveredShortfallJpy, 0);
});

test("P0 payouts: records explicit unrecoveredShortfalls when next-month earnings cannot cover post-close clawback", () => {
  const referrer = {
    id: "11111111-1111-4111-8111-111111111111",
    crmCode: "USR-111111",
    name: "Ref",
    email: "ref@example.com",
    isPlayer: false,
    isReferrer: true,
    isAdmin: false,
    referredByUserId: null,
    subscriptionStatus: "未契約",
    billingSource: "none",
    freeAccessType: "none",
    freeAccessExpiresAt: null,
    countFreeWatchForPayout: false,
    monthlyWatchMinutes: 0,
    joinedDate: "2026-10-01",
    bankStatus: "登録済",
  };
  const player = {
    ...referrer,
    id: "22222222-2222-4222-8222-222222222222",
    name: "Player",
    isPlayer: true,
    isReferrer: false,
  };
  const member = {
    ...referrer,
    id: "33333333-3333-4333-8333-333333333333",
    name: "Member",
    isReferrer: false,
    referredByUserId: referrer.id,
    subscriptionStatus: "解約済",
    billingSource: "stripe",
  };

  const adjSummary = computeRecipientAdjustmentDeltas(
    [
      {
        id: "adj-shortfall-1",
        original_billing_month: "2026-10",
        user_id: member.id,
        direction: "debit",
        reason: "post_close_refund",
        amount_jpy: 1000,
        status: "pending",
      },
    ],
    [referrer, player, member],
    new Map([["2026-10", { playerPayoutRows: [{ id: player.id, watchSeconds: 1000 }] }]])
  );

  // Next month has ¥0 revenue -> player has ¥600 shortfall, referrer has ¥200 shortfall (total ¥800)
  const ledger = calculatePlatformLedger([referrer, player, member], [], {
    includeDemo: false,
    includeManualForSimulation: false,
    netPaidAmountByUser: {},
    watchSecondsByPlayer: {},
    recipientAdjustments: adjSummary,
  });

  assert.equal(ledger.totalPlayerPool, 0);
  assert.equal(ledger.totalReferrerPool, 0);
  assert.equal(ledger.totalUnrecoveredShortfallJpy, 800);
  assert.equal(ledger.unrecoveredShortfalls.length, 2);
});

test("Free member monthly watch limit: applies to free/trial/manual users, exempts Stripe paid and admin", async () => {
  const {
    isSubjectToFreeMonthlyWatchLimit,
    formatFreeMonthlyLimitMessage,
    getFreeMemberMonthlyWatchLimitSeconds,
  } = await import("../src/lib/auth/watchAccess.ts");

  assert.equal(getFreeMemberMonthlyWatchLimitSeconds(), 36_000);
  assert.match(formatFreeMonthlyLimitMessage(36_000), /10時間/);

  // Paid Stripe member: exempt
  assert.equal(
    isSubjectToFreeMonthlyWatchLimit({
      is_admin: false,
      subscription_status: "active",
      billing_source: "stripe",
      free_access_type: "none",
    }),
    false
  );

  // Admin: exempt even without Stripe subscription
  assert.equal(
    isSubjectToFreeMonthlyWatchLimit({
      is_admin: true,
      subscription_status: "none",
      billing_source: "none",
      free_access_type: "unlimited",
    }),
    false
  );

  // Free invite (unlimited): subject to monthly cap
  assert.equal(
    isSubjectToFreeMonthlyWatchLimit({
      is_admin: false,
      subscription_status: "none",
      billing_source: "none",
      free_access_type: "unlimited",
    }),
    true
  );

  // 2-week free trial: subject to monthly cap
  assert.equal(
    isSubjectToFreeMonthlyWatchLimit({
      is_admin: false,
      subscription_status: "none",
      billing_source: "none",
      free_access_type: "two_weeks",
      free_access_expires_at: new Date(Date.now() + 86_400_000).toISOString(),
    }),
    true
  );

  // Manual comp: subject to monthly cap
  assert.equal(
    isSubjectToFreeMonthlyWatchLimit({
      is_admin: false,
      subscription_status: "active",
      billing_source: "manual_comp",
      free_access_type: "none",
    }),
    true
  );
});


