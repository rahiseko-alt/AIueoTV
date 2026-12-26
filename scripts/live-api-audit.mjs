import http from "node:http";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const IDS = {
  admin: "11111111-1111-4111-8111-111111111111",
  paidViewer: "22222222-2222-4222-8222-222222222222",
  expiredViewer: "33333333-3333-4333-8333-333333333333",
  playerA: "44444444-4444-4444-8444-444444444444",
  playerB: "55555555-5555-4555-8555-555555555555",
  referrer: "66666666-6666-4666-8666-666666666666",
  mfaAdmin: "77777777-7777-4777-8777-777777777777",
  progA: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
};

function makeFakeJwt(payload) {
  const h = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const p = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${h}.${p}.sig`;
}

const TOKENS = {
  admin: "tok-admin",
  mfaAdminAal1: makeFakeJwt({ sub: IDS.mfaAdmin, aal: "aal1" }),
  mfaAdminAal2: makeFakeJwt({ sub: IDS.mfaAdmin, aal: "aal2" }),
  paidViewer: "tok-paid-viewer",
  expiredViewer: "tok-expired-viewer",
  playerA: "tok-player-a",
  playerB: "tok-player-b",
  referrer: "tok-referrer",
};

function currentMonthJst() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
  })
    .format(new Date())
    .slice(0, 7);
}

function createMockDb() {
  const month = currentMonthJst();
  const nowIso = new Date().toISOString();
  const pastIso = new Date(Date.now() - 86_400_000 * 3).toISOString();

  const tables = {
    profiles: [
      {
        id: IDS.admin,
        email: "admin@aiueo.tv",
        display_name: "Admin User",
        avatar_url: null,
        is_player: true,
        is_referrer: true,
        is_admin: true,
        referral_code: "ADMIN001",
        referred_by_user_id: null,
        subscription_status: "none",
        billing_source: "none",
        free_access_type: "unlimited",
        free_access_expires_at: null,
        count_free_watch_for_payout: false,
        bank_status: "registered",
        joined_at: nowIso,
        updated_at: nowIso,
      },
      {
        id: IDS.paidViewer,
        email: "viewer@example.com",
        display_name: "Paid Viewer",
        avatar_url: null,
        is_player: false,
        is_referrer: false,
        is_admin: false,
        referral_code: "VIEW0001",
        referred_by_user_id: IDS.referrer,
        subscription_status: "active",
        billing_source: "stripe",
        free_access_type: "none",
        free_access_expires_at: null,
        count_free_watch_for_payout: false,
        bank_status: "unregistered",
        joined_at: nowIso,
        updated_at: nowIso,
      },
      {
        id: IDS.expiredViewer,
        email: "expired@example.com",
        display_name: "Expired Viewer",
        avatar_url: null,
        is_player: false,
        is_referrer: false,
        is_admin: false,
        referral_code: "EXP00001",
        referred_by_user_id: null,
        subscription_status: "none",
        billing_source: "none",
        free_access_type: "two_weeks",
        free_access_expires_at: pastIso,
        count_free_watch_for_payout: false,
        bank_status: "unregistered",
        joined_at: pastIso,
        updated_at: pastIso,
      },
      {
        id: IDS.playerA,
        email: "playera@example.com",
        display_name: "Player A",
        avatar_url: null,
        is_player: true,
        is_referrer: false,
        is_admin: false,
        referral_code: "PLAYA001",
        referred_by_user_id: null,
        subscription_status: "active",
        billing_source: "stripe",
        free_access_type: "unlimited",
        free_access_expires_at: null,
        count_free_watch_for_payout: false,
        bank_status: "registered",
        joined_at: nowIso,
        updated_at: nowIso,
      },
      {
        id: IDS.playerB,
        email: "playerb@example.com",
        display_name: "Player B",
        avatar_url: null,
        is_player: true,
        is_referrer: false,
        is_admin: false,
        referral_code: "PLAYB001",
        referred_by_user_id: null,
        subscription_status: "none",
        billing_source: "none",
        free_access_type: "unlimited",
        free_access_expires_at: null,
        count_free_watch_for_payout: false,
        bank_status: "registered",
        joined_at: nowIso,
        updated_at: nowIso,
      },
      {
        id: IDS.referrer,
        email: "ref@example.com",
        display_name: "Referrer User",
        avatar_url: null,
        is_player: false,
        is_referrer: true,
        is_admin: false,
        referral_code: "REF00001",
        referred_by_user_id: null,
        subscription_status: "none",
        billing_source: "none",
        free_access_type: "none",
        free_access_expires_at: null,
        count_free_watch_for_payout: false,
        bank_status: "registered",
        joined_at: nowIso,
        updated_at: nowIso,
      },
    ],
    programs: [
      {
        id: IDS.progA,
        player_id: IDS.playerA,
        title: "Player A Original Show",
        video_url: "https://iframe.mediadelivery.net/embed/99999/video-secret-guid-1234",
        thumbnail_url: "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=900&q=85",
        duration_seconds: 1200,
        is_published: true,
        deleted_at: null,
        created_at: nowIso,
      },
    ],
    watch_logs: [
      {
        id: 1,
        viewer_id: IDS.paidViewer,
        program_id: IDS.progA,
        player_id: IDS.playerA,
        watched_seconds: 180,
        watch_type: "paid",
        is_counted_for_payout: true,
        billing_month: month,
        recorded_at: new Date(Date.now() - 120_000).toISOString(),
      },
    ],
    comments: [],
    user_devices: [],
    user_sessions: [],
    watch_sessions: [],
    admin_audit_logs: [],
    free_invite_tokens: [],
    free_invite_redemptions: [],
    bunny_video_uploads: [],
    api_rate_limits: [],
    stripe_webhook_events: [],
    payment_transactions: [
      {
        id: crypto.randomUUID(),
        user_id: IDS.paidViewer,
        provider: "stripe",
        provider_event_id: "evt_seed_paid_001",
        provider_invoice_id: "in_seed_paid_001",
        amount_jpy: 1000,
        status: "paid",
        billing_month: month,
        created_at: new Date().toISOString(),
      },
    ],
    monthly_payout_snapshots: [],
    payout_adjustments: [],
    stripe_checkout_sessions: [],
  };

  let nextCommentId = 1;
  let nextWatchId = 2;
  let nextAuditId = 1;

  function matchCondition(val, expr) {
    if (expr.startsWith("eq.")) {
      const target = expr.slice(3);
      if (target === "true") return val === true;
      if (target === "false") return val === false;
      return String(val ?? "") === target;
    }
    if (expr.startsWith("neq.")) {
      const target = expr.slice(4);
      return String(val ?? "") !== target;
    }
    if (expr.startsWith("ilike.")) {
      const target = expr.slice(6).toLowerCase();
      return String(val ?? "").toLowerCase() === target;
    }
    if (expr.startsWith("is.")) {
      const target = expr.slice(3);
      if (target === "null") return val === null || val === undefined;
      return true;
    }
    if (expr.startsWith("in.(") && expr.endsWith(")")) {
      const list = expr
        .slice(4, -1)
        .split(",")
        .map((s) => s.replace(/^"|"$/g, ""));
      return list.includes(String(val));
    }
    if (expr.startsWith("gte.")) {
      return String(val ?? "") >= expr.slice(4);
    }
    if (expr.startsWith("gt.")) {
      return String(val ?? "") > expr.slice(3);
    }
    if (expr.startsWith("lte.")) {
      return String(val ?? "") <= expr.slice(4);
    }
    if (expr.startsWith("lt.")) {
      return String(val ?? "") < expr.slice(3);
    }
    return true;
  }

  function applyQuery(rows, urlObj) {
    let out = [...rows];
    for (const [k, v] of urlObj.searchParams.entries()) {
      if (["select", "order", "limit", "offset", "on_conflict"].includes(k)) continue;
      out = out.filter((r) => matchCondition(r[k], v));
    }
    const orderParam = urlObj.searchParams.get("order");
    if (orderParam) {
      const [col, dir] = orderParam.split(".");
      out.sort((a, b) => {
        const av = a[col] ?? "";
        const bv = b[col] ?? "";
        if (av < bv) return dir === "desc" ? 1 : -1;
        if (av > bv) return dir === "desc" ? -1 : 1;
        return 0;
      });
    }
    const offsetParam = Number(urlObj.searchParams.get("offset") || 0);
    const limitParam = urlObj.searchParams.get("limit");
    if (offsetParam > 0 || limitParam) {
      const lim = limitParam ? Number(limitParam) : out.length;
      out = out.slice(offsetParam, offsetParam + lim);
    }
    return out;
  }

  function pickColumns(row, selectParam) {
    if (!selectParam || selectParam === "*") return { ...row };
    const cols = selectParam.split(",").map((c) => c.trim()).filter(Boolean);
    const picked = {};
    for (const c of cols) {
      picked[c] = row[c] ?? null;
    }
    return picked;
  }

  function handleRpc(name, params) {
    if (name === "get_monthly_program_watch_summary") {
      const map = new Map();
      for (const w of tables.watch_logs) {
        if (w.billing_month !== params.p_billing_month) continue;
        const cur = map.get(w.program_id) || { program_id: w.program_id, valid_seconds: 0, free_seconds: 0 };
        if (w.is_counted_for_payout === true) cur.valid_seconds += w.watched_seconds;
        else cur.free_seconds += w.watched_seconds;
        map.set(w.program_id, cur);
      }
      return Array.from(map.values());
    }
    if (name === "get_monthly_viewer_watch_summary") {
      const map = new Map();
      for (const w of tables.watch_logs) {
        if (w.billing_month !== params.p_billing_month) continue;
        const cur = map.get(w.viewer_id) || { viewer_id: w.viewer_id, total_seconds: 0 };
        cur.total_seconds += w.watched_seconds;
        map.set(w.viewer_id, cur);
      }
      return Array.from(map.values());
    }
    if (name === "get_monthly_player_watch_summary") {
      const map = new Map();
      for (const w of tables.watch_logs) {
        if (w.billing_month !== params.p_billing_month) continue;
        const cur = map.get(w.player_id) || { player_id: w.player_id, valid_seconds: 0, free_seconds: 0 };
        if (w.is_counted_for_payout === true) cur.valid_seconds += w.watched_seconds;
        else cur.free_seconds += w.watched_seconds;
        map.set(w.player_id, cur);
      }
      return Array.from(map.values());
    }
    if (name === "claim_or_heartbeat_session") {
      const uid = params.p_user_id;
      const did = params.p_device_id;
      const sid = params.p_session_id;
      const label = params.p_device_label || "Browser";
      const ipHash = params.p_ip_hash || "hash";
      const action = params.p_action || "heartbeat";
      const maxDev = Number(params.p_max_devices || 2);
      const now = new Date().toISOString();

      let activeDevices = tables.user_devices.filter((d) => d.user_id === uid && !d.is_revoked);
      const known = activeDevices.find((d) => d.device_id === did);
      if (!known && action !== "release") {
        if (activeDevices.length >= maxDev) {
          return {
            status: "device_limit_exceeded",
            maxDevices: maxDev,
            devices: activeDevices.map((d) => ({
              deviceId: d.device_id,
              deviceLabel: d.device_label,
              firstSeenAt: d.first_seen_at,
              lastSeenAt: d.last_seen_at,
              ipHash: d.ip_hash,
            })),
          };
        }
        const dev = {
          id: `dev-row-${Date.now()}-${Math.random()}`,
          user_id: uid,
          device_id: did,
          device_label: label,
          user_agent: params.p_user_agent || "",
          ip_hash: ipHash,
          first_seen_at: now,
          last_seen_at: now,
          is_revoked: false,
        };
        tables.user_devices.push(dev);
        activeDevices = tables.user_devices.filter((d) => d.user_id === uid && !d.is_revoked);
      } else if (known) {
        known.last_seen_at = now;
        known.device_label = label;
        known.ip_hash = ipHash;
      }

      let sess = tables.user_sessions.find((s) => s.user_id === uid);
      if (action === "release") {
        if (sess && sess.active_session_id === sid) {
          sess.active_session_id = "";
          sess.updated_at = now;
        }
        return { status: "released" };
      }

      if (action === "heartbeat") {
        if (sess && sess.active_session_id && sess.active_session_id !== sid) {
          return {
            status: "kicked",
            activeDeviceLabel: sess.active_device_label || "Other",
            activeDeviceId: sess.active_device_id,
          };
        }
      }

      if (!sess) {
        sess = {
          user_id: uid,
          active_session_id: sid,
          active_device_id: did,
          active_device_label: label,
          active_ip_hash: ipHash,
          last_heartbeat_at: now,
          switch_count_24h: 0,
          last_switched_at: null,
          suspicious_sharing_flag: false,
          updated_at: now,
        };
        tables.user_sessions.push(sess);
      } else {
        if (action === "claim" && sess.active_device_id !== did) {
          sess.switch_count_24h += 1;
          sess.last_switched_at = now;
          if (sess.switch_count_24h >= Number(params.p_suspicious_threshold || 4)) {
            sess.suspicious_sharing_flag = true;
          }
        }
        sess.active_session_id = sid;
        sess.active_device_id = did;
        sess.active_device_label = label;
        sess.active_ip_hash = ipHash;
        sess.last_heartbeat_at = now;
        sess.updated_at = now;
      }

      return {
        status: "ok",
        devices: activeDevices.map((d) => ({
          deviceId: d.device_id,
          deviceLabel: d.device_label,
          firstSeenAt: d.first_seen_at,
          lastSeenAt: d.last_seen_at,
          ipHash: d.ip_hash,
        })),
        sessionSummary: {
          hasActiveSession: Boolean(sess.active_session_id),
          activeDeviceId: sess.active_device_id,
          activeDeviceLabel: sess.active_device_label,
          lastHeartbeatAt: sess.last_heartbeat_at,
          switchCount24h: sess.switch_count_24h,
          suspiciousSharingFlag: sess.suspicious_sharing_flag,
        },
      };
    }
    if (name === "record_verified_watch_heartbeat") {
      const uid = params.p_viewer_id;
      const pid = params.p_program_id;
      const sid = params.p_session_id;
      const did = params.p_device_id;
      const jti = params.p_token_jti;
      const iat = Number(params.p_token_iat || 0);
      const seq = Number(params.p_seq || 0);
      const rawPlayed = Number(params.p_raw_played || 0);
      const watchTypeParam = params.p_watch_type;
      const accessCounted = Boolean(params.p_access_counted);
      const billingMonth = params.p_billing_month;

      const viewer = tables.profiles.find((p) => p.id === uid);
      if (!viewer) return { status: "profile_not_found" };
      const prog = tables.programs.find((p) => p.id === pid);
      if (!prog || !prog.is_published || prog.deleted_at) {
        return { status: "program_not_found" };
      }

      const nowMs = Date.now();
      const elapsedSinceStart = nowMs / 1000 - iat;
      if (elapsedSinceStart < 15) {
        return {
          status: "watch_too_short",
          retryAfterSec: Math.max(1, Math.ceil(15 - elapsedSinceStart)),
        };
      }

      const existingWs = tables.watch_sessions.find((s) => s.token_jti === jti);
      if (existingWs) {
        if (existingWs.user_id !== uid || existingWs.program_id !== pid) {
          return { status: "binding_mismatch" };
        }
        if (seq <= Number(existingWs.last_seq || 0)) {
          return { status: "replay_seq", lastSeq: Number(existingWs.last_seq || 0) };
        }
      }

      const viewerLogs = tables.watch_logs
        .filter((w) => w.viewer_id === uid)
        .sort((a, b) => Date.parse(b.recorded_at) - Date.parse(a.recorded_at));
      const latestLog = viewerLogs[0];
      let elapsedSinceLast = Infinity;
      if (latestLog) {
        const lastMs = Date.parse(latestLog.recorded_at);
        elapsedSinceLast = (nowMs - lastMs) / 1000;
        if (elapsedSinceLast < 25) {
          return {
            status: "heartbeat_too_frequent",
            retryAfterSec: Math.max(1, Math.ceil(25 - elapsedSinceLast)),
          };
        }
      }

      const effectiveElapsed = Math.min(elapsedSinceLast, elapsedSinceStart);
      const maxElapsed = Math.min(65, Math.max(0, Math.floor(effectiveElapsed) + 1));
      const claimed = Math.min(65, Math.max(1, Math.round(rawPlayed)));
      const credited = Math.min(claimed, maxElapsed);
      if (credited < 1) {
        return { status: "insufficient_seconds" };
      }

      const cutoff24h = nowMs - 24 * 60 * 60 * 1000;
      let prog24hSec = 0;
      let valid24hSec = 0;
      for (const w of tables.watch_logs) {
        if (w.viewer_id === uid && Date.parse(w.recorded_at) >= cutoff24h) {
          if (w.program_id === pid) prog24hSec += Number(w.watched_seconds || 0);
          if (w.is_counted_for_payout === true) valid24hSec += Number(w.watched_seconds || 0);
        }
      }

      let watchType =
        watchTypeParam === "paid" || watchTypeParam === "free" || watchTypeParam === "self"
          ? watchTypeParam
          : "free";
      let isCountedForPayout = accessCounted;
      if (prog.player_id === uid) {
        watchType = "self";
        isCountedForPayout = false;
      } else {
        const programCapSec = Math.max((prog.duration_seconds || 60) * 2, 600);
        if (
          prog24hSec + credited > programCapSec ||
          valid24hSec + credited > 28800
        ) {
          isCountedForPayout = false;
        }
      }

      const nowIso = new Date(nowMs).toISOString();
      if (existingWs) {
        existingWs.session_id = sid;
        existingWs.device_id = did;
        existingWs.last_heartbeat_at = nowIso;
        existingWs.accumulated_seconds += credited;
        existingWs.last_seq = seq;
      } else {
        tables.watch_sessions.push({
          id: `ws-${Date.now()}-${Math.random()}`,
          user_id: uid,
          program_id: pid,
          session_id: sid,
          device_id: did,
          token_jti: jti,
          last_seq: seq,
          started_at: new Date(iat * 1000).toISOString(),
          last_heartbeat_at: nowIso,
          accumulated_seconds: credited,
          is_active: true,
        });
      }

      tables.watch_logs.push({
        id: nextWatchId++,
        viewer_id: uid,
        program_id: pid,
        player_id: prog.player_id,
        watched_seconds: credited,
        watch_type: watchType,
        is_counted_for_payout: isCountedForPayout,
        billing_month: billingMonth,
        recorded_at: nowIso,
      });

      return {
        status: "ok",
        persisted: true,
        creditedSeconds: credited,
        watchType,
        isCountedForPayout,
      };
    }

    if (name === "check_distributed_rate_limit") {
      const key = String(params.p_key || "");
      const limit = Number(params.p_limit || 1);
      const windowSec = Math.max(1, Number(params.p_window_sec || 60));
      const nowMs = Date.now();
      let row = tables.api_rate_limits.find((r) => r.bucket_key === key);
      if (!row) {
        row = {
          bucket_key: key,
          hit_count: 1,
          window_started_at: new Date(nowMs).toISOString(),
          updated_at: new Date(nowMs).toISOString(),
        };
        tables.api_rate_limits.push(row);
      } else {
        const startMs = Date.parse(row.window_started_at);
        if (startMs + windowSec * 1000 <= nowMs) {
          row.hit_count = 1;
          row.window_started_at = new Date(nowMs).toISOString();
        } else {
          row.hit_count += 1;
        }
        row.updated_at = new Date(nowMs).toISOString();
      }
      if (row.hit_count > limit) {
        const retryAfterSec = Math.max(
          1,
          Math.ceil((Date.parse(row.window_started_at) + windowSec * 1000 - nowMs) / 1000)
        );
        return { allowed: false, retryAfterSec, remaining: 0 };
      }
      return { allowed: true, retryAfterSec: 0, remaining: Math.max(0, limit - row.hit_count) };
    }

    if (name === "consume_free_invite_token") {
      const hash = String(params.p_token_hash || "");
      const uid = String(params.p_user_id || "");
      const profile = tables.profiles.find((p) => p.id === uid);
      if (!profile) return { ok: false, reason: "profile_not_found" };
      if (tables.free_invite_redemptions.some((r) => r.user_id === uid)) {
        return { ok: false, reason: "already_redeemed" };
      }
      const tok = tables.free_invite_tokens.find((t) => t.token_hash === hash);
      if (!tok) return { ok: false, reason: "not_found" };
      if (tok.revoked_at) return { ok: false, reason: "revoked" };
      if (Date.parse(tok.expires_at) <= Date.now()) return { ok: false, reason: "expired" };
      if (Number(tok.used_count || 0) >= Number(tok.max_uses || 0)) {
        return { ok: false, reason: "exhausted" };
      }
      tok.used_count = Number(tok.used_count || 0) + 1;
      tables.free_invite_redemptions.push({
        id: crypto.randomUUID(),
        token_id: tok.id,
        user_id: uid,
        redeemed_at: new Date().toISOString(),
      });
      profile.free_access_type = "unlimited";
      profile.free_access_expires_at = null;
      profile.count_free_watch_for_payout = false;
      if (!profile.referred_by_user_id && tok.created_by_user_id && tok.created_by_user_id !== uid) {
        profile.referred_by_user_id = tok.created_by_user_id;
      }
      return {
        ok: true,
        tokenId: tok.id,
        createdByUserId: tok.created_by_user_id,
        privilegeGranted: true,
      };
    }

    if (name === "get_monthly_viewer_player_watch_summary") {
      const map = new Map();
      for (const w of tables.watch_logs) {
        if (w.billing_month !== params.p_billing_month || w.is_counted_for_payout !== true) continue;
        const k = `${w.viewer_id}:${w.player_id}`;
        const cur = map.get(k) || { viewer_id: w.viewer_id, player_id: w.player_id, valid_seconds: 0 };
        cur.valid_seconds += Number(w.watched_seconds || 0);
        map.set(k, cur);
      }
      const sorted = Array.from(map.values()).sort((a, b) =>
        `${a.viewer_id}:${a.player_id}`.localeCompare(`${b.viewer_id}:${b.player_id}`)
      );
      const limit = Number(params.p_limit || 1000);
      const offset = Number(params.p_offset || 0);
      return sorted.slice(offset, offset + limit);
    }

    if (name === "get_monthly_net_payments_by_user") {
      if (tables.__faults?.failNetPaymentsRpc) {
        return { __rpcError: { code: "XX000", message: "Simulated DB failure on net payments RPC" } };
      }
      const byUser = new Map();
      for (const tx of tables.payment_transactions) {
        if (tx.billing_month !== params.p_billing_month) continue;
        if (tx.status !== "paid" && tx.status !== "refunded") continue;
        const cur = byUser.get(tx.user_id) || {
          user_id: tx.user_id,
          paid_jpy: 0,
          refunded_jpy: 0,
          net_jpy: 0,
          paid_tx_count: 0,
        };
        const amt = Math.max(0, Math.round(Number(tx.amount_jpy || 0)));
        if (tx.status === "paid" && amt > 0) {
          cur.paid_jpy += amt;
          cur.paid_tx_count += 1;
        } else if (tx.status === "refunded" && amt > 0) {
          cur.refunded_jpy += amt;
        }
        cur.net_jpy = Math.max(0, cur.paid_jpy - cur.refunded_jpy);
        byUser.set(tx.user_id, cur);
      }
      const sorted = Array.from(byUser.values()).sort((a, b) =>
        String(a.user_id).localeCompare(String(b.user_id))
      );
      const limit = Number(params.p_limit || 1000);
      const offset = Number(params.p_offset || 0);
      return sorted.slice(offset, offset + limit);
    }

    if (name === "resolve_payout_adjustment_atomic") {
      const adj = tables.payout_adjustments.find((a) => a.id === params.p_adjustment_id);
      if (!adj) return { status: "not_found" };
      if (adj.status === "recovered_externally" || adj.status === "operator_absorbed") {
        return { status: "already_resolved", currentStatus: adj.status };
      }
      adj.status = String(params.p_resolution || "");
      adj.resolution_note = params.p_resolution_note ?? null;
      adj.resolved_by = params.p_actor_user_id ?? null;
      adj.resolved_at = new Date().toISOString();
      tables.admin_audit_logs.push({
        id: crypto.randomUUID(),
        actor_user_id: params.p_actor_user_id,
        action: "payout.resolve_adjustment",
        target_type: "payout_adjustment",
        target_id: adj.id,
        created_at: new Date().toISOString(),
      });
      return { status: "ok", adjustment: adj };
    }

    if (name === "update_monthly_payout_snapshot_state") {
      const snap = tables.monthly_payout_snapshots.find((s) => s.id === params.p_snapshot_id);
      if (!snap) return { status: "not_found" };
      const action = String(params.p_action || "");
      const breakdown = snap.breakdown && typeof snap.breakdown === "object"
        ? { ...snap.breakdown }
        : {};
      const playerRows = Array.isArray(breakdown.playerPayoutRows) ? breakdown.playerPayoutRows : [];
      const referrerRows = Array.isArray(breakdown.referrerPayoutRows) ? breakdown.referrerPayoutRows : [];
      const validPlayerIds = new Set(playerRows.map((r) => r.id).filter(Boolean));
      const validRecipientIds = new Set([
        ...validPlayerIds,
        ...referrerRows.map((r) => r.id).filter(Boolean),
      ]);
      const payableRecipientIds = new Set();
      for (const r of playerRows) {
        if (r.id && Number(r.totalPayout ?? r.watchPayout ?? 0) > 0) payableRecipientIds.add(r.id);
      }
      for (const r of referrerRows) {
        if (r.id && Number(r.monthlyPayout ?? 0) > 0) payableRecipientIds.add(r.id);
      }
      const paidIds = new Set(Array.isArray(breakdown.paidRecipientIds) ? breakdown.paidRecipientIds : []);
      const clearedIds = new Set(Array.isArray(breakdown.clearedHoldPlayerIds) ? breakdown.clearedHoldPlayerIds : []);
      const unresolvedHolds = playerRows
        .filter((r) => r.payoutHold === true && r.id && !clearedIds.has(r.id))
        .map((r) => r.id);

      if (action === "mark_recipient_paid") {
        const rid = params.p_recipient_id;
        if (!rid || !validRecipientIds.has(rid)) return { status: "invalid_recipient" };
        if (unresolvedHolds.includes(rid)) return { status: "hold_unresolved" };
        paidIds.add(rid);
        breakdown.paidRecipientIds = Array.from(paidIds);
        snap.breakdown = breakdown;
        return { status: "ok", snapshot: snap };
      }
      if (action === "clear_hold") {
        const pid = params.p_player_id;
        if (!pid || !validPlayerIds.has(pid)) return { status: "invalid_player" };
        clearedIds.add(pid);
        breakdown.clearedHoldPlayerIds = Array.from(clearedIds);
        snap.breakdown = breakdown;
        return { status: "ok", snapshot: snap };
      }
      if (action === "mark_month_paid") {
        if (unresolvedHolds.length > 0) {
          return { status: "holds_remaining", count: unresolvedHolds.length };
        }
        const unpaid = Array.from(payableRecipientIds).filter((id) => !paidIds.has(id));
        if (unpaid.length > 0) {
          return { status: "unpaid_remaining", count: unpaid.length };
        }
        snap.status = "paid";
        snap.paid_at = new Date().toISOString();
        return { status: "ok", snapshot: snap };
      }
      return { status: "invalid_action" };
    }

    if (name === "process_stripe_webhook_event") {
      if (tables.__faults?.failNextWebhookRpc) {
        tables.__faults.failNextWebhookRpc = false;
        // Simulated DB error inside transaction: nothing is persisted (atomic rollback)
        return { __rpcError: { code: "XX000", message: "Simulated transient DB error" } };
      }

      const eventId = String(params.p_event_id || "").trim();
      const eventType = String(params.p_event_type || "").trim();
      const eventCreated = Math.max(0, Number(params.p_event_created || 0));
      const userId = params.p_user_id || null;
      const customerId = params.p_customer_id || null;
      const subscriptionId = params.p_subscription_id || null;
      const invoiceId = params.p_invoice_id || null;
      const chargeId = params.p_charge_id || null;
      const amountJpy = Math.max(0, Math.round(Number(params.p_amount_jpy || 0)));
      const cumulativeRefundedJpy = Math.max(
        0,
        Math.round(Number(params.p_cumulative_refunded_jpy || 0))
      );
      const isFullRefund = Boolean(params.p_is_full_refund);
      const subStatus = params.p_subscription_status || null;
      const disputeStatus = params.p_dispute_status || null;
      let targetMonth = String(params.p_billing_month || currentMonth);

      const handledTypes = [
        "checkout.session.completed",
        "invoice.paid",
        "invoice.payment_failed",
        "charge.refunded",
        "charge.dispute.created",
        "charge.dispute.closed",
        "customer.subscription.deleted",
        "customer.subscription.updated",
      ];
      if (!handledTypes.includes(eventType)) {
        return { status: "ignored", eventType };
      }

      if (
        tables.stripe_webhook_events.some((e) => e.event_id === eventId) ||
        tables.payment_transactions.some((t) => t.provider_event_id === eventId)
      ) {
        return { status: "duplicate", eventId };
      }

      let resolvedUserId = userId;
      if (!resolvedUserId && chargeId) {
        const tx = tables.payment_transactions.find((t) => t.provider_charge_id === chargeId);
        if (tx?.user_id) resolvedUserId = tx.user_id;
      }
      if (!resolvedUserId && invoiceId) {
        const tx = tables.payment_transactions.find((t) => t.provider_invoice_id === invoiceId);
        if (tx?.user_id) resolvedUserId = tx.user_id;
      }
      if (!resolvedUserId && customerId) {
        const pr = tables.profiles.find((p) => p.stripe_customer_id === customerId);
        if (pr?.id) resolvedUserId = pr.id;
      }

      if (!resolvedUserId) {
        return { status: "unresolved_user", retryable: true, eventType };
      }

      const profile = tables.profiles.find((p) => p.id === resolvedUserId);
      if (!profile) {
        return { status: "unresolved_user", retryable: true, reason: "profile_not_found", eventType };
      }

      tables.stripe_webhook_events.push({
        event_id: eventId,
        event_type: eventType,
        event_created: eventCreated,
        processed_at: new Date().toISOString(),
      });

      const lastTs = Number(profile.stripe_last_event_created || 0);
      const shouldUpdateStatus = eventCreated === 0 || eventCreated >= lastTs;

      if (eventType === "checkout.session.completed") {
        if (customerId && (shouldUpdateStatus || !profile.stripe_customer_id)) {
          profile.stripe_customer_id = customerId;
        }
        if (subscriptionId && (shouldUpdateStatus || !profile.stripe_subscription_id)) {
          profile.stripe_subscription_id = subscriptionId;
        }
        if (subStatus === "active" && amountJpy > 0 && shouldUpdateStatus) {
          profile.subscription_status = "active";
          profile.billing_source = "stripe";
          profile.stripe_last_event_created = Math.max(lastTs, eventCreated);
        }
        return { status: "ok", eventType };
      }

      if (eventType === "invoice.paid") {
        if (amountJpy <= 0) {
          return { status: "ignored", reason: "zero-amount-invoice" };
        }
        tables.payment_transactions.push({
          id: crypto.randomUUID(),
          user_id: resolvedUserId,
          provider: "stripe",
          provider_event_id: eventId,
          provider_invoice_id: invoiceId,
          provider_charge_id: chargeId,
          amount_jpy: amountJpy,
          status: "paid",
          billing_month: targetMonth,
          created_at: new Date().toISOString(),
        });
        if (customerId && (shouldUpdateStatus || !profile.stripe_customer_id)) {
          profile.stripe_customer_id = customerId;
        }
        if (subscriptionId && (shouldUpdateStatus || !profile.stripe_subscription_id)) {
          profile.stripe_subscription_id = subscriptionId;
        }
        if (shouldUpdateStatus) {
          profile.subscription_status = "active";
          profile.billing_source = "stripe";
          profile.stripe_last_event_created = Math.max(lastTs, eventCreated);
        }
        return { status: "ok", eventType, amountJpy, billingMonth: targetMonth };
      }

      if (eventType === "invoice.payment_failed") {
        tables.payment_transactions.push({
          id: crypto.randomUUID(),
          user_id: resolvedUserId,
          provider: "stripe",
          provider_event_id: eventId,
          provider_invoice_id: invoiceId,
          provider_charge_id: chargeId,
          amount_jpy: amountJpy,
          status: "failed",
          billing_month: targetMonth,
          created_at: new Date().toISOString(),
        });
        return { status: "ok", eventType };
      }

      if (eventType === "charge.refunded" || eventType === "charge.dispute.created") {
        if (invoiceId) {
          const orig = tables.payment_transactions.find(
            (t) => t.provider_invoice_id === invoiceId && t.status === "paid"
          );
          if (orig?.billing_month) targetMonth = orig.billing_month;
        } else if (chargeId) {
          const orig = tables.payment_transactions.find(
            (t) => t.provider_charge_id === chargeId && t.status === "paid"
          );
          if (orig?.billing_month) targetMonth = orig.billing_month;
        }

        let refundDelta = 0;
        if (eventType === "charge.dispute.created") {
          refundDelta = amountJpy;
        } else {
          const alreadyRefunded = tables.payment_transactions
            .filter((t) => {
              if (t.status !== "refunded") return false;
              if (chargeId) return t.provider_charge_id === chargeId;
              if (invoiceId) return t.provider_invoice_id === invoiceId;
              return false;
            })
            .reduce((sum, t) => sum + Number(t.amount_jpy || 0), 0);
          refundDelta = Math.max(0, cumulativeRefundedJpy - alreadyRefunded);
        }

        let adjustmentRecorded = false;
        if (refundDelta > 0) {
          tables.payment_transactions.push({
            id: crypto.randomUUID(),
            user_id: resolvedUserId,
            provider: "stripe",
            provider_event_id: eventId,
            provider_invoice_id: invoiceId,
            provider_charge_id: chargeId,
            amount_jpy: refundDelta,
            status: "refunded",
            billing_month: targetMonth,
            created_at: new Date().toISOString(),
          });

          const isClosed = tables.monthly_payout_snapshots.some(
            (s) => s.billing_month === targetMonth
          );
          if (isClosed) {
            tables.payout_adjustments.push({
              id: crypto.randomUUID(),
              original_billing_month: targetMonth,
              adjustment_billing_month: month,
              user_id: resolvedUserId,
              provider_event_id: eventId,
              direction: "debit",
              reason:
                eventType === "charge.dispute.created"
                  ? "chargeback_dispute"
                  : "post_close_refund",
              amount_jpy: refundDelta,
              status: "pending",
              created_at: new Date().toISOString(),
            });
            adjustmentRecorded = true;
          }
        }

        const matchesSub =
          !subscriptionId ||
          !profile.stripe_subscription_id ||
          profile.stripe_subscription_id === subscriptionId;
        if (
          (eventType === "charge.dispute.created" || isFullRefund) &&
          profile.billing_source === "stripe" &&
          matchesSub &&
          shouldUpdateStatus
        ) {
          profile.subscription_status = "canceled";
          profile.stripe_last_event_created = Math.max(lastTs, eventCreated);
        }
        return {
          status: "ok",
          eventType,
          userId: resolvedUserId,
          refundDeltaJpy: refundDelta,
          billingMonth: targetMonth,
          adjustmentRecorded,
        };
      }

      if (eventType === "charge.dispute.closed") {
        if (disputeStatus !== "won") {
          return {
            status: "ok",
            eventType,
            disputeStatus: disputeStatus || "unknown",
            restoredAmountJpy: 0,
          };
        }
        let priorDisputed = 0;
        if (chargeId) {
          const orig = tables.payment_transactions.find(
            (t) => t.provider_charge_id === chargeId && t.status === "paid"
          );
          if (orig?.billing_month) targetMonth = orig.billing_month;
          priorDisputed = tables.payment_transactions
            .filter((t) => t.provider_charge_id === chargeId && t.status === "refunded")
            .reduce((sum, t) => sum + Number(t.amount_jpy || 0), 0);
        }
        const restoreAmount =
          priorDisputed > 0 ? Math.min(amountJpy, priorDisputed) : amountJpy;
        let adjustmentRecorded = false;
        if (restoreAmount > 0) {
          const isClosed = tables.monthly_payout_snapshots.some(
            (s) => s.billing_month === targetMonth
          );
          if (isClosed) {
            tables.payout_adjustments.push({
              id: crypto.randomUUID(),
              original_billing_month: targetMonth,
              adjustment_billing_month: month,
              user_id: resolvedUserId,
              provider_event_id: eventId,
              direction: "credit",
              reason: "chargeback_won",
              amount_jpy: restoreAmount,
              status: "pending",
              created_at: new Date().toISOString(),
            });
            adjustmentRecorded = true;
          } else {
            tables.payment_transactions.push({
              id: crypto.randomUUID(),
              user_id: resolvedUserId,
              provider: "stripe",
              provider_event_id: eventId,
              provider_invoice_id: invoiceId,
              provider_charge_id: chargeId,
              amount_jpy: restoreAmount,
              status: "paid",
              billing_month: targetMonth,
              created_at: new Date().toISOString(),
            });
          }
        }
        return {
          status: "ok",
          eventType,
          disputeStatus: "won",
          userId: resolvedUserId,
          restoredAmountJpy: restoreAmount,
          billingMonth: targetMonth,
          adjustmentRecorded,
        };
      }

      if (
        eventType === "customer.subscription.deleted" ||
        eventType === "customer.subscription.updated"
      ) {
        if (!shouldUpdateStatus) {
          return { status: "ignored_stale_event", eventType };
        }
        const matchesSub =
          !subscriptionId ||
          !profile.stripe_subscription_id ||
          profile.stripe_subscription_id === subscriptionId;
        if (
          (eventType === "customer.subscription.deleted" ||
            ["past_due", "canceled", "unpaid", "incomplete_expired"].includes(String(subStatus))) &&
          profile.billing_source === "stripe" &&
          matchesSub
        ) {
          profile.subscription_status = "canceled";
          profile.stripe_last_event_created = Math.max(lastTs, eventCreated);
        } else if (["trialing", "incomplete"].includes(String(subStatus))) {
          if (matchesSub) {
            profile.stripe_last_event_created = Math.max(lastTs, eventCreated);
          }
          return {
            status: "ok",
            eventType,
            subscriptionStatus: subStatus,
            accessGranted: false,
          };
        } else if (subStatus === "active") {
          const canOverwrite =
            matchesSub ||
            profile.subscription_status !== "active" ||
            eventCreated > lastTs;
          if (!canOverwrite) {
            return { status: "ignored_mismatched_subscription", eventType };
          }
          profile.subscription_status = "active";
          profile.billing_source = "stripe";
          if (customerId) profile.stripe_customer_id = customerId;
          if (subscriptionId) profile.stripe_subscription_id = subscriptionId;
          profile.stripe_last_event_created = Math.max(lastTs, eventCreated);
        }
        return { status: "ok", eventType };
      }

      return { status: "ignored", eventType };
    }

    if (name === "close_monthly_payout_snapshot") {
      const targetMonth = String(params.p_billing_month || "").trim();
      if (tables.monthly_payout_snapshots.some((s) => s.billing_month === targetMonth)) {
        return { status: "already_closed", billingMonth: targetMonth };
      }
      const actualPaid = tables.payment_transactions
        .filter((t) => t.billing_month === targetMonth && t.status === "paid")
        .reduce((acc, t) => acc + Number(t.amount_jpy || 0), 0);
      const actualRefunded = tables.payment_transactions
        .filter((t) => t.billing_month === targetMonth && t.status === "refunded")
        .reduce((acc, t) => acc + Number(t.amount_jpy || 0), 0);

      if (
        actualPaid !== Number(params.p_expected_paid_jpy || 0) ||
        actualRefunded !== Number(params.p_expected_refunded_jpy || 0)
      ) {
        return {
          status: "concurrent_payment_change",
          expectedPaidJpy: Number(params.p_expected_paid_jpy || 0),
          actualPaidJpy: actualPaid,
          expectedRefundedJpy: Number(params.p_expected_refunded_jpy || 0),
          actualRefundedJpy: actualRefunded,
        };
      }

      const appliedIds = Array.isArray(params.p_applied_adjustment_ids)
        ? params.p_applied_adjustment_ids
        : [];
      if (appliedIds.length > 0) {
        const pendingMatches = tables.payout_adjustments.filter(
          (a) => appliedIds.includes(a.id) && a.status === "pending"
        );
        if (pendingMatches.length !== appliedIds.length) {
          return {
            status: "concurrent_adjustment_change",
            expectedCount: appliedIds.length,
            actualPendingCount: pendingMatches.length,
          };
        }
      }

      const snap = {
        id: crypto.randomUUID(),
        billing_month: targetMonth,
        active_paid_members: Number(params.p_active_paid_members || 0),
        total_revenue_jpy: Number(params.p_total_revenue_jpy || 0),
        player_pool_jpy: Number(params.p_player_pool_jpy || 0),
        referrer_pool_jpy: Number(params.p_referrer_pool_jpy || 0),
        operator_pool_jpy: Number(params.p_operator_pool_jpy || 0),
        breakdown: params.p_breakdown || {},
        status: "closed",
        closed_by: params.p_closed_by || null,
        closed_at: new Date().toISOString(),
        paid_at: null,
      };
      tables.monthly_payout_snapshots.push(snap);

      for (const adj of tables.payout_adjustments) {
        if (appliedIds.includes(adj.id) && adj.status === "pending") {
          adj.status = "applied";
          adj.applied_in_billing_month = targetMonth;
          adj.applied_snapshot_id = snap.id;
          adj.resolved_by = params.p_closed_by || null;
          adj.resolved_at = new Date().toISOString();
        }
      }

      return { status: "ok", snapshot: snap };
    }

    return null;
  }

  const server = http.createServer((req, res) => {
    const urlObj = new URL(req.url || "/", "http://127.0.0.1");
    let rawBody = "";
    req.on("data", (c) => {
      rawBody += c;
    });
    req.on("end", () => {
      const pathname = urlObj.pathname;

      if (pathname === "/auth/v1/user") {
        const auth = String(req.headers.authorization || "");
        const token = auth.replace(/^Bearer\s+/i, "").trim();
        const entry = Object.entries(TOKENS).find(([, t]) => t === token);
        if (!entry) {
          res.writeHead(401, { "content-type": "application/json" });
          res.end(JSON.stringify({ message: "Invalid token" }));
          return;
        }
        const key = entry[0];
        const isMfaAdmin = key === "mfaAdminAal1" || key === "mfaAdminAal2";
        const uid = isMfaAdmin ? IDS.mfaAdmin : IDS[key];
        const profile = tables.profiles.find((p) => p.id === uid);
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            id: uid,
            email: profile?.email || `${key}@example.com`,
            email_confirmed_at: "2026-12-01T00:00:00.000Z",
            user_metadata: { full_name: profile?.display_name || "User" },
            identities: [],
            factors: isMfaAdmin
              ? [{ id: "fac-mfa-1", factor_type: "totp", status: "verified" }]
              : [],
          })
        );
        return;
      }

      if (pathname.startsWith("/rest/v1/rpc/")) {
        const rpcName = pathname.replace("/rest/v1/rpc/", "");
        const params = rawBody ? JSON.parse(rawBody) : {};
        const result = handleRpc(rpcName, params);
        if (result && typeof result === "object" && result.__rpcError) {
          res.writeHead(500, { "content-type": "application/json" });
          res.end(JSON.stringify(result.__rpcError));
          return;
        }
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(result));
        return;
      }

      if (pathname.startsWith("/rest/v1/")) {
        const tableName = pathname.replace("/rest/v1/", "");
        const rows = tables[tableName];
        if (!rows) {
          res.writeHead(404, { "content-type": "application/json" });
          res.end(JSON.stringify({ message: `Unknown table ${tableName}` }));
          return;
        }

        const acceptSingle = req.headers.accept === "application/vnd.pgrst.object+json";
        const selectParam = urlObj.searchParams.get("select") || "*";

        if (req.method === "HEAD" || req.method === "GET") {
          const filtered = applyQuery(rows, urlObj);
          const rangeHeader = String(req.headers.range || "");
          let ranged = filtered;
          const rangeMatch = /^(?:bytes=)?(\d+)-(\d+)$/.exec(rangeHeader);
          if (rangeMatch) {
            const start = Number(rangeMatch[1]);
            const end = Number(rangeMatch[2]);
            ranged = filtered.slice(start, end + 1);
          }
          if (req.method === "HEAD") {
            res.writeHead(200, {
              "content-type": "application/json",
              "content-range": `*/${filtered.length}`,
            });
            res.end();
            return;
          }
          if (acceptSingle) {
            if (ranged.length !== 1) {
              res.writeHead(406, { "content-type": "application/json" });
              res.end(JSON.stringify({ message: "Expected single row" }));
              return;
            }
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify(pickColumns(ranged[0], selectParam)));
            return;
          }
          res.writeHead(200, {
            "content-type": "application/json",
            "content-range": `0-${Math.max(0, ranged.length - 1)}/${filtered.length}`,
          });
          res.end(JSON.stringify(ranged.map((r) => pickColumns(r, selectParam))));
          return;
        }

        if (req.method === "POST") {
          const payload = rawBody ? JSON.parse(rawBody) : {};
          const items = Array.isArray(payload) ? payload : [payload];
          const conflictCols = (urlObj.searchParams.get("on_conflict") || "")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
          const inserted = [];
          for (const item of items) {
            const row = { ...item };
            if (conflictCols.length > 0) {
              const existing = rows.find((r) =>
                conflictCols.every((c) => String(r[c] ?? "") === String(row[c] ?? ""))
              );
              if (existing) {
                Object.assign(existing, row);
                inserted.push(pickColumns(existing, selectParam));
                continue;
              }
            }
            if (tableName === "comments" && !row.id) {
              row.id = nextCommentId++;
              row.created_at = new Date().toISOString();
            }
            if (tableName === "watch_logs" && !row.id) {
              row.id = nextWatchId++;
              row.recorded_at = new Date().toISOString();
            }
            if (tableName === "admin_audit_logs" && !row.id) {
              row.id = nextAuditId++;
              row.created_at = new Date().toISOString();
            }
            if (tableName === "free_invite_tokens" && !row.id) {
              row.id = crypto.randomUUID();
              row.created_at = new Date().toISOString();
              if (row.revoked_at === undefined) row.revoked_at = null;
            }
            if (tableName === "monthly_payout_snapshots" && !row.id) {
              row.id = crypto.randomUUID();
              row.closed_at = new Date().toISOString();
              if (row.status === undefined) row.status = "closed";
              if (row.paid_at === undefined) row.paid_at = null;
            }
            rows.push(row);
            inserted.push(pickColumns(row, selectParam));
          }
          if (acceptSingle) {
            res.writeHead(201, { "content-type": "application/json" });
            res.end(JSON.stringify(inserted[0]));
            return;
          }
          res.writeHead(201, { "content-type": "application/json" });
          res.end(JSON.stringify(inserted));
          return;
        }

        if (req.method === "PATCH") {
          const patch = rawBody ? JSON.parse(rawBody) : {};
          const matched = applyQuery(rows, urlObj);
          const updated = [];
          for (const row of matched) {
            Object.assign(row, patch);
            updated.push(pickColumns(row, selectParam));
          }
          if (acceptSingle) {
            if (updated.length === 0) {
              res.writeHead(406, { "content-type": "application/json" });
              res.end(JSON.stringify({ message: "No row updated" }));
              return;
            }
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify(updated[0]));
            return;
          }
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify(updated));
          return;
        }
      }

      res.writeHead(404);
      res.end("Not found");
    });
  });

  return { server, tables };
}

async function waitForServer(baseUrl, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/api/supabase/health`);
      if (res.ok || res.status === 503) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("Next.js server did not become ready in time");
}

