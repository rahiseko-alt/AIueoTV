import crypto from "crypto";
import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/supabase/mappers";
import { MAX_DEVICES_PER_ACCOUNT, UserDeviceRecord, UserSessionSummary } from "@/lib/rbac";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SWITCH_WINDOW_MS = 24 * 60 * 60 * 1000;
const SUSPICIOUS_SWITCH_THRESHOLD = 4;

function hashClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for") || "";
  const rawIp = forwarded.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
  return crypto.createHash("sha256").update(rawIp).digest("hex").slice(0, 12);
}

export async function POST(request: Request) {
  const supabase = getSupabaseAdminClient();
  let body: {
    userId?: string;
    deviceId?: string;
    sessionId?: string;
    deviceLabel?: string;
    action?: "claim" | "heartbeat" | "release";
  } = {};

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { userId, deviceId, sessionId, deviceLabel = "ブラウザ", action = "heartbeat" } = body;

  if (!userId || !deviceId || !sessionId) {
    return NextResponse.json({ error: "Missing session identifiers" }, { status: 400 });
  }

  if (!supabase || !isUuid(userId)) {
    return NextResponse.json({ status: "ok", mode: "local" });
  }

  try {
    const nowIso = new Date().toISOString();
    const nowMs = Date.now();
    const ipHash = hashClientIp(request);

    // 1. Check & register device (max 2 active devices per account)
    const { data: existingDevices, error: devErr } = await supabase
      .from("user_devices")
      .select("device_id, device_label, first_seen_at, last_seen_at, ip_hash")
      .eq("user_id", userId)
      .eq("is_revoked", false)
      .order("last_seen_at", { ascending: false });

    // If table hasn't been created yet in Supabase, fail open gracefully
    if (devErr) {
      return NextResponse.json({ status: "ok", mode: "unmigrated" });
    }

    const activeDevices: UserDeviceRecord[] = (existingDevices || []).map((d) => ({
      deviceId: d.device_id,
      deviceLabel: d.device_label,
      firstSeenAt: d.first_seen_at,
      lastSeenAt: d.last_seen_at,
      ipHash: d.ip_hash ?? null,
    }));

    const isKnownDevice = activeDevices.some((d) => d.deviceId === deviceId);

    if (!isKnownDevice && action !== "release") {
      if (activeDevices.length >= MAX_DEVICES_PER_ACCOUNT) {
        return NextResponse.json(
          {
            status: "device_limit_exceeded",
            maxDevices: MAX_DEVICES_PER_ACCOUNT,
            devices: activeDevices,
          },
          { status: 403 }
        );
      }

      const { error: upsertDevErr } = await supabase.from("user_devices").upsert(
        {
          user_id: userId,
          device_id: deviceId,
          device_label: deviceLabel.slice(0, 80),
          user_agent: (request.headers.get("user-agent") || "").slice(0, 200),
          ip_hash: ipHash,
          first_seen_at: nowIso,
          last_seen_at: nowIso,
          is_revoked: false,
        },
        { onConflict: "user_id,device_id" }
      );

      if (!upsertDevErr) {
        activeDevices.unshift({
          deviceId,
          deviceLabel: deviceLabel.slice(0, 80),
          firstSeenAt: nowIso,
          lastSeenAt: nowIso,
          ipHash,
        });
      }
    } else if (isKnownDevice) {
      await supabase
        .from("user_devices")
        .update({
          device_label: deviceLabel.slice(0, 80),
          ip_hash: ipHash,
          last_seen_at: nowIso,
        })
        .eq("user_id", userId)
        .eq("device_id", deviceId);
    }

    // 2. Single active session lock (last-writer-wins) + switch anomaly detection
    const { data: currentSession, error: sessErr } = await supabase
      .from("user_sessions")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();

    if (sessErr) {
      return NextResponse.json({ status: "ok", mode: "unmigrated", devices: activeDevices });
    }

    if (action === "release") {
      if (currentSession?.active_session_id === sessionId) {
        await supabase
          .from("user_sessions")
          .update({ updated_at: nowIso })
          .eq("user_id", userId);
      }
      return NextResponse.json({ status: "released" });
    }

    if (action === "heartbeat") {
      if (currentSession && currentSession.active_session_id !== sessionId) {
        return NextResponse.json({
          status: "kicked",
          activeDeviceLabel: currentSession.active_device_label || "別の端末",
          activeDeviceId: currentSession.active_device_id,
        });
      }

      if (!currentSession) {
        await supabase.from("user_sessions").upsert({
          user_id: userId,
          active_session_id: sessionId,
          active_device_id: deviceId,
          active_device_label: deviceLabel.slice(0, 80),
          active_ip_hash: ipHash,
          last_heartbeat_at: nowIso,
          switch_count_24h: 0,
          suspicious_sharing_flag: false,
          updated_at: nowIso,
        });
      } else {
        await supabase
          .from("user_sessions")
          .update({
            last_heartbeat_at: nowIso,
            active_ip_hash: ipHash,
            updated_at: nowIso,
          })
          .eq("user_id", userId);
      }

      const sessionSummary: UserSessionSummary = {
        activeSessionId: sessionId,
        activeDeviceId: deviceId,
        activeDeviceLabel: deviceLabel.slice(0, 80),
        lastHeartbeatAt: nowIso,
        switchCount24h: Number(currentSession?.switch_count_24h || 0),
        suspiciousSharingFlag: Boolean(currentSession?.suspicious_sharing_flag),
      };

      return NextResponse.json({
        status: "ok",
        devices: activeDevices,
        sessionSummary,
      });
    }

    // action === "claim" (last-writer-wins: takes over active session)
    let nextSwitchCount = Number(currentSession?.switch_count_24h || 0);
    let nextSuspicious = Boolean(currentSession?.suspicious_sharing_flag);
    let nextLastSwitchedAt: string | null = currentSession?.last_switched_at || null;

    if (currentSession) {
      const switchedDevice = currentSession.active_device_id !== deviceId;
      const switchedIp =
        currentSession.active_ip_hash &&
        ipHash &&
        currentSession.active_ip_hash !== ipHash;

      if (switchedDevice || switchedIp) {
        const prevSwitchMs = currentSession.last_switched_at
          ? Date.parse(currentSession.last_switched_at)
          : 0;
        const within24h = Number.isFinite(prevSwitchMs) && nowMs - prevSwitchMs <= SWITCH_WINDOW_MS;
        nextSwitchCount = within24h ? nextSwitchCount + 1 : 1;
        nextLastSwitchedAt = nowIso;
        if (nextSwitchCount >= SUSPICIOUS_SWITCH_THRESHOLD) {
          nextSuspicious = true;
        }
      }
    }

    await supabase.from("user_sessions").upsert({
      user_id: userId,
      active_session_id: sessionId,
      active_device_id: deviceId,
      active_device_label: deviceLabel.slice(0, 80),
      active_ip_hash: ipHash,
      last_heartbeat_at: nowIso,
      switch_count_24h: nextSwitchCount,
      last_switched_at: nextLastSwitchedAt,
      suspicious_sharing_flag: nextSuspicious,
      updated_at: nowIso,
    });

    const sessionSummary: UserSessionSummary = {
      activeSessionId: sessionId,
      activeDeviceId: deviceId,
      activeDeviceLabel: deviceLabel.slice(0, 80),
      lastHeartbeatAt: nowIso,
      switchCount24h: nextSwitchCount,
      suspiciousSharingFlag: nextSuspicious,
    };

    return NextResponse.json({
      status: "ok",
      devices: activeDevices,
      sessionSummary,
    });
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 500 }
    );
  }
}
