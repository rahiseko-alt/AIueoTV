import crypto from "crypto";
import { put } from "@vercel/blob";
import { NextResponse } from "next/server";
import { requirePlayerOrAdmin, safeJsonError } from "@/lib/auth/guard";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_THUMBNAIL_BYTES = 2 * 1024 * 1024;
const ALLOWED_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);

function detectImageType(
  bytes: Buffer
): { mime: "image/jpeg" | "image/png" | "image/webp"; ext: "jpg" | "png" | "webp" } | null {
  // JPEG: FF D8 FF
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg" };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { mime: "image/png", ext: "png" };
  }
  // WebP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { mime: "image/webp", ext: "webp" };
  }
  return null;
}

export async function POST(request: Request): Promise<NextResponse> {
  const auth = await requirePlayerOrAdmin(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const rl = await checkDistributedRateLimit(
    ctx.supabase,
    `blob:${ctx.authUser.id}`,
    10,
    600_000
  );
  if (!rl.allowed) {
    const res = safeJsonError(
      429,
      "サムネイルのアップロード回数が上限に達しました。しばらく待ってから再度お試しください。",
      undefined,
      { retryAfterSec: rl.retryAfterSec }
    );
    res.headers.set("Retry-After", String(rl.retryAfterSec));
    return res;
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return safeJsonError(400, "multipart/form-data 形式で送信してください");
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return safeJsonError(400, "画像ファイル（file）を指定してください");
  }

  if (file.size <= 0 || file.size > MAX_THUMBNAIL_BYTES) {
    return safeJsonError(400, "画像サイズは2MB以下にしてください");
  }

  const declaredMime = (file.type || "").toLowerCase().trim();
  if (!ALLOWED_IMAGE_MIMES.has(declaredMime)) {
    return safeJsonError(400, "JPEG / PNG / WebP 形式の画像のみアップロードできます");
  }

  try {
    const arrayBuffer = await file.arrayBuffer();
    if (arrayBuffer.byteLength === 0 || arrayBuffer.byteLength > MAX_THUMBNAIL_BYTES) {
      return safeJsonError(400, "画像サイズは2MB以下にしてください");
    }

    const buf = Buffer.from(arrayBuffer);
    const detected = detectImageType(buf);
    if (!detected || detected.mime !== declaredMime) {
      return safeJsonError(400, "画像ファイルの内容が不正またはMIMEタイプと一致しません");
    }

    const safeMime = detected.mime;
    const ext = detected.ext;
    const pathname = `thumbnails/${ctx.authUser.id}/${Date.now()}-${crypto.randomUUID()}.${ext}`;

    const blob = await put(pathname, buf, {
      access: "public",
      contentType: safeMime,
      addRandomSuffix: false,
    });

    return NextResponse.json(
      { url: blob.url },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return safeJsonError(500, "サムネイルのアップロードに失敗しました", error);
  }
}
