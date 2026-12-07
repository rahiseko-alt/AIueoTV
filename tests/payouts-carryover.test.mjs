import test from "node:test";
import assert from "node:assert/strict";
import {
  calculatePlatformLedger,
  computeRecipientAdjustmentDeltas,
} from "../src/lib/payouts.ts";

const PLAYER_A = "33333333-3333-4333-8333-333333333333";
const MEMBER_1 = "22222222-2222-4222-8222-222222222222";

const baseAccounts = [
  {
    id: PLAYER_A,
    crmCode: "USR-001",
    name: "Player A",
    email: "player-a@example.com",
    avatarUrl: null,
    isPlayer: true,
    isReferrer: false,
    isAdmin: false,
    referralCode: "PLAYERA",
    referredByUserId: null,
    subscriptionStatus: "未契約",
    billingSource: "none",
    freeAccessType: "none",
    freeAccessExpiresAt: null,
    countFreeWatchForPayout: false,
    bankStatus: "登録済",
    joinedAt: "2026-01-01",
    monthlyWatchMinutes: 0,
  },
  {
    id: MEMBER_1,
    crmCode: "USR-002",
    name: "Member 1",
    email: "member-1@example.com",
    avatarUrl: null,
    isPlayer: false,
    isReferrer: false,
    isAdmin: false,
    referralCode: "MEM001",
    referredByUserId: null,
    subscriptionStatus: "継続中",
    billingSource: "stripe",
    freeAccessType: "none",
    freeAccessExpiresAt: null,
    countFreeWatchForPayout: false,
    bankStatus: "未登録",
    joinedAt: "2026-01-01",
    monthlyWatchMinutes: 60,
  },
];

test("4-4 carryover_shortfall: unrecovered shortfall carries forward and offsets next month directly", () => {
  // Month 2: player earns ¥200 (from ¥333 net rev * 0.6) against -¥600 refund clawback => ¥0 payout, ¥400 shortfall
  const origSnapshots = new Map([
    [
      "2026-10",
      {
        playerPayoutRows: [{ id: PLAYER_A, watchSeconds: 3600, watchPayout: 600 }],
      },
    ],
  ]);

  const month2Deltas = computeRecipientAdjustmentDeltas(
    [
      {
        id: "adj-m1-refund",
        original_billing_month: "2026-10",
        user_id: MEMBER_1,
        direction: "debit",
        reason: "post_close_refund",
        amount_jpy: 1000,
        status: "pending",
      },
    ],
    baseAccounts,
    origSnapshots
  );
  assert.equal(month2Deltas.playerDeltas[PLAYER_A], -600);

  const month2Ledger = calculatePlatformLedger(baseAccounts, [], {
    includeDemo: false,
    netPaidAmountByUser: { [MEMBER_1]: 333 }, // 60% = ¥200
    watchSecondsByPlayer: { [PLAYER_A]: { validSeconds: 600, freeSeconds: 0 } },
    recipientAdjustments: month2Deltas,
  });

  const rowM2 = month2Ledger.playerPayoutRows.find((r) => r.id === PLAYER_A);
  assert.equal(rowM2.grossWatchPayout, 200);
  assert.equal(rowM2.watchPayout, 0);
  assert.equal(rowM2.unrecoveredShortfallJpy, 400);
  assert.equal(month2Ledger.unrecoveredShortfalls.length, 1);
  assert.equal(month2Ledger.unrecoveredShortfalls[0].recipientId, PLAYER_A);
  assert.equal(month2Ledger.unrecoveredShortfalls[0].shortfallJpy, 400);

  // Month 3: carryover_shortfall (¥400) directly targets PLAYER_A without re-splitting by 60/20/20
  const month3Deltas = computeRecipientAdjustmentDeltas(
    [
      {
        id: "adj-carryover-m2",
        original_billing_month: "2026-11",
        user_id: PLAYER_A,
        target_recipient_id: PLAYER_A,
        target_recipient_type: "player",
        direction: "debit",
        reason: "carryover_shortfall",
        amount_jpy: 400,
        status: "pending",
      },
    ],
    baseAccounts,
    new Map()
  );
  assert.equal(month3Deltas.playerDeltas[PLAYER_A], -400);
  assert.equal(month3Deltas.operatorDelta, 0);

  const month3Ledger = calculatePlatformLedger(baseAccounts, [], {
    includeDemo: false,
    netPaidAmountByUser: { [MEMBER_1]: 1000 }, // 60% = ¥600
    watchSecondsByPlayer: { [PLAYER_A]: { validSeconds: 600, freeSeconds: 0 } },
    recipientAdjustments: month3Deltas,
  });

  const rowM3 = month3Ledger.playerPayoutRows.find((r) => r.id === PLAYER_A);
  assert.equal(rowM3.grossWatchPayout, 600);
  assert.equal(rowM3.adjustmentJpy, -400);
  assert.equal(rowM3.watchPayout, 200);
  assert.equal(rowM3.unrecoveredShortfallJpy, 0);
});

test("4-3 post_close_payment: delayed payment credit distributes 60/20/20 to original month recipients", () => {
  const origSnapshots = new Map([
    [
      "2026-10",
      {
        playerPayoutRows: [{ id: PLAYER_A, watchSeconds: 3600, watchPayout: 600 }],
      },
    ],
  ]);
  const deltas = computeRecipientAdjustmentDeltas(
    [
      {
        id: "adj-delayed-pay",
        original_billing_month: "2026-10",
        user_id: MEMBER_1,
        direction: "credit",
        reason: "post_close_payment",
        amount_jpy: 1000,
        status: "pending",
      },
    ],
    baseAccounts,
    origSnapshots
  );
  assert.equal(deltas.playerDeltas[PLAYER_A], 600);
  assert.equal(deltas.operatorDelta, 400);
});

test("4-2 operator deficit: negative operator pool is preserved accurately instead of clamped to 0", () => {
  const origSnapshots = new Map([
    [
      "2026-10",
      {
        playerPayoutRows: [{ id: PLAYER_A, watchSeconds: 3600, watchPayout: 600 }],
      },
    ],
  ]);

  // Refund of ¥1,000 -> operatorDelta = -¥400 (direct member); current month net rev ¥250 -> grossOperatorPool = ¥100
  // Actual operator balance = ¥100 - ¥400 = -¥300 (deficit ¥300)
  const deltas = computeRecipientAdjustmentDeltas(
    [
      {
        id: "adj-op-deficit",
        original_billing_month: "2026-10",
        user_id: MEMBER_1,
        direction: "debit",
        reason: "post_close_refund",
        amount_jpy: 1000,
        status: "pending",
      },
    ],
    baseAccounts,
    origSnapshots
  );
  assert.equal(deltas.operatorDelta, -400);

  const ledger = calculatePlatformLedger(baseAccounts, [], {
    includeDemo: false,
    netPaidAmountByUser: { [MEMBER_1]: 250 }, // 60% = ¥150 player, 40% = ¥100 operator
    watchSecondsByPlayer: { [PLAYER_A]: { validSeconds: 600, freeSeconds: 0 } },
    recipientAdjustments: deltas,
  });

  assert.equal(ledger.totalOperatorPool, -300);
  assert.equal(ledger.operatorDeficitJpy, 300);
});
