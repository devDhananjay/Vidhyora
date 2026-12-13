import prisma from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    await prisma.$transaction((tx) => tx.$queryRaw`SELECT 1`, { maxWait: 1_000, timeout: 2_000 });
    return Response.json({ status: "ready" }, { headers });
  } catch {
    return Response.json({ status: "unavailable" }, { status: 503, headers });
  }
}
