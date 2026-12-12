"use client";

import { useState } from "react";
import { Button } from "@/components/m3/button";

export function BuyPackButton({ packId }: { packId: string }) {
  const [loading, setLoading] = useState(false);

  async function handleBuy() {
    setLoading(true);
    try {
      const res = await fetch("/api/credits/purchase", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packId }),
      });
      const data = (await res.json()) as { url?: string };
      if (data.url) window.location.href = data.url;
    } finally {
      setLoading(false);
    }
  }

  return (
    <Button variant="filled" onClick={handleBuy} disabled={loading}>
      {loading ? "Processing…" : "Buy"}
    </Button>
  );
}
