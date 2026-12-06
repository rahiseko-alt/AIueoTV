import { list, put } from "@vercel/blob";
import { NextResponse } from "next/server";
import type { ProgramItem } from "@/data/platformData";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import {
  getCurrentBillingMonthJst,
  isUuid,
  mapProgramRowToProgramItem,
  ProgramRow,
} from "@/lib/supabase/mappers";

const CATALOG_PATH = "catalog/programs.json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function hasBlobConfig(): boolean {
  return Boolean(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN);
}

async function readStoredPrograms(): Promise<ProgramItem[]> {
  if (!hasBlobConfig()) {
    return [];
  }
  try {
    const { blobs } = await list({ prefix: CATALOG_PATH });
    const catalogBlob = blobs.find((b) => b.pathname === CATALOG_PATH);
    if (!catalogBlob) return [];

    const res = await fetch(`${catalogBlob.url}?t=${Date.now()}`, {
      cache: "no-store",
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? (data as ProgramItem[]) : [];
  } catch {
    return [];
  }
}

export async function GET() {
  const supabase = getSupabaseAdminClient();
  let dbPrograms: ProgramItem[] = [];

  if (supabase) {
    try {
      const { data: progRows, error: progErr } = await supabase
        .from("programs")
        .select("*")
        .eq("is_published", true)
        .order("created_at", { ascending: false });

      if (!progErr && progRows) {
        const rows = progRows as ProgramRow[];
        const playerIds = Array.from(new Set(rows.map((r) => r.player_id)));

        const playerNameById = new Map<string, string>();
        if (playerIds.length > 0) {
          const { data: profiles } = await supabase
            .from("profiles")
            .select("id, display_name")
            .in("id", playerIds);
          for (const p of profiles || []) {
            playerNameById.set(p.id, p.display_name || "プレイヤー");
          }
        }

        const validSecondsByProgram = new Map<string, number>();
        const freeSecondsByProgram = new Map<string, number>();
        if (rows.length > 0) {
          const billingMonth = getCurrentBillingMonthJst();
          const { data: watchRows, error: watchErr } = await supabase
            .from("watch_logs")
            .select("program_id, watched_seconds, is_counted_for_payout")
            .eq("billing_month", billingMonth);
          if (!watchErr && watchRows) {
            for (const w of watchRows) {
              const sec = w.watched_seconds || 0;
              if (w.is_counted_for_payout === false) {
                freeSecondsByProgram.set(
                  w.program_id,
                  (freeSecondsByProgram.get(w.program_id) || 0) + sec
                );
              } else {
                validSecondsByProgram.set(
                  w.program_id,
                  (validSecondsByProgram.get(w.program_id) || 0) + sec
                );
              }
            }
          } else {
            const { data: legacyWatchRows } = await supabase
              .from("watch_logs")
              .select("program_id, watched_seconds")
              .eq("billing_month", billingMonth);
            for (const w of legacyWatchRows || []) {
              validSecondsByProgram.set(
                w.program_id,
                (validSecondsByProgram.get(w.program_id) || 0) + (w.watched_seconds || 0)
              );
            }
          }
        }

        dbPrograms = rows.map((row) => {
          const validSec = validSecondsByProgram.get(row.id) || 0;
          const freeSec = freeSecondsByProgram.get(row.id) || 0;
          return mapProgramRowToProgramItem(
            row,
            playerNameById.get(row.player_id) || "プレイヤー",
            Math.round(validSec / 60),
            Math.round(freeSec / 60)
          );
        });
      }
    } catch {
      // Fallback gracefully to blob programs if Supabase query fails
    }
  }

  const blobPrograms = await readStoredPrograms();
  const seenIds = new Set(dbPrograms.map((p) => p.id));
  const seenUrls = new Set(dbPrograms.map((p) => p.videoUrl));
  const legacyPrograms = blobPrograms
    .filter((p) => !seenIds.has(p.id) && !seenUrls.has(p.videoUrl))
    .map((p) => ({
      ...p,
      freeWatchMinutes: typeof p.freeWatchMinutes === "number" ? p.freeWatchMinutes : 0,
    }));

  const programs = [...dbPrograms, ...legacyPrograms];

  return NextResponse.json(
    { programs, source: supabase ? "supabase" : "blob" },
    { headers: { "Cache-Control": "no-store" } }
  );
}

interface CreateProgramPayload {
  id?: string;
  title?: string;
  videoUrl?: string;
  thumbnailUrl?: string;
  durationSeconds?: number;
  durationMinutes?: number;
  playerId?: string;
  playerName?: string;
}

export async function POST(request: Request) {
  try {
    const payload = (await request.json()) as CreateProgramPayload & Partial<ProgramItem>;
    if (!payload || !payload.title || !payload.videoUrl) {
      return NextResponse.json({ error: "Invalid program payload" }, { status: 400 });
    }

    const supabase = getSupabaseAdminClient();
    if (supabase) {
      let targetPlayerId = isUuid(payload.playerId) ? payload.playerId : null;

      if (!targetPlayerId) {
        const { data: playerProfile } = await supabase
          .from("profiles")
          .select("id")
          .eq("is_player", true)
          .limit(1)
          .maybeSingle();
        targetPlayerId = playerProfile?.id || null;
      }

      if (!targetPlayerId) {
        const { data: adminProfile } = await supabase
          .from("profiles")
          .select("id")
          .eq("is_admin", true)
          .limit(1)
          .maybeSingle();
        targetPlayerId = adminProfile?.id || null;
      }

      if (!targetPlayerId) {
        return NextResponse.json(
          { error: "No player profile found in Supabase" },
          { status: 400 }
        );
      }

      const durationSeconds = Math.max(
        1,
        Math.round(payload.durationSeconds || (payload.durationMinutes || 1) * 60)
      );

      const { data: insertedRow, error: insertErr } = await supabase
        .from("programs")
        .insert({
          player_id: targetPlayerId,
          title: payload.title.trim(),
          video_url: payload.videoUrl,
          thumbnail_url: payload.thumbnailUrl || null,
          duration_seconds: durationSeconds,
          is_published: true,
        })
        .select("*")
        .single();

      if (insertErr || !insertedRow) {
        return NextResponse.json(
          { error: insertErr?.message || "Failed to insert program" },
          { status: 500 }
        );
      }

      const { data: ownerProfile } = await supabase
        .from("profiles")
        .select("display_name")
        .eq("id", targetPlayerId)
        .maybeSingle();

      const playerName =
        ownerProfile?.display_name || payload.playerName || "プレイヤー";

      return NextResponse.json({
        program: mapProgramRowToProgramItem(insertedRow as ProgramRow, playerName, 0),
        persisted: true,
        source: "supabase",
      });
    }

    if (!hasBlobConfig()) {
      return NextResponse.json({ program: payload, persisted: false });
    }

    const existing = await readStoredPrograms();
    const newProgram = payload as ProgramItem;
    const updated = [newProgram, ...existing.filter((p) => p.id !== newProgram.id)];

    await put(CATALOG_PATH, JSON.stringify(updated), {
      access: "public",
      contentType: "application/json",
      addRandomSuffix: false,
      allowOverwrite: true,
    });

    return NextResponse.json({ program: newProgram, persisted: true, source: "blob" });
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const id = new URL(request.url).searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Missing program id" }, { status: 400 });
    }

    const supabase = getSupabaseAdminClient();
    if (supabase && isUuid(id)) {
      const { error } = await supabase.from("programs").delete().eq("id", id);
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
    }

    if (hasBlobConfig()) {
      const existing = await readStoredPrograms();
      if (existing.some((p) => p.id === id)) {
        const updated = existing.filter((p) => p.id !== id);
        await put(CATALOG_PATH, JSON.stringify(updated), {
          access: "public",
          contentType: "application/json",
          addRandomSuffix: false,
          allowOverwrite: true,
        });
      }
    }

    return NextResponse.json({ deletedId: id, persisted: true });
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 500 }
    );
  }
}
