import { db } from "@/lib/dto";
import { getSiteIdByHostname } from "@/lib/siteService";
import { redis } from "@/lib/redis";
import { slugify } from "@/lib/helper";

export const prerender = false;

// Helper to escape XML special characters
function escapeXml(unsafe: string): string {
  if (!unsafe) return "";
  return unsafe.replace(/[<>&'"]/g, (c) => {
    switch (c) {
      case "<": return "&lt;";
      case ">": return "&gt;";
      case "&": return "&amp;";
      case "'": return "&apos;";
      case '"': return "&quot;";
      default: return c;
    }
  });
}

export async function GET({ params, request }) {
  const { type } = params; // basic, web, news, video, foto
  const domainEnv = import.meta.env.DOMAIN;
  const siteId = await getSiteIdByHostname(domainEnv);
  const baseUrl = domainEnv?.startsWith("http") ? domainEnv : `https://${domainEnv}`;

  if (!siteId) {
     return new Response("Site ID not found", { status: 404 });
  }

  const cacheKey = `sitemap:${siteId}:${type}`;

  // 1. Try Cache
  try {
    const cachedSitemap = await redis.get(cacheKey);
    if (cachedSitemap) {
        return new Response(cachedSitemap, {
            headers: {
                "Content-Type": "application/xml",
                "Cache-Control": "public, max-age=3600, s-maxage=21600",
                "X-Cache": "HIT"
            },
        });
    }
  } catch (err) {
      console.warn("[Sitemap] Redis cache get failed:", err);
  }

  let content = "";

  try {
      if (type === "basic") {
          // Static Routes & Categories
          const staticRoutes = [
            "",
            "/agenda",
            "/anggota",
            "/berita",
            "/galeri",
            "/pengaduan",
            "/pengurus",
            "/profile",
            "/download",
          ];

          let urls = staticRoutes.map((route) => `
  <url>
    <loc>${baseUrl}${route}</loc>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>`).join("");

          content = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>`;

      } else if (type === "category") {
          // Categories
          const categoryQuery = `SELECT category.slug AS slug FROM post WHERE site = ${siteId}`;
          const [catResult] = await db.query(categoryQuery);
          // @ts-ignore
          const catRows = Array.isArray(catResult) ? catResult : (catResult?.result || []);
          let urls = "";
          const distinctSlugs = new Set<string>();
          if (Array.isArray(catRows)) {
            catRows.forEach((row: any) => {
              if (row.slug) distinctSlugs.add(row.slug);
            });
          }
          distinctSlugs.forEach((slug) => {
            urls += `
  <url>
    <loc>${baseUrl}/${escapeXml(slug)}</loc>
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>
  </url>`;
          });

          content = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>`;

      } else if (type === "web") {
          // Standard Posts (All)
          const postQuery = `SELECT id, slug, updatedAt, publishedAt FROM post WHERE site = ${siteId} AND status = 'PUBLISH' ORDER BY publishedAt DESC LIMIT 1000`;
          const [postResult] = await db.query(postQuery);
          // @ts-ignore
          const posts = Array.isArray(postResult) ? postResult : (postResult?.result || []);
          let urls = "";

          if (Array.isArray(posts)) {
            posts.forEach((post: any) => {
               let cleanId = post.id;
               if (typeof post.id === 'object' && post.id?.id) cleanId = post.id.id;
               else if (typeof post.id === 'string') cleanId = post.id.toString().includes(':') ? post.id.split(':')[1] : post.id;

               if (post.slug && cleanId) {
                 urls += `
  <url>
    <loc>${baseUrl}/berita/${cleanId}/${escapeXml(post.slug)}</loc>
    <lastmod>${new Date(post.updatedAt || post.publishedAt).toISOString()}</lastmod>
    <changefreq>daily</changefreq>
    <priority>0.9</priority>
  </url>`;
               }
            });
          }

          content = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>`;

      } else if (type === "news") {
          // Google News (Last 2 days)
          // We can't strictly filter 2 days in SurrealQL easily without date math if not native, but we can limit and filter in JS or just fetch recent 100
          // SurrealDB has time::now() - 2d support depending on version.
          // Let's safe bet: fetch recent 100 and filter in JS for now to be safe on query syntax.
          const postQuery = `SELECT id, slug, title, publishedAt, updatedAt FROM post WHERE site = ${siteId} AND status = 'PUBLISH' ORDER BY publishedAt DESC LIMIT 100`;
          const [postResult] = await db.query(postQuery);
          // @ts-ignore
          const posts = Array.isArray(postResult) ? postResult : (postResult?.result || []);
          let urls = "";
          const twoDaysAgo = new Date();
          twoDaysAgo.setDate(twoDaysAgo.getDate() - 2);


          if (Array.isArray(posts)) {
            posts.forEach((post: any) => {
               const pubDate = new Date(post.publishedAt);
               if (pubDate > twoDaysAgo) {
                   let cleanId = post.id;
                   if (typeof post.id === 'object' && post.id?.id) cleanId = post.id.id;
                   else if (typeof post.id === 'string') cleanId = post.id.toString().includes(':') ? post.id.split(':')[1] : post.id;

                   if (post.slug && cleanId) {
                     urls += `
  <url>
    <loc>${baseUrl}/berita/${cleanId}/${escapeXml(post.slug)}</loc>
    <news:news>
      <news:publication>
        <news:name>Persatuan Wartawan Indonesia | PWI</news:name>
        <news:language>id</news:language>
      </news:publication>
      <news:publication_date>${pubDate.toISOString()}</news:publication_date>
      <news:title>${escapeXml(post.title || post.slug)}</news:title>
    </news:news>
  </url>`;
                   }
               }
            });
          }

          content = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${urls}
</urlset>`;

      } else if (type === "video") {
          // Video Gallery
          const videoQuery = `SELECT id, title, createdAt FROM video WHERE status = 'PUBLISH' AND site = ${siteId} ORDER BY createdAt DESC LIMIT 1000`;
          const [videoResult] = await db.query(videoQuery);
          // @ts-ignore
          const videos = Array.isArray(videoResult) ? videoResult : (videoResult?.result || []);
          let urls = "";

          if (Array.isArray(videos)) {
            videos.forEach((video: any) => {
               let cleanId = video.id;
               if (typeof video.id === 'object' && video.id?.id) cleanId = video.id.id;
               else if (typeof video.id === 'string') cleanId = video.id.toString().includes(':') ? video.id.split(':')[1] : video.id;

               if (cleanId) {
                 urls += `
  <url>
    <loc>${baseUrl}/galeri/video/${cleanId}/${escapeXml(slugify(video.title))}</loc>
    <lastmod>${new Date(video.createdAt).toISOString()}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.7</priority>
  </url>`;
               }
            });
          }

          content = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>`;

      } else if (type === "foto") {
          // Photo Gallery
          const photoQuery = `SELECT id, slug, title, updatedAt, createdAt FROM photo WHERE status = 'PUBLISH' AND site = ${siteId} ORDER BY createdAt DESC LIMIT 1000`;
          const [photoResult] = await db.query(photoQuery);
          // @ts-ignore
          const photos = Array.isArray(photoResult) ? photoResult : (photoResult?.result || []);
          let urls = "";

          if (Array.isArray(photos)) {
            photos.forEach((photo: any) => {
               let cleanId = photo.id;
               if (typeof photo.id === 'object' && photo.id?.id) cleanId = photo.id.id;
               else if (typeof photo.id === 'string') cleanId = photo.id.toString().includes(':') ? photo.id.split(':')[1] : photo.id;

               if (cleanId) {
                 urls += `
  <url>
    <loc>${baseUrl}/galeri/foto/${cleanId}/${escapeXml(photo.slug || slugify(photo.title))}</loc>
    <lastmod>${new Date(photo.updatedAt || photo.createdAt).toISOString()}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.7</priority>
  </url>`;
               }
            });
          }

          content = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>`;
      } else {
          return new Response("Invalid sitemap type", { status: 404 });
      }

      // 2. Set Cache
      if (content) {
          await redis.setEx(cacheKey, 21600, content);
      }

      return new Response(content, {
        headers: {
          "Content-Type": "application/xml",
          "Cache-Control": "public, max-age=3600, s-maxage=21600",
          "X-Cache": "MISS"
        },
      });

  } catch (error) {
      console.error(`[Sitemap] Error generating ${type}:`, error);
      return new Response("Error generating sitemap", { status: 500 });
  }
}
