#!/usr/bin/env node
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Client } from "pg";

const ROOT = process.cwd();
const PG_URL =
  process.env.PG_TEST_URL ||
  "postgresql://postgres:postgres@127.0.0.1:54329/aiueotv_test";

const MIGRATION_FILES = [
  "supabase/migrations/20261206_security_hardening.sql",
  "supabase/migrations/20261206_p0_security_hardening.sql",
  "supabase/migrations/20261206_p1_payout_integrity.sql",
  "supabase/migrations/20261206_p1_stripe_billing.sql",
  "supabase/migrations/20261207_p0_billing_accounting.sql",
  "supabase/migrations/20261207_p1_billing_payout_controls.sql",
  "supabase/migrations/20261208_p0_chargeback_adjustments_locking.sql",
  "supabase/migrations/20261208_p1_operational_hardening.sql",
];

async function connectWithRetry(maxAttempts = 20) {
  let lastErr;
  for (let i = 0; i < maxAttempts; i += 1) {
    const client = new Client({ connectionString: PG_URL });
    try {
      await client.connect();
      return client;
    } catch (err) {
      lastErr = err;
      await client.end().catch(() => {});
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  throw lastErr;
}

async function main() {
  const client = await connectWithRetry();
  const results = [];

  async function check(name, fn) {
    await fn();
    results.push(name);
    console.log(`  PASS: ${name}`);
  }

  try {
    // Bootstrap clean public + auth schemas and Supabase-compatible roles
    await client.query(`
      drop schema if exists public cascade;
      create schema public;
      drop schema if exists auth cascade;
      create schema auth;
      create extension if not exists pgcrypto;

      do $$
      begin
        if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
        if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
        if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
      end $$;

      create table auth.users (
        id uuid primary key,
        email text,
        raw_user_meta_data jsonb default '{}'::jsonb,
        created_at timestamptz default now()
      );

      create or replace function auth.uid() returns uuid
      language sql stable as $$ select null::uuid; $$;
    `);

    await check("PG-1: Base schema + all 8 migrations apply cleanly and are idempotent on PostgreSQL 16", async () => {
      const baseSchema = fs.readFileSync(path.join(ROOT, "supabase/schema.sql"), "utf8");
      await client.query(baseSchema);

      for (const rel of MIGRATION_FILES) {
        const sql = fs.readFileSync(path.join(ROOT, rel), "utf8");
        await client.query(sql);
      }

      // Re-run latest 4 migrations to prove idempotency on production DBs
      for (const rel of MIGRATION_FILES.slice(4)) {
        const sql = fs.readFileSync(path.join(ROOT, rel), "utf8");
        await client.query(sql);
      }
    });

    // Seed test users
    const U_ADMIN = "11111111-1111-4111-8111-111111111111";
    const U_MEMBER = "22222222-2222-4222-8222-222222222222";
    const U_PLAYER_A = "33333333-3333-4333-8333-333333333333";
    const U_PLAYER_B = "44444444-4444-4444-8444-444444444444";
    const U_INVITEE_1 = "55555555-5555-4555-8555-555555555555";
    const U_INVITEE_2 = "66666666-6666-4666-8666-666666666666";

    for (const [id, email, name, isAdmin, isPlayer] of [
      [U_ADMIN, "admin@test.local", "Admin", true, false],
      [U_MEMBER, "member@test.local", "Member", false, false],
      [U_PLAYER_A, "playera@test.local", "PlayerA", false, true],
      [U_PLAYER_B, "playerb@test.local", "PlayerB", false, true],
      [U_INVITEE_1, "inv1@test.local", "Invitee1", false, false],
      [U_INVITEE_2, "inv2@test.local", "Invitee2", false, false],
    ]) {
      await client.query(`insert into auth.users (id, email) values ($1, $2)`, [id, email]);
      await client.query(
        `insert into public.profiles (id, email, display_name, referral_code, is_admin, is_player)
         values ($1, $2, $3, $4, $5, $6)
         on conflict (id) do update set is_admin = excluded.is_admin, is_player = excluded.is_player`,
        [id, email, name, id.slice(0, 8).toUpperCase(), isAdmin, isPlayer]
      );
    }

    await check("PG-2: Real charge.dispute.created & closed(won) resolve user purely via provider_charge_id without p_user_id", async () => {
      // 1. Record paid invoice with charge ch_pg_001
      const paidRes = await client.query(
        `select public.process_stripe_webhook_event(
           'evt_pg_paid_1', 'invoice.paid', 1760000100, $1::uuid,
           'cus_pg_001', 'sub_pg_001', 'in_pg_001', 'ch_pg_001',
           1000, 0, false, null, '2026-09', null
         ) as res`,
        [U_MEMBER]
      );
      assert.equal(paidRes.rows[0].res.status, "ok");

      // 2. Close 2026-09
      const closeRes = await client.query(
        `select public.close_monthly_payout_snapshot(
           '2026-09', 1000, 0, 1, 1000, 600, 0, 400,
           '{"playerPayoutRows":[]}'::jsonb, $1::uuid, '{}'::uuid[]
         ) as res`,
        [U_ADMIN]
      );
      assert.equal(closeRes.rows[0].res.status, "ok");

      // 3. Dispute arrives with p_user_id = NULL, p_customer_id = NULL (exact real Stripe Dispute behavior!)
      const dispRes = await client.query(
        `select public.process_stripe_webhook_event(
           'evt_pg_disp_1', 'charge.dispute.created', 1760000200, null,
           null, null, null, 'ch_pg_001',
           1000, 0, true, null, '2026-10', 'needs_response'
         ) as res`
      );
      assert.equal(dispRes.rows[0].res.status, "ok");
      assert.equal(dispRes.rows[0].res.userId, U_MEMBER);
      assert.equal(dispRes.rows[0].res.adjustmentRecorded, true);

      // Verify profile was canceled by dispute
      const profAfterDisp = await client.query(
        `select subscription_status from public.profiles where id = $1`,
        [U_MEMBER]
      );
      assert.equal(profAfterDisp.rows[0].subscription_status, "canceled");

      // 4. Dispute won arrives with p_user_id = NULL, p_customer_id = NULL -> records credit adjustment
      const wonRes = await client.query(
        `select public.process_stripe_webhook_event(
           'evt_pg_disp_won_1', 'charge.dispute.closed', 1760000300, null,
           null, null, null, 'ch_pg_001',
           1000, 0, false, null, '2026-10', 'won'
         ) as res`
      );
      assert.equal(wonRes.rows[0].res.status, "ok");
      assert.equal(wonRes.rows[0].res.restoredAmountJpy, 1000);
      assert.equal(wonRes.rows[0].res.adjustmentRecorded, true);

      const adjs = await client.query(
        `select direction, reason, amount_jpy, status from public.payout_adjustments
         where original_billing_month = '2026-09' order by created_at asc`
      );
      assert.equal(adjs.rows.length, 2);
      assert.equal(adjs.rows[0].direction, "debit");
      assert.equal(adjs.rows[0].reason, "chargeback_dispute");
      assert.equal(adjs.rows[1].direction, "credit");
      assert.equal(adjs.rows[1].reason, "chargeback_won");
    });

    await check("PG-3: Unresolved user never records stripe_webhook_events so identical event_id succeeds on retry", async () => {
      const earlyRes = await client.query(
        `select public.process_stripe_webhook_event(
           'evt_pg_early_disp', 'charge.dispute.created', 1760000400, null,
           null, null, null, 'ch_pg_late_999',
           1000, 0, true, null, '2026-10', 'needs_response'
         ) as res`
      );
      assert.equal(earlyRes.rows[0].res.status, "unresolved_user");
      assert.equal(earlyRes.rows[0].res.retryable, true);

      const recorded = await client.query(
        `select count(*)::int as cnt from public.stripe_webhook_events where event_id = 'evt_pg_early_disp'`
      );
      assert.equal(recorded.rows[0].cnt, 0, "Unresolved event must NOT be stored in stripe_webhook_events");

      // Now original payment arrives
      await client.query(
        `select public.process_stripe_webhook_event(
           'evt_pg_late_paid', 'invoice.paid', 1760000401, $1::uuid,
           'cus_pg_001', 'sub_pg_001', 'in_pg_late_999', 'ch_pg_late_999',
           1000, 0, false, null, '2026-10', null
         )`,
        [U_MEMBER]
      );

      // Retry exact same dispute event_id -> succeeds!
      const retryRes = await client.query(
        `select public.process_stripe_webhook_event(
           'evt_pg_early_disp', 'charge.dispute.created', 1760000400, null,
           null, null, null, 'ch_pg_late_999',
           1000, 0, true, null, '2026-10', 'needs_response'
         ) as res`
      );
      assert.equal(retryRes.rows[0].res.status, "ok");
    });

    await check("PG-4: Stale invoice.paid cannot overwrite customer/subscription IDs and trialing stays fail-closed", async () => {
      await client.query(
        `select public.process_stripe_webhook_event(
           'evt_pg_new_sub', 'invoice.paid', 1760001000, $1::uuid,
           'cus_new_pg', 'sub_new_pg', 'in_new_pg', 'ch_new_pg',
           1000, 0, false, null, '2026-11', null
         )`,
        [U_MEMBER]
      );

      await client.query(
        `select public.process_stripe_webhook_event(
           'evt_pg_old_sub', 'invoice.paid', 1760000500, $1::uuid,
           'cus_old_pg', 'sub_old_pg', 'in_old_pg', 'ch_old_pg',
           1000, 0, false, null, '2026-11', null
         )`,
        [U_MEMBER]
      );

      const prof = await client.query(
        `select stripe_customer_id, stripe_subscription_id from public.profiles where id = $1`,
        [U_MEMBER]
      );
      assert.equal(prof.rows[0].stripe_customer_id, "cus_new_pg");
      assert.equal(prof.rows[0].stripe_subscription_id, "sub_new_pg");

      // Cancel, then send trialing -> must remain canceled
      await client.query(
        `update public.profiles set subscription_status = 'canceled' where id = $1`,
        [U_MEMBER]
      );
      const trialRes = await client.query(
        `select public.process_stripe_webhook_event(
           'evt_pg_trial', 'customer.subscription.updated', 1760001100, $1::uuid,
           'cus_new_pg', 'sub_new_pg', null, null,
           0, 0, false, 'trialing', '2026-11', null
         ) as res`,
        [U_MEMBER]
      );
      assert.equal(trialRes.rows[0].res.accessGranted, false);
      const profTrial = await client.query(
        `select subscription_status from public.profiles where id = $1`,
        [U_MEMBER]
      );
      assert.equal(profTrial.rows[0].subscription_status, "canceled");
    });

    await check("PG-5: Concurrent monthly close vs refund webhook on 2 real connections never loses refund", async () => {
      // Seed 2026-08 with ¥1,000 paid
      await client.query(
        `select public.process_stripe_webhook_event(
           'evt_pg_race_paid', 'invoice.paid', 1755000000, $1::uuid,
           'cus_new_pg', 'sub_new_pg', 'in_race_08', 'ch_race_08',
           1000, 0, false, null, '2026-08', null
         )`,
        [U_MEMBER]
      );

      const c1 = await connectWithRetry();
      const c2 = await connectWithRetry();
      try {
        const [closeOut, refundOut] = await Promise.all([
          c1.query(
            `select public.close_monthly_payout_snapshot(
               '2026-08', 1000, 0, 1, 1000, 600, 0, 400,
               '{"playerPayoutRows":[]}'::jsonb, $1::uuid, '{}'::uuid[]
             ) as res`,
            [U_ADMIN]
          ),
          c2.query(
            `select public.process_stripe_webhook_event(
               'evt_pg_race_refund', 'charge.refunded', 1755000100, $1::uuid,
               'cus_new_pg', 'sub_new_pg', 'in_race_08', 'ch_race_08',
               1000, 500, false, null, '2026-08', null
             ) as res`,
            [U_MEMBER]
          ),
        ]);

        const closeStatus = closeOut.rows[0].res.status;
        const adjRecorded = Boolean(refundOut.rows[0].res.adjustmentRecorded);

        // Invariant: EITHER refund won the lock (close rejected with concurrent_payment_change)
        // OR close won the lock (refund recorded a payout_adjustment). NEVER neither!
        const invariantHolds =
          (closeStatus === "concurrent_payment_change" && !adjRecorded) ||
          (closeStatus === "ok" && adjRecorded);
        assert.equal(
          invariantHolds,
          true,
          `Race invariant violated! closeStatus=${closeStatus}, adjRecorded=${adjRecorded}`
        );
      } finally {
        await c1.end();
        await c2.end();
      }
    });

    await check("PG-6: Concurrent update_monthly_payout_snapshot_state on 2 real connections preserves both recipients", async () => {
      const snapRes = await client.query(
        `insert into public.monthly_payout_snapshots (
           billing_month, active_paid_members, total_revenue_jpy,
           player_pool_jpy, referrer_pool_jpy, operator_pool_jpy, breakdown, closed_by
         ) values (
           '2026-07', 2, 2000, 1200, 0, 800,
           jsonb_build_object(
             'playerPayoutRows', jsonb_build_array(
               jsonb_build_object('id', $1::text, 'totalPayout', 600, 'payoutHold', false),
               jsonb_build_object('id', $2::text, 'totalPayout', 600, 'payoutHold', false)
             ),
             'referrerPayoutRows', '[]'::jsonb,
             'paidRecipientIds', '[]'::jsonb,
             'clearedHoldPlayerIds', '[]'::jsonb
           ),
           $3::uuid
         ) returning id`,
        [U_PLAYER_A, U_PLAYER_B, U_ADMIN]
      );
      const snapId = snapRes.rows[0].id;

      const c1 = await connectWithRetry();
      const c2 = await connectWithRetry();
      try {
        const [r1, r2] = await Promise.all([
          c1.query(
            `select public.update_monthly_payout_snapshot_state($1::uuid, 'mark_recipient_paid', $2::uuid, null) as res`,
            [snapId, U_PLAYER_A]
          ),
          c2.query(
            `select public.update_monthly_payout_snapshot_state($1::uuid, 'mark_recipient_paid', $2::uuid, null) as res`,
            [snapId, U_PLAYER_B]
          ),
        ]);
        assert.equal(r1.rows[0].res.status, "ok");
        assert.equal(r2.rows[0].res.status, "ok");

        const finalSnap = await client.query(
          `select breakdown->'paidRecipientIds' as paid_ids from public.monthly_payout_snapshots where id = $1`,
          [snapId]
        );
        const paidIds = finalSnap.rows[0].paid_ids;
        assert.equal(paidIds.length, 2, "Both concurrent recipient updates must be preserved (no lost update)");
        assert.ok(paidIds.includes(U_PLAYER_A));
        assert.ok(paidIds.includes(U_PLAYER_B));

        // Now mark_month_paid succeeds because all payable recipients are paid
        const paidMonth = await client.query(
          `select public.update_monthly_payout_snapshot_state($1::uuid, 'mark_month_paid', null, null) as res`,
          [snapId]
        );
        assert.equal(paidMonth.rows[0].res.status, "ok");
        assert.equal(paidMonth.rows[0].res.snapshot.status, "paid");
      } finally {
        await c1.end();
        await c2.end();
      }
    });

    await check("PG-7: Concurrent consume_free_invite_token on max_uses=1 grants unlimited access atomically to exactly 1 user", async () => {
      const tokenHash = crypto.createHash("sha256").update("real-pg-one-use-token").digest("hex");
      await client.query(
        `insert into public.free_invite_tokens (token_hash, token_prefix, label, created_by_user_id, max_uses, expires_at)
         values ($1, 'REALPG01', 'PG Race Test', $2, 1, now() + interval '7 days')`,
        [tokenHash, U_ADMIN]
      );

      const c1 = await connectWithRetry();
      const c2 = await connectWithRetry();
      try {
        const [r1, r2] = await Promise.all([
          c1.query(`select public.consume_free_invite_token($1, $2::uuid) as res`, [tokenHash, U_INVITEE_1]),
          c2.query(`select public.consume_free_invite_token($1, $2::uuid) as res`, [tokenHash, U_INVITEE_2]),
        ]);
        const okCount = [r1.rows[0].res.ok, r2.rows[0].res.ok].filter(Boolean).length;
        assert.equal(okCount, 1, "Exactly 1 user must succeed on max_uses=1 token under concurrency");

        const winnerId = r1.rows[0].res.ok ? U_INVITEE_1 : U_INVITEE_2;
        const winnerProf = await client.query(
          `select free_access_type, referred_by_user_id from public.profiles where id = $1`,
          [winnerId]
        );
        assert.equal(winnerProf.rows[0].free_access_type, "unlimited");
        assert.equal(winnerProf.rows[0].referred_by_user_id, U_ADMIN);
      } finally {
        await c1.end();
        await c2.end();
      }
    });

    await check("PG-8: Paginated SQL aggregation RPCs return deterministic slices with p_limit / p_offset", async () => {
      // Seed 3 distinct users in 2026-06
      for (const [uid, ev] of [
        [U_MEMBER, "evt_pg_p1"],
        [U_PLAYER_A, "evt_pg_p2"],
        [U_PLAYER_B, "evt_pg_p3"],
      ]) {
        await client.query(
          `insert into public.payment_transactions (user_id, provider, provider_event_id, amount_jpy, status, billing_month)
           values ($1, 'stripe', $2, 1000, 'paid', '2026-06')`,
          [uid, ev]
        );
      }

      const page1 = await client.query(
        `select * from public.get_monthly_net_payments_by_user('2026-06', 2, 0)`
      );
      const page2 = await client.query(
        `select * from public.get_monthly_net_payments_by_user('2026-06', 2, 2)`
      );
      assert.equal(page1.rows.length, 2);
      assert.equal(page2.rows.length, 1);
      const allIds = new Set([...page1.rows, ...page2.rows].map((r) => r.user_id));
      assert.equal(allIds.size, 3);
    });

    console.log(`\n✅ Real PostgreSQL 16 transaction & concurrency audit PASSED (${results.length} scenarios verified).`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("❌ Real PostgreSQL audit FAILED:", err);
  process.exit(1);
});
