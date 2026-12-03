import { list, put } from "@vercel/blob";
import { NextResponse } from "next/server";
import type { ProgramItem } from "@/data/platformData";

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
  const programs = await readStoredPrograms();
  return NextResponse.json({ programs }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  try {
    const newProgram = (await request.json()) as ProgramItem;
    if (!newProgram || !newProgram.id || !newProgram.title || !newProgram.videoUrl) {
      return NextResponse.json({ error: "Invalid program payload" }, { status: 400 });
    }

    if (!hasBlobConfig()) {
      return NextResponse.json({ program: newProgram, persisted: false });
    }

    const existing = await readStoredPrograms();
    const updated = [newProgram, ...existing.filter((p) => p.id !== newProgram.id)];

    await put(CATALOG_PATH, JSON.stringify(updated), {
      access: "public",
      contentType: "application/json",
      addRandomSuffix: false,
      allowOverwrite: true,
    });

    return NextResponse.json({ program: newProgram, persisted: true });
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

    if (!hasBlobConfig()) {
      return NextResponse.json({ deletedId: id, persisted: false });
    }

    const existing = await readStoredPrograms();
    const updated = existing.filter((p) => p.id !== id);

    await put(CATALOG_PATH, JSON.stringify(updated), {
      access: "public",
      contentType: "application/json",
      addRandomSuffix: false,
      allowOverwrite: true,
    });

    return NextResponse.json({ deletedId: id, persisted: true });
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 500 }
    );
  }
}
