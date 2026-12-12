import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import {
  isMissingSchemaObjectError,
  safeSchemaQuery,
} from "@/lib/prisma-safe";
import { formatVisitorCount } from "@/lib/visitors/format-count";

const DEVICE_KEY_RE = /^[a-zA-Z0-9_-]{8,128}$/;

let tableReady: Promise<void> | null = null;

async function ensureVisitorTable(): Promise<void> {
  if (!tableReady) {
    tableReady = (async () => {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "SiteVisitorDevice" (
          "id" TEXT NOT NULL,
          "deviceKey" TEXT NOT NULL,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "SiteVisitorDevice_pkey" PRIMARY KEY ("id")
        )
      `);
      await prisma.$executeRawUnsafe(`
        CREATE UNIQUE INDEX IF NOT EXISTS "SiteVisitorDevice_deviceKey_key"
          ON "SiteVisitorDevice"("deviceKey")
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "SiteVisitorDevice_createdAt_idx"
          ON "SiteVisitorDevice"("createdAt")
      `);
    })().catch((error) => {
      tableReady = null;
      throw error;
    });
  }
  await tableReady;
}

async function withVisitorTable<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (!isMissingSchemaObjectError(error)) throw error;
    await ensureVisitorTable();
    return fn();
  }
}

export async function GET() {
  try {
    const total = await withVisitorTable(() =>
      safeSchemaQuery(() => prisma.siteVisitorDevice.count(), 0),
    );
    return NextResponse.json({
      total,
      formatted: formatVisitorCount(total),
    });
  } catch {
    return NextResponse.json(
      { total: 0, formatted: "0" },
      { status: 200 },
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => null)) as {
      deviceKey?: unknown;
    } | null;
    const deviceKey =
      typeof body?.deviceKey === "string" ? body.deviceKey.trim() : "";

    if (!DEVICE_KEY_RE.test(deviceKey)) {
      return NextResponse.json(
        { error: "Invalid device key" },
        { status: 400 },
      );
    }

    const total = await withVisitorTable(async () => {
      await prisma.siteVisitorDevice.upsert({
        where: { deviceKey },
        create: { deviceKey },
        update: {},
      });
      return prisma.siteVisitorDevice.count();
    });

    return NextResponse.json({
      total,
      formatted: formatVisitorCount(total),
    });
  } catch {
    return NextResponse.json(
      { total: 0, formatted: "0" },
      { status: 200 },
    );
  }
}
