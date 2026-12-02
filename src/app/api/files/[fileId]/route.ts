import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { serverEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, ctx: RouteContext<"/api/files/[fileId]">) {
  const { fileId } = await ctx.params;
  if (!fileId || !/^[\w-]+$/.test(fileId)) {
    return new Response("Not found", { status: 404 });
  }

  const env = serverEnv();
  const supabase = createClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.SUPABASE_SECRET_KEY ?? env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    { auth: { persistSession: false } },
  );

  const { data } = await supabase
    .from("generated_files" as never)
    .select("file_name, content_type, data")
    .eq("id" as never, fileId)
    .single();

  if (!data) return new Response("File not found", { status: 404 });

  const record = data as unknown as { file_name: string; content_type: string; data: string };
  const buffer = Buffer.from(record.data, "base64");

  return new Response(buffer, {
    headers: {
      "Content-Type": record.content_type,
      "Content-Disposition": `attachment; filename="${record.file_name}"`,
      "Cache-Control": "private, max-age=86400",
    },
  });
}
