"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { useDispatch } from "react-redux";
import { openModal, MODAL_TYPES } from "@/lib/store/modalSlice";
import {
  Heart,
  Star,
  Minus,
  Plus,
  Check,
  ShoppingBag,
  Store,
  ChevronRight,
  ChevronLeft,
  Loader2,
  BellRing,
  MapPin,
  Play,
  PackageSearch,
  PackageX,
} from "lucide-react";
import {
  resolveVariant,
  defaultVariantSelection,
  formatPrice,
} from "@/lib/dashboard-data";
import { isColorAxis, colorHex } from "@/lib/variant-options";
import { smartTitle } from "@/lib/text-format";
import FormattedDescription from "@/app/Components/Product/FormattedDescription";
import { setBuyNow as setBuyNowItem } from "@/lib/express-checkout";
import FullScreenLoader from "@/app/Components/Dashboard/FullScreenLoader";
import StoreThemeShell from "@/app/Components/PartnerStore/StoreThemeShell";
import { useStoreTheme } from "@/lib/useStoreTheme";
import { rememberRef, readRef } from "@/lib/partner-ref";
import Header from "@/app/Components/Header/header";
import Footer from "@/app/Components/Footer/footer";
import ProductCard from "@/app/Components/Product/ProductCard";
import { useToast, ToastProvider } from "@/app/Components/Dashboard/ToastContext";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuthBootstrap } from "@/lib/api/useAuthBootstrap";
import {
  useGetProductQuery,
  useGetRelatedProductsQuery,
  useCreateReviewMutation,
} from "@/lib/api/catalogApi";
import { useGetPartnerStorefrontQuery } from "@/lib/api/storefrontApi";
import {
  useGetStockAlertQuery,
  useSubscribeStockAlertMutation,
} from "@/lib/api/catalogApi";
import { useCommerce } from "@/lib/useCommerce";
import { usePartnerCart } from "@/lib/usePartnerCart";
import { errorMessage } from "@/lib/api/errorMessage";
import { trackMetaEvent } from "@/lib/metaPixel";
import { trackTikTokEvent } from "@/lib/tiktokPixel";

