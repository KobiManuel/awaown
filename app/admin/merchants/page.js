"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { BadgeCheck, Ban, Play, ChevronRight, Trash2, MapPin, Search, Download, Loader2, RotateCcw } from "lucide-react";
import AppHeader from "@/app/Components/Dashboard/AppHeader";
import { useToast } from "@/app/Components/Dashboard/ToastContext";
import { useConfirm } from "@/app/Components/Admin/ConfirmDialog";
import { SkeletonRows } from "@/components/ui/skeleton";
import { useAdminExport } from "@/lib/useAdminExport";
import {
  useGetAdminMerchantsQuery,
  useSetAdminMerchantStatusMutation,
  useReviewAdminMerchantKycMutation,
} from "@/lib/api/adminApi";
import { errorMessage } from "@/lib/api/errorMessage";

const VERIFICATION_TONE = {
  VERIFIED: "bg-emerald-100 text-emerald-700",
  PENDING: "bg-amber-100 text-amber-700",
  REJECTED: "bg-red-50 text-shop-accent-3",
  UNVERIFIED: "bg-shop-bg text-shop-text",
};

function AdminMerchantsInner() {
  const showToast = useToast();
  const confirm = useConfirm();
  const router = useRouter();
  const searchParams = useSearchParams();
  const verificationFilter =
    searchParams.get("verification") === "PENDING" ? "PENDING" : "";
  // Separate param from `verification` above (kept as-is - the admin home
  // page's "Action Required" card deep-links to ?verification=PENDING) so
  // the two quick filters stay independently linkable.
  const reinstatedFilter = searchParams.get("tag") === "REINSTATED";
  const { data, isLoading } = useGetAdminMerchantsQuery();
  const [setStatus] = useSetAdminMerchantStatusMutation();
  const [reviewKyc] = useReviewAdminMerchantKycMutation();
  const [q, setQ] = useState("");
  const { download: exportCsv, isLoading: exporting } = useAdminExport(
    "/admin/merchants/export",
    "awaown-merchants",
  );
  const handleExport = async () => {
    const ok = await exportCsv();
    showToast(ok ? "Merchants exported" : "Couldn't export merchants");
  };

  const activeQuickFilter = verificationFilter
    ? "PENDING"
    : reinstatedFilter
      ? "REINSTATED"
      : "";
  const setQuickFilter = (value) => {
    router.replace(
      value === "PENDING"
        ? "/admin/merchants?verification=PENDING"
        : value === "REINSTATED"
          ? "/admin/merchants?tag=REINSTATED"
          : "/admin/merchants",
    );
  };

  const allMerchants = data?.items ?? [];
  const merchants = allMerchants
    .filter((m) => !verificationFilter || m.verification === verificationFilter)
    .filter((m) => !reinstatedFilter || m.reinstated)
    .filter(
      (m) =>
        !q ||
        m.storeName.toLowerCase().includes(q.toLowerCase()) ||
        m.owner.toLowerCase().includes(q.toLowerCase()),
    );

  const act = async (fn, ok) => {
    try {
      await fn();
      showToast(ok);
    } catch (e) {
      showToast(errorMessage(e));
    }
  };

  const handleApprove = async (m) => {
    const res = await confirm({
      title: `Approve ${m.storeName}'s verification?`,
      message: `${m.owner} will be able to receive orders and payouts. They'll get an email.`,
      confirmLabel: "Approve",
    });
    if (!res) return;
    act(() => reviewKyc({ id: m.id, approve: true }).unwrap(), `${m.storeName} verified`);
  };

  const handleReject = async (m) => {
    const res = await confirm({
      title: `Reject ${m.storeName}'s verification?`,
      confirmLabel: "Reject",
      tone: "danger",
      reason: { label: `Reason (emailed to ${m.owner})`, required: true },
    });
    if (!res) return;
    act(
      () => reviewKyc({ id: m.id, approve: false, note: res.reason }).unwrap(),
      `${m.storeName} verification rejected`,
    );
  };

  const handleSuspend = async (m) => {
    const res = await confirm({
      title: `Suspend ${m.storeName}?`,
      message: "Their store goes offline and products are hidden until reinstated.",
      confirmLabel: "Suspend",
      tone: "danger",
      reason: { label: `Reason (emailed to ${m.owner})`, required: true },
    });
    if (!res) return;
    act(
      () => setStatus({ id: m.id, status: "suspended", reason: res.reason }).unwrap(),
      `${m.storeName} suspended`,
    );
  };

  const handleReactivate = async (m) => {
    const res = await confirm({
      title: `Reactivate ${m.storeName}?`,
      confirmLabel: "Reactivate",
    });
    if (!res) return;
    act(
      () => setStatus({ id: m.id, status: "active" }).unwrap(),
      `${m.storeName} reactivated`,
    );
  };

  const handleRemove = async (m) => {
    const res = await confirm({
      title: `Remove ${m.storeName}?`,
      message: "Their store and products are taken down. This is a hard action.",
      confirmLabel: "Remove",
      tone: "danger",
      reason: { label: `Reason (emailed to ${m.owner})`, required: true },
    });
    if (!res) return;
    act(
      () => setStatus({ id: m.id, status: "removed", reason: res.reason }).unwrap(),
      `${m.storeName} removed`,
    );
  };

  return (
    <div className="flex flex-col gap-4 pb-4 font-shop lg:mx-auto lg:w-full lg:max-w-[1100px]">
      <AppHeader
        title="Merchants"
        backHref="/admin"
        right={
          <button
            type="button"
            onClick={handleExport}
            disabled={exporting}
            className="flex items-center gap-1.5 rounded-full bg-shop-accent-1-light px-3 py-1.5 text-[11.5px] font-semibold text-shop-accent-1 disabled:opacity-60"
          >
            {exporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            Export CSV
          </button>
        }
      />
      <p className="px-4 text-[11.5px] text-shop-text/60 lg:px-8">
        Onboarding, verification, performance, payouts, products and account status.
      </p>

      <div className="mx-4 flex items-center gap-2 rounded-full bg-shop-bg px-4 py-2.5 lg:mx-8">
        <Search className="h-4 w-4 text-shop-text/50" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by store name or owner"
          className="w-full bg-transparent text-[13px] outline-none placeholder:text-shop-text/50"
        />
      </div>

      <div className="flex gap-2 px-4 lg:px-8">
        {[
          { value: "", label: "All" },
          { value: "PENDING", label: "Pending verification" },
          { value: "REINSTATED", label: "Reinstated" },
        ].map((f) => (
          <button
            key={f.value}
            type="button"
            onClick={() => setQuickFilter(f.value)}
            className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold transition-colors ${
              activeQuickFilter === f.value
                ? "bg-shop-accent-1 text-white"
                : "bg-shop-bg text-shop-text hover:bg-shop-accent-1-light"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="px-4 lg:px-8">
          <SkeletonRows count={4} />
        </div>
      ) : (
        <div className="flex flex-col gap-2 px-4 lg:px-8">
          <div className="flex items-center justify-between">
            <p className="text-[13px] font-semibold text-shop-heading">Merchants</p>
            <p className="text-[12px] font-medium text-shop-text/60">
              {q || activeQuickFilter
                ? `${merchants.length} of ${allMerchants.length}`
                : `${allMerchants.length} total`}
            </p>
          </div>
          {merchants.map((m) => (
            <div
              key={m.id}
              className="flex flex-col gap-2.5 rounded-[12px] border border-shop-border bg-white p-3.5 sm:flex-row sm:items-center sm:gap-4"
            >
              <Link href={`/admin/merchants/${m.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-shop-accent-1-light text-[13px] font-semibold text-shop-accent-1">
                  {m.storeName.charAt(0)}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-1 text-[13px] font-semibold text-shop-heading">{m.storeName}</p>
                  <p className="line-clamp-1 text-[11.5px] text-shop-text/70">
                    {m.owner} · {m.products} products
                  </p>
                </div>
              </Link>

              <div className="flex shrink-0 items-center text-[11.5px] text-shop-text/70">
                <a
                  href={`/shop/${m.storeSlug}`}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-shop-accent-1 hover:underline"
                >
                  Shop Link
                </a>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold capitalize ${
                    m.status === "active"
                      ? "bg-emerald-100 text-emerald-700"
                      : m.status === "removed"
                        ? "bg-red-50 text-shop-accent-3"
                        : "bg-shop-bg text-shop-text"
                  }`}
                >
                  {m.status}
                </span>
                {m.reinstated && (
                  <span className="flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[10.5px] font-semibold text-sky-700">
                    <RotateCcw className="h-3 w-3" />
                    Reinstated
                  </span>
                )}
                <span
                  className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold capitalize ${
                    VERIFICATION_TONE[m.verification] || "bg-shop-bg text-shop-text"
                  }`}
                >
                  {String(m.verification).toLowerCase()}
                </span>
                <span
                  className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                    m.detailsComplete ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"
                  }`}
                >
                  <MapPin className="h-3 w-3" />
                  {m.detailsComplete ? "Details on file" : "Details missing"}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {m.verification !== "VERIFIED" && (
                  <button
                    type="button"
                    onClick={() => handleApprove(m)}
                    className="flex items-center gap-1 rounded-full bg-shop-accent-1 px-2.5 py-1.5 text-[11px] font-semibold text-white"
                  >
                    <BadgeCheck className="h-3.5 w-3.5" />
                    Approve
                  </button>
                )}
                {m.verification === "PENDING" && (
                  <button
                    type="button"
                    onClick={() => handleReject(m)}
                    className="rounded-full border border-shop-border px-2.5 py-1.5 text-[11px] font-semibold text-shop-heading"
                  >
                    Reject
                  </button>
                )}
                {m.status === "active" ? (
                  <button
                    type="button"
                    onClick={() => handleSuspend(m)}
                    className="flex items-center gap-1 rounded-full border border-shop-border px-2.5 py-1.5 text-[11px] font-semibold text-shop-accent-3"
                  >
                    <Ban className="h-3.5 w-3.5" />
                    Suspend
                  </button>
                ) : m.status === "suspended" ? (
                  <button
                    type="button"
                    onClick={() => handleReactivate(m)}
                    className="flex items-center gap-1 rounded-full border border-shop-border px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Reactivate
                  </button>
                ) : null}
                {m.status !== "removed" && (
                  <button
                    type="button"
                    onClick={() => handleRemove(m)}
                    aria-label="Remove merchant"
                    className="flex items-center justify-center rounded-full border border-shop-border px-2.5 py-1.5 text-shop-accent-3"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
                <Link
                  href={`/admin/merchants/${m.id}`}
                  className="flex items-center justify-center rounded-full border border-shop-border px-2 py-1.5 text-shop-text/60"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              {m.statusReason && (
                <p className="text-[10.5px] text-shop-text/60 sm:hidden">Reason: {m.statusReason}</p>
              )}
            </div>
          ))}
          {merchants.length === 0 && (
            <p className="py-10 text-center text-[13px] text-shop-text">
              {q
                ? "No merchants found."
                : verificationFilter
                  ? "No merchants pending verification."
                  : reinstatedFilter
                    ? "No reinstated merchants."
                    : "No merchants yet."}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export default function AdminMerchantsPage() {
  return (
    <Suspense fallback={null}>
      <AdminMerchantsInner />
    </Suspense>
  );
}
