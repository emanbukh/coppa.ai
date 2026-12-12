import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createPaymentRequest } from "@/lib/payment/hitpay";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = SupabaseClient<any, any, any>;

export interface CreditPack {
  id: string;
  credits: number;
  priceMyr: number;
}

export async function listPacks(supabase: AnyClient): Promise<CreditPack[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data } = await (supabase as any)
    .from("credit_packs")
    .select("id, credits, price_myr")
    .eq("active", true)
    .order("credits", { ascending: true });

  return (data ?? []).map((p: Record<string, unknown>) => ({
    id: p["id"] as string,
    credits: p["credits"] as number,
    priceMyr: Number(p["price_myr"]),
  }));
}

export async function purchasePack(
  institutionId: string,
  packId: string,
  packs: CreditPack[],
  channel: "web" | "whatsapp",
  redirectUrl: string,
  userEmail: string,
): Promise<{ paymentUrl: string }> {
  const pack = packs.find((p) => p.id === packId);
  if (!pack) throw new Error(`Unknown credit pack: ${packId}`);

  const referenceNumber = `${institutionId}:credits:${packId}:${channel}:${Date.now()}`;

  const result = await createPaymentRequest({
    amount: pack.priceMyr.toFixed(2),
    currency: "MYR",
    email: userEmail,
    name: `${pack.credits} Credit Pack`,
    purpose: `Purchase ${pack.credits} AI credits for coursefile.ai`,
    referenceNumber,
    redirectUrl,
  });

  return { paymentUrl: result.url };
}