function ProductDetail() {
  const { id } = useParams();
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const showToast = useToast();
  const dispatch = useDispatch();

  const { authed } = useAuthBootstrap("customer");
  // A partner's storefront presents the partner as the seller, not the
  // underlying merchant - hide anything that would reveal or link to them.
  const storeTheme = useStoreTheme();
  const storeThemed = !!storeTheme;

  // Partner attribution: capture ?ref= into a cookie so it survives login/signup.
  const refFromUrl = search.get("ref");
  useEffect(() => {
    if (refFromUrl) rememberRef(refFromUrl);
  }, [refFromUrl]);
  const refCode = refFromUrl || readRef();

  const { data: product, isLoading, isError } = useGetProductQuery(id);
  const { data: related } = useGetRelatedProductsQuery(id, { skip: !product });
  // Inside a partner's storefront, "more like this" must stay inside that same
  // store - never surface other merchants' products the way the marketplace-wide
  // "You may also like" does. Reuses useStoreTheme()'s own cached storefront
  // fetch, so this costs no extra request.
  const { data: partnerStore } = useGetPartnerStorefrontQuery(storeTheme?.code, {
    skip: !storeTheme,
  });
  const moreFromStore = (partnerStore?.products ?? []).filter((p) => p.id !== id);

  // Inside a partner's store, the buyer's price is (server-side, at
  // checkout) always product.price minus whatever flat discount that
  // partner set on this specific listing - but this page fetches the
  // product via the same plain useGetProductQuery every non-partner view
  // uses, which knows nothing about that discount. Without this, the price
  // shown/added-to-cart/bought-now here is the undiscounted price even
  // though Paystack only ever charges the discounted one - a customer
  // reaching this page from a normal product link (not the store's own
  // grid, which already applies it) sees a total that doesn't match what
  // they're actually charged. moreFromStore's un-filtered source list is
  // reused here rather than a second request.
  const storeListing = (partnerStore?.products ?? []).find((p) => p.id === id);
  const partnerDiscount = storeListing
    ? Math.max(0, storeListing.listPrice - storeListing.price)
    : 0;
  const displayProduct = useMemo(() => {
    if (!product || !partnerDiscount) return product;
    return {
      ...product,
      price: Math.max(0, product.price - partnerDiscount),
      compareAt: product.compareAt
        ? Math.max(0, product.compareAt - partnerDiscount)
        : product.compareAt,
      variants: (product.variants ?? []).map((v) => ({
        ...v,
        price: Math.max(0, v.price - partnerDiscount),
      })),
    };
  }, [product, partnerDiscount]);

  const [selected, setSelected] = useState(null);
  const [qty, setQty] = useState(1);
  const [justAdded, setJustAdded] = useState(false);
  const [activeImg, setActiveImg] = useState(null); // thumbnail the buyer tapped
  const [showVideo, setShowVideo] = useState(false); // video thumbnail tapped instead
  const [imgLoading, setImgLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [navigating, setNavigating] = useState(false);

  const commerce = useCommerce();
  const partnerCart = usePartnerCart(storeTheme?.code);

  useEffect(() => {
    if (product?.hasVariants && selected == null) {
      setSelected(defaultVariantSelection(product));
    }
  }, [product]); // eslint-disable-line

  useEffect(() => {
    if (!displayProduct) return;
    const eventParams = {
      content_ids: [displayProduct.productId ?? displayProduct.id],
      content_type: "product",
      content_name: displayProduct.title,
      value: displayProduct.price ?? 0,
      currency: "NGN",
    };
    trackMetaEvent("ViewContent", eventParams);
    trackTikTokEvent("ViewContent", eventParams);
  }, [displayProduct]);

  const resolved = useMemo(
    () => (displayProduct ? resolveVariant(displayProduct, selected) : null),
    [displayProduct, selected],
  );

  // Picking a non-colour axis (size, etc) doesn't know which photo goes with
  // the new combination, so it drops the manual thumbnail/colour choice and
  // lets the main image follow whatever resolveVariant() lands on. Colour
  // picks and thumbnail taps (pickColorAxis, pickImage) set activeImg to a
  // specific photo themselves right after calling this - this reset has to
  // happen first, in the same handler, so it never fires after theirs and
  // clobbers the photo they just explicitly chose.
  const pickAxis = (key, value) => {
    setActiveImg(null);
    setShowVideo(false);
    setSelected((s) => ({ ...(s || {}), [key]: value }));
  };

  // A value on `axisKey` is offered only if some combination carries it *and*
  // is consistent with the choices already made on the other axes - a stock
  // check used to gate this too, but an out-of-stock option must stay
  // clickable (see the Out of Stock section below); only a combination the
  // merchant never created at all is actually disabled.
  const axisValueExists = (axisKey, value) => {
    const list = product?.variants ?? [];
    return list.some((v) => {
      const ov = v.options ?? v.optionValues ?? {};
      if (ov[axisKey] !== value) return false;
      for (const [k, val] of Object.entries(selected || {})) {
        if (k !== axisKey && ov[k] !== val) return false;
      }
      return true;
    });
  };

  const colorAxisKeys = useMemo(
    () => (product?.variantAxes ?? []).filter(isColorAxis).map((a) => a.key),
    [product?.variantAxes],
  );

  // Picking a colour always jumps the gallery to that colour's own photo,
  // even if the rest of the current selection doesn't add up to one exact
  // combination (e.g. that colour + the already-chosen size doesn't exist) -
  // resolveVariant's own fallback in that case can land on an unrelated
  // variant's image otherwise.
  const pickColorAxis = (key, value) => {
    pickAxis(key, value);
    const match = (product?.variants ?? []).find((v) => {
      const ov = v.options ?? v.optionValues ?? {};
      return ov[key] === value && v.image;
    });
    if (match) {
      setActiveImg(match.image);
      setShowVideo(false);
    }
  };

  // Tapping a thumbnail always drives the colour picker too: a photo that
  // belongs to exactly one colour activates that colour's button, and a
  // shared/generic photo (not any one variant's own image) clears the colour
  // choice instead of leaving a stale button looking selected.
  const pickImage = (img) => {
    setActiveImg(img);
    setShowVideo(false);
    if (!colorAxisKeys.length) return;
    const matches = (product?.variants ?? []).filter((v) => v.image === img);
    setSelected((s) => {
      const copy = { ...(s || {}) };
      for (const key of colorAxisKeys) {
        if (!matches.length) {
          delete copy[key];
          continue;
        }
        const values = new Set(
          matches.map((v) => (v.options ?? v.optionValues ?? {})[key]),
        );
        if (values.size === 1) copy[key] = [...values][0];
        else delete copy[key];
      }
      return copy;
    });
  };

  const needsSelection = !!product?.hasVariants && !resolved?.complete;

  // Full image set for the gallery: the selected variety's photo first (if it
  // has its own), then every product photo, de-duplicated.
  const gallery = useMemo(() => {
    const all = [resolved?.image, ...(product?.images ?? [])].filter(Boolean);
    return [...new Set(all)];
  }, [resolved?.image, product?.images]);

  const shownImg =
    activeImg && gallery.includes(activeImg) ? activeImg : resolved?.image ?? null;

  // Show the shimmer again each time the displayed image changes, with a
  // safety timeout in case a cache-hit skips the <Image> onLoad.
  useEffect(() => {
    setImgLoading(true); // eslint-disable-line react-hooks/set-state-in-effect
    const t = setTimeout(() => setImgLoading(false), 2500);
    return () => clearTimeout(t);
  }, [shownImg]);

  // keep quantity within the selected variety's stock
  useEffect(() => {
    if (resolved?.maxQty != null && qty > resolved.maxQty) {
      setQty(Math.max(1, resolved.maxQty));
    }
  }, [resolved?.maxQty]); // eslint-disable-line

  const { data: alertStatus } = useGetStockAlertQuery(id, {
    skip: !authed || !product,
  });
  const [subscribeAlert, alertState] = useSubscribeStockAlertMutation();
  const [alerted, setAlerted] = useState(false);
  const isSubscribed = alerted || !!alertStatus?.subscribed;

  const isWishlisted = !!(product && commerce.isWishlisted(product));

  const requireLogin = () => {
    const next = encodeURIComponent(pathname + (search.toString() ? `?${search}` : ""));
    router.push(`/login/customer?next=${next}`);
  };

  if (isLoading) {
    return (
      <PageShell>
        <div className="mx-auto w-full max-w-[1100px] px-4 py-8 lg:grid lg:grid-cols-2 lg:gap-10">
          <Skeleton className="aspect-square rounded-[16px]" />
          <div className="mt-4 flex flex-col gap-3 lg:mt-0">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-7 w-3/4" />
            <Skeleton className="h-8 w-32" />
            <Skeleton className="h-11 w-full" />
          </div>
        </div>
      </PageShell>
    );
  }

  if (isError || !product || !resolved) {
    return (
      <PageShell>
        <div className="mx-auto w-full max-w-[1100px] px-4 py-20 text-center">
          <p className="text-[15px] font-semibold text-shop-heading">
            This product couldn&apos;t be found.
          </p>
          <Link
            href={storeTheme ? storeTheme.storeHref : "/"}
            className="mt-3 inline-block rounded-full bg-shop-accent-1 px-5 py-2.5 text-[13px] font-semibold text-white"
          >
            {storeTheme ? "Back to the store" : "Back to AwaOwn"}
          </Link>
        </div>
      </PageShell>
    );
  }

  const discount = displayProduct.compareAt
    ? Math.round((1 - displayProduct.price / displayProduct.compareAt) * 100)
    : null;
  // per-combination once the shopper has picked every axis, otherwise the roll-up
  const stockLeft = needsSelection ? null : resolved.maxQty;
  const outOfStock = !needsSelection && resolved.inStock === false;
  const canAlert = outOfStock && product.backInStockAlerts;
  // Mirrors the actual cart/checkout coverage gate (backend-driven per
  // product/location) instead of re-deriving it here.
  const outOfCoverage = !!product.outOfCoverage;

  const handleAlert = async () => {
    if (!authed) return requireLogin();
    try {
      await subscribeAlert(id).unwrap();
      setAlerted(true);
      showToast("We'll email you when it's back in stock");
    } catch (err) {
      showToast(errorMessage(err));
    }
  };

  const handleWishlist = async () => {
    try {
      await commerce.toggleWishlist(product);
      showToast(isWishlisted ? "Removed from wishlist" : "Added to wishlist");
    } catch {
      showToast("Couldn't update wishlist");
    }
  };

  const handleAddToCart = async () => {
    if (adding) return false;
    setAdding(true);
    try {
      // A partner store's cart is its own thing, kept apart from AwaOwn's own
      // cart/account system - see lib/usePartnerCart.js.
      if (storeThemed && storeTheme) {
        partnerCart.add(
          { ...product, price: resolved.price, image: resolved.image },
          {
            qty,
            variantId: resolved.variantId ?? null,
            variantLabel: resolved.variantLabel ?? null,
          },
        );
      } else {
        await commerce.addToCart(
          { ...product, price: resolved.price, image: resolved.image },
          {
            qty,
            variantId: resolved.variantId ?? null,
            variantLabel: resolved.variantLabel ?? null,
            ref: refCode ?? undefined,
          },
        );
      }
      setJustAdded(true);
      showToast("Added to cart");
      setTimeout(() => setJustAdded(false), 1600);
      return true;
    } catch (err) {
      showToast(errorMessage(err));
      return false;
    } finally {
      setAdding(false);
    }
  };

  // Buy Now goes straight to checkout for THIS item only - it never touches the
  // cart. The item is stashed for the checkout page (survives the login hop).
  // Inside a partner store there's no login hop to survive - it's simplest to
  // add the one item to that store's own cart, then tell its checkout page to
  // check out only this item's id, leaving anything else already in that
  // cart untouched rather than sweeping it all into this order.
  const buyNow = () => {
    if (needsSelection || outOfStock) return;
    if (storeThemed && storeTheme) {
      setNavigating(true);
      const variantId = resolved.variantId ?? null;
      partnerCart.add(
        { ...product, price: resolved.price, image: resolved.image },
        { qty, variantId, variantLabel: resolved.variantLabel ?? null },
      );
      const itemId = variantId
        ? `${product.productId}::${variantId}`
        : product.productId;
      router.push(
        `/store/${storeTheme.code}/checkout?item=${encodeURIComponent(itemId)}`,
      );
      return;
    }
    setBuyNowItem({
      productId: product.productId,
      slug: product.slug ?? id,
      variantId: resolved.variantId ?? null,
      qty,
      ref: refCode ?? null,
    });
    if (commerce.authed) {
      setNavigating(true);
      router.push("/dashboard/checkout?mode=buynow");
    } else {
      dispatch(
        openModal({
          modalType: MODAL_TYPES.GUEST_OR_SIGNIN,
          modalProps: {
            guestHref: "/checkout?mode=buynow",
            signInNext: "/dashboard/checkout?mode=buynow",
          },
        }),
      );
    }
  };

  return (
    <PageShell>
      {navigating && <FullScreenLoader label="Taking you to checkout" />}
      <div className="mx-auto w-full max-w-[1100px] px-4 py-6 font-shop lg:py-10">
        <div className="mb-4 flex items-center justify-between gap-3">
          <Link
            href={storeTheme ? storeTheme.storeHref : "/"}
            className="inline-flex items-center gap-1 text-[12.5px] text-shop-text/70 hover:text-shop-accent-1"
          >
            <ChevronLeft className="h-3.5 w-3.5" /> Continue shopping
          </Link>
          {storeTheme && (
            <Link
              href={`/store/${storeTheme.code}/orders`}
              className="flex shrink-0 items-center gap-1.5 text-[12.5px] font-semibold text-shop-accent-1 hover:underline"
            >
              <PackageSearch className="h-3.5 w-3.5" />
              Track an order
            </Link>
          )}
        </div>

        <div className="lg:grid lg:grid-cols-2 lg:gap-10">
          <div className="flex flex-col gap-3 lg:sticky lg:top-28 lg:self-start">
            <div className="relative aspect-square overflow-hidden rounded-[16px] bg-shop-bg">
              {/* wave skeleton fills the box until the image paints, so it's
                  never a blank rectangle while switching photos */}
              {!showVideo && shownImg && imgLoading && (
                <div className="shop-shimmer absolute inset-0 z-[1]" />
              )}
              {discount && (
                <span className="absolute left-3 top-3 z-10 rounded-[4px] bg-shop-accent-3 px-2 py-1 text-[11px] font-semibold text-white">
                  -{discount}%
                </span>
              )}
              {showVideo && product.videoUrl ? (
                <video
                  key={product.videoUrl}
                  src={product.videoUrl}
                  controls
                  autoPlay
                  playsInline
                  className="relative z-[2] h-full w-full bg-black object-contain"
                />
              ) : (
                shownImg && (
                  <Image
                    key={shownImg}
                    src={shownImg}
                    alt={product.title}
                    fill
                    onLoad={() => setImgLoading(false)}
                    onError={() => setImgLoading(false)}
                    className={`relative z-[2] object-contain p-8 transition-opacity duration-300 ${
                      imgLoading ? "opacity-0" : "opacity-100"
                    }`}
                    sizes="(max-width: 1024px) 480px, 540px"
                    priority
                  />
                )
              )}
              {outOfStock && !showVideo && (
                <div className="absolute inset-0 z-[3] flex items-center justify-center bg-black/35">
                  <span className="rounded-full bg-white px-4 py-1.5 text-[13px] font-semibold text-shop-heading">
                    Out of stock
                  </span>
                </div>
              )}
            </div>

            {(gallery.length > 1 || product.videoUrl) && (
              <div className="hide-scrollbar flex max-h-[164px] flex-wrap gap-2 overflow-y-auto">
                {gallery.map((img) => (
                  <button
                    key={img}
                    type="button"
                    onClick={() => pickImage(img)}
                    aria-label="View photo"
                    className={`relative h-16 w-16 shrink-0 overflow-hidden rounded-[10px] border-2 bg-shop-bg transition-colors ${
                      !showVideo && img === shownImg
                        ? "border-shop-accent-1"
                        : "border-transparent hover:border-shop-border"
                    }`}
                  >
                    <Image
                      src={img}
                      alt=""
                      fill
                      className="object-contain p-1.5"
                      sizes="64px"
                    />
                  </button>
                ))}
                {product.videoUrl && (
                  <button
                    type="button"
                    onClick={() => setShowVideo(true)}
                    aria-label="Play product video"
                    className={`relative h-16 w-16 shrink-0 overflow-hidden rounded-[10px] border-2 bg-shop-bg transition-colors ${
                      showVideo
                        ? "border-shop-accent-1"
                        : "border-transparent hover:border-shop-border"
                    }`}
                  >
                    {gallery[0] && (
                      <Image
                        src={gallery[0]}
                        alt=""
                        fill
                        className="object-contain p-1.5 opacity-60"
                        sizes="64px"
                      />
                    )}
                    <span className="absolute inset-0 flex items-center justify-center bg-black/20">
                      {/* Inline styles, not bg-white/text classes: a play
                          button needs the same high contrast regardless of
                          site dark mode or a partner store's own theme,
                          which reskin literal bg-white/text-shop-heading
                          elsewhere on purpose. */}
                      <span
                        className="flex h-6 w-6 items-center justify-center rounded-full"
                        style={{ backgroundColor: "rgba(255,255,255,0.9)" }}
                      >
                        <Play
                          className="ml-0.5 h-3 w-3"
                          style={{ fill: "#1a1a1a", color: "#1a1a1a" }}
                          strokeWidth={0}
                        />
                      </span>
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="mt-5 flex flex-col gap-4 lg:mt-0">
            <div className="flex flex-col gap-1.5">
              {!storeThemed && (
                <span className="text-[11.5px] font-medium uppercase tracking-wide text-shop-accent-1">
                  {product.vendor}
                </span>
              )}
              <h1 className="text-[20px] font-semibold leading-[26px] text-shop-heading">
                {smartTitle(product.title)}
              </h1>
              <div className="flex items-center gap-1.5">
                <div className="flex items-center gap-0.5">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star
                      key={i}
                      className={`h-3.5 w-3.5 ${
                        i < Math.round(product.rating)
                          ? "fill-amber-400 text-amber-400"
                          : "fill-[#e5e5e5] text-[#e5e5e5]"
                      }`}
                    />
                  ))}
                </div>
                <span className="text-[12px] text-shop-text">
                  {product.rating} ({product.reviewCount} reviews)
                </span>
              </div>
              {!storeThemed && (() => {
                const seller = product.seller ?? {
                  name: product.vendor,
                  href: null,
                  logoUrl: null,
                };
                const Pill = (
                  <>
                    <span className="relative flex h-5 w-5 shrink-0 items-center justify-center overflow-hidden rounded-full bg-shop-accent-1-light">
                      {seller.logoUrl ? (
                        <Image
                          src={seller.logoUrl}
                          alt={seller.name}
                          fill
                          className="object-cover"
                          sizes="20px"
                        />
                      ) : (
                        <Store className="h-3 w-3 text-shop-accent-1" strokeWidth={1.75} />
                      )}
                    </span>
                    Sold by {seller.name}
                    {seller.href && <ChevronRight className="h-3 w-3 text-shop-text/50" />}
                  </>
                );
                return seller.href ? (
                  <Link
                    href={seller.href}
                    className="flex w-fit items-center gap-1.5 rounded-full border border-shop-border bg-shop-bg py-1 pl-1 pr-3 text-[12px] font-medium text-shop-heading transition-colors hover:border-shop-accent-1 hover:bg-shop-accent-1-light"
                  >
                    {Pill}
                  </Link>
                ) : (
                  <span className="flex w-fit items-center gap-1.5 rounded-full border border-shop-border bg-shop-bg py-1 pl-1 pr-3 text-[12px] font-medium text-shop-heading">
                    {Pill}
                  </span>
                );
              })()}
              {product.location && (
                <div className="flex items-center gap-1 text-[12px] text-shop-text/70">
                  <MapPin className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Ships from {product.location}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[24px] font-bold text-shop-heading">
                {needsSelection
                  ? `From ${formatPrice(displayProduct.price)}`
                  : formatPrice(resolved.price)}
              </span>
              {displayProduct.compareAt && (
                <span className="text-[14px] text-shop-text/50 line-through">
                  {formatPrice(displayProduct.compareAt)}
                </span>
              )}
            </div>

            {product.hasVariants && product.variantAxes?.length > 0 && (
              <div
                className={
                  outOfStock
                    ? "flex flex-col gap-3 rounded-[12px] border border-shop-accent-3/30 bg-shop-accent-3/5 p-3.5"
                    : "flex flex-col gap-4"
                }
              >
                {outOfStock && (
                  <p className="flex items-center gap-1.5 text-[13px] font-semibold text-shop-accent-3">
                    <PackageX className="h-4 w-4" />
                    Out of stock
                  </p>
                )}
                {product.variantAxes.map((axis) => {
                  const isColor = isColorAxis(axis);
                  const chosen = selected?.[axis.key];
                  const chosenLabel = axis.options.find(
                    (o) => o.value === chosen,
                  )?.label;
                  return (
                    <div key={axis.key} className="flex flex-col gap-2">
                      <p className="text-[13px] font-semibold text-shop-heading">
                        {axis.name}:{" "}
                        <span className="font-normal text-shop-text">
                          {chosenLabel ?? "Select"}
                        </span>
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {axis.options.map((o) => {
                          const active = chosen === o.value;
                          // Only a combination the merchant never created at
                          // all is disabled - an out-of-stock one stays
                          // clickable so its photo (and the Out of Stock
                          // panel above) can still be previewed; purchase is
                          // blocked separately, by the Add to Cart/Buy Now
                          // buttons below.
                          const exists = axisValueExists(axis.key, o.value);
                          if (isColor) {
                            return (
                              <button
                                key={o.value}
                                type="button"
                                disabled={!exists}
                                onClick={() => pickColorAxis(axis.key, o.value)}
                                title={o.label}
                                aria-label={o.label}
                                className={`relative h-9 w-9 rounded-full border-2 transition-colors disabled:cursor-not-allowed disabled:opacity-25 ${
                                  active
                                    ? "border-shop-accent-1"
                                    : "border-shop-border hover:border-shop-accent-1/50"
                                }`}
                                style={{
                                  backgroundColor:
                                    o.swatch || colorHex(o.label) || "#d4d4d4",
                                }}
                              >
                                {active && (
                                  <Check className="absolute inset-0 m-auto h-4 w-4 text-white [filter:drop-shadow(0_1px_1px_rgba(0,0,0,0.5))]" />
                                )}
                              </button>
                            );
                          }
                          return (
                            <button
                              key={o.value}
                              type="button"
                              disabled={!exists}
                              onClick={() => pickAxis(axis.key, o.value)}
                              className={`flex items-center gap-2 rounded-[10px] border p-1.5 pr-3 text-left text-[12.5px] font-medium text-shop-heading transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
                                active
                                  ? "border-shop-accent-1 bg-shop-accent-1-light"
                                  : "border-shop-border hover:border-shop-accent-1/50"
                              }`}
                            >
                              {axis.useImages && o.image && (
                                <span className="relative h-8 w-8 shrink-0 overflow-hidden rounded-[7px] bg-shop-bg">
                                  <Image
                                    src={o.image}
                                    alt={o.label}
                                    fill
                                    className="object-cover"
                                    sizes="32px"
                                  />
                                </span>
                              )}
                              {o.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
                {needsSelection && (
                  <p className="text-[12px] font-medium text-shop-accent-3">
                    Pick an option for each of the above to continue.
                  </p>
                )}
                {outOfStock && (
                  <p className="text-[12px] text-shop-text/70">
                    This option is currently unavailable. Pick a different one
                    above, or ask to be notified when it&apos;s back.
                  </p>
                )}
              </div>
            )}

            {/* Out of stock is already stated by the Out of Stock panel above
                (variant products) or the swapped-in button below (simple
                products) - this row only needs to appear when there's an
                actual quantity to show. */}
            {!outOfStock && (
              <div className="flex items-center justify-between">
                <p className="text-[13px] font-semibold text-shop-heading">Quantity</p>
                <p className="text-[12px] text-shop-text/70">
                  {product.hideStock
                    ? "In stock"
                    : stockLeft == null || stockLeft > 10
                      ? "In stock"
                      : `Only ${stockLeft} left`}
                </p>
              </div>
            )}

            {!outOfStock && (
              <div className="flex items-center gap-3 self-start rounded-full border border-shop-border px-1.5 py-1.5">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-shop-bg"
                >
                  <Minus className="h-3.5 w-3.5 text-shop-heading" />
                </button>
                <span className="w-5 text-center text-[14px] font-semibold text-shop-heading">
                  {qty}
                </span>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  disabled={stockLeft != null && qty >= stockLeft}
                  onClick={() => setQty((q) => q + 1)}
                  className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-shop-bg disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5 text-shop-heading" />
                </button>
              </div>
            )}

            <div className="flex gap-3">
              {/* A partner store's buyer has no account to keep a wishlist on
                  and no way to ever come back and view one, so it's dropped
                  entirely here rather than offer a dead end. */}
              {!storeThemed && (
                <button
                  type="button"
                  onClick={handleWishlist}
                  aria-label="Toggle wishlist"
                  className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-[10px] border transition-colors ${
                    isWishlisted
                      ? "border-shop-accent-1 bg-shop-accent-1-light"
                      : "border-shop-border"
                  }`}
                >
                  <Heart
                    className={`h-5 w-5 ${
                      isWishlisted
                        ? "fill-shop-accent-1 text-shop-accent-1"
                        : "text-shop-heading"
                    }`}
                    strokeWidth={1.75}
                  />
                </button>
              )}

              {outOfCoverage ? (
                <button
                  type="button"
                  disabled
                  className="flex flex-1 items-center justify-center gap-2 rounded-[10px] border border-shop-border py-3.5 text-[14px] font-semibold text-shop-text/60"
                >
                  Not deliverable to your area yet
                </button>
              ) : outOfStock ? (
                <button
                  type="button"
                  onClick={handleAlert}
                  disabled={!canAlert || isSubscribed || alertState.isLoading}
                  className="flex flex-1 items-center justify-center gap-2 rounded-[10px] border border-shop-accent-1 py-3.5 text-[14px] font-semibold text-shop-accent-1 transition-colors disabled:opacity-60"
                >
                  {alertState.isLoading ? (
                    <Loader2 className="h-4.5 w-4.5 animate-spin" />
                  ) : (
                    <BellRing className="h-4.5 w-4.5" />
                  )}
                  {isSubscribed
                    ? "We'll email you when it's back"
                    : canAlert
                      ? "Notify me when it's back"
                      : "Out of stock"}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleAddToCart}
                  disabled={adding || needsSelection}
                  className={`flex flex-1 items-center justify-center gap-2 rounded-[10px] py-3.5 text-[14px] font-semibold text-white transition-colors disabled:opacity-60 ${
                    justAdded ? "bg-emerald-600" : "bg-shop-accent-1 hover:bg-shop-accent-1-dark"
                  }`}
                >
                  {adding ? (
                    <Loader2 className="h-4.5 w-4.5 animate-spin" />
                  ) : justAdded ? (
                    <>
                      <Check className="h-4.5 w-4.5" /> Added to Cart
                    </>
                  ) : needsSelection ? (
                    "Select options"
                  ) : (
                    <>
                      <ShoppingBag className="h-4.5 w-4.5" /> Add to Cart
                    </>
                  )}
                </button>
              )}
            </div>

            {!outOfCoverage && !outOfStock && !needsSelection && (
              <button
                type="button"
                onClick={buyNow}
                className="w-full rounded-[10px] border border-shop-accent-1 py-3 text-[13.5px] font-semibold text-shop-accent-1"
              >
                Buy Now
              </button>
            )}

            <div className="flex items-start gap-3 rounded-[12px] bg-shop-bg p-3.5">
              <Store className="mt-0.5 h-4 w-4 shrink-0 text-shop-accent-1" strokeWidth={1.75} />
              <p className="text-[12px] leading-[18px] text-shop-text">
                Protected by <strong className="text-shop-heading">AwaOwn Escrow</strong>.
                Your payment is only released after you confirm delivery.
              </p>
            </div>

            {product.description && (
              <div className="flex flex-col gap-2 border-t border-shop-border pt-4">
                <p className="text-[13px] font-semibold text-shop-heading">Description</p>
                <FormattedDescription html={product.description} />
              </div>
            )}

            <ReviewsBlock
              slug={id}
              reviews={product.reviews ?? []}
              authed={authed}
              onRequireLogin={requireLogin}
            />
          </div>
        </div>

        {/* "You may also like" pulls from the whole marketplace, across other
            merchants - exactly the kind of thing that must not surface inside
            a partner's storefront. Inside one, "More from this store" takes its
            place, scoped to only that partner's own listed products. */}
        {storeThemed ? (
          moreFromStore.length > 0 && (
            <div className="mt-10 flex flex-col gap-3 border-t border-shop-border pt-6">
              <p className="text-[15px] font-semibold text-shop-heading">More from this store</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 lg:gap-5">
                {moreFromStore.map((p) => (
                  <ProductCard
                    key={p.id}
                    product={p}
                    hrefExtra={`?ref=${storeTheme.code}`}
                    refCode={storeTheme.code}
                    hideVendor
                  />
                ))}
              </div>
            </div>
          )
        ) : (
          related && related.length > 0 && (
            <div className="mt-10 flex flex-col gap-3 border-t border-shop-border pt-6">
              <p className="text-[15px] font-semibold text-shop-heading">You may also like</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 lg:gap-5">
                {related.map((p) => (
                  <ProductCard key={p.id} product={p} />
                ))}
              </div>
            </div>
          )
        )}
      </div>
    </PageShell>
  );
}

function ReviewsBlock({ slug, reviews, authed, onRequireLogin }) {
  const [create, { isLoading }] = useCreateReviewMutation();
  const [rating, setRating] = useState(5);
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!authed) return onRequireLogin();
    setError("");
    try {
      await create({ slug, rating, body }).unwrap();
      setDone(true);
      setBody("");
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <div className="flex flex-col gap-3 border-t border-shop-border pt-4">
      <p className="text-[13px] font-semibold text-shop-heading">
        Reviews ({reviews.length})
      </p>
      {reviews.length === 0 && (
        <p className="text-[12.5px] text-shop-text/70">No reviews yet.</p>
      )}
      {reviews.map((r) => (
        <div key={r.id} className="flex flex-col gap-1 rounded-[10px] bg-shop-bg p-3">
          <div className="flex items-center gap-2">
            <div className="flex gap-0.5">
              {Array.from({ length: 5 }).map((_, i) => (
                <Star
                  key={i}
                  className={`h-3 w-3 ${
                    i < r.rating
                      ? "fill-amber-400 text-amber-400"
                      : "fill-[#e5e5e5] text-[#e5e5e5]"
                  }`}
                />
              ))}
            </div>
            <span className="text-[12px] font-medium text-shop-heading">
              {r.authorName}
            </span>
          </div>
          {r.body && (
            <p className="text-[12.5px] leading-[18px] text-shop-text">{r.body}</p>
          )}
        </div>
      ))}

      {!done && (
        <form onSubmit={submit} className="flex flex-col gap-2 pt-1">
          <div className="flex gap-1">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setRating(n)}
                aria-label={`${n} stars`}
              >
                <Star
                  className={`h-5 w-5 ${
                    n <= rating
                      ? "fill-amber-400 text-amber-400"
                      : "fill-[#e5e5e5] text-[#e5e5e5]"
                  }`}
                />
              </button>
            ))}
          </div>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={2}
            placeholder="Share your thoughts (optional)"
            className="rounded-[8px] border border-shop-border bg-white px-3 py-2 text-[13px] outline-none focus:border-shop-accent-1"
          />
          {error && <p className="text-[12px] text-red-600">{error}</p>}
          <button
            type="submit"
            disabled={isLoading}
            className="self-start rounded-[8px] bg-shop-accent-1 px-4 py-2 text-[12.5px] font-semibold text-white disabled:opacity-60"
          >
            {isLoading ? "Posting…" : authed ? "Post review" : "Sign in to review"}
          </button>
        </form>
      )}
      {done && (
        <p className="text-[12.5px] font-medium text-emerald-600">
          Thanks for your review!
        </p>
      )}
    </div>
  );
}

function PageShell({ children }) {
  // When a store theme is active, StoreThemeShell paints the page background and
  // draws the doodle backdrop - so the inner wrapper must stay transparent or it
  // covers the pattern. A partner's storefront must also have no way back to the
  // main site from inside it, so the shared site Header/Footer (nav, logo-home
  // link, category links, footer links...) are dropped entirely in that case.
  const storeThemed = !!useStoreTheme();
  return (
    <StoreThemeShell>
      <div
        className={`flex min-h-screen w-full flex-col ${
          storeThemed ? "" : "bg-shop-bg"
        }`}
      >
        {!storeThemed && <Header />}
        <main className="flex-1">{children}</main>
        {!storeThemed && <Footer />}
      </div>
    </StoreThemeShell>
  );
}

export default function ProductView() {
  return (
    <ToastProvider>
      <Suspense fallback={null}>
        <ProductDetail />
      </Suspense>
    </ToastProvider>
  );
}
