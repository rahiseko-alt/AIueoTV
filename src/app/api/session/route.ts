import { NextResponse } from "next/server";
import { requireAuth, safeJsonError } from "@/lib/auth/guard";
import { mapSessionRowToPublicSummary } from "@/lib/supabase/mappers";
import { hashClientIpSalted, withUserLock } from "@/lib/security/rateLimit";
import {
  isValidClientIdentifier,
  sanitizeDisplayText,
} from "@/lib/security/urlValidator";
import {
  MAX_DEVICES_PER_ACCOUNT,
  UserDeviceRecord,
  UserSessionSummary,
} from "@/lib/rbac";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SWITCH_WINDOW_MS = 24 * 60 * 60 * 1000;
const SUSPICIOUS_SWITCH_THRESHOLD = 4;

type SessionAction = "claim" | "heartbeat" | "release";

function isRpcMissingError(err: { code?: string | null; message?: string | null }): boolean {
  const code = (err.code || "").toUpperCase();
  if (code === "42883" || code === "PGRST202" || code === "PGRST204") {
    return true;
  }
  const msg = (err.message || "").toLowerCase();
  return (
    msg.includes("claim_or_heartbeat_session") &&
    (msg.includes("could not find") || msg.includes("does not exist"))
  );
}

function normalizeDeviceList(raw: unknown): UserDeviceRecord[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return raw.map((item) => {
    const d = (item || {}) as Record<string, unknown>;
    return {
      deviceId: String(d.deviceId ?? d.device_id ?? ""),
      deviceLabel: String(d.deviceLabel ?? d.device_label ?? "ブラウザ"),
      firstSeenAt: String(d.firstSeenAt ?? d.first_seen_at ?? ""),
      lastSeenAt: String(d.lastSeenAt ?? d.last_seen_at ?? ""),
      ipHash: (d.ipHash ?? d.ip_hash ?? null) as string | null,
    };
  });
}

function normalizePublicSessionSummary(raw: unknown): UserSessionSummary | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const s = raw as Record<string, unknown>;
  return mapSessionRowToPublicSummary({
    active_session_id:
      typeof s.hasActiveSession === "boolean"
        ? s.hasActiveSession
          ? "active"
          : ""
        : typeof s.has_active_session === "boolean"
          ? s.has_active_session
            ? "active"
            : ""
          : ((s.activeSessionId ?? s.active_session_id ?? "active") as string | null),
    active_device_id: (s.activeDeviceId ?? s.active_device_id ?? null) as string | null,
    active_device_label: (s.activeDeviceLabel ?? s.active_device_label ?? null) as string | null,
    last_heartbeat_at: (s.lastHeartbeatAt ?? s.last_heartbeat_at ?? null) as string | null,
    switch_count_24h: Number(s.switchCount24h ?? s.switch_count_24h ?? 0),
    suspicious_sharing_flag: Boolean(
      s.suspiciousSharingFlag ?? s.suspicious_sharing_flag ?? false
    ),
  });
}

