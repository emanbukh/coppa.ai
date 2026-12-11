/**
 * Reverse proxy for Supabase Kong — keeps the internal URL hidden from browsers.
 * Browser sees: coursefile.ai/supabase/auth/v1/...
 * Server forwards to: SUPABASE_INTERNAL_URL/auth/v1/...
 *
 * This makes the infrastructure portable — only SUPABASE_INTERNAL_URL changes on migration.
 */

const INTERNAL_URL = () =>
  process.env.SUPABASE_INTERNAL_URL ||
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  "";

async function handler(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const target = `${INTERNAL_URL()}/${path.join("/")}`;

  const url = new URL(request.url);
  const targetUrl = new URL(target);
  targetUrl.search = url.search;

  const headers = new Headers();
  // Only forward essential headers — NOT cookies (they cause "header too large" on Kong)
  headers.set("host", targetUrl.host);
  // Forward headers that PostgREST/Supabase needs
  for (const name of ["content-type", "authorization", "accept", "prefer", "range", "x-client-info"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  // Kong requires the apikey header
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (anonKey) headers.set("apikey", anonKey);
  // Forward apikey if client sent it (overrides default anon key)
  const clientApiKey = request.headers.get("apikey");
  if (clientApiKey) headers.set("apikey", clientApiKey);

  const res = await fetch(targetUrl.toString(), {
    method: request.method,
    headers,
    body: request.method !== "GET" && request.method !== "HEAD" ? request.body : undefined,
    redirect: "manual", // Don't follow redirects — pass them through
    // @ts-expect-error duplex needed for streaming body
    duplex: "half",
  });

  // Rewrite redirect Location headers to use our proxy URL
  const responseHeaders = new Headers(res.headers);
  const location = responseHeaders.get("location");
  if (location) {
    const internalBase = INTERNAL_URL();
    if (location.startsWith(internalBase)) {
      // Rewrite internal URL → public proxy URL
      const appUrl = process.env.NEXT_PUBLIC_APP_URL || url.origin;
      const publicBase = `${appUrl}/supabase`;
      responseHeaders.set("location", location.replace(internalBase, publicBase));
    }
  }

  // Remove hop-by-hop headers
  responseHeaders.delete("transfer-encoding");
  responseHeaders.delete("connection");

  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers: responseHeaders,
  });
}

export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
export const OPTIONS = handler;

export const dynamic = "force-dynamic";
// rebuild trigger 1796704501
