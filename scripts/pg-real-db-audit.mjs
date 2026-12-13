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
  "supabase/migrations/20261209_p0_billing_atomicity_disputes_carryover.sql",
  "supabase/migrations/20261209_p2_watch_summary_pagination.sql",
  "supabase/migrations/20261210_review6_checkout_recovery_deficit_atomic_resolve.sql",
  "supabase/migrations/20261213_review7_hardening.sql",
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
            `select public.update_monthly_payout_snapshot_state($1::uuid, 'mark_recipient_paid', $2::uuid, null, $3::uuid, 'ip_pg6_1') as res`,
            [snapId, U_PLAYER_A, U_ADMIN]
          ),
          c2.query(
            `select public.update_monthly_payout_snapshot_state($1::uuid, 'mark_recipient_paid', $2::uuid, null, $3::uuid, 'ip_pg6_2') as res`,
            [snapId, U_PLAYER_B, U_ADMIN]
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
          `select public.update_monthly_payout_snapshot_state($1::uuid, 'mark_month_paid', null, null, $2::uuid, 'ip_pg6_3') as res`,
          [snapId, U_ADMIN]
        );
        assert.equal(paidMonth.rows[0].res.status, "ok");
        assert.equal(paidMonth.rows[0].res.snapshot.status, "paid");

        const auditCount = await client.query(
          `select count(*)::int as c from public.admin_audit_logs where target_type = 'monthly_payout_snapshot' and target_id = $1`,
          [snapId]
        );
        assert.equal(auditCount.rows[0].c, 3, "All 3 payout state transitions must record transactional audit logs");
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

    await check("PG-9 (4-1): Concurrent reserve_stripe_checkout_slot allows only 1 winner and blocks duplicate session", async () => {
      const c1 = await connectWithRetry();
      const c2 = await connectWithRetry();
      try {
        const [r1, r2] = await Promise.all([
          c1.query(`select public.reserve_stripe_checkout_slot($1::uuid, 'price_1000', 60) as res`, [U_MEMBER]),
          c2.query(`select public.reserve_stripe_checkout_slot($1::uuid, 'price_1000', 60) as res`, [U_MEMBER]),
        ]);
        const statuses = [r1.rows[0].res.status, r2.rows[0].res.status].sort();
        assert.deepEqual(statuses, ["in_progress", "reserved"]);

        const winner = r1.rows[0].res.status === "reserved" ? r1.rows[0].res : r2.rows[0].res;
        assert.ok(winner.reservationId.startsWith("pending:"));
        assert.ok(winner.idempotencyKey.startsWith(`checkout:${U_MEMBER}:`));

        const fin = await client.query(
          `select public.finalize_stripe_checkout_slot($1::uuid, $2, 'cs_real_pg_001', 'https://checkout.stripe.com/pay/cs_real_pg_001', 'price_1000', now() + interval '1 hour') as res`,
          [U_MEMBER, winner.reservationId]
        );
        assert.equal(fin.rows[0].res.status, "ok");

        const reuse = await client.query(
          `select public.reserve_stripe_checkout_slot($1::uuid, 'price_1000', 60) as res`,
          [U_MEMBER]
        );
        assert.equal(reuse.rows[0].res.status, "existing_open");
        assert.equal(reuse.rows[0].res.sessionId, "cs_real_pg_001");

        await client.query(`select public.release_stripe_checkout_slot($1::uuid, 'cs_real_pg_001')`, [U_MEMBER]);
      } finally {
        await c1.end();
        await c2.end();
      }
    });

    await check("PG-10 (4-2 & 4-4): Monthly close writes audit_log + carryover_shortfall atomically and rolls back ALL on audit failure", async () => {
      // Seed pending adjustment for 2027-01
      const adjIns = await client.query(
        `insert into public.payout_adjustments (original_billing_month, adjustment_billing_month, user_id, provider_event_id, direction, reason, amount_jpy, status)
         values ('2026-12', '2027-01', $1, 'evt_pg10_adj', 'debit', 'post_close_refund', 1000, 'pending')
         returning id`,
        [U_MEMBER]
      );
      const adjId = adjIns.rows[0].id;

      // 1) Simulate real admin_audit_logs write failure via temporary trigger -> entire close MUST roll back
      await client.query(`
        create or replace function public._pg10_fail_audit() returns trigger language plpgsql as $$
        begin
          raise exception 'simulated audit log storage failure';
        end;
        $$;
        create trigger trg_pg10_fail_audit
          before insert on public.admin_audit_logs
          for each row execute function public._pg10_fail_audit();
      `);

      let failedAsExpected = false;
      try {
        await client.query(
          `select public.close_monthly_payout_snapshot(
             '2027-01', 0, 0, 0, 0, 0, 0, 0, '{}'::jsonb, $1::uuid, array[$2::uuid],
             $3::jsonb, '{"test":true}'::jsonb, 'iphash'
           )`,
          [
            U_ADMIN,
            adjId,
            JSON.stringify([{ recipientId: U_PLAYER_A, recipientType: "player", shortfallJpy: 400 }]),
          ]
        );
      } catch {
        failedAsExpected = true;
      } finally {
        await client.query(`
          drop trigger if exists trg_pg10_fail_audit on public.admin_audit_logs;
          drop function if exists public._pg10_fail_audit();
        `);
      }
      assert.equal(failedAsExpected, true, "Audit failure must raise and abort the transaction");

      // Verify snapshot was NOT created and adjustment is STILL 'pending' (no lost adjustment!)
      const snapCheck = await client.query(
        `select count(*)::int as c from public.monthly_payout_snapshots where billing_month = '2027-01'`
      );
      assert.equal(snapCheck.rows[0].c, 0);
      const adjStillPending = await client.query(
        `select status from public.payout_adjustments where id = $1`,
        [adjId]
      );
      assert.equal(adjStillPending.rows[0].status, "pending");

      // 2) Valid close -> snapshot + applied adjustment + carryover_shortfall + admin_audit_logs all commit together
      const okClose = await client.query(
        `select public.close_monthly_payout_snapshot(
           '2027-01', 0, 0, 0, 0, 0, 0, 0, '{}'::jsonb, $1::uuid, array[$2::uuid],
           $3::jsonb, '{"billing_month":"2027-01"}'::jsonb, 'iphash_ok'
         ) as res`,
        [
          U_ADMIN,
          adjId,
          JSON.stringify([{ recipientId: U_PLAYER_A, recipientType: "player", shortfallJpy: 400 }]),
        ]
      );
      assert.equal(okClose.rows[0].res.status, "ok");
      assert.equal(okClose.rows[0].res.carryoverCount, 1);

      const carryoverRow = await client.query(
        `select reason, amount_jpy, status, target_recipient_id, target_recipient_type
         from public.payout_adjustments
         where reason = 'carryover_shortfall' and original_billing_month = '2027-01'`
      );
      assert.equal(carryoverRow.rows.length, 1);
      assert.equal(carryoverRow.rows[0].amount_jpy, 400);
      assert.equal(carryoverRow.rows[0].status, "pending");
      assert.equal(carryoverRow.rows[0].target_recipient_id, U_PLAYER_A);
      assert.equal(carryoverRow.rows[0].target_recipient_type, "player");

      const auditRow = await client.query(
        `select action, actor_user_id from public.admin_audit_logs
         where action = 'payout.close_month' and target_id = $1`,
        [okClose.rows[0].res.snapshot.id]
      );
      assert.equal(auditRow.rows.length, 1);
      assert.equal(auditRow.rows[0].actor_user_id, U_ADMIN);
    });

    await check("PG-11 (4-3): Post-close delayed invoice.paid records a credit adjustment for next month", async () => {
      // 2027-01 is already closed in PG-10
      const res = await client.query(
        `select public.process_stripe_webhook_event(
           'evt_pg11_delayed_pay', 'invoice.paid', 1785000000, $1::uuid,
           'cus_pg11', 'sub_pg11', 'in_pg11_delayed', 'ch_pg11_delayed',
           1000, 0, false, null, '2027-01', null, null, 'pi_pg11_delayed'
         ) as res`,
        [U_MEMBER]
      );
      assert.equal(res.rows[0].res.status, "ok");
      assert.equal(res.rows[0].res.adjustmentRecorded, true);

      const adj = await client.query(
        `select direction, reason, amount_jpy, status, original_billing_month
         from public.payout_adjustments where provider_event_id = 'evt_pg11_delayed_pay'`
      );
      assert.equal(adj.rows.length, 1);
      assert.equal(adj.rows[0].direction, "credit");
      assert.equal(adj.rows[0].reason, "post_close_payment");
      assert.equal(adj.rows[0].amount_jpy, 1000);
      assert.equal(adj.rows[0].original_billing_month, "2027-01");
    });

    await check("PG-12 (4-5): Out-of-order charge.dispute.closed (won) BEFORE created never inflates revenue", async () => {
      // Seed paid charge in 2027-02
      await client.query(
        `select public.process_stripe_webhook_event(
           'evt_pg12_paid', 'invoice.paid', 1786000000, $1::uuid,
           'cus_pg12', 'sub_pg12', 'in_pg12', 'ch_pg12_ooo',
           1000, 0, false, null, '2027-02', null, null, 'pi_pg12_ooo'
         )`,
        [U_MEMBER]
      );

      // 1) Out-of-order: dispute.closed (won) arrives FIRST
      const wonFirst = await client.query(
        `select public.process_stripe_webhook_event(
           'evt_pg12_won_first', 'charge.dispute.closed', 1786000200, null,
           null, null, null, 'ch_pg12_ooo',
           1000, 0, false, null, '2027-02', 'won', 'dp_pg12_ooo', 'pi_pg12_ooo'
         ) as res`
      );
      assert.equal(wonFirst.rows[0].res.status, "ok");
      assert.equal(wonFirst.rows[0].res.restoredAmountJpy, 0, "Must NOT restore before debit happened");

      // 2) Late-arriving dispute.created for same dispute_id must NOT debit
      const createdLate = await client.query(
        `select public.process_stripe_webhook_event(
           'evt_pg12_created_late', 'charge.dispute.created', 1786000100, null,
           null, null, null, 'ch_pg12_ooo',
           1000, 0, true, null, '2027-02', 'needs_response', 'dp_pg12_ooo', 'pi_pg12_ooo'
         ) as res`
      );
      assert.equal(createdLate.rows[0].res.status, "ok");
      assert.equal(createdLate.rows[0].res.refundDeltaJpy, 0, "Already-won dispute must not debit");
      assert.equal(createdLate.rows[0].res.alreadyWon, true);

      // Net revenue for 2027-02 must remain exactly ¥1,000 (not ¥2,000, not ¥0)
      const net = await client.query(
        `select net_jpy::int from public.get_monthly_net_payments_by_user('2027-02', 100, 0) where user_id = $1`,
        [U_MEMBER]
      );
      assert.equal(net.rows[0].net_jpy, 1000);
    });

    await check("PG-13 (N1 Basil & N2): Basil payment_intent refund maps to closed month & older-month refund keeps newer paid month active", async () => {
      // Member pays for 2027-03 (with Basil payment_intent only, no charge_id) and 2027-04
      await client.query(
        `select public.process_stripe_webhook_event(
           'evt_pg13_pay_mar', 'invoice.paid', 1798761600, $1::uuid,
           'cus_pg13', 'sub_pg13', 'in_pg13_mar', null,
           1000, 0, false, null, '2027-03', null, null, 'pi_pg13_basil_mar'
         )`,
        [U_MEMBER]
      );
      // Close 2027-03
      await client.query(
        `select public.close_monthly_payout_snapshot(
           '2027-03', 1000, 0, 1, 1000, 600, 0, 400, '{}'::jsonb, $1::uuid, '{}'::uuid[],
           '[]'::jsonb, null, null
         )`,
        [U_ADMIN]
      );
      // Member pays for 2027-04
      await client.query(
        `select public.process_stripe_webhook_event(
           'evt_pg13_pay_apr', 'invoice.paid', 1801440000, $1::uuid,
           'cus_pg13', 'sub_pg13', 'in_pg13_apr', 'ch_pg13_apr',
           1000, 0, false, null, '2027-04', null, null, 'pi_pg13_basil_apr'
         )`,
        [U_MEMBER]
      );

      // Basil-style charge.refunded on 2027-03 (no invoice_id, matched via payment_intent_id)
      const refMar = await client.query(
        `select public.process_stripe_webhook_event(
           'evt_pg13_ref_mar', 'charge.refunded', 1801500000, null,
           null, 'sub_pg13', null, 'ch_pg13_mar_new',
           1000, 1000, true, null, '2027-04', null, null, 'pi_pg13_basil_mar'
         ) as res`
      );
      assert.equal(refMar.rows[0].res.status, "ok");
      assert.equal(refMar.rows[0].res.billingMonth, "2027-03", "Basil refund must resolve original closed month 2027-03");
      assert.equal(refMar.rows[0].res.adjustmentRecorded, true, "Closed month refund must record payout_adjustment");
      assert.equal(refMar.rows[0].res.keptActiveForNewerMonth, true, "N2: Newer paid month 2027-04 must keep subscription active");

      const prof = await client.query(
        `select subscription_status from public.profiles where id = $1`,
        [U_MEMBER]
      );
      assert.equal(prof.rows[0].subscription_status, "active");
    });

    await check("PG-14 (4-6 & D03): Program/viewer/player watch summary RPCs paginate cleanly and schema.sql enforces 4h cap", async () => {
      const prog1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
      const prog2 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
      const prog3 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3";
      await client.query(
        `insert into public.programs (id, player_id, title, video_url, duration_seconds, is_published)
         values
           ($1, $4, 'P1', 'https://iframe.mediadelivery.net/embed/1/p1', 600, true),
           ($2, $5, 'P2', 'https://iframe.mediadelivery.net/embed/1/p2', 600, true),
           ($3, $4, 'P3', 'https://iframe.mediadelivery.net/embed/1/p3', 600, true)
         on conflict (id) do nothing`,
        [prog1, prog2, prog3, U_PLAYER_A, U_PLAYER_B]
      );
      await client.query(
        `insert into public.watch_logs (viewer_id, program_id, player_id, watched_seconds, is_counted_for_payout, billing_month)
         values
           ($1, $2, $5, 120, true, '2027-05'),
           ($1, $3, $6, 180, true, '2027-05'),
           ($7, $4, $5, 240, true, '2027-05')`,
        [U_MEMBER, prog1, prog2, prog3, U_PLAYER_A, U_PLAYER_B, U_INVITEE_1]
      );

      const progP1 = await client.query(`select * from public.get_monthly_program_watch_summary('2027-05', 2, 0)`);
      const progP2 = await client.query(`select * from public.get_monthly_program_watch_summary('2027-05', 2, 2)`);
      assert.equal(progP1.rows.length, 2);
      assert.equal(progP2.rows.length, 1);

      const playerP1 = await client.query(`select * from public.get_monthly_player_watch_summary('2027-05', 1, 0)`);
      const playerP2 = await client.query(`select * from public.get_monthly_player_watch_summary('2027-05', 1, 1)`);
      assert.equal(playerP1.rows.length, 1);
      assert.equal(playerP2.rows.length, 1);
      assert.notEqual(playerP1.rows[0].player_id, playerP2.rows[0].player_id);

      const viewerP1 = await client.query(`select * from public.get_monthly_viewer_watch_summary('2027-05', 1, 0)`);
      const viewerP2 = await client.query(`select * from public.get_monthly_viewer_watch_summary('2027-05', 1, 1)`);
      assert.equal(viewerP1.rows.length, 1);
      assert.equal(viewerP2.rows.length, 1);

      const schemaText = fs.readFileSync(path.join(ROOT, "supabase/schema.sql"), "utf8");
      assert.equal(schemaText.includes("v_daily_valid_cap_sec constant bigint := 14400;"), true);
      assert.equal(schemaText.includes("28800"), false);
    });

    await check("PG-15 (4-1): Timed-out pending checkout slot preserves exact idempotency_key for crash recovery", async () => {
      await client.query(`select public.release_stripe_checkout_slot($1::uuid, null)`, [U_MEMBER]);
      const first = await client.query(
        `select public.reserve_stripe_checkout_slot($1::uuid, 'price_1000', 60) as res`,
        [U_MEMBER]
      );
      assert.equal(first.rows[0].res.status, "reserved");
      assert.equal(first.rows[0].res.recovered, false);
      const origKey = first.rows[0].res.idempotencyKey;
      const origResId = first.rows[0].res.reservationId;

      // Simulate network timeout / lock expiry while Stripe may have already created the session
      await client.query(
        `update public.stripe_checkout_sessions set locked_until = now() - interval '5 seconds' where user_id = $1`,
        [U_MEMBER]
      );

      // Retry within 23h window -> MUST return the EXACT same idempotencyKey & reservationId
      const retry = await client.query(
        `select public.reserve_stripe_checkout_slot($1::uuid, 'price_1000', 60) as res`,
        [U_MEMBER]
      );
      assert.equal(retry.rows[0].res.status, "reserved");
      assert.equal(retry.rows[0].res.recovered, true);
      assert.equal(retry.rows[0].res.idempotencyKey, origKey);
      assert.equal(retry.rows[0].res.reservationId, origResId);

      await client.query(`select public.release_stripe_checkout_slot($1::uuid, $2)`, [U_MEMBER, origResId]);
    });

    await check("PG-16 (4-2): Monthly close persists negative operator_pool_jpy deficit accurately without clamping to 0", async () => {
      const closeRes = await client.query(
        `select public.close_monthly_payout_snapshot(
           '2027-06', 0, 0, 0, 0, 0, 0, -300, '{"operatorDeficitJpy":300}'::jsonb, $1::uuid,
           '{}'::uuid[], '[]'::jsonb, null, null
         ) as res`,
        [U_ADMIN]
      );
      assert.equal(closeRes.rows[0].res.status, "ok");
      assert.equal(closeRes.rows[0].res.snapshot.operator_pool_jpy, -300);

      const dbRow = await client.query(
        `select operator_pool_jpy from public.monthly_payout_snapshots where billing_month = '2027-06'`
      );
      assert.equal(dbRow.rows[0].operator_pool_jpy, -300);
    });

    await check("PG-17 (4-3): resolve_payout_adjustment_atomic prevents concurrent double-resolution and rolls back on audit failure", async () => {
      const ins = await client.query(
        `insert into public.payout_adjustments (original_billing_month, adjustment_billing_month, user_id, provider_event_id, direction, reason, amount_jpy, status)
         values ('2027-06', '2027-07', $1, 'evt_pg17_resolve', 'debit', 'post_close_refund', 600, 'pending')
         returning id`,
        [U_MEMBER]
      );
      const adjId = ins.rows[0].id;

      // 1) Audit failure must roll back status change
      await client.query(`
        create or replace function public._pg17_fail_audit() returns trigger language plpgsql as $$
        begin
          raise exception 'simulated audit failure on resolve';
        end;
        $$;
        create trigger trg_pg17_fail_audit
          before insert on public.admin_audit_logs
          for each row execute function public._pg17_fail_audit();
      `);
      let rolledBack = false;
      try {
        await client.query(
          `select public.resolve_payout_adjustment_atomic($1::uuid, 'operator_absorbed', 'note', $2::uuid, 'ip')`,
          [adjId, U_ADMIN]
        );
      } catch {
        rolledBack = true;
      } finally {
        await client.query(`
          drop trigger if exists trg_pg17_fail_audit on public.admin_audit_logs;
          drop function if exists public._pg17_fail_audit();
        `);
      }
      assert.equal(rolledBack, true);
      const stillPending = await client.query(`select status from public.payout_adjustments where id = $1`, [adjId]);
      assert.equal(stillPending.rows[0].status, "pending");

      // 2) Concurrent resolution from 2 admin connections -> exactly 1 ok, 1 already_resolved
      const c1 = await connectWithRetry();
      const c2 = await connectWithRetry();
      try {
        const [r1, r2] = await Promise.all([
          c1.query(
            `select public.resolve_payout_adjustment_atomic($1::uuid, 'recovered_externally', 'bank transfer', $2::uuid, 'ip1') as res`,
            [adjId, U_ADMIN]
          ),
          c2.query(
            `select public.resolve_payout_adjustment_atomic($1::uuid, 'operator_absorbed', 'write off', $2::uuid, 'ip2') as res`,
            [adjId, U_ADMIN]
          ),
        ]);
        const statuses = [r1.rows[0].res.status, r2.rows[0].res.status].sort();
        assert.deepEqual(statuses, ["already_resolved", "ok"]);

        const audits = await client.query(
          `select count(*)::int as c from public.admin_audit_logs where action = 'payout.resolve_adjustment' and target_id = $1`,
          [adjId]
        );
        assert.equal(audits.rows[0].c, 1);
      } finally {
        await c1.end();
        await c2.end();
      }
    });

    await check("PG-18 (3-2): Legacy free_invite_tokens enforce 1-use constraint and 24-hour cap inside consume_free_invite_token", async () => {
      // 1) max_uses > 1 must be rejected by DB constraint
      let constraintRejected = false;
      try {
        await client.query(
          `insert into public.free_invite_tokens (token_hash, token_prefix, label, created_by_user_id, max_uses, expires_at)
           values ($1, 'PG18MULT', 'Multi-use attempt', $2, 5, now() + interval '12 hours')`,
          [crypto.createHash("sha256").update("pg18-multi").digest("hex"), U_ADMIN]
        );
      } catch {
        constraintRejected = true;
      }
      assert.equal(constraintRejected, true, "free_invite_tokens_max_uses_check must reject max_uses > 1");

      // 2) Token created 25h ago with expires_at 7 days in the future must be rejected as expired
      const oldHash = crypto.createHash("sha256").update("pg18-old-25h").digest("hex");
      await client.query(
        `insert into public.free_invite_tokens (token_hash, token_prefix, label, created_by_user_id, max_uses, expires_at, created_at)
         values ($1, 'PG18OLD1', 'Legacy 25h token', $2, 1, now() + interval '7 days', now() - interval '25 hours')`,
        [oldHash, U_ADMIN]
      );
      const uFresh = "99999999-9999-4999-8999-999999999918";
      await client.query(`insert into auth.users (id, email) values ($1, 'pg18@example.com') on conflict do nothing`, [uFresh]);
      await client.query(`insert into public.profiles (id, email, display_name) values ($1, 'pg18@example.com', 'PG18') on conflict do nothing`, [uFresh]);

      const consumeOld = await client.query(
        `select public.consume_free_invite_token($1, $2::uuid) as res`,
        [oldHash, uFresh]
      );
      assert.equal(consumeOld.rows[0].res.ok, false);
      assert.equal(consumeOld.rows[0].res.reason, "expired");
    });

    await check("PG-19 (3-4): resolve_payout_adjustment_atomic rejects already-applied (offset) adjustments", async () => {
      const ins = await client.query(
        `insert into public.payout_adjustments (original_billing_month, adjustment_billing_month, user_id, provider_event_id, direction, reason, amount_jpy, status)
         values ('2027-06', '2027-07', $1, 'evt_pg19_applied', 'debit', 'post_close_refund', 400, 'applied')
         returning id`,
        [U_MEMBER]
      );
      const adjId = ins.rows[0].id;

      const res = await client.query(
        `select public.resolve_payout_adjustment_atomic($1::uuid, 'operator_absorbed', 'should fail', $2::uuid, 'ip19') as res`,
        [adjId, U_ADMIN]
      );
      assert.equal(res.rows[0].res.status, "already_applied");

      const row = await client.query(`select status from public.payout_adjustments where id = $1`, [adjId]);
      assert.equal(row.rows[0].status, "applied", "applied adjustment must remain unchanged");
    });

    await check("PG-20 (3-5): update_monthly_payout_snapshot_state rolls back state mutation when admin_audit_logs insert fails", async () => {
      const snapRes = await client.query(
        `insert into public.monthly_payout_snapshots (
           billing_month, active_paid_members, total_revenue_jpy,
           player_pool_jpy, referrer_pool_jpy, operator_pool_jpy, breakdown, closed_by
         ) values (
           '2027-08', 1, 1000, 600, 0, 400,
           jsonb_build_object(
             'playerPayoutRows', jsonb_build_array(
               jsonb_build_object('id', $1::text, 'totalPayout', 600, 'payoutHold', true)
             ),
             'referrerPayoutRows', '[]'::jsonb,
             'paidRecipientIds', '[]'::jsonb,
             'clearedHoldPlayerIds', '[]'::jsonb
           ),
           $2::uuid
         ) returning id`,
        [U_PLAYER_A, U_ADMIN]
      );
      const snapId = snapRes.rows[0].id;

      await client.query(`
        create or replace function public._pg20_fail_audit() returns trigger language plpgsql as $$
        begin
          raise exception 'simulated audit failure on payout state update';
        end;
        $$;
        create trigger trg_pg20_fail_audit
          before insert on public.admin_audit_logs
          for each row execute function public._pg20_fail_audit();
      `);
      let rolledBack = false;
      try {
        await client.query(
          `select public.update_monthly_payout_snapshot_state($1::uuid, 'clear_hold', null, $2::uuid, $3::uuid, 'ip20')`,
          [snapId, U_PLAYER_A, U_ADMIN]
        );
      } catch {
        rolledBack = true;
      } finally {
        await client.query(`
          drop trigger if exists trg_pg20_fail_audit on public.admin_audit_logs;
          drop function if exists public._pg20_fail_audit();
        `);
      }
      assert.equal(rolledBack, true);

      const afterSnap = await client.query(
        `select breakdown->'clearedHoldPlayerIds' as cleared_ids from public.monthly_payout_snapshots where id = $1`,
        [snapId]
      );
      assert.deepEqual(afterSnap.rows[0].cleared_ids, [], "Hold clearance must roll back if audit log insert fails");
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
