import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site-config";

// Flagged by the 3 Dec 2026 SEO audit alongside the missing sitemap. Blocks
// only signed-in-only / app-like areas (dashboards, auth, legacy /v1
// reference pages) - storefronts (/shop, /product, /store) stay crawlable,
// that's the whole point of the fix.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/dashboard",
        "/admin",
        "/merchant",
        "/partner",
        "/cart",
        "/checkout",
        "/orders",
        "/wishlist",
        "/login",
        "/signup",
        "/onboarding",
        "/v1",
      ],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
