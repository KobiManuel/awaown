"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useParams, useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  Check,
  ShieldCheck,
  Loader2,
  KeyRound,
  Download,
  Truck,
} from "lucide-react";
import { formatPrice } from "@/lib/dashboard-data";
import {
  statusMeta,
  shipmentStatusMeta,
  shipmentProgress,
  MOVING_SHIPMENT_STATUSES,
  ORDER_STEPS,
} from "@/lib/order-status";
import AppHeader from "@/app/Components/Dashboard/AppHeader";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/app/Components/Dashboard/ToastContext";
import FezDeliveryBanner from "@/app/Components/Delivery/FezDeliveryBanner";
import DisputeModal from "@/app/Components/Orders/DisputeModal";
import {
  useGetOrderQuery,
  useConfirmDeliveryMutation,
  useConfirmShipmentDeliveryMutation,
  useConfirmPaymentMutation,
  useDisputeOrderMutation,
  useSimulateFulfilmentMutation,
  useRetryPaymentMutation,
  useCancelOrderMutation,
} from "@/lib/api/ordersApi";
import { errorMessage } from "@/lib/api/errorMessage";
import { startPaystackCheckout, usePaystackReturnReset } from "@/lib/paystack";
import { trackMetaEvent } from "@/lib/metaPixel";
import { trackTikTokEvent } from "@/lib/tiktokPixel";
import { useDigitalDownload } from "@/lib/useDigitalDownload";

const DEV = process.env.NODE_ENV !== "production";

function PlacedBanner() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setShow(true), 30);
    return () => clearTimeout(t);
  }, []);
  return (
    <div
      className={`mx-4 flex flex-col items-center gap-3 rounded-[16px] bg-gradient-to-br from-emerald-500 to-emerald-600 p-6 text-center text-white transition-all duration-500 ${
        show ? "scale-100 opacity-100" : "scale-90 opacity-0"
      }`}
    >
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-white/20">
        <CheckCircle2 className="h-8 w-8" strokeWidth={1.75} />
      </div>
      <div>
        <p className="text-[16px] font-semibold">Order Placed Successfully!</p>
        <p className="mt-1 text-[12.5px] text-white/85">
          We&apos;ve notified the merchant. Your payment is safely held in escrow.
        </p>
      </div>
    </div>
  );
}

