import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import {
  appStatusToDb,
  getCurrentBillingMonthJst,
  isUuid,
  mapProfileRowToUserAccount,
  ProfileRow,
} from "@/lib/supabase/mappers";
import {
  computeTwoWeekExpiryIso,
  FreeAccessType,
  SubscriptionStatus,
  UserDeviceRecord,
  UserSessionSummary,
} from "@/lib/rbac";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json(
      { accounts: [], source: "mock" },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .order("joined_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const billingMonth = getCurrentBillingMonthJst();
  const [watchRes, devicesRes, sessionsRes] = await Promise.all([
    supabase
      .from("watch_logs")
      .select("viewer_id, watched_seconds")
      .eq("billing_month", billingMonth),
    supabase
      .from("user_devices")
      .select("user_id, device_id, device_label, first_seen_at, last_seen_at, ip_hash")
      .eq("is_revoked", false)
      .order("last_seen_at", { ascending: false }),
    supabase
      .from("user_sessions")
      .select(
        "user_id, active_session_id, active_device_id, active_device_label, last_heartbeat_at, switch_count_24h, suspicious_sharing_flag"
      ),
  ]);

  const watchSecondsByViewer = new Map<string, number>();
  for (const w of watchRes.data || []) {
    watchSecondsByViewer.set(
      w.viewer_id,
      (watchSecondsByViewer.get(w.viewer_id) || 0) + (w.watched_seconds || 0)
    );
  }

  const devicesByUser = new Map<string, UserDeviceRecord[]>();
  if (!devicesRes.error && devicesRes.data) {
    for (const d of devicesRes.data) {
      const list = devicesByUser.get(d.user_id) || [];
      list.push({
        deviceId: d.device_id,
        deviceLabel: d.device_label,
        firstSeenAt: d.first_seen_at,
        lastSeenAt: d.last_seen_at,
        ipHash: d.ip_hash ?? null,
      });
      devicesByUser.set(d.user_id, list);
    }
  }

  const sessionByUser = new Map<string, UserSessionSummary>();
  if (!sessionsRes.error && sessionsRes.data) {
    for (const s of sessionsRes.data) {
      sessionByUser.set(s.user_id, {
        activeSessionId: s.active_session_id,
        activeDeviceId: s.active_device_id,
        activeDeviceLabel: s.active_device_label,
        lastHeartbeatAt: s.last_heartbeat_at,
        switchCount24h: Number(s.switch_count_24h || 0),
        suspiciousSharingFlag: Boolean(s.suspicious_sharing_flag),
      });
    }
  }

  const accounts = ((data || []) as ProfileRow[]).map((row) => {
    const account = mapProfileRowToUserAccount(row, {
      registeredDevices: devicesByUser.get(row.id) || [],
      sessionSummary: sessionByUser.get(row.id),
    });
    const totalSec = watchSecondsByViewer.get(row.id) || 0;
    account.monthlyWatchMinutes = Math.round(totalSec / 60);
    return account;
  });

  return NextResponse.json(
    { accounts, source: "supabase" },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function PATCH(request: Request) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json({ updated: false, source: "mock" });
  }

  try {
    const body = (await request.json()) as {
      userId?: string;
      name?: string;
      isPlayer?: boolean;
      isReferrer?: boolean;
      isAdmin?: boolean;
      subscriptionStatus?: SubscriptionStatus;
      freeAccessType?: FreeAccessType;
      countFreeWatchForPayout?: boolean;
      bankStatus?: "登録済" | "未登録";
      resetDevices?: boolean;
      clearSharingAlert?: boolean;
    };

    if (!isUuid(body.userId)) {
      return NextResponse.json({ updated: false, reason: "non-uuid" });
    }

    if (body.resetDevices) {
      await supabase
        .from("user_devices")
        .update({ is_revoked: true })
        .eq("user_id", body.userId);
      await supabase
        .from("user_sessions")
        .update({
          switch_count_24h: 0,
          suspicious_sharing_flag: false,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", body.userId);
    }

    if (body.clearSharingAlert) {
      await supabase
        .from("user_sessions")
        .update({
          switch_count_24h: 0,
          suspicious_sharing_flag: false,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", body.userId);
    }

    const updates: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (typeof body.name === "string" && body.name.trim().length > 0) {
      updates.display_name = body.name.trim().slice(0, 60);
    }
    if (typeof body.isPlayer === "boolean") updates.is_player = body.isPlayer;
    if (typeof body.isReferrer === "boolean") updates.is_referrer = body.isReferrer;
    if (typeof body.isAdmin === "boolean") updates.is_admin = body.isAdmin;
    if (body.subscriptionStatus) {
      updates.subscription_status = appStatusToDb(body.subscriptionStatus);
    }
    if (
      body.freeAccessType === "none" ||
      body.freeAccessType === "two_weeks" ||
      body.freeAccessType === "unlimited"
    ) {
      updates.free_access_type = body.freeAccessType;
      updates.free_access_expires_at =
        body.freeAccessType === "two_weeks" ? computeTwoWeekExpiryIso() : null;
    }
    if (typeof body.countFreeWatchForPayout === "boolean") {
      updates.count_free_watch_for_payout = body.countFreeWatchForPayout;
    }
    if (body.bankStatus === "登録済" || body.bankStatus === "未登録") {
      updates.bank_status = body.bankStatus === "登録済" ? "registered" : "unregistered";
    }

    let rowData: ProfileRow;
    if (Object.keys(updates).length > 1) {
      const { data, error } = await supabase
        .from("profiles")
        .update(updates)
        .eq("id", body.userId)
        .select("*")
        .single();
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      rowData = data as ProfileRow;
    } else {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", body.userId)
        .single();
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      rowData = data as ProfileRow;
    }

    const billingMonth = getCurrentBillingMonthJst();
    const [watchRes, devicesRes, sessionRes] = await Promise.all([
      supabase
        .from("watch_logs")
        .select("watched_seconds")
        .eq("viewer_id", body.userId)
        .eq("billing_month", billingMonth),
      supabase
        .from("user_devices")
        .select("device_id, device_label, first_seen_at, last_seen_at, ip_hash")
        .eq("user_id", body.userId)
        .eq("is_revoked", false),
      supabase
        .from("user_sessions")
        .select(
          "active_session_id, active_device_id, active_device_label, last_heartbeat_at, switch_count_24h, suspicious_sharing_flag"
        )
        .eq("user_id", body.userId)
        .maybeSingle(),
    ]);

    const registeredDevices: UserDeviceRecord[] = (!devicesRes.error && devicesRes.data
      ? devicesRes.data.map((d) => ({
          deviceId: d.device_id,
          deviceLabel: d.device_label,
          firstSeenAt: d.first_seen_at,
          lastSeenAt: d.last_seen_at,
          ipHash: d.ip_hash ?? null,
        }))
      : []);

    const sessionSummary: UserSessionSummary | undefined =
      !sessionRes.error && sessionRes.data
        ? {
            activeSessionId: sessionRes.data.active_session_id,
            activeDeviceId: sessionRes.data.active_device_id,
            activeDeviceLabel: sessionRes.data.active_device_label,
            lastHeartbeatAt: sessionRes.data.last_heartbeat_at,
            switchCount24h: Number(sessionRes.data.switch_count_24h || 0),
            suspiciousSharingFlag: Boolean(sessionRes.data.suspicious_sharing_flag),
          }
        : undefined;

    const account = mapProfileRowToUserAccount(rowData, {
      registeredDevices,
      sessionSummary,
    });
    const totalSec = (watchRes.data || []).reduce(
      (acc, w) => acc + (w.watched_seconds || 0),
      0
    );
    account.monthlyWatchMinutes = Math.round(totalSec / 60);

    return NextResponse.json({
      updated: true,
      account,
    });
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 500 }
    );
  }
}
