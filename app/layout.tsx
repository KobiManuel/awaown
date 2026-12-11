import type { Metadata } from "next";
import { Suspense } from "react";
import "./globals.css";
import ReduxProvider from "@/app/Components/Providers/ReduxProvider";
import PublicCommerceGate from "@/app/Components/Providers/PublicCommerceGate";
// import PublicWhatsAppButton from "@/app/Components/Providers/PublicWhatsAppButton";
import AIChatWidget from "@/app/Components/Providers/AIChatWidget";
import StoreContextTracker from "@/app/Components/Providers/StoreContextTracker";
import GoogleAnalytics from "@/app/Components/Providers/GoogleAnalytics";
import MetaPixel from "@/app/Components/Providers/MetaPixel";
import TikTokPixel from "@/app/Components/Providers/TikTokPixel";
import ModalRoot from "@/app/Components/Modals/ModalRoot";
import { SITE_URL } from "@/lib/site-config";

const title = "AwaOwn · Shop. Sell. Earn.";
const description =
  "Discover verified merchants across Nigeria, grow your business with a powerful vendor dashboard, and earn real money sharing products you love, all from one platform.";
const siteUrl = SITE_URL;

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: title,
    template: "%s · AwaOwn",
  },
  description,
  keywords: [
    "AwaOwn",
    "Nigeria marketplace",
    "online shopping Nigeria",
    "verified merchants",
    "sell online Nigeria",
    "affiliate marketing Nigeria",
  ],
  applicationName: "AwaOwn",
  openGraph: {
    type: "website",
    url: siteUrl,
    siteName: "AwaOwn",
    title,
    description,
    locale: "en_NG",
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
  },
  icons: {
    icon: "/icon.png",
    apple: "/apple-icon.png",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var t=localStorage.getItem('awaown_theme');if(t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme: dark)').matches)){document.documentElement.setAttribute('data-theme','dark');}}catch(e){}",
          }}
        />
      </head>
      <body className="min-h-full flex flex-col">
        <ReduxProvider>
          <PublicCommerceGate />
          <Suspense fallback={null}>
            <StoreContextTracker />
            <GoogleAnalytics />
            <MetaPixel />
            <TikTokPixel />
          </Suspense>
          {children}
          {/* <PublicWhatsAppButton /> */}
          <AIChatWidget />
          <ModalRoot />
        </ReduxProvider>
      </body>
    </html>
  );
}
