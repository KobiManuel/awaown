"use client";

import React from "react";
import { Clock3 } from "lucide-react";

/**
 * Sits alongside FezDeliveryBanner but answers a different question: not who
 * carries the order, but roughly how long it'll take, based on whether the
 * buyer's delivery state matches the seller's. `sameState` is null while we
 * don't know yet (no destination state picked) - renders nothing then rather
 * than guessing.
 */
export default function DeliveryEtaBanner({ sameState, className = "" }) {
  if (sameState == null) return null;
  const copy = sameState
    ? "Same-state delivery - expect your order in 24-48 hours."
    : "Interstate delivery - expect your order in 5-7 working days.";
  return (
    <div
      className={`mx-4 flex items-center gap-3 rounded-[12px] border border-shop-border bg-gradient-to-r from-shop-bg to-white p-3.5 ${className}`}
    >
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white shadow-sm ring-1 ring-shop-border">
        <Clock3 className="h-5 w-5 text-shop-accent-1" strokeWidth={1.75} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[12.5px] font-semibold text-shop-heading">
          Estimated delivery time
        </p>
        <p className="truncate text-[11.5px] text-shop-text/70">{copy}</p>
      </div>
    </div>
  );
}