function OrderDetailContent() {
  const { id } = useParams();
  const justPlaced = useSearchParams().get("placed") === "true";
  const showToast = useToast();

  const { data: order, isLoading, isError } = useGetOrderQuery(id);
  const purchaseTracked = useRef(false);
  useEffect(() => {
    if (!justPlaced || !order || purchaseTracked.current) return;
    purchaseTracked.current = true;
    const purchaseParams = {
      content_ids: order.items.map((i) => i.variantId ?? i.productId ?? i.id),
      content_type: "product",
      num_items: order.items.length,
      value: order.total,
      currency: "NGN",
    };
    trackMetaEvent("Purchase", purchaseParams, `purchase-${order.reference}`);
    trackTikTokEvent(
      "CompletePayment",
      purchaseParams,
      `purchase-${order.reference}`,
    );
  }, [justPlaced, order]);
  const [confirmDelivery, confirmState] = useConfirmDeliveryMutation();
  const [confirmShipmentDelivery, confirmShipmentState] =
    useConfirmShipmentDeliveryMutation();
  const [confirmingShipmentId, setConfirmingShipmentId] = useState(null);
  const [confirmPayment] = useConfirmPaymentMutation();
  const [disputeOrder, disputeState] = useDisputeOrderMutation();
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [simulate, simState] = useSimulateFulfilmentMutation();
  const { download: downloadDigital, progress: downloadProgress, downloadingId } =
    useDigitalDownload();

  const handleDownload = async (item) => {
    const res = await downloadDigital(
      `/orders/${order.reference}/items/${item.id}/download`,
      { itemId: item.id },
    );
    if (!res.ok) showToast(res.message);
  };
  const [retryPayment] = useRetryPaymentMutation();
  const [cancelOrder, cancelState] = useCancelOrderMutation();
  const [payBusy, setPayBusy] = useState(false);
  // The redirect to Paystack never unmounts this page - clear the stuck
  // spinner if the shopper comes back via the browser's own back button
  // (cancelled, or just changed their mind) instead of the callback page.
  usePaystackReturnReset(() => setPayBusy(false));

  if (isLoading) {
    return (
      <div className="flex flex-col gap-5 pb-6 font-shop lg:mx-auto lg:w-full lg:max-w-[720px]">
        <AppHeader title="Order" backHref="/dashboard/orders" showBackOnDesktop />
        <div className="mx-4 flex flex-col gap-4">
          <Skeleton className="h-40 w-full rounded-[14px]" />
          <Skeleton className="h-24 w-full rounded-[14px]" />
          <Skeleton className="h-32 w-full rounded-[14px]" />
        </div>
      </div>
    );
  }

  if (isError || !order) {
    return (
      <div className="flex flex-col gap-4 font-shop">
        <AppHeader title="Order" backHref="/dashboard/orders" />
        <p className="px-4 py-10 text-center text-[13px] text-shop-text">
          This order couldn&apos;t be found.
        </p>
      </div>
    );
  }

  const meta = statusMeta(order.status);
  const reached = new Set((order.timeline ?? []).map((t) => t.status));
  const eventAt = {};
  (order.timeline ?? []).forEach((t) => {
    if (!eventAt[t.status]) eventAt[t.status] = t.at;
  });
  // any step at or before the furthest reached is "done"
  const furthest = ORDER_STEPS.reduce(
    (acc, step, i) => (reached.has(step.key) ? i : acc),
    -1,
  );

  const canConfirm = ["SHIPPED", "DELIVERED"].includes(order.status);
  const canRefund = [
    "ESCROW_HELD",
    "AWAITING_CONFIRMATION",
    "PROCESSING",
    "SHIPPED",
    "DELIVERED",
  ].includes(order.status);
  const autoReleaseAt = order.autoReleaseAt
    ? new Date(order.autoReleaseAt)
    : null;

  // furthest-along shipment status, so a multi-merchant order shows one clean
  // phrase instead of a per-leg technical list
  const SHIPMENT_RANK = [
    "pending",
    "created",
    "picked_up",
    "dispatched",
    "delivered",
  ];
  const shipments = order.shipments ?? [];
  const shipmentByMerchantId = new Map(
    shipments.filter((s) => s.merchantId).map((s) => [s.merchantId, s]),
  );
  const shipProgress = shipmentProgress(shipments);
  const troubledShipment = shipments.find((s) =>
    ["returned", "failed", "cancelled"].includes(s.status),
  );
  const deliveryStatus =
    troubledShipment?.status ??
    (shipments.length
      ? shipments.reduce((furthest, s) =>
          SHIPMENT_RANK.indexOf(s.status) > SHIPMENT_RANK.indexOf(furthest)
            ? s.status
            : furthest,
        shipments[0].status)
      : null);
  const showDeliveryBanner =
    shipments.length > 0 ||
    ["PROCESSING", "SHIPPED", "DELIVERED", "ESCROW_RELEASED"].includes(
      order.status,
    );

  const doConfirm = async () => {
    try {
      await confirmDelivery(order.reference).unwrap();
      showToast("Received - payment released to the seller");
    } catch (err) {
      showToast(errorMessage(err));
    }
  };

  const doConfirmShipment = async (shipmentId) => {
    setConfirmingShipmentId(shipmentId);
    try {
      await confirmShipmentDelivery({
        reference: order.reference,
        shipmentId,
      }).unwrap();
      showToast("Received - payment released to this seller");
    } catch (err) {
      showToast(errorMessage(err));
    } finally {
      setConfirmingShipmentId(null);
    }
  };

  const submitDispute = async ({ reason, description, images }) => {
    try {
      await disputeOrder({
        reference: order.reference,
        reason,
        description,
        images,
      }).unwrap();
      setDisputeOpen(false);
      showToast("Reported. Our team will review it and get back to you");
    } catch (err) {
      showToast(errorMessage(err));
    }
  };

  const doRetryPayment = async () => {
    if (payBusy) return;
    setPayBusy(true);
    try {
      const res = await retryPayment(order.reference).unwrap();
      const pay = res?.payment;
      if (!pay) {
        showToast("Payment already confirmed");
        setPayBusy(false);
        return;
      }
      try {
        sessionStorage.setItem("awaown_pending_order", order.reference);
      } catch {
        /* ignore */
      }
      if (pay.provider === "paystack" && pay.authorizationUrl) {
        await startPaystackCheckout({
          accessCode: pay.accessCode,
          authorizationUrl: pay.authorizationUrl,
          onSuccess: async () => {
            try {
              await confirmPayment(order.reference).unwrap();
            } catch {
              /* order page will reflect the real state */
            }
          },
          onCancel: () => setPayBusy(false),
          onError: (err) => {
            showToast(err?.message || "Payment could not be completed");
            setPayBusy(false);
          },
        });
        return;
      }
      // mock gateway
      try {
        await confirmPayment(order.reference).unwrap();
      } catch {
        /* ignore */
      }
      setPayBusy(false);
    } catch (err) {
      showToast(errorMessage(err));
      setPayBusy(false);
    }
  };

  const doCancelOrder = async () => {
    if (!window.confirm("Cancel this order? Nothing has been charged.")) return;
    try {
      await cancelOrder(order.reference).unwrap();
      showToast("Order cancelled");
    } catch (err) {
      showToast(errorMessage(err));
    }
  };

  return (
    <div className="flex flex-col gap-5 pb-6 font-shop lg:mx-auto lg:w-full lg:max-w-[720px]">
      <AppHeader
        title={order.reference}
        backHref="/dashboard/orders"
        showBackOnDesktop
      />

      {justPlaced && <PlacedBanner />}

      <div className="mx-4 flex items-center justify-between">
        <p className="text-[13px] text-shop-text">
          Placed{" "}
          {new Date(order.placedAt).toLocaleDateString("en-NG", {
            day: "numeric",
            month: "short",
            year: "numeric",
          })}
        </p>
        <span
          className={`rounded-full px-3 py-1 text-[11.5px] font-semibold ${meta.tone}`}
        >
          {meta.label}
        </span>
      </div>

      <div className="mx-4 flex flex-col gap-4 rounded-[14px] border border-shop-border p-4">
        <p className="text-[13px] font-semibold text-shop-heading">
          Order Tracking
        </p>
        <div className="flex flex-col">
          {ORDER_STEPS.map((step, i) => {
            // Shipped otherwise just reflects whether this order ever had a
            // SHIPPED event historically - fall back to the live shipments
            // when they disagree (not all merchants' legs have moved yet).
            const isShippedStep = step.key === "SHIPPED";
            const done =
              isShippedStep && shipProgress.total > 0
                ? i <= furthest && shipProgress.allMoved
                : i <= furthest;
            return (
              <div key={step.key} className="flex gap-3">
                <div className="flex flex-col items-center">
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                      done
                        ? "bg-shop-accent-1 text-white"
                        : isShippedStep && shipProgress.partial
                          ? "bg-amber-100 text-amber-700"
                          : "bg-shop-bg text-shop-text/40"
                    }`}
                  >
                    {done ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : isShippedStep && shipProgress.partial ? (
                      <Truck className="h-3.5 w-3.5" />
                    ) : null}
                  </span>
                  {i < ORDER_STEPS.length - 1 && (
                    <span
                      className={`w-[2px] flex-1 ${
                        done ? "bg-shop-accent-1" : "bg-shop-border"
                      }`}
                      style={{ minHeight: "22px" }}
                    />
                  )}
                </div>
                <div className="pb-5">
                  <p
                    className={`text-[13px] font-medium ${
                      done || (isShippedStep && shipProgress.partial)
                        ? "text-shop-heading"
                        : "text-shop-text/50"
                    }`}
                  >
                    {step.label}
                  </p>
                  {isShippedStep && shipProgress.partial && (
                    <p className="text-[11px] font-medium text-amber-700">
                      {shipProgress.movedCount} of {shipProgress.total} merchants shipped
                    </p>
                  )}
                  {eventAt[step.key] && !(isShippedStep && shipProgress.partial) && (
                    <p className="text-[11px] text-shop-text/60">
                      {new Date(eventAt[step.key]).toLocaleString("en-NG", {
                        day: "numeric",
                        month: "short",
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {order.status === "PENDING_PAYMENT" && (
        <div className="mx-4 flex flex-col gap-3 rounded-[14px] border border-amber-300 bg-amber-50 p-4">
          <p className="text-[13px] font-semibold text-amber-900">
            Payment not completed
          </p>
          <p className="text-[12px] leading-[18px] text-amber-800">
            This order is on hold and nothing has been charged. Finish paying to
            send it to the merchant, or cancel it to release the items.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={doRetryPayment}
              disabled={payBusy}
              className="flex flex-1 items-center justify-center gap-2 rounded-[10px] bg-shop-accent-1 py-3 text-[13px] font-semibold text-white disabled:opacity-70"
            >
              {payBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                `Complete payment · ${formatPrice(order.total)}`
              )}
            </button>
            <button
              type="button"
              onClick={doCancelOrder}
              disabled={cancelState.isLoading || payBusy}
              className="rounded-[10px] border border-amber-300 bg-white py-3 text-[13px] font-semibold text-amber-900 disabled:opacity-70 sm:px-5"
            >
              {cancelState.isLoading ? "Cancelling…" : "Cancel order"}
            </button>
          </div>
          <p className="text-[10.5px] text-amber-700">
            If you do nothing, this order is automatically cancelled about 45
            minutes after it was placed.
          </p>
        </div>
      )}

      {order.deliveryOtp &&
        ["PROCESSING", "SHIPPED"].includes(order.status) && (
          <div className="mx-4 flex items-center gap-3 rounded-[12px] border border-shop-accent-1/30 bg-shop-accent-1-light/50 p-3.5">
            <KeyRound className="h-5 w-5 shrink-0 text-shop-accent-1" />
            <div>
              <p className="text-[12px] text-shop-text">
                Give this delivery code to the dispatch rider
              </p>
              <p className="text-[18px] font-bold tracking-[3px] text-shop-heading">
                {order.deliveryOtp}
              </p>
            </div>
          </div>
        )}

      {showDeliveryBanner && <FezDeliveryBanner status={deliveryStatus} />}

      {/* deliveryStatus above collapses every merchant's leg into one
          "furthest along" phrase on purpose (see its comment). Each
          merchant's leg arrives and gets confirmed independently - this
          spells out every merchant's own status and, once that leg has
          actually moved, lets the customer confirm and release just that
          merchant's escrow without waiting on anyone else's delivery. */}
      {shipments.length > 1 && (
        <div className="mx-4 flex flex-col gap-2.5 rounded-[12px] border border-shop-border p-3.5">
          <p className="text-[12px] font-semibold text-shop-heading">
            Shipped separately
          </p>
          {shipments.map((s) => {
            const sMeta = shipmentStatusMeta(s.status);
            const sReleased = !!s.escrowReleasedAt;
            const sConfirmable =
              !sReleased && MOVING_SHIPMENT_STATUSES.includes(s.status);
            const sBusy =
              confirmShipmentState.isLoading && confirmingShipmentId === s.id;
            return (
              <div
                key={s.id}
                className="flex items-center justify-between gap-3 border-b border-shop-border/60 pb-2.5 last:border-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="truncate text-[11.5px] font-medium text-shop-heading">
                    {s.merchantName ?? "A merchant"}
                  </p>
                  <span
                    className={`mt-1 inline-block rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold ${sMeta.tone}`}
                  >
                    {sReleased ? "Payment released" : sMeta.label}
                  </span>
                </div>
                {sConfirmable && (
                  <button
                    type="button"
                    onClick={() => doConfirmShipment(s.id)}
                    disabled={sBusy}
                    className="shrink-0 rounded-[8px] bg-shop-accent-1 px-3 py-2 text-[11.5px] font-semibold text-white disabled:opacity-70"
                  >
                    {sBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      "Mark as received"
                    )}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="mx-4 flex items-start gap-3 rounded-[12px] bg-shop-bg p-3.5">
        <ShieldCheck
          className="h-5 w-5 shrink-0 text-shop-accent-1"
          strokeWidth={1.75}
        />
        <p className="text-[12px] leading-[18px] text-shop-text">
          {order.status === "ESCROW_RELEASED"
            ? "Delivery confirmed. Payment has been released to the seller."
            : order.status === "REFUND_REQUESTED"
              ? "Your report is under review. Escrow release is paused."
              : order.status === "DELIVERED" && autoReleaseAt
                ? `Delivered. Payment releases to the seller on ${autoReleaseAt.toLocaleDateString(
                    "en-NG",
                    { day: "numeric", month: "short" },
                  )} unless you confirm sooner or report a problem.`
                : "Your payment stays in escrow until the item is delivered and you confirm receipt."}
        </p>
      </div>

      {(canConfirm || canRefund || DEV) && order.status !== "ESCROW_RELEASED" && (
        <div className="mx-4 flex flex-col gap-2">
          {canConfirm && shipments.length <= 1 && (
            <button
              type="button"
              onClick={doConfirm}
              disabled={confirmState.isLoading}
              className="flex items-center justify-center gap-2 rounded-[10px] bg-shop-accent-1 py-3 text-[13.5px] font-semibold text-white disabled:opacity-70"
            >
              {confirmState.isLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                "Mark as received & release payment"
              )}
            </button>
          )}
          {canRefund && order.status !== "REFUND_REQUESTED" && (
            <button
              type="button"
              onClick={() => setDisputeOpen(true)}
              className="rounded-[10px] border border-shop-border py-3 text-[13.5px] font-semibold text-shop-heading"
            >
              Report a problem
            </button>
          )}
          {DEV && !canConfirm && order.status !== "REFUND_REQUESTED" && (
            <button
              type="button"
              onClick={() => simulate(order.reference)}
              disabled={simState.isLoading}
              className="rounded-[10px] border border-dashed border-shop-border py-2.5 text-[12px] font-medium text-shop-text/70 disabled:opacity-70"
            >
              {simState.isLoading
                ? "Simulating…"
                : "▸ Dev: simulate shipping & delivery"}
            </button>
          )}
        </div>
      )}

      <div className="mx-4 flex flex-col gap-3 rounded-[14px] border border-shop-border p-4">
        <p className="text-[13px] font-semibold text-shop-heading">Items</p>
        {order.items.map((item) => {
          const isDownloading = downloadingId === item.id;
          return (
            <div key={item.id} className="flex flex-col gap-2">
              <div className="flex items-center gap-3">
                <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-[8px] bg-shop-bg">
                  {item.image && (
                    <Image
                      src={item.image}
                      alt={item.title}
                      fill
                      className="object-contain p-1.5"
                      sizes="56px"
                    />
                  )}
                </div>
                <div className="flex-1">
                  <p className="line-clamp-1 text-[12.5px] font-medium text-shop-heading">
                    {item.title}
                  </p>
                  {item.variantLabel && (
                    <p className="text-[11px] text-shop-text/70">
                      {item.variantLabel}
                    </p>
                  )}
                  <p className="text-[11px] text-shop-text/70">Qty: {item.qty}</p>
                  {shipments.length > 1 &&
                    item.merchantId &&
                    shipmentByMerchantId.has(item.merchantId) && (
                      <span
                        className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          shipmentStatusMeta(
                            shipmentByMerchantId.get(item.merchantId).status,
                          ).tone
                        }`}
                      >
                        {
                          shipmentStatusMeta(
                            shipmentByMerchantId.get(item.merchantId).status,
                          ).label
                        }
                      </span>
                    )}
                </div>
                <span className="text-[12.5px] font-semibold text-shop-heading">
                  {formatPrice(item.price * item.qty)}
                </span>
              </div>
              {item.canDownload && (
                <div className="flex flex-col gap-1.5 pl-[68px]">
                  <button
                    type="button"
                    onClick={() => handleDownload(item)}
                    disabled={isDownloading}
                    className="flex w-fit items-center gap-1.5 rounded-full bg-shop-accent-1-light px-3 py-1.5 text-[11.5px] font-semibold text-shop-accent-1 disabled:opacity-70"
                  >
                    {isDownloading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    {isDownloading
                      ? `Downloading… ${downloadProgress ?? 0}%`
                      : "Download file"}
                  </button>
                  {isDownloading && downloadProgress != null && (
                    <div className="h-1 w-40 overflow-hidden rounded-full bg-shop-bg">
                      <div
                        className="h-full rounded-full bg-shop-accent-1 transition-[width]"
                        style={{ width: `${downloadProgress}%` }}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="mx-4 flex flex-col gap-2 rounded-[14px] border border-shop-border p-4 text-[12.5px]">
        {order.address && (
          <div className="flex justify-between text-shop-text">
            <span>Delivery Address</span>
            <span className="max-w-[60%] text-right font-medium text-shop-heading">
              {order.address.line1}, {order.address.city}
            </span>
          </div>
        )}
        <div className="flex justify-between text-shop-text">
          <span>Payment Method</span>
          <span className="font-medium capitalize text-shop-heading">
            {order.paymentMethod?.toLowerCase()}
          </span>
        </div>
      </div>

      <div className="mx-4 flex flex-col gap-2 rounded-[14px] bg-shop-bg p-4">
        <div className="flex items-center justify-between text-[13px] text-shop-text">
          <span>Subtotal</span>
          <span className="font-medium text-shop-heading">
            {formatPrice(order.subtotal)}
          </span>
        </div>
        {order.discount > 0 && (
          <div className="flex items-center justify-between text-[13px] text-shop-text">
            <span>Discount {order.couponCode ? `(${order.couponCode})` : ""}</span>
            <span className="font-medium text-emerald-600">
              −{formatPrice(order.discount)}
            </span>
          </div>
        )}
        <div className="flex items-center justify-between text-[13px] text-shop-text">
          <span>Shipping</span>
          <span className="font-medium text-shop-heading">
            {order.shipping === 0 ? "Free" : formatPrice(order.shipping)}
          </span>
        </div>
        <div className="flex items-center justify-between border-t border-shop-border pt-2 text-[14px] font-semibold text-shop-heading">
          <span>Total</span>
          <span>{formatPrice(order.total)}</span>
        </div>
      </div>

      {disputeOpen && (
        <DisputeModal
          submitting={disputeState.isLoading}
          onClose={() => setDisputeOpen(false)}
          onSubmit={submitDispute}
        />
      )}
    </div>
  );
}

export default function OrderDetailPage() {
  return (
    <Suspense fallback={null}>
      <OrderDetailContent />
    </Suspense>
  );
}
