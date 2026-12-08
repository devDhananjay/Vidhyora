import { createHmac, timingSafeEqual } from "crypto";
import type { UserRole } from "@prisma/client";

const TOKEN_TTL_MS = 2 * 60 * 1000; // 2 minutes

type ImpersonatePayload = {
  kind: "impersonate";
  adminId: string;
  adminRole: UserRole;
  adminName?: string | null;
  adminEmail?: string | null;
  targetUserId: string;
  exp: number;
};

type RestorePayload = {
  kind: "restore";
  adminId: string;
  exp: number;
};

export type ImpersonationPayload = ImpersonatePayload | RestorePayload;

function secret() {
  const value = process.env.AUTH_SECRET;
  if (!value) throw new Error("AUTH_SECRET is not configured");
  return value;
}

function b64url(input: string | Buffer) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function fromB64url(input: string) {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/");
  const pad = padded.length % 4 === 0 ? "" : "=".repeat(4 - (padded.length % 4));
  return Buffer.from(padded + pad, "base64").toString("utf8");
}

function sign(body: string) {
  return createHmac("sha256", secret()).update(body).digest("base64url");
}

export function createImpersonationToken(input: {
  adminId: string;
  adminRole: UserRole;
  adminName?: string | null;
  adminEmail?: string | null;
  targetUserId: string;
}) {
  const payload: ImpersonatePayload = {
    kind: "impersonate",
    adminId: input.adminId,
    adminRole: input.adminRole,
    adminName: input.adminName ?? null,
    adminEmail: input.adminEmail ?? null,
    targetUserId: input.targetUserId,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const body = b64url(JSON.stringify(payload));
  return `${body}.${sign(body)}`;
}

export function createRestoreAdminToken(adminId: string) {
  const payload: RestorePayload = {
    kind: "restore",
    adminId,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const body = b64url(JSON.stringify(payload));
  return `${body}.${sign(body)}`;
}

export function verifyImpersonationToken(
  token: string,
): ImpersonationPayload | null {
  const [body, signature] = token.split(".");
  if (!body || !signature) return null;

  const expected = sign(body);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const payload = JSON.parse(fromB64url(body)) as ImpersonationPayload;
    if (!payload?.kind || !payload.exp || Date.now() > payload.exp) return null;
    if (payload.kind === "impersonate") {
      if (!payload.adminId || !payload.targetUserId || !payload.adminRole) {
        return null;
      }
    } else if (payload.kind === "restore") {
      if (!payload.adminId) return null;
    } else {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}