export async function POST(request: Request) {
  const auth = await requireAuth(request);
  if (!auth.ok) return auth.response;

  const { supabase, authUser } = auth.ctx;
  const userId = authUser.id;

  let body: {
    deviceId?: unknown;
    sessionId?: unknown;
    deviceLabel?: unknown;
    action?: unknown;
  };

  try {
    const parsed = (await request.json()) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return safeJsonError(400, "リクエスト形式が不正です");
    }
    body = parsed as typeof body;
  } catch {
    return safeJsonError(400, "リクエストJSONが不正です");
  }

  const { deviceId, sessionId } = body;
  if (!isValidClientIdentifier(deviceId) || !isValidClientIdentifier(sessionId)) {
    return safeJsonError(400, "セッションまたは端末識別子が不正です");
  }

  const rawAction = body.action === undefined ? "heartbeat" : body.action;
  if (rawAction !== "claim" && rawAction !== "heartbeat" && rawAction !== "release") {
    return safeJsonError(400, "不正なセッションアクションです");
  }
  const action: SessionAction = rawAction;

  const safeLabel = sanitizeDisplayText(body.deviceLabel, 80) || "ブラウザ";
  const rawUa = request.headers.get("user-agent") || "";
  const safeUa = rawUa.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "").slice(0, 200);
  const ipHash = hashClientIpSalted(request);

  try {
    // Prefer atomic DB-side RPC for device cap + single active session
    const rpcRes = await supabase.rpc("claim_or_heartbeat_session", {
      p_user_id: userId,
      p_device_id: deviceId,
      p_session_id: sessionId,
      p_device_label: safeLabel,
      p_user_agent: safeUa,
      p_ip_hash: ipHash,
      p_action: action,
      p_max_devices: MAX_DEVICES_PER_ACCOUNT,
      p_suspicious_threshold: SUSPICIOUS_SWITCH_THRESHOLD,
    });

    if (!rpcRes.error) {
      const rawData = Array.isArray(rpcRes.data) ? rpcRes.data[0] : rpcRes.data;
      const payload = (rawData && typeof rawData === "object" ? rawData : {}) as Record<
        string,
        unknown
      >;
      const status = String(payload.status || "ok");
      const devices = normalizeDeviceList(payload.devices);
      const sessionSummary = normalizePublicSessionSummary(
        payload.sessionSummary ?? payload.session_summary
      );

      if (status === "device_limit_exceeded") {
        return NextResponse.json(
          {
            status: "device_limit_exceeded",
            maxDevices: Number(
              payload.maxDevices ?? payload.max_devices ?? MAX_DEVICES_PER_ACCOUNT
            ),
            devices: devices || [],
          },
          { status: 403, headers: { "Cache-Control": "no-store" } }
        );
      }

      if (status === "kicked") {
        return NextResponse.json(
          {
            status: "kicked",
            activeDeviceLabel: String(
              payload.activeDeviceLabel ?? payload.active_device_label ?? "別の端末"
            ),
            activeDeviceId: (payload.activeDeviceId ?? payload.active_device_id ?? null) as
              | string
              | null,
          },
          { status: 200, headers: { "Cache-Control": "no-store" } }
        );
      }

      if (status === "released") {
        return NextResponse.json(
          { status: "released" },
          { status: 200, headers: { "Cache-Control": "no-store" } }
        );
      }

      return NextResponse.json(
        {
          status: "ok",
          ...(devices ? { devices } : {}),
          ...(sessionSummary ? { sessionSummary } : {}),
        },
        { status: 200, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (!isRpcMissingError(rpcRes.error)) {
      return safeJsonError(503, "セッション制御が一時的に利用できません", rpcRes.error);
    }

    if (process.env.NODE_ENV === "production") {
      return safeJsonError(
        503,
        "セッション制御のデータベース関数が利用できないため処理を停止しました",
        rpcRes.error,
        { reason: "session-rpc-unavailable" }
      );
    }

    // Fallback when RPC function is not yet deployed: fail-closed with per-user serialization
    return await withUserLock(userId, async () => {
      const nowIso = new Date().toISOString();
      const nowMs = Date.now();

      // 1. Check & register device (max 2 active devices per account)
      const { data: existingDevices, error: devErr } = await supabase
        .from("user_devices")
        .select("device_id, device_label, first_seen_at, last_seen_at, ip_hash")
        .eq("user_id", userId)
        .eq("is_revoked", false)
        .order("last_seen_at", { ascending: false });

      if (devErr) {
        return safeJsonError(503, "端末情報の確認に失敗しました", devErr);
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
            { status: 403, headers: { "Cache-Control": "no-store" } }
          );
        }

        const { error: upsertDevErr } = await supabase.from("user_devices").upsert(
          {
            user_id: userId,
            device_id: deviceId,
            device_label: safeLabel,
            user_agent: safeUa,
            ip_hash: ipHash,
            first_seen_at: nowIso,
            last_seen_at: nowIso,
            is_revoked: false,
          },
          { onConflict: "user_id,device_id" }
        );

        if (upsertDevErr) {
          return safeJsonError(503, "端末登録に失敗しました", upsertDevErr);
        }

        activeDevices.unshift({
          deviceId,
          deviceLabel: safeLabel,
          firstSeenAt: nowIso,
          lastSeenAt: nowIso,
          ipHash,
        });
      } else if (isKnownDevice) {
        const { error: updateDevErr } = await supabase
          .from("user_devices")
          .update({
            device_label: safeLabel,
            user_agent: safeUa,
            ip_hash: ipHash,
            last_seen_at: nowIso,
          })
          .eq("user_id", userId)
          .eq("device_id", deviceId);

        if (updateDevErr) {
          return safeJsonError(503, "端末情報の更新に失敗しました", updateDevErr);
        }
      }

      // 2. Single active session lock (last-writer-wins) + switch anomaly detection
      const { data: currentSession, error: sessErr } = await supabase
        .from("user_sessions")
        .select("*")
        .eq("user_id", userId)
        .maybeSingle();

      if (sessErr) {
        return safeJsonError(503, "セッション確認に失敗しました", sessErr);
      }

      if (action === "release") {
        if (currentSession?.active_session_id === sessionId) {
          const { error: relErr } = await supabase
            .from("user_sessions")
            .update({
              active_session_id: "",
              updated_at: nowIso,
            })
            .eq("user_id", userId);

          if (relErr) {
            return safeJsonError(503, "セッション解放に失敗しました", relErr);
          }
        }
        return NextResponse.json(
          { status: "released" },
          { status: 200, headers: { "Cache-Control": "no-store" } }
        );
      }

      if (action === "heartbeat") {
        if (currentSession && currentSession.active_session_id !== sessionId) {
          return NextResponse.json(
            {
              status: "kicked",
              activeDeviceLabel: currentSession.active_device_label || "別の端末",
              activeDeviceId: currentSession.active_device_id ?? null,
            },
            { status: 200, headers: { "Cache-Control": "no-store" } }
          );
        }

        if (!currentSession) {
          const { error: insertSessErr } = await supabase.from("user_sessions").upsert({
            user_id: userId,
            active_session_id: sessionId,
            active_device_id: deviceId,
            active_device_label: safeLabel,
            active_ip_hash: ipHash,
            last_heartbeat_at: nowIso,
            switch_count_24h: 0,
            suspicious_sharing_flag: false,
            updated_at: nowIso,
          });
          if (insertSessErr) {
            return safeJsonError(503, "セッション保存に失敗しました", insertSessErr);
          }
        } else {
          const { error: hbErr } = await supabase
            .from("user_sessions")
            .update({
              last_heartbeat_at: nowIso,
              active_ip_hash: ipHash,
              updated_at: nowIso,
            })
            .eq("user_id", userId);
          if (hbErr) {
            return safeJsonError(503, "セッション更新に失敗しました", hbErr);
          }
        }

        const sessionSummary = mapSessionRowToPublicSummary({
          active_session_id: sessionId,
          active_device_id: deviceId,
          active_device_label: safeLabel,
          last_heartbeat_at: nowIso,
          switch_count_24h: Number(currentSession?.switch_count_24h || 0),
          suspicious_sharing_flag: Boolean(currentSession?.suspicious_sharing_flag),
        });

        return NextResponse.json(
          {
            status: "ok",
            devices: activeDevices,
            sessionSummary,
          },
          { status: 200, headers: { "Cache-Control": "no-store" } }
        );
      }

      // action === "claim" (last-writer-wins: takes over active session)
      let nextSwitchCount = Number(currentSession?.switch_count_24h || 0);
      let nextSuspicious = Boolean(currentSession?.suspicious_sharing_flag);
      let nextLastSwitchedAt: string | null = currentSession?.last_switched_at || null;

      if (currentSession) {
        const switchedDevice = currentSession.active_device_id !== deviceId;
        const switchedIp = Boolean(
          currentSession.active_ip_hash &&
            ipHash &&
            currentSession.active_ip_hash !== ipHash
        );

        if (switchedDevice || switchedIp) {
          const prevSwitchMs = currentSession.last_switched_at
            ? Date.parse(currentSession.last_switched_at)
            : 0;
          const within24h =
            Number.isFinite(prevSwitchMs) && nowMs - prevSwitchMs <= SWITCH_WINDOW_MS;
          nextSwitchCount = within24h ? nextSwitchCount + 1 : 1;
          nextLastSwitchedAt = nowIso;
          if (nextSwitchCount >= SUSPICIOUS_SWITCH_THRESHOLD) {
            nextSuspicious = true;
          }
        }
      }

      const { error: claimErr } = await supabase.from("user_sessions").upsert({
        user_id: userId,
        active_session_id: sessionId,
        active_device_id: deviceId,
        active_device_label: safeLabel,
        active_ip_hash: ipHash,
        last_heartbeat_at: nowIso,
        switch_count_24h: nextSwitchCount,
        last_switched_at: nextLastSwitchedAt,
        suspicious_sharing_flag: nextSuspicious,
        updated_at: nowIso,
      });

      if (claimErr) {
        return safeJsonError(503, "セッションの確立に失敗しました", claimErr);
      }

      const sessionSummary = mapSessionRowToPublicSummary({
        active_session_id: sessionId,
        active_device_id: deviceId,
        active_device_label: safeLabel,
        last_heartbeat_at: nowIso,
        switch_count_24h: nextSwitchCount,
        suspicious_sharing_flag: nextSuspicious,
      });

      return NextResponse.json(
        {
          status: "ok",
          devices: activeDevices,
          sessionSummary,
        },
        { status: 200, headers: { "Cache-Control": "no-store" } }
      );
    });
  } catch (error) {
    return safeJsonError(503, "セッション処理に失敗しました", error);
  }
}
