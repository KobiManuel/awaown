"use client";

import React, { useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useDispatch, useSelector } from "react-redux";
import { ToastProvider } from "@/app/Components/Dashboard/ToastContext";
import BottomNav from "@/app/Components/Dashboard/BottomNav";
import DesktopSidebar from "@/app/Components/Dashboard/DesktopSidebar";
import ThemeToggle from "@/app/Components/Dashboard/ThemeToggle";
import { ThemePreviewContext } from "@/app/Components/Dashboard/ThemePreviewContext";
import StorePattern from "@/app/Components/PartnerStore/StorePattern";
import MerchantTermsGate from "@/app/Components/Legal/MerchantTermsGate";
import PartnerTermsGate from "@/app/Components/Legal/PartnerTermsGate";
import ProductReviewGate from "@/app/Components/Merchant/ProductReviewGate";
import { useAuthBootstrap } from "@/lib/api/useAuthBootstrap";
import { markTermsAccepted } from "@/lib/store/authSlice";
import { useAcceptMerchantTermsMutation } from "@/lib/api/merchantApi";
import { useAcceptPartnerTermsMutation } from "@/lib/api/partnerApi";

// Shared shell for every role dashboard (customer/merchant/partner/admin): it
// re-establishes the session from the refresh cookie, gates on auth +
// onboarding, then renders the desktop sidebar / mobile bottom-tab chrome.
// `navItems` drives both nav renderings. `loginHref` doubles as the role source
// (its last segment: /login/customer -> "customer").
/**
 * @param {object} props
 * @param {React.ReactNode} props.children
 * @param {Array<{href:string,label:string,icon:any,badge?:number,exact?:boolean}>} props.navItems
 * @param {string} props.loginHref
 * @param {string} props.roleLabel
 * @param {Record<string, string> | null} [props.themeVars] CSS custom-property overrides
 * @param {string} [props.pattern] category doodle backdrop id (partner shell)
 * @param {string} [props.patternColor] hex the doodle backdrop is stroked in
 * @param {boolean} [props.hideThemeToggle]
 * @param {boolean} [props.hideThemeToggleOnMobile]
 */
const AppFrame = ({
  children,
  navItems,
  loginHref,
  roleLabel,
  themeVars = null,
  pattern = "none",
  patternColor = "#6D28D9",
  hideThemeToggle = false,
  hideThemeToggleOnMobile = false,
}) => {
  const router = useRouter();
  const pathname = usePathname();
  const [preview, setPreview] = React.useState(null);
  const [patternPreview, setPatternPreview] = React.useState(null);

  const activePattern = patternPreview?.pattern ?? pattern;
  const activePatternColor = patternPreview?.color ?? patternColor;

  const role = loginHref.split("/").filter(Boolean).pop();
  const { resolving, authed, unauth, onboardingComplete } =
    useAuthBootstrap(role);
  const dispatch = useDispatch();
  const profile = useSelector((s) => s.auth.profile);
  const [acceptMerchantTerms, acceptMerchantTermsState] = useAcceptMerchantTermsMutation();
  const [acceptPartnerTerms, acceptPartnerTermsState] = useAcceptPartnerTermsMutation();
  const [termsError, setTermsError] = React.useState("");

  const onOnboardingRoute = pathname?.startsWith("/onboarding");
  // Onboarding already gates new signups through {Merchant,Partner}TermsGate
  // (see app/onboarding/[role]/page.js), which sets termsAcceptedAt at
  // creation - null here only ever means a legacy account from before that
  // existed, so this is exactly "show it once, on their next login."
  const needsTerms =
    (role === "merchant" || role === "partner") &&
    authed &&
    onboardingComplete &&
    profile &&
    !profile.termsAcceptedAt;

  // Product review gate (see MerchantProfile.productsNeedReview) - set by the
  // one-off legacy migration backfill, and reused as-is when a reinstated
  // merchant's previously-archived listings need a fresh look before they go
  // live again. Gated on termsAcceptedAt already being set so this never
  // shows alongside (or before) needsTerms above - a merchant who needs both
  // always clears terms first.
  const needsProductReview =
    role === "merchant" &&
    authed &&
    onboardingComplete &&
    profile &&
    !!profile.termsAcceptedAt &&
    !!profile.productsNeedReview;

  const handleAcceptTerms = async () => {
    setTermsError("");
    try {
      if (role === "merchant") await acceptMerchantTerms().unwrap();
      else await acceptPartnerTerms().unwrap();
      dispatch(markTermsAccepted());
    } catch {
      // Don't fake acceptance locally when the save fails - this gate exists
      // to legally bind the account to the terms, so it must stay up until
      // the backend actually confirms it.
      setTermsError("Could not save - check your connection and try again.");
    }
  };

  useEffect(() => {
    // Carry the page a guest was actually trying to reach (e.g. a "Track an
    // Order" link from the homepage) through login so they land back on it
    // instead of just the dashboard home.
    if (unauth) {
      const dest = pathname && pathname !== loginHref ? pathname : null;
      router.replace(dest ? `${loginHref}?next=${encodeURIComponent(dest)}` : loginHref);
    }
  }, [unauth, router, loginHref, pathname]);

  useEffect(() => {
    if (authed && !onboardingComplete && !onOnboardingRoute) {
      router.replace(`/onboarding/${role}`);
    }
  }, [authed, onboardingComplete, onOnboardingRoute, role, router]);

  if (resolving || unauth || (authed && !onboardingComplete && !onOnboardingRoute)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-shop-bg">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-shop-accent-1 border-t-transparent" />
      </div>
    );
  }

  if (needsTerms) {
    const submitting =
      role === "merchant" ? acceptMerchantTermsState.isLoading : acceptPartnerTermsState.isLoading;
    return role === "merchant" ? (
      <MerchantTermsGate onAccept={handleAcceptTerms} submitting={submitting} error={termsError} />
    ) : (
      <PartnerTermsGate onAccept={handleAcceptTerms} submitting={submitting} error={termsError} />
    );
  }

  if (needsProductReview) {
    return <ProductReviewGate />;
  }

  return (
    <ToastProvider>
      <div
        className="app-frame min-h-screen w-full bg-shop-bg lg:flex"
        style={{ ...themeVars, ...preview }}
        {...(themeVars ? { "data-shop-theme": "" } : {})}
      >
        <ThemePreviewContext.Provider
          value={{
            setThemePreview: setPreview,
            setPatternPreview,
          }}
        >
          <DesktopSidebar items={navItems} roleLabel={roleLabel} />
          <div className="w-full lg:min-w-0 lg:flex-1">
            <div className="relative mx-auto flex min-h-screen w-full max-w-[480px] flex-col border-x border-shop-border bg-white font-shop lg:max-w-none lg:border-x-0">
              {activePattern && activePattern !== "none" && (
                <StorePattern
                  pattern={activePattern}
                  color={activePatternColor}
                  opacity={0.11}
                />
              )}
              <div className="relative z-10 flex-1 pb-[92px] lg:pb-0">
                {children}
              </div>
              <BottomNav items={navItems} />
            </div>
          </div>
          {!hideThemeToggle && (
            <ThemeToggle
              className={`fixed right-4 top-4 z-[60] shadow-md lg:right-6 lg:top-6 ${
                hideThemeToggleOnMobile ? "hidden lg:flex" : ""
              }`}
            />
          )}
        </ThemePreviewContext.Provider>
      </div>
    </ToastProvider>
  );
};

export default AppFrame;