async function main() {
  const { server: mockDb, tables } = createMockDb();
  await new Promise((resolve) => mockDb.listen(0, "127.0.0.1", resolve));
  const dbPort = mockDb.address().port;

  // Find a free port for Next.js
  const tempSrv = http.createServer();
  await new Promise((resolve) => tempSrv.listen(0, "127.0.0.1", resolve));
  const appPort = tempSrv.address().port;
  await new Promise((resolve) => tempSrv.close(resolve));

  const baseUrl = `http://127.0.0.1:${appPort}`;
  const nextBin = path.join(rootDir, "node_modules", ".bin", "next");
  const nextProc = spawn(
    nextBin,
    ["start", "-p", String(appPort), "-H", "127.0.0.1"],
    {
      cwd: rootDir,
      detached: true,
      env: {
        ...process.env,
        NODE_ENV: "production",
        NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${dbPort}`,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "mock-anon-key",
        SUPABASE_SERVICE_ROLE_KEY: "mock-service-role-key",
        WATCH_TOKEN_SECRET: "audit-watch-token-secret",
        STRIPE_WEBHOOK_SECRET: "whsec_audit_stripe_secret",
        BUNNY_STREAM_TOKEN_AUTH_KEY: "audit-bunny-token-secret",
        INITIAL_ADMIN_EMAIL: "admin@aiueo.tv",
      },
      stdio: ["ignore", "pipe", "pipe"],
    }
  );

  let nextStderr = "";
  nextProc.stderr.on("data", (d) => {
    nextStderr += d.toString();
  });

  let exitCode = 0;
  try {
    await waitForServer(baseUrl);
    const results = [];
    const check = async (name, fn) => {
      await fn();
      results.push(name);
      console.log(`  PASS: ${name}`);
    };

    // 1. Security headers
    await check("Security headers present on responses", async () => {
      const res = await fetch(`${baseUrl}/login`);
      assert.equal(res.headers.get("x-content-type-options"), "nosniff");
      assert.equal(res.headers.get("x-frame-options"), "DENY");
      assert.ok(res.headers.get("content-security-policy")?.includes("default-src 'self'"));
    });

    // 2. /api/supabase/health hides sensitive counts from unauth
    await check("GET /api/supabase/health hides DB counts when unauthenticated, shows to admin", async () => {
      const unauth = await fetch(`${baseUrl}/api/supabase/health`);
      assert.equal(unauth.status, 200);
      const unauthJson = await unauth.json();
      assert.equal(unauthJson.profilesCount, undefined);
      assert.equal(unauthJson.programsCount, undefined);

      const adminRes = await fetch(`${baseUrl}/api/supabase/health`, {
        headers: { Authorization: `Bearer ${TOKENS.admin}` },
      });
      assert.equal(adminRes.status, 200);
      const adminJson = await adminRes.json();
      assert.equal(adminJson.profilesCount, 6);
    });

    // 3. /api/crm/accounts auth & RBAC + no activeSessionId leak
    await check("GET /api/crm/accounts blocks unauth(401) and non-admin(403), allows admin(200) without activeSessionId", async () => {
      const r1 = await fetch(`${baseUrl}/api/crm/accounts`);
      assert.equal(r1.status, 401);

      const r2 = await fetch(`${baseUrl}/api/crm/accounts`, {
        headers: { Authorization: `Bearer ${TOKENS.paidViewer}` },
      });
      assert.equal(r2.status, 403);

      const r3 = await fetch(`${baseUrl}/api/crm/accounts`, {
        headers: { Authorization: `Bearer ${TOKENS.admin}` },
      });
      assert.equal(r3.status, 200);
      const body = await r3.json();
      assert.equal(body.accounts.length, 6);
      assert.equal(JSON.stringify(body).includes("activeSessionId"), false);
    });

    // 4. Privilege escalation blocked on PATCH /api/crm/accounts
    await check("PATCH /api/crm/accounts blocks non-admin privilege escalation", async () => {
      const res = await fetch(`${baseUrl}/api/crm/accounts`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.paidViewer}`,
        },
        body: JSON.stringify({ userId: IDS.paidViewer, isAdmin: true }),
      });
      assert.equal(res.status, 403);
      assert.equal(tables.profiles.find((p) => p.id === IDS.paidViewer)?.is_admin, false);
    });

    // 5. Self-service subscription activation blocked on PATCH /api/account
    await check("PATCH /api/account blocks self-service subscriptionStatus tampering", async () => {
      const res = await fetch(`${baseUrl}/api/account`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.expiredViewer}`,
        },
        body: JSON.stringify({ subscriptionStatus: "継続中" }),
      });
      assert.equal(res.status, 403);
      assert.equal(
        tables.profiles.find((p) => p.id === IDS.expiredViewer)?.subscription_status,
        "none"
      );
    });

    // 6. IDOR blocked on /api/crm/accounts/[id], own activity works via /api/account/activity
    await check("IDOR blocked on GET /api/crm/accounts/[id] and allowed via /api/account/activity", async () => {
      const idor = await fetch(`${baseUrl}/api/crm/accounts/${IDS.paidViewer}`, {
        headers: { Authorization: `Bearer ${TOKENS.expiredViewer}` },
      });
      assert.equal(idor.status, 403);

      const own = await fetch(`${baseUrl}/api/account/activity`, {
        headers: { Authorization: `Bearer ${TOKENS.paidViewer}` },
      });
      assert.equal(own.status, 200);
      const ownJson = await own.json();
      assert.equal(ownJson.watchByProgram.length, 1);
    });

    // 7. Partner summary scoped & no email leak; invite validate leaks no PII
    await check("GET /api/partner/summary & /api/invites/validate enforce minimal data", async () => {
      const nonRef = await fetch(`${baseUrl}/api/partner/summary`, {
        headers: { Authorization: `Bearer ${TOKENS.paidViewer}` },
      });
      assert.equal(nonRef.status, 403);

      const refRes = await fetch(`${baseUrl}/api/partner/summary`, {
        headers: { Authorization: `Bearer ${TOKENS.referrer}` },
      });
      assert.equal(refRes.status, 200);
      const refJson = await refRes.json();
      assert.equal(refJson.activeCount, 1);
      assert.equal(JSON.stringify(refJson).includes("viewer@example.com"), false);

      const invWild = await fetch(`${baseUrl}/api/invites/validate?code=ADMIN%25&invite=free`);
      assert.equal(invWild.status, 200);
      assert.deepEqual(await invWild.json(), { valid: false, validFreeInvite: false });

      // Legacy ?code=ADMIN001&invite=free MUST NOT grant validFreeInvite anymore
      const invLegacy = await fetch(`${baseUrl}/api/invites/validate?code=ADMIN001&invite=free`);
      assert.deepEqual(await invLegacy.json(), { valid: true, validFreeInvite: false });

      // Non-admin cannot issue dedicated free invite tokens
      const nonAdminTok = await fetch(`${baseUrl}/api/admin/invite-tokens`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.referrer}`,
        },
        body: JSON.stringify({ label: "evil", maxUses: 1, expiresInDays: 7 }),
      });
      assert.equal(nonAdminTok.status, 403);

      // Admin issues a dedicated free invite token, validates it, and revokes it
      const adminTokRes = await fetch(`${baseUrl}/api/admin/invite-tokens`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.admin}`,
        },
        body: JSON.stringify({ label: "audit-test", maxUses: 2, expiresInDays: 7 }),
      });
      assert.equal(adminTokRes.status, 200);
      const adminTokJson = await adminTokRes.json();
      assert.ok(adminTokJson.rawToken && adminTokJson.token?.id);
      assert.equal(adminTokJson.token.max_uses, 1);
      const expiresMs = Date.parse(adminTokJson.token.expires_at);
      const diffMs = expiresMs - Date.now();
      assert.ok(
        Number.isFinite(expiresMs) &&
          diffMs >= 23.5 * 60 * 60 * 1000 &&
          diffMs <= 24.5 * 60 * 60 * 1000,
        `Expected 24h expiry, got diffMs=${diffMs}`
      );

      const invDedicated = await fetch(
        `${baseUrl}/api/invites/validate?freeToken=${encodeURIComponent(adminTokJson.rawToken)}`
      );
      assert.deepEqual(await invDedicated.json(), { valid: false, validFreeInvite: true });

      const revokeRes = await fetch(`${baseUrl}/api/admin/invite-tokens`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.admin}`,
        },
        body: JSON.stringify({ id: adminTokJson.token.id, revoke: true }),
      });
      assert.equal(revokeRes.status, 200);

      const invAfterRevoke = await fetch(
        `${baseUrl}/api/invites/validate?freeToken=${encodeURIComponent(adminTokJson.rawToken)}`
      );
      assert.deepEqual(await invAfterRevoke.json(), { valid: false, validFreeInvite: false });
    });

    // 8. Programs GET masks videoUrl; POST/DELETE enforce ownership & soft delete
    await check("GET /api/programs masks videoUrl; DELETE blocks non-owner and soft-deletes", async () => {
      const listRes = await fetch(`${baseUrl}/api/programs`);
      assert.equal(listRes.status, 200);
      const listJson = await listRes.json();
      assert.equal(listJson.programs.length, 1);
      assert.equal(listJson.programs[0].videoUrl, "");

      const delOther = await fetch(`${baseUrl}/api/programs?id=${IDS.progA}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${TOKENS.playerB}` },
      });
      assert.equal(delOther.status, 403);
    });

    // 9. Session anti-hijacking & single simultaneous session across devices
    await check("POST /api/session ignores spoofed userId and enforces single active session across devices", async () => {
      const spoof = await fetch(`${baseUrl}/api/session`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.expiredViewer}`,
        },
        body: JSON.stringify({
          userId: IDS.paidViewer,
          deviceId: "dev_evil_0001",
          sessionId: "sess_evil_0001",
          action: "claim",
        }),
      });
      assert.equal(spoof.status, 200);
      // Must NOT have modified paidViewer's session
      assert.equal(
        tables.user_sessions.some((s) => s.user_id === IDS.paidViewer),
        false
      );

      // Switching across 2nd and 3rd devices must succeed (no hard 2-device registration lock)
      const d2 = await fetch(`${baseUrl}/api/session`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.expiredViewer}`,
        },
        body: JSON.stringify({
          deviceId: "dev_exp_0002",
          sessionId: "sess_exp_0002",
          action: "claim",
        }),
      });
      assert.equal(d2.status, 200);

      const d3 = await fetch(`${baseUrl}/api/session`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.expiredViewer}`,
        },
        body: JSON.stringify({
          deviceId: "dev_exp_0003",
          sessionId: "sess_exp_0003",
          action: "claim",
        }),
      });
      assert.equal(d3.status, 200);

      // Earlier device heartbeat must be kicked (single simultaneous connection enforced)
      const kickedHb = await fetch(`${baseUrl}/api/session`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.expiredViewer}`,
        },
        body: JSON.stringify({
          deviceId: "dev_exp_0002",
          sessionId: "sess_exp_0002",
          action: "heartbeat",
        }),
      });
      assert.equal(kickedHb.status, 200);
      const kickedJson = await kickedHb.json();
      assert.equal(kickedJson.status, "kicked");
    });

    // 10. Playback authorization & signed watch session token + /api/watch anti-cheat
    await check("Playback requires active access+session; /api/watch enforces token, rate limit, and blocks self-watch payout", async () => {
      // Expired viewer blocked on playback
      const blockedPlay = await fetch(`${baseUrl}/api/programs/${IDS.progA}/playback`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.expiredViewer}`,
        },
        body: JSON.stringify({ deviceId: "dev_exp_0002", sessionId: "sess_exp_0002" }),
      });
      assert.equal(blockedPlay.status, 403);

      // Paid viewer claims session then requests playback
      const claimPaid = await fetch(`${baseUrl}/api/session`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.paidViewer}`,
        },
        body: JSON.stringify({
          deviceId: "dev_paid_0001",
          sessionId: "sess_paid_0001",
          action: "claim",
        }),
      });
      assert.equal(claimPaid.status, 200);

      const okPlay = await fetch(`${baseUrl}/api/programs/${IDS.progA}/playback`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.paidViewer}`,
        },
        body: JSON.stringify({
          deviceId: "dev_paid_0001",
          sessionId: "sess_paid_0001",
        }),
      });
      assert.equal(okPlay.status, 200);
      const playJson = await okPlay.json();
      assert.equal(playJson.tokenSigned, true);
      assert.ok(playJson.playbackUrl.includes("token="));
      assert.ok(playJson.watchSessionToken);

      // Immediate watch heartbeat before 15s/25s must be rejected 429
      const tooFast = await fetch(`${baseUrl}/api/watch`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.paidViewer}`,
        },
        body: JSON.stringify({
          programId: IDS.progA,
          watchSessionToken: playJson.watchSessionToken,
          sessionId: "sess_paid_0001",
          deviceId: "dev_paid_0001",
          playedSeconds: 30,
          seq: 1,
        }),
      });
      assert.equal(tooFast.status, 429);

      // Forged token rejected 403
      const forged = await fetch(`${baseUrl}/api/watch`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.paidViewer}`,
        },
        body: JSON.stringify({
          programId: IDS.progA,
          watchSessionToken: `${playJson.watchSessionToken}tamper`,
          sessionId: "sess_paid_0001",
          deviceId: "dev_paid_0001",
          playedSeconds: 30,
          seq: 1,
        }),
      });
      assert.equal(forged.status, 403);

      const signBackdatedToken = (uid, pid, sid, did, dur, iatOffsetSec) => {
        const now = Math.floor(Date.now() / 1000);
        const payload = {
          v: 1,
          jti: crypto.randomBytes(8).toString("hex"),
          uid,
          pid,
          sid,
          did,
          iat: now - iatOffsetSec,
          exp: now + 3600,
          dur,
        };
        const b64u = (buf) =>
          Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
        const enc = b64u(JSON.stringify(payload));
        const sig = b64u(crypto.createHmac("sha256", "audit-watch-token-secret").update(enc).digest());
        return `${enc}.${sig}`;
      };

      // Valid watch heartbeat after 35s succeeds (200) and counts for payout
      const validToken = signBackdatedToken(IDS.paidViewer, IDS.progA, "sess_paid_0001", "dev_paid_0001", 1200, 35);
      const validWatch = await fetch(`${baseUrl}/api/watch`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.paidViewer}`,
        },
        body: JSON.stringify({
          programId: IDS.progA,
          watchSessionToken: validToken,
          sessionId: "sess_paid_0001",
          deviceId: "dev_paid_0001",
          playedSeconds: 30,
          seq: 1,
        }),
      });
      assert.equal(validWatch.status, 200);
      const validJson = await validWatch.json();
      assert.equal(validJson.persisted, true);
      assert.equal(validJson.creditedSeconds, 30);
      assert.equal(validJson.isCountedForPayout, true);

      // Immediate second heartbeat must fail 429 (heartbeat-too-frequent)
      const replayWatch = await fetch(`${baseUrl}/api/watch`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.paidViewer}`,
        },
        body: JSON.stringify({
          programId: IDS.progA,
          watchSessionToken: validToken,
          sessionId: "sess_paid_0001",
          deviceId: "dev_paid_0001",
          playedSeconds: 30,
          seq: 2,
        }),
      });
      assert.equal(replayWatch.status, 429);

      // Replaying an already-committed seq=1 even after 40s interval must fail 409 (replay-seq)
      tables.watch_logs[tables.watch_logs.length - 1].recorded_at = new Date(
        Date.now() - 40_000
      ).toISOString();
      const seqReplay = await fetch(`${baseUrl}/api/watch`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.paidViewer}`,
        },
        body: JSON.stringify({
          programId: IDS.progA,
          watchSessionToken: validToken,
          sessionId: "sess_paid_0001",
          deviceId: "dev_paid_0001",
          playedSeconds: 30,
          seq: 1,
        }),
      });
      assert.equal(seqReplay.status, 409);

      // Player watching own program is recorded as self and excluded from payout
      await fetch(`${baseUrl}/api/session`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.playerA}`,
        },
        body: JSON.stringify({
          deviceId: "dev_playera_001",
          sessionId: "sess_playera_001",
          action: "claim",
        }),
      });
      const selfToken = signBackdatedToken(IDS.playerA, IDS.progA, "sess_playera_001", "dev_playera_001", 1200, 35);
      const selfWatch = await fetch(`${baseUrl}/api/watch`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.playerA}`,
        },
        body: JSON.stringify({
          programId: IDS.progA,
          watchSessionToken: selfToken,
          sessionId: "sess_playera_001",
          deviceId: "dev_playera_001",
          playedSeconds: 30,
          seq: 1,
        }),
      });
      assert.equal(selfWatch.status, 200);
      const selfJson = await selfWatch.json();
      assert.equal(selfJson.watchType, "self");
      assert.equal(selfJson.isCountedForPayout, false);
    });

    // 11. Bootstrap blocks post-hoc free-invite escalation and retroactive referral backfill for paid users
    await check("POST /api/auth/bootstrap denies free-invite escalation & paid-user referral backfill", async () => {
      const res = await fetch(`${baseUrl}/api/auth/bootstrap`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.expiredViewer}`,
        },
        body: JSON.stringify({ referralCode: "ADMIN001", inviteMode: "free" }),
      });
      assert.equal(res.status, 200);
      assert.equal(
        tables.profiles.find((p) => p.id === IDS.expiredViewer)?.free_access_type,
        "two_weeks"
      );

      const backfillRes = await fetch(`${baseUrl}/api/auth/bootstrap`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.playerA}`,
        },
        body: JSON.stringify({ referralCode: "REF00001" }),
      });
      assert.equal(backfillRes.status, 200);
      assert.equal(
        tables.profiles.find((p) => p.id === IDS.playerA)?.referred_by_user_id,
        null
      );
    });

    // 12. Upload endpoints enforce role & magic bytes
    await check("Upload endpoints require player/admin and reject spoofed image magic bytes", async () => {
      const bunnyViewer = await fetch(`${baseUrl}/api/bunny/create`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.paidViewer}`,
        },
        body: JSON.stringify({ title: "Hack Video" }),
      });
      assert.equal(bunnyViewer.status, 403);

      const form = new FormData();
      form.append(
        "file",
        new Blob([Buffer.from("00000018667479706d703432", "hex")], { type: "image/jpeg" }),
        "fake.jpg"
      );
      const fakeThumb = await fetch(`${baseUrl}/api/blob/upload`, {
        method: "POST",
        headers: { Authorization: `Bearer ${TOKENS.playerA}` },
        body: form,
      });
      assert.equal(fakeThumb.status, 400);
    });

    // 13. Comments enforce auth, bind user_id on POST, and omit user_id on public GET
    await check("POST /api/comments enforces auth & binds user_id; GET omits user_id", async () => {
      const unauth = await fetch(`${baseUrl}/api/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ programId: IDS.progA, userId: IDS.admin, body: "Spoof" }),
      });
      assert.equal(unauth.status, 401);

      const spoof = await fetch(`${baseUrl}/api/comments`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.paidViewer}`,
        },
        body: JSON.stringify({ programId: IDS.progA, userId: IDS.admin, body: "Legit comment" }),
      });
      assert.equal(spoof.status, 200);
      const json = await spoof.json();
      assert.equal(json.comment.user_id, IDS.paidViewer);

      const pubGet = await fetch(`${baseUrl}/api/comments?programId=${IDS.progA}`);
      assert.equal(pubGet.status, 200);
      const pubJson = await pubGet.json();
      assert.equal(pubJson.comments.length, 1);
      assert.equal(pubJson.comments[0].user_id, undefined);
    });

    // 14. Soft delete preserves watch_logs
    await check("Owner DELETE /api/programs soft-deletes and preserves watch_logs", async () => {
      const beforeWatchCount = tables.watch_logs.length;
      const delOk = await fetch(`${baseUrl}/api/programs?id=${IDS.progA}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${TOKENS.playerA}` },
      });
      assert.equal(delOk.status, 200);
      assert.equal(tables.programs[0].is_published, false);
      assert.ok(tables.programs[0].deleted_at);
      assert.equal(tables.watch_logs.length, beforeWatchCount);
    });

    // 15. Admin monthly payout close blocks mid-month close, preserves deleted-program earnings, enforces full recipient payout
    await check("POST/PATCH /api/admin/payouts blocks mid-month close, enforces all-paid check, and blocks double-close", async () => {
      const nonAdmin = await fetch(`${baseUrl}/api/admin/payouts`, {
        headers: { Authorization: `Bearer ${TOKENS.playerA}` },
      });
      assert.equal(nonAdmin.status, 403);

      const previewRes = await fetch(`${baseUrl}/api/admin/payouts`, {
        headers: { Authorization: `Bearer ${TOKENS.admin}` },
      });
      assert.equal(previewRes.status, 200);
      const previewJson = await previewRes.json();
      // Even though progA was soft-deleted in scenario 14, playerA's valid watch seconds MUST remain intact
      const playerARow = previewJson.preview.playerPayoutRows.find((r) => r.id === IDS.playerA);
      assert.ok(playerARow && playerARow.watchSeconds > 0);
      assert.ok(previewJson.preview.playerPoolJpy >= 600);
      assert.equal(playerARow.watchPayout, previewJson.preview.playerPoolJpy);

      // Mid-month close for current billing month MUST be rejected with 400
      const midMonthClose = await fetch(`${baseUrl}/api/admin/payouts`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.admin}`,
        },
        body: JSON.stringify({ billingMonth: previewJson.billingMonth }),
      });
      assert.equal(midMonthClose.status, 400);

      // Seed a completed prior month (2026-10) with paid revenue + valid watch logs to test close & payout flow
      const closedTargetMonth = "2026-10";
      tables.payment_transactions.push({
        id: crypto.randomUUID(),
        user_id: IDS.paidViewer,
        provider: "stripe",
        provider_event_id: "evt_seed_prior_paid_001",
        provider_invoice_id: "in_seed_prior_001",
        provider_charge_id: "ch_seed_prior_001",
        amount_jpy: 1000,
        status: "paid",
        billing_month: closedTargetMonth,
        created_at: new Date().toISOString(),
      });
      tables.watch_logs.push({
        id: 9999,
        viewer_id: IDS.paidViewer,
        program_id: IDS.progA,
        player_id: IDS.playerA,
        watched_seconds: 600,
        watch_type: "paid",
        is_counted_for_payout: true,
        billing_month: closedTargetMonth,
        recorded_at: new Date().toISOString(),
      });

      const closeRes = await fetch(`${baseUrl}/api/admin/payouts`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.admin}`,
        },
        body: JSON.stringify({ billingMonth: closedTargetMonth }),
      });
      assert.equal(closeRes.status, 200);
      const closeJson = await closeRes.json();
      assert.ok(closeJson.snapshot?.id);

      // Duplicate close for same month MUST be rejected with 409
      const dupClose = await fetch(`${baseUrl}/api/admin/payouts`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.admin}`,
        },
        body: JSON.stringify({ billingMonth: closedTargetMonth }),
      });
      assert.equal(dupClose.status, 409);

      // Marking month paid while payable recipients are still unpaid MUST be rejected with 409
      const prematureMarkPaid = await fetch(`${baseUrl}/api/admin/payouts`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.admin}`,
        },
        body: JSON.stringify({
          snapshotId: closeJson.snapshot.id,
          action: "mark_month_paid",
        }),
      });
      assert.equal(prematureMarkPaid.status, 409);

      // Mark every payable recipient paid first
      const breakdown = closeJson.snapshot.breakdown || {};
      const payableIds = new Set([
        ...(breakdown.playerPayoutRows || [])
          .filter((r) => Number(r.totalPayout ?? r.watchPayout ?? 0) > 0)
          .map((r) => r.id),
        ...(breakdown.referrerPayoutRows || [])
          .filter((r) => Number(r.monthlyPayout ?? 0) > 0)
          .map((r) => r.id),
      ]);
      for (const recipientId of payableIds) {
        const payRecipient = await fetch(`${baseUrl}/api/admin/payouts`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${TOKENS.admin}`,
          },
          body: JSON.stringify({
            snapshotId: closeJson.snapshot.id,
            action: "mark_recipient_paid",
            recipientId,
          }),
        });
        assert.equal(payRecipient.status, 200);
      }

      // Now mark_month_paid MUST succeed with 200
      const markPaid = await fetch(`${baseUrl}/api/admin/payouts`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.admin}`,
        },
        body: JSON.stringify({
          snapshotId: closeJson.snapshot.id,
          action: "mark_month_paid",
        }),
      });
      assert.equal(markPaid.status, 200);
      const markPaidJson = await markPaid.json();
      assert.equal(markPaidJson.snapshot.status, "paid");
    });

    // 16. Stripe checkout requires auth; Stripe webhook verifies HMAC & enforces idempotency
    await check("POST /api/billing/checkout enforces auth; POST /api/webhooks/stripe verifies HMAC & idempotency", async () => {
      const unauthCheckout = await fetch(`${baseUrl}/api/billing/checkout`, {
        method: "POST",
      });
      assert.equal(unauthCheckout.status, 401);

      const unconfiguredCheckout = await fetch(`${baseUrl}/api/billing/checkout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${TOKENS.expiredViewer}` },
      });
      assert.equal(unconfiguredCheckout.status, 503);

      const forgedWebhook = await fetch(`${baseUrl}/api/webhooks/stripe`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "stripe-signature": "t=1700000000,v1=0000000000000000000000000000000000000000000000000000000000000000",
        },
        body: JSON.stringify({ id: "evt_forged", type: "invoice.paid", data: { object: {} } }),
      });
      assert.equal(forgedWebhook.status, 400);

      const nowSec = Math.floor(Date.now() / 1000);
      const validPayload = JSON.stringify({
        id: "evt_valid_001",
        type: "invoice.paid",
        created: nowSec,
        data: {
          object: {
            id: "in_audit_001",
            customer: "cus_audit_001",
            subscription: "sub_audit_001",
            amount_paid: 1000,
            metadata: { user_id: IDS.expiredViewer },
          },
        },
      });
      const validSig = crypto
        .createHmac("sha256", "whsec_audit_stripe_secret")
        .update(`${nowSec}.${validPayload}`, "utf8")
        .digest("hex");

      const beforeTxCount = tables.payment_transactions.length;
      const okWebhook = await fetch(`${baseUrl}/api/webhooks/stripe`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "stripe-signature": `t=${nowSec},v1=${validSig}`,
        },
        body: validPayload,
      });
      assert.equal(okWebhook.status, 200);
      assert.equal(tables.payment_transactions.length, beforeTxCount + 1);
      const latestTx = tables.payment_transactions[tables.payment_transactions.length - 1];
      assert.equal(latestTx.user_id, IDS.expiredViewer);
      assert.equal(latestTx.amount_jpy, 1000);

      // Replaying the exact same Stripe event must be idempotent (no duplicate row)
      const dupWebhook = await fetch(`${baseUrl}/api/webhooks/stripe`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "stripe-signature": `t=${nowSec},v1=${validSig}`,
        },
        body: validPayload,
      });
      assert.equal(dupWebhook.status, 200);
      const dupJson = await dupWebhook.json();
      assert.equal(dupJson.duplicate, true);
      assert.equal(tables.payment_transactions.length, beforeTxCount + 1);

      // Full refund (BS-06): cancels subscription and nets out revenue to 0 for that user
      const refundPayload = JSON.stringify({
        id: "evt_refund_001",
        type: "charge.refunded",
        created: nowSec + 5,
        data: {
          object: {
            id: "ch_audit_001",
            invoice: "in_audit_001",
            customer: "cus_audit_001",
            amount: 1000,
            amount_refunded: 1000,
            refunded: true,
            metadata: { user_id: IDS.expiredViewer },
          },
        },
      });
      const refundSig = crypto
        .createHmac("sha256", "whsec_audit_stripe_secret")
        .update(`${nowSec + 5}.${refundPayload}`, "utf8")
        .digest("hex");

      const refundRes = await fetch(`${baseUrl}/api/webhooks/stripe`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "stripe-signature": `t=${nowSec + 5},v1=${refundSig}`,
        },
        body: refundPayload,
      });
      assert.equal(refundRes.status, 200);
      const refundedProfile = tables.profiles.find((p) => p.id === IDS.expiredViewer);
      assert.equal(refundedProfile?.subscription_status, "canceled");

      // Confirm refunded user is excluded from net paid count on /api/admin/payouts
      const afterRefundPreview = await fetch(`${baseUrl}/api/admin/payouts`, {
        headers: { Authorization: `Bearer ${TOKENS.admin}` },
      });
      assert.equal(afterRefundPreview.status, 200);
      const afterRefundJson = await afterRefundPreview.json();
      assert.equal(afterRefundJson.preview.activePaidMembers, 1); // only seeded paidViewer remains
    });

    await check("P0-21: Webhook DB failure rolls back cleanly and succeeds on Stripe retry", async () => {
      const nowSec = Math.floor(Date.now() / 1000) + 100;
      const retryPayload = JSON.stringify({
        id: "evt_retry_db_fail_001",
        type: "invoice.paid",
        created: nowSec,
        data: {
          object: {
            id: "in_retry_001",
            charge: "ch_retry_001",
            customer: "cus_retry_001",
            subscription: "sub_retry_001",
            amount_paid: 1000,
            metadata: { user_id: IDS.expiredViewer },
          },
        },
      });
      const retrySig = crypto
        .createHmac("sha256", "whsec_audit_stripe_secret")
        .update(`${nowSec}.${retryPayload}`, "utf8")
        .digest("hex");

      // Inject transient DB error on first delivery
      tables.__faults = { failNextWebhookRpc: true };
      const failedRes = await fetch(`${baseUrl}/api/webhooks/stripe`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "stripe-signature": `t=${nowSec},v1=${retrySig}`,
        },
        body: retryPayload,
      });
      assert.equal(failedRes.status, 500);
      assert.ok(
        !tables.stripe_webhook_events.some((e) => e.event_id === "evt_retry_db_fail_001"),
        "Failed webhook must NOT be recorded in stripe_webhook_events"
      );

      // Stripe retries the exact same event_id -> must process and NOT be treated as duplicate
      const recoveredRes = await fetch(`${baseUrl}/api/webhooks/stripe`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "stripe-signature": `t=${nowSec},v1=${retrySig}`,
        },
        body: retryPayload,
      });
      assert.equal(recoveredRes.status, 200);
      const recoveredJson = await recoveredRes.json();
      assert.notEqual(recoveredJson.duplicate, true);
      assert.ok(
        tables.payment_transactions.some(
          (t) => t.provider_event_id === "evt_retry_db_fail_001" && t.status === "paid" && t.amount_jpy === 1000
        ),
        "Retried webhook must record paid transaction"
      );
    });

    await check("P0-22: Multiple partial refunds (¥300 + ¥300) record exact delta (¥600 total) and net ¥400 in payouts", async () => {
      const nowSec = Math.floor(Date.now() / 1000) + 200;
      const sendRefund = async (eventId, cumulativeAmount, offsetSec) => {
        const ts = nowSec + offsetSec;
        const payload = JSON.stringify({
          id: eventId,
          type: "charge.refunded",
          created: ts,
          data: {
            object: {
              id: "ch_retry_001",
              invoice: "in_retry_001",
              customer: "cus_retry_001",
              amount: 1000,
              amount_refunded: cumulativeAmount,
              refunded: false,
              metadata: { user_id: IDS.expiredViewer },
            },
          },
        });
        const sig = crypto
          .createHmac("sha256", "whsec_audit_stripe_secret")
          .update(`${ts}.${payload}`, "utf8")
          .digest("hex");
        return fetch(`${baseUrl}/api/webhooks/stripe`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "stripe-signature": `t=${ts},v1=${sig}`,
          },
          body: payload,
        });
      };

      const r1 = await sendRefund("evt_partial_refund_1", 300, 1);
      assert.equal(r1.status, 200);
      const r1Json = await r1.json();
      assert.equal(r1Json.refundDeltaJpy, 300);

      // 2nd partial refund: Stripe sends cumulative amount_refunded = 600
      const r2 = await sendRefund("evt_partial_refund_2", 600, 2);
      assert.equal(r2.status, 200);
      const r2Json = await r2.json();
      assert.equal(r2Json.refundDeltaJpy, 300);

      const refundedRows = tables.payment_transactions.filter(
        (t) => t.provider_charge_id === "ch_retry_001" && t.status === "refunded"
      );
      const totalRefunded = refundedRows.reduce((s, t) => s + t.amount_jpy, 0);
      assert.equal(totalRefunded, 600, "Cumulative partial refunds must total ¥600, not ¥900");

      // Now cancel expiredViewer in profile (simulating later cancellation) and verify
      // their ¥400 net revenue for this billing month is STILL retained in /api/admin/payouts
      const expProfile = tables.profiles.find((p) => p.id === IDS.expiredViewer);
      expProfile.subscription_status = "canceled";

      const previewRes = await fetch(`${baseUrl}/api/admin/payouts`, {
        headers: { Authorization: `Bearer ${TOKENS.admin}` },
      });
      assert.equal(previewRes.status, 200);
      const previewJson = await previewRes.json();
      // paidViewer (¥1,000) + expiredViewer (¥400 net, even though currently canceled) = ¥1,400
      assert.equal(previewJson.preview.totalRevenueJpy, 1400);
      assert.equal(previewJson.preview.playerPoolJpy, 840);
      assert.equal(
        previewJson.preview.playerPoolJpy +
          previewJson.preview.referrerPoolJpy +
          previewJson.preview.operatorPoolJpy,
        1400
      );
    });

    await check("P0-23: Admin payouts fails closed (500) when payment data query fails", async () => {
      tables.__faults = { failNetPaymentsRpc: true };
      try {
        const getRes = await fetch(`${baseUrl}/api/admin/payouts`, {
          headers: { Authorization: `Bearer ${TOKENS.admin}` },
        });
        assert.equal(getRes.status, 500, "GET /api/admin/payouts must fail closed on DB error");

        const postRes = await fetch(`${baseUrl}/api/admin/payouts`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${TOKENS.admin}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ billingMonth: "2026-11" }),
        });
        assert.equal(postRes.status, 500, "POST /api/admin/payouts must abort close on DB error");
      } finally {
        tables.__faults = {};
      }
    });

    await check("P1-24: Out-of-order active event cannot resurrect canceled user; past_due revokes access until invoice.paid", async () => {
      const baseTs = Math.floor(Date.now() / 1000) + 500;
      const sendSignedEvent = async (payloadObj) => {
        const raw = JSON.stringify(payloadObj);
        const ts = Math.floor(Date.now() / 1000);
        const sig = crypto
          .createHmac("sha256", "whsec_audit_stripe_secret")
          .update(`${ts}.${raw}`, "utf8")
          .digest("hex");
        return fetch(`${baseUrl}/api/webhooks/stripe`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "stripe-signature": `t=${ts},v1=${sig}`,
          },
          body: raw,
        });
      };

      // 1. Activate expiredViewer at baseTs
      const actRes = await sendSignedEvent({
        id: "evt_p1_sub_active_1",
        type: "customer.subscription.updated",
        created: baseTs,
        data: {
          object: {
            id: "sub_p1_order_001",
            customer: "cus_retry_001",
            status: "active",
            metadata: { user_id: IDS.expiredViewer },
          },
        },
      });
      assert.equal(actRes.status, 200);
      const prof = tables.profiles.find((p) => p.id === IDS.expiredViewer);
      assert.equal(prof.subscription_status, "active");

      // 2. past_due at baseTs + 10 revokes paid access immediately (fail-closed policy)
      const pastDueRes = await sendSignedEvent({
        id: "evt_p1_sub_past_due_1",
        type: "customer.subscription.updated",
        created: baseTs + 10,
        data: {
          object: {
            id: "sub_p1_order_001",
            customer: "cus_retry_001",
            status: "past_due",
            metadata: { user_id: IDS.expiredViewer },
          },
        },
      });
      assert.equal(pastDueRes.status, 200);
      assert.equal(prof.subscription_status, "canceled");

      // 3. Stale out-of-order 'active' event from baseTs + 5 MUST NOT resurrect canceled status
      const staleRes = await sendSignedEvent({
        id: "evt_p1_sub_stale_active",
        type: "customer.subscription.updated",
        created: baseTs + 5,
        data: {
          object: {
            id: "sub_p1_order_001",
            customer: "cus_retry_001",
            status: "active",
            metadata: { user_id: IDS.expiredViewer },
          },
        },
      });
      assert.equal(staleRes.status, 200);
      const staleJson = await staleRes.json();
      assert.equal(staleJson.status, "ignored_stale_event");
      assert.equal(prof.subscription_status, "canceled");
    });

    await check("P1-25: Post-close refund and chargeback dispute record payout_adjustments automatically", async () => {
      const ts = Math.floor(Date.now() / 1000);
      const sendSignedEvent = async (payloadObj) => {
        const raw = JSON.stringify(payloadObj);
        const sig = crypto
          .createHmac("sha256", "whsec_audit_stripe_secret")
          .update(`${ts}.${raw}`, "utf8")
          .digest("hex");
        return fetch(`${baseUrl}/api/webhooks/stripe`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "stripe-signature": `t=${ts},v1=${sig}`,
          },
          body: raw,
        });
      };

      // 2026-10 was closed in scenario 15 with ch_seed_prior_001 / in_seed_prior_001
      const postCloseRefund = await sendSignedEvent({
        id: "evt_p1_post_close_refund_1",
        type: "charge.refunded",
        created: ts + 600,
        data: {
          object: {
            id: "ch_seed_prior_001",
            invoice: "in_seed_prior_001",
            customer: "cus_paid_viewer",
            amount: 1000,
            amount_refunded: 400,
            refunded: false,
            metadata: { user_id: IDS.paidViewer },
          },
        },
      });
      assert.equal(postCloseRefund.status, 200);
      const pcrJson = await postCloseRefund.json();
      assert.equal(pcrJson.adjustmentRecorded, true);

      // Realistic Stripe charge.dispute.created payload: NO customer and NO metadata.user_id!
      // User MUST be resolved solely via charge -> payment_transactions.provider_charge_id.
      const disputeRes = await sendSignedEvent({
        id: "evt_p1_dispute_created_1",
        type: "charge.dispute.created",
        created: ts + 610,
        data: {
          object: {
            id: "dp_audit_001",
            object: "dispute",
            charge: "ch_seed_prior_001",
            amount: 600,
            status: "needs_response",
            metadata: {},
          },
        },
      });
      assert.equal(disputeRes.status, 200, "Realistic charge.dispute.created without metadata.user_id must succeed via charge lookup");
      const disputeJson = await disputeRes.json();
      assert.equal(disputeJson.adjustmentRecorded, true);

      // Verify /api/admin/payouts?month=2026-10 exposes both adjustments
      const adjPreview = await fetch(`${baseUrl}/api/admin/payouts?month=2026-10`, {
        headers: { Authorization: `Bearer ${TOKENS.admin}` },
      });
      assert.equal(adjPreview.status, 200);
      const adjJson = await adjPreview.json();
      assert.ok(Array.isArray(adjJson.adjustments));
      assert.equal(adjJson.adjustments.length, 2);
      const reasons = new Set(adjJson.adjustments.map((a) => a.reason));
      assert.ok(reasons.has("post_close_refund"));
      assert.ok(reasons.has("chargeback_dispute"));
    });

    await check("P0-26: Unresolved webhook user returns 500 (never marks processed) so retry succeeds once payment exists", async () => {
      const ts = Math.floor(Date.now() / 1000);
      const sendSignedEvent = async (payloadObj) => {
        const raw = JSON.stringify(payloadObj);
        const sig = crypto
          .createHmac("sha256", "whsec_audit_stripe_secret")
          .update(`${ts}.${raw}`, "utf8")
          .digest("hex");
        return fetch(`${baseUrl}/api/webhooks/stripe`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "stripe-signature": `t=${ts},v1=${sig}`,
          },
          body: raw,
        });
      };

      const earlyDisputePayload = {
        id: "evt_p0_early_dispute_retry_1",
        type: "charge.dispute.created",
        created: ts + 620,
        data: {
          object: {
            id: "dp_early_001",
            object: "dispute",
            charge: "ch_late_arrival_001",
            amount: 1000,
            status: "needs_response",
            metadata: {},
          },
        },
      };

      // 1. Arrives before ch_late_arrival_001 is recorded -> MUST return 500 and NOT insert stripe_webhook_events
      const firstAttempt = await sendSignedEvent(earlyDisputePayload);
      assert.equal(firstAttempt.status, 500, "Unresolved user webhook must return 500 for Stripe retry");
      assert.equal(
        tables.stripe_webhook_events.some((e) => e.event_id === "evt_p0_early_dispute_retry_1"),
        false,
        "Unresolved event must NOT be recorded in stripe_webhook_events"
      );

      // 2. Original invoice.paid arrives for 2026-11 with ch_late_arrival_001
      const origPaid = await sendSignedEvent({
        id: "evt_p0_late_invoice_paid_1",
        type: "invoice.paid",
        created: ts + 621,
        data: {
          object: {
            id: "in_late_arrival_001",
            charge: "ch_late_arrival_001",
            customer: "cus_retry_001",
            subscription: "sub_p1_order_001",
            amount_paid: 1000,
            period_start: Math.floor(Date.parse("2026-11-10T00:00:00Z") / 1000),
            metadata: { user_id: IDS.expiredViewer },
          },
        },
      });
      assert.equal(origPaid.status, 200);

      // 3. Stripe retries the EXACT same dispute event_id -> MUST now succeed (200)
      const retryAttempt = await sendSignedEvent(earlyDisputePayload);
      assert.equal(retryAttempt.status, 200, "Retry of previously unresolved dispute must succeed");
      assert.equal(
        tables.stripe_webhook_events.some((e) => e.event_id === "evt_p0_early_dispute_retry_1"),
        true
      );
    });

    await check("P0-27: Post-close adjustments deduct next-month payouts, chargeback_won credits back, and close marks applied", async () => {
      const ts = Math.floor(Date.now() / 1000);
      const sendSignedEvent = async (payloadObj) => {
        const raw = JSON.stringify(payloadObj);
        const sig = crypto
          .createHmac("sha256", "whsec_audit_stripe_secret")
          .update(`${ts}.${raw}`, "utf8")
          .digest("hex");
        return fetch(`${baseUrl}/api/webhooks/stripe`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "stripe-signature": `t=${ts},v1=${sig}`,
          },
          body: raw,
        });
      };

      // Seed 2026-11 paid revenue (¥2,000 across 2 paid members) + watch time so next month has positive pool
      tables.payment_transactions.push(
        {
          id: crypto.randomUUID(),
          user_id: IDS.paidViewer,
          provider: "stripe",
          provider_event_id: "evt_seed_2026_11_p1",
          provider_invoice_id: "in_seed_2026_11_p1",
          provider_charge_id: "ch_seed_2026_11_p1",
          amount_jpy: 1000,
          status: "paid",
          billing_month: "2026-11",
          created_at: "2026-11-05T00:00:00.000Z",
        },
        {
          id: crypto.randomUUID(),
          user_id: IDS.playerA,
          provider: "stripe",
          provider_event_id: "evt_seed_2026_11_p2",
          provider_invoice_id: "in_seed_2026_11_p2",
          provider_charge_id: "ch_seed_2026_11_p2",
          amount_jpy: 1000,
          status: "paid",
          billing_month: "2026-11",
          created_at: "2026-11-06T00:00:00.000Z",
        }
      );
      tables.watch_logs.push({
        id: crypto.randomUUID(),
        viewer_id: IDS.paidViewer,
        program_id: IDS.programPaid,
        player_id: IDS.playerA,
        watched_seconds: 600,
        is_counted_for_payout: true,
        billing_month: "2026-11",
        recorded_at: "2026-11-10T00:00:00.000Z",
      });

      // Realistic charge.dispute.closed (status: won) WITHOUT metadata.user_id restores ¥600 as credit adjustment
      const wonRes = await sendSignedEvent({
        id: "evt_p0_dispute_won_1",
        type: "charge.dispute.closed",
        created: ts + 630,
        data: {
          object: {
            id: "dp_audit_001",
            object: "dispute",
            charge: "ch_seed_prior_001",
            amount: 600,
            status: "won",
            metadata: {},
          },
        },
      });
      assert.equal(wonRes.status, 200);
      const wonJson = await wonRes.json();
      assert.equal(wonJson.restoredAmountJpy, 600);
      assert.equal(wonJson.adjustmentRecorded, true);

      // Net pending adjustments from 2026-10: -400 (refund) - 600 (dispute) + 600 (won) = -400 JPY
      // Player pool gross for 2026-11 is ¥1,200 (60% of ¥2,000); adjustment is -¥240 (60% of -¥400) -> net ¥960!
      const novPreviewRes = await fetch(`${baseUrl}/api/admin/payouts?month=2026-11`, {
        headers: { Authorization: `Bearer ${TOKENS.admin}` },
      });
      assert.equal(novPreviewRes.status, 200);
      const novPreview = await novPreviewRes.json();
      assert.equal(novPreview.preview.totalAdjustmentPlayerJpy, -240);
      assert.equal(novPreview.preview.playerPoolJpy, 960);
      assert.equal(novPreview.preview.appliedAdjustmentIds.length, 3);

      // Close 2026-11 -> atomically saves net pool (¥960) and transitions all 3 adjustments to 'applied'
      const novCloseRes = await fetch(`${baseUrl}/api/admin/payouts`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.admin}`,
        },
        body: JSON.stringify({ billingMonth: "2026-11" }),
      });
      assert.equal(novCloseRes.status, 200);
      const novClose = await novCloseRes.json();
      assert.equal(novClose.snapshot.player_pool_jpy, 960);

      const appliedCount = tables.payout_adjustments.filter(
        (a) => a.original_billing_month === "2026-10" && a.status === "applied"
      ).length;
      assert.equal(appliedCount, 3, "All 3 pending adjustments must transition to status='applied' on close");

      // Also verify admin resolve_adjustment (operator_absorbed) works on a fresh pending adjustment
      const manualAdjId = crypto.randomUUID();
      tables.payout_adjustments.push({
        id: manualAdjId,
        original_billing_month: "2026-11",
        adjustment_billing_month: "2026-12",
        user_id: IDS.paidViewer,
        provider_event_id: "evt_manual_resolve_test",
        direction: "debit",
        reason: "post_close_refund",
        amount_jpy: 1000,
        status: "pending",
        created_at: new Date().toISOString(),
      });
      const resolveRes = await fetch(`${baseUrl}/api/admin/payouts`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.admin}`,
        },
        body: JSON.stringify({
          action: "resolve_adjustment",
          adjustmentId: manualAdjId,
          resolution: "operator_absorbed",
          resolutionNote: "退会済み配信者のため運営負担として確定",
        }),
      });
      assert.equal(resolveRes.status, 200);
      const resolvedJson = await resolveRes.json();
      assert.equal(resolvedJson.adjustment.status, "operator_absorbed");
    });

    await check("P0-28: Stale invoice.paid cannot overwrite stripe_customer_id/stripe_subscription_id and trialing/incomplete stay fail-closed", async () => {
      const baseTs = Math.floor(Date.now() / 1000) + 1000;
      const sendSignedEvent = async (payloadObj) => {
        const raw = JSON.stringify(payloadObj);
        const ts = Math.floor(Date.now() / 1000);
        const sig = crypto
          .createHmac("sha256", "whsec_audit_stripe_secret")
          .update(`${ts}.${raw}`, "utf8")
          .digest("hex");
        return fetch(`${baseUrl}/api/webhooks/stripe`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "stripe-signature": `t=${ts},v1=${sig}`,
          },
          body: raw,
        });
      };

      const prof = tables.profiles.find((p) => p.id === IDS.expiredViewer);
      // 1. Newer invoice.paid establishes current customer/subscription at baseTs + 100
      const newerPaid = await sendSignedEvent({
        id: "evt_p0_newer_paid_1",
        type: "invoice.paid",
        created: baseTs + 100,
        data: {
          object: {
            id: "in_newer_001",
            charge: "ch_newer_001",
            customer: "cus_current_new",
            subscription: "sub_current_new",
            amount_paid: 1000,
            metadata: { user_id: IDS.expiredViewer },
          },
        },
      });
      assert.equal(newerPaid.status, 200);
      assert.equal(prof.stripe_customer_id, "cus_current_new");
      assert.equal(prof.stripe_subscription_id, "sub_current_new");

      // 2. Older/stale invoice.paid from baseTs + 10 MUST NOT overwrite customer_id or subscription_id
      const stalePaid = await sendSignedEvent({
        id: "evt_p0_stale_paid_1",
        type: "invoice.paid",
        created: baseTs + 10,
        data: {
          object: {
            id: "in_stale_001",
            charge: "ch_stale_001",
            customer: "cus_old_ghost",
            subscription: "sub_old_ghost",
            amount_paid: 1000,
            metadata: { user_id: IDS.expiredViewer },
          },
        },
      });
      assert.equal(stalePaid.status, 200);
      assert.equal(prof.stripe_customer_id, "cus_current_new", "Stale event must not overwrite stripe_customer_id");
      assert.equal(prof.stripe_subscription_id, "sub_current_new", "Stale event must not overwrite stripe_subscription_id");

      // 3. trialing / incomplete must NOT activate a canceled user
      prof.subscription_status = "canceled";
      const trialingRes = await sendSignedEvent({
        id: "evt_p0_trialing_1",
        type: "customer.subscription.updated",
        created: baseTs + 200,
        data: {
          object: {
            id: "sub_current_new",
            customer: "cus_current_new",
            status: "trialing",
            metadata: { user_id: IDS.expiredViewer },
          },
        },
      });
      assert.equal(trialingRes.status, 200);
      assert.equal(prof.subscription_status, "canceled", "trialing must remain fail-closed without paid invoice");
    });

    await check("R7-29 (3-1): Admin MFA (AAL2) enforced on shared APIs (program delete, proxy create, bunny upload, partner summary)", async () => {
      const mfaProfile = {
        id: IDS.mfaAdmin,
        email: "mfa-admin@aiueo.tv",
        display_name: "MFA Admin",
        avatar_url: null,
        is_player: false,
        is_referrer: false,
        is_admin: true,
        referral_code: "MFAADM01",
        referred_by_user_id: null,
        subscription_status: "none",
        billing_source: "none",
        free_access_type: "unlimited",
        free_access_expires_at: null,
        count_free_watch_for_payout: false,
        bank_status: "registered",
        joined_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      tables.profiles.push(mfaProfile);

      // Seed a fresh program owned by playerA for cross-player deletion test
      const targetProgId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
      tables.programs.push({
        id: targetProgId,
        player_id: IDS.playerA,
        title: "Player A MFA Test Program",
        video_url: "https://iframe.mediadelivery.net/embed/12345/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
        thumbnail_url: null,
        duration_seconds: 120,
        is_published: true,
        deleted_at: null,
        created_at: new Date().toISOString(),
      });

      // 1) Admin-only user (is_player=false, is_referrer=false) with AAL1 must be blocked on shared endpoints
      mfaProfile.is_player = false;
      mfaProfile.is_referrer = false;

      const bunnyAal1 = await fetch(`${baseUrl}/api/bunny/create`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${TOKENS.mfaAdminAal1}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ title: "Admin upload without MFA" }),
      });
      assert.equal(bunnyAal1.status, 403);
      assert.equal((await bunnyAal1.json())?.mfaRequired, true);

      const partnerAal1 = await fetch(`${baseUrl}/api/partner/summary`, {
        headers: { Authorization: `Bearer ${TOKENS.mfaAdminAal1}` },
      });
      assert.equal(partnerAal1.status, 403);
      assert.equal((await partnerAal1.json())?.mfaRequired, true);

      const partnerAal2 = await fetch(`${baseUrl}/api/partner/summary`, {
        headers: { Authorization: `Bearer ${TOKENS.mfaAdminAal2}` },
      });
      assert.equal(partnerAal2.status, 200);

      // 2) Dual-role user (is_player=true, is_admin=true) with AAL1 must STILL be blocked on admin-specific actions
      mfaProfile.is_player = true;

      const delOtherAal1 = await fetch(`${baseUrl}/api/programs?id=${targetProgId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${TOKENS.mfaAdminAal1}` },
      });
      assert.equal(delOtherAal1.status, 403);
      assert.equal((await delOtherAal1.json())?.mfaRequired, true);

      const proxyCreateAal1 = await fetch(`${baseUrl}/api/programs`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${TOKENS.mfaAdminAal1}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title: "Proxy Registration Without MFA",
          videoUrl: "https://iframe.mediadelivery.net/embed/12345/11111111-2222-3333-4444-555555555555",
          durationSeconds: 180,
          playerId: IDS.playerA,
        }),
      });
      assert.equal(proxyCreateAal1.status, 403);
      assert.equal((await proxyCreateAal1.json())?.mfaRequired, true);

      // 3) Same cross-player deletion succeeds with AAL2
      const delOtherAal2 = await fetch(`${baseUrl}/api/programs?id=${targetProgId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${TOKENS.mfaAdminAal2}` },
      });
      assert.equal(delOtherAal2.status, 200);
      assert.equal((await delOtherAal2.json())?.deletedId, targetProgId);
    });

    await check("Free member monthly watch limit (10h) blocks free user playback/watch while exempting paid and admin", async () => {
      const currentMonthJst = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 7);
      const progA = tables.programs.find((p) => p.id === IDS.progA);
      if (progA) {
        progA.deleted_at = null;
        progA.is_published = true;
      }

      // 1) Free member (playerB: free_access_type='unlimited', is_admin=false) claims session and plays under limit
      const claimFree = await fetch(`${baseUrl}/api/session`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.playerB}`,
        },
        body: JSON.stringify({
          deviceId: "dev_free_cap_1",
          sessionId: "sess_free_cap_1",
          action: "claim",
        }),
      });
      assert.equal(claimFree.status, 200);

      const okFreePlay = await fetch(`${baseUrl}/api/programs/${IDS.progA}/playback`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.playerB}`,
        },
        body: JSON.stringify({
          deviceId: "dev_free_cap_1",
          sessionId: "sess_free_cap_1",
        }),
      });
      assert.equal(okFreePlay.status, 200);
      const okFreePlayJson = await okFreePlay.json();

      // 2) Push free member to 36,000s (10h) in current billing_month -> playback & /api/watch must return 403
      tables.watch_logs.push({
        id: "wl-free-cap-1",
        viewer_id: IDS.playerB,
        program_id: IDS.progA,
        player_id: IDS.playerA,
        watched_seconds: 36_000,
        watch_type: "free",
        is_counted_for_payout: false,
        billing_month: currentMonthJst,
      });

      const blockedFreePlay = await fetch(`${baseUrl}/api/programs/${IDS.progA}/playback`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.playerB}`,
        },
        body: JSON.stringify({
          deviceId: "dev_free_cap_1",
          sessionId: "sess_free_cap_1",
        }),
      });
      assert.equal(blockedFreePlay.status, 403);
      assert.equal((await blockedFreePlay.json())?.reason, "free-monthly-limit-exceeded");

      const blockedFreeWatch = await fetch(`${baseUrl}/api/watch`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.playerB}`,
        },
        body: JSON.stringify({
          programId: IDS.progA,
          watchSessionToken: okFreePlayJson.watchSessionToken,
          sessionId: "sess_free_cap_1",
          deviceId: "dev_free_cap_1",
          playedSeconds: 30,
          seq: 1,
        }),
      });
      assert.equal(blockedFreeWatch.status, 403);
      assert.equal((await blockedFreeWatch.json())?.reason, "free-monthly-limit-exceeded");

      // 3) Paid Stripe subscriber with >= 36,000s is EXEMPT and still gets 200
      const paidProfile = tables.profiles.find((p) => p.id === IDS.paidViewer);
      if (paidProfile) {
        paidProfile.subscription_status = "active";
        paidProfile.billing_source = "stripe";
      }
      tables.watch_logs.push({
        id: "wl-paid-exempt-1",
        viewer_id: IDS.paidViewer,
        program_id: IDS.progA,
        player_id: IDS.playerA,
        watched_seconds: 40_000,
        watch_type: "paid",
        is_counted_for_payout: true,
        billing_month: currentMonthJst,
      });
      const paidPlayAfterCap = await fetch(`${baseUrl}/api/programs/${IDS.progA}/playback`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.paidViewer}`,
        },
        body: JSON.stringify({
          deviceId: "dev_paid_0001",
          sessionId: "sess_paid_0001",
        }),
      });
      assert.equal(paidPlayAfterCap.status, 200);

      // 4) Admin with >= 36,000s is EXEMPT and still gets 200
      const claimAdmin = await fetch(`${baseUrl}/api/session`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.admin}`,
        },
        body: JSON.stringify({
          deviceId: "dev_admin_cap_1",
          sessionId: "sess_admin_cap_1",
          action: "claim",
        }),
      });
      assert.equal(claimAdmin.status, 200);
      tables.watch_logs.push({
        id: "wl-admin-exempt-1",
        viewer_id: IDS.admin,
        program_id: IDS.progA,
        player_id: IDS.playerA,
        watched_seconds: 40_000,
        watch_type: "free",
        is_counted_for_payout: false,
        billing_month: currentMonthJst,
      });
      const adminPlayAfterCap = await fetch(`${baseUrl}/api/programs/${IDS.progA}/playback`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKENS.admin}`,
        },
        body: JSON.stringify({
          deviceId: "dev_admin_cap_1",
          sessionId: "sess_admin_cap_1",
        }),
      });
      assert.equal(adminPlayAfterCap.status, 200);
    });

    console.log(`\n✅ Live API security penetration audit PASSED (${results.length} scenarios verified).`);
  } catch (err) {
    console.error("❌ Live API audit FAILED:", err);
    if (nextStderr) {
      console.error("Next.js stderr:\n", nextStderr);
    }
    exitCode = 1;
  } finally {
    try {
      if (nextProc.pid) {
        process.kill(-nextProc.pid, "SIGTERM");
      } else {
        nextProc.kill("SIGTERM");
      }
    } catch {
      // already exited
    }
    mockDb.closeAllConnections?.();
    mockDb.close();
  }
  process.exit(exitCode);
}

await main();
