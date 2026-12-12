import { createReadStream, existsSync, statSync } from "fs";
import path from "path";
import { Readable } from "stream";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { isPlatformAdmin, isSellerAdmin } from "@/lib/roles";
import { readSupportThreadTokens } from "@/lib/support-chat/auth-cookie";

const MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".pdf": "application/pdf",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".m4v": "video/mp4",
};

async function authorizePrivateUpload(parts: string[]): Promise<{
  allowed: boolean;
  isPrivate: boolean;
}> {
  const bucket = parts[0];

  if (bucket === "kyc") {
    const sellerId = parts[1];
    if (!sellerId) return { allowed: false, isPrivate: true };
    const session = await auth();
    if (!session?.user?.id) return { allowed: false, isPrivate: true };
    if (isPlatformAdmin(session.user.role)) {
      return { allowed: true, isPrivate: true };
    }
    if (isSellerAdmin(session.user.role) && session.user.id === sellerId) {
      return { allowed: true, isPrivate: true };
    }
    return { allowed: false, isPrivate: true };
  }

  if (bucket === "support-chat") {
    const threadId = parts[1];
    if (!threadId) return { allowed: false, isPrivate: true };
    const session = await auth();
    if (session?.user?.id && isPlatformAdmin(session.user.role)) {
      return { allowed: true, isPrivate: true };
    }
    const tokens = await readSupportThreadTokens();
    const guestToken = tokens[threadId];
    const thread = await prisma.supportChatThread.findUnique({
      where: { id: threadId },
      select: { userId: true, guestToken: true },
    });
    if (!thread) return { allowed: false, isPrivate: true };
    if (session?.user?.id && thread.userId === session.user.id) {
      return { allowed: true, isPrivate: true };
    }
    if (guestToken && thread.guestToken === guestToken) {
      return { allowed: true, isPrivate: true };
    }
    return { allowed: false, isPrivate: true };
  }

  return { allowed: true, isPrivate: false };
}

/**
 * Serve runtime uploads for Next.js standalone.
 * Standalone does not reliably expose files written to public/ after boot.
 * Private folders (kyc, support-chat) require session/thread authorization.
 * Supports Range requests so Safari/Chrome can preview and seek videos.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  const { path: parts } = await context.params;
  if (!parts?.length) {
    return new Response("Not found", { status: 404 });
  }

  // Prevent path traversal
  if (parts.some((part) => part === ".." || part.includes("\0"))) {
    return new Response("Not found", { status: 404 });
  }

  const authCheck = await authorizePrivateUpload(parts);
  if (!authCheck.allowed) {
    return new Response("Forbidden", { status: 403 });
  }

  const privateRoot = path.join(process.cwd(), "private-uploads", "uploads");
  const publicRoot = path.join(process.cwd(), "public", "uploads");

  const privateCandidate = path.resolve(path.join(privateRoot, ...parts));
  const publicCandidate = path.resolve(path.join(publicRoot, ...parts));

  const validPrivate =
    privateCandidate.startsWith(path.resolve(privateRoot) + path.sep) &&
    existsSync(privateCandidate) &&
    statSync(privateCandidate).isFile();
  const validPublic =
    publicCandidate.startsWith(path.resolve(publicRoot) + path.sep) &&
    existsSync(publicCandidate) &&
    statSync(publicCandidate).isFile();

  if (!validPrivate && !validPublic) {
    return new Response("Not found", { status: 404 });
  }

  const resolved = validPrivate ? privateCandidate : publicCandidate;

  const stat = statSync(resolved);
  const fileSize = stat.size;
  const ext = path.extname(resolved).toLowerCase();
  const contentType = MIME[ext] || "application/octet-stream";
  const isVideo = contentType.startsWith("video/");
  const cacheControl = authCheck.isPrivate
    ? "private, no-store"
    : "public, max-age=31536000, immutable";

  const range = request.headers.get("range");
  if (range && isVideo) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (!match) {
      return new Response("Invalid Range", { status: 416 });
    }
    const start = match[1] ? Number(match[1]) : 0;
    let end = match[2] ? Number(match[2]) : fileSize - 1;
    if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= fileSize) {
      return new Response(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${fileSize}` },
      });
    }
    end = Math.min(end, fileSize - 1);
    if (end - start + 1 > 2 * 1024 * 1024) {
      end = start + 2 * 1024 * 1024 - 1;
    }

    const stream = createReadStream(resolved, { start, end });
    const webStream = Readable.toWeb(stream) as unknown as ReadableStream;
    return new Response(webStream, {
      status: 206,
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(end - start + 1),
        "Content-Range": `bytes ${start}-${end}/${fileSize}`,
        "Accept-Ranges": "bytes",
        "Cache-Control": cacheControl,
      },
    });
  }

  const stream = createReadStream(resolved);
  const webStream = Readable.toWeb(stream) as unknown as ReadableStream;

  return new Response(webStream, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(fileSize),
      "Accept-Ranges": "bytes",
      "Cache-Control": cacheControl,
      ...(authCheck.isPrivate ? { "X-Content-Type-Options": "nosniff" } : {}),
    },
  });
}
