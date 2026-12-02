import { timingSafeEqual } from "node:crypto";
import { Redis } from "ioredis";
import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";

export const dynamic = "force-dynamic";

interface Check {
  ok: boolean;
  ms: number;
  detail?: string;
}

async function timed(fn: () => Promise<string | undefined>): Promise<Check> {
  const start = performance.now();
  try {
    const detail = await fn();
    return { ok: true, ms: Math.round(performance.now() - start), detail };
  } catch (err) {
    return { ok: false, ms: Math.round(performance.now() - start), detail: err instanceof Error ? err.message.slice(0, 120) : "failed" };
  }
}

function authorised(request: Request): boolean {
  const token = process.env.HEALTH_CHECK_TOKEN;
  if (!token) return process.env.NODE_ENV !== "production"; // deep checks are open locally only
  const given = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const a = Buffer.from(given);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** GET /api/health — liveness. GET /api/health?deep=1 — readiness with dependency checks. */
export async function GET(request: Request) {
  const base = {
    status: "ok",
    service: "coursefile-ai",
    checks: { supabaseConfigured: isSupabaseConfigured(), aiConfigured: Boolean(process.env.ANTHROPIC_API_KEY) },
    time: new Date().toISOString(),
  };
  if (new URL(request.url).searchParams.get("deep") !== "1") return NextResponse.json(base);
  if (!authorised(request)) return NextResponse.json({ error: { code: "forbidden", message: "Deep health checks need HEALTH_CHECK_TOKEN." } }, { status: 403 });

  const [database, redis] = await Promise.all([
    timed(async () => {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
      if (!url || !key) throw new Error("not configured");
      const res = await fetch(`${url}/auth/v1/health`, { headers: { apikey: key }, signal: AbortSignal.timeout(2000) });
      if (!res.ok) throw new Error(`auth health ${res.status}`);
      const rest = await fetch(`${url}/rest/v1/`, { headers: { apikey: key }, signal: AbortSignal.timeout(2000) });
      if (rest.status >= 500) throw new Error(`rest ${rest.status}`);
      return undefined;
    }),
    timed(async () => {
      const client = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", {
        lazyConnect: true,
        connectTimeout: 1000,
        maxRetriesPerRequest: 0,
        enableOfflineQueue: false,
        retryStrategy: () => null,
      });
      client.on("error", () => {});
      try {
        await client.connect();
        return await client.ping();
      } finally {
        client.disconnect();
      }
    }),
  ]);
  const ok = database.ok && redis.ok;
  return NextResponse.json(
    { ...base, status: ok ? "ok" : "degraded", dependencies: { database, redis, ai: { ok: base.checks.aiConfigured, ms: 0 } } },
    { status: ok ? 200 : 503 },
  );
}
