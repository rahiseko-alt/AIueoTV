import test from "node:test";
import assert from "node:assert/strict";

import {
  allocatePoolLargestRemainder,
  calculatePlatformLedger,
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
