import { getSiteIdByHostname } from "@/lib/siteService";
import { redis } from "@/lib/redis";

export const prerender = false;

export async function GET({ request }) {
  const domainEnv = import.meta.env.DOMAIN;
  const siteId = await getSiteIdByHostname(domainEnv);
  const baseUrl = domainEnv?.startsWith("http") ? domainEnv : `https://${domainEnv}`;

  const cacheKey = `sitemap_index:${siteId || "default"}`;

  // 1. Try Cache
  try {
    const cachedIndex = await redis.get(cacheKey);
    if (cachedIndex) {
        return new Response(cachedIndex, {
            headers: {
                "Content-Type": "application/xml",
                "Cache-Control": "public, max-age=3600, s-maxage=21600",
                "X-Cache": "HIT"
            },
        });
    }
  } catch (err) {
      console.warn("[Sitemap Index] Redis cache get failed:", err);
  }

  const sitemaps = [
    "sitemap-basic.xml",
    "sitemap-category.xml",
    "sitemap-web.xml",
    "sitemap-news.xml",
    "sitemap-video.xml",
    "sitemap-foto.xml",
  ];

  const content = `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  ${sitemaps.map(file => `
  <sitemap>
    <loc>${baseUrl}/${file}</loc>
    <lastmod>${new Date().toISOString()}</lastmod>
  </sitemap>`).join("")}
</sitemapindex>`;

  // 2. Set Cache
  try {
      await redis.setEx(cacheKey, 21600, content);
  } catch (err) {
      console.warn("[Sitemap Index] Redis cache set failed:", err);
  }

  return new Response(content, {
    headers: {
      "Content-Type": "application/xml",
      "Cache-Control": "public, max-age=3600, s-maxage=21600",
      "X-Cache": "MISS"
    },
  });
}
