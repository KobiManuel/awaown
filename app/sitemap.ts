import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site-config";

// Flagged by the 3 Dec 2026 SEO audit: no sitemap.xml existed, so Google had
// no list of URLs to crawl beyond whatever it happened to find on its own
// (which, before this, was the Legal page only). This is a MetadataRoute file
// - Next serves it at /sitemap.xml with no route needed.
const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api";

type Category = { slug: string };
type ProductsPage = { items: { slug: string }[]; pageCount: number };

async function fetchJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { next: { revalidate: 3600 } });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function allProductSlugs(): Promise<string[]> {
  const slugs: string[] = [];
  const first = await fetchJson<ProductsPage>(
    `${API_URL}/products?page=1&limit=60`,
  );
  if (!first) return slugs;
  slugs.push(...first.items.map((p) => p.slug));

  const requests = [];
  for (let page = 2; page <= first.pageCount; page++) {
    requests.push(fetchJson<ProductsPage>(`${API_URL}/products?page=${page}&limit=60`));
  }
  const rest = await Promise.all(requests);
  for (const r of rest) {
    if (r) slugs.push(...r.items.map((p) => p.slug));
  }
  return slugs;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [categories, productSlugs] = await Promise.all([
    fetchJson<Category[]>(`${API_URL}/categories`),
    allProductSlugs(),
  ]);

  const now = new Date();

  const staticEntries: MetadataRoute.Sitemap = [
    { url: SITE_URL, lastModified: now, changeFrequency: "daily", priority: 1 },
    { url: `${SITE_URL}/shop`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE_URL}/about`, lastModified: now, changeFrequency: "monthly", priority: 0.5 },
    { url: `${SITE_URL}/help`, lastModified: now, changeFrequency: "monthly", priority: 0.6 },
    { url: `${SITE_URL}/legal`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/data-privacy`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/refund-policy`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
  ];

  const categoryEntries: MetadataRoute.Sitemap = (categories ?? []).map((c) => ({
    url: `${SITE_URL}/shop?category=${c.slug}`,
    lastModified: now,
    changeFrequency: "daily",
    priority: 0.7,
  }));

  const productEntries: MetadataRoute.Sitemap = productSlugs.map((slug) => ({
    url: `${SITE_URL}/product/${slug}`,
    lastModified: now,
    changeFrequency: "weekly",
    priority: 0.8,
  }));

  return [...staticEntries, ...categoryEntries, ...productEntries];
}
