import { db } from "./dto";
import { redis } from "./redis";
import { getYouTubeThumbnail } from "./helper";
import { getSiteIdByHostname } from "./siteService";

const CACHE_TTL = {
  VIDEOS: 300, // 5 minutes
};

export interface Video {
  id: string;
  title: string;
  slug: string;
  image: string;
  url?: string;
  description?: string;
  body?: string;
  createdAt: Date;
  editor?: string;
}

export async function getVideos(limit: number = 3, offset: number = 0, hostname: string): Promise<Video[]> {
  const siteId = await getSiteIdByHostname(hostname);
  const CACHE_KEY = `videos_v3:${siteId || 'all'}:${limit}:${offset}`;

  try {
    // 1. Check Cache
    const cachedData = await redis.get(CACHE_KEY);
    if (cachedData) {
      const parsed = JSON.parse(cachedData);
      return Array.isArray(parsed) ? parsed : [];
    }

    // 2. Cache Miss: Fetch from DB
    // Map thumbnail to image and videoEmbed to url to match the interface
    let query = `
      SELECT 
        *, 
        thumbnail as image, 
        videoEmbed as url,
        (SELECT name FROM user WHERE id = $parent.editor) as editor_data
      FROM video 
      WHERE status = 'PUBLISH'
    `;

    const params: any = { limit, offset };

    if (siteId) {
      // Handle both string and record comparison to be safe
      query += ` AND (site = $siteId OR site = type::thing($siteId))`;
      params.siteId = siteId;
    }

    query += `
      ORDER BY createdAt DESC 
      LIMIT $limit
      START $offset
    `;

    const [result] = await db.query(query, params);

    let rawVideos: any[] = [];
    if (Array.isArray(result)) {
      rawVideos = result;
    } else if (result && typeof result === 'object' && 'result' in result && Array.isArray((result as any).result)) {
      rawVideos = (result as any).result;
    }

    // Map RecordId to string and ensure structure matches Video interface
    const videos: Video[] = rawVideos.map((v: any) => {
      // Prioritize image from DB (aliased from thumbnail in query)
      // If empty, try to generate from YouTube URL
      let image = v.image;
      const videoUrl = v.url || v.videoEmbed;

      // If image is null, undefined, or empty string, try to get from YouTube
      if (!image) {
        const ytThumb = getYouTubeThumbnail(videoUrl);
        if (ytThumb) {
          image = ytThumb;
        }
      }

      return {
        ...v,
        id: v.id?.toString() || "",
        site: v.site?.toString() || "",
        editor: v.editor_data?.[0]?.name || v.editor_data?.[0] || "Redaksi",
        image: image || "", // Ensure it's at least an empty string
        url: v.url || ""
      };
    });

    // 3. Set Cache
    if (videos.length > 0) {
      await redis.set(CACHE_KEY, JSON.stringify(videos), {
        EX: CACHE_TTL.VIDEOS,
      });
    }

    return videos;
  } catch (error) {
    console.error("Error fetching videos:", error);

    // Fallback to DB without cache if Redis fails
    try {
      let query = `
          SELECT 
            *, 
            thumbnail as image, 
            videoEmbed as url,
            (SELECT name FROM user WHERE id = $parent.editor) as editor_data
          FROM video 
          WHERE status = 'PUBLISH'
        `;

      const params: any = { limit, offset };

      if (siteId) {
        query += ` AND (site = $siteId OR site = type::thing($siteId))`;
        params.siteId = siteId;
      }

      query += `
          ORDER BY createdAt DESC 
          LIMIT $limit
          START $offset
        `;

      const [result] = await db.query(query, params);

      let rawVideos: any[] = [];
      if (Array.isArray(result)) {
        rawVideos = result;
      } else if (result && typeof result === 'object' && 'result' in result && Array.isArray((result as any).result)) {
        rawVideos = (result as any).result;
      }

      const videos: Video[] = rawVideos.map((v: any) => {
        let image = v.image;
        const videoUrl = v.url || v.videoEmbed;

        if (!image && videoUrl) {
          const ytThumb = getYouTubeThumbnail(videoUrl);
          if (ytThumb) {
            image = ytThumb;
          }
        }

        return {
          ...v,
          id: v.id?.toString() || "",
          site: v.site?.toString() || "",
          editor: v.editor_data?.[0]?.name || v.editor_data?.[0] || "Redaksi",
          image: image || "",
          url: v.url || ""
        };
      });

      return videos;
    } catch (dbError) {
      return [];
    }
  }

}

export async function countVideos(hostname: string): Promise<number> {
  const siteId = await getSiteIdByHostname(hostname);
  const CACHE_KEY = `videos_count_v1:${siteId || 'all'}`;

  try {
    const cached = await redis.get(CACHE_KEY);
    if (cached) return parseInt(cached);

    let query = `SELECT count() as total FROM video WHERE status = 'PUBLISH'`;
    const params: any = {};

    if (siteId) {
      query += ` AND (site = $siteId OR site = type::thing($siteId))`;
      params.siteId = siteId;
    }
    query += ` GROUP ALL`;

    const [result] = await db.query(query, params);

    let total = 0;
    // Handle SurrealDB result structure variations
    if (Array.isArray(result) && result.length > 0) {
      // @ts-ignore
      total = result[0]?.total || 0;
    } else if (result && typeof result === 'object' && 'result' in result) {
      const res = (result as any).result;
      if (Array.isArray(res) && res.length > 0) {
        total = res[0]?.total || 0;
      }
    }

    await redis.set(CACHE_KEY, total.toString(), { EX: 300 }); // Cache for 5 mins
    return total;
  } catch (error) {
    console.error("Error counting videos:", error);
    return 0;
  }
}

export async function getVideoDetail(videoId: string): Promise<Video | null> {
  const CACHE_KEY = `video:detail:${videoId}`;

  try {
    // 1. Check Cache
    const cachedData = await redis.get(CACHE_KEY);
    if (cachedData) {
      return JSON.parse(cachedData) as Video;
    }

    // 2. Cache Miss: Fetch from DB
    // Ensure we get the thumbnail as image and videoEmbed as url
    const query = `
      SELECT 
        *, 
        thumbnail as image, 
        videoEmbed as url 
      FROM video 
      WHERE id = $videoId OR id = type::thing($videoId)
      FETCH editor
    `;

    // Handle both raw ID (e.g. "video:123") and just the numeric part if passed that way, 
    // but usually it's passed as the full record ID string or we need to construct it.
    // Based on other services, it seems we might need to handle "video:" prefix if not present, 
    // but let's assume the ID passed is what we query with or we let Surreal handle it.
    // However, looking at getVideos, it maps id to string.

    // If videoId doesn't start with "video:", we might need to prepend it or let the user handle it.
    // Let's assume the user passes the ID as it is in the URL (which might be just the alphanumeric part).
    // If the URL is /galeri/video/123/slug, then id is "123".
    // In SurrealDB, the ID is likely "video:123".

    let fullId = videoId;
    if (!fullId.startsWith("video:")) {
      fullId = `video:${videoId}`;
    }

    const [result] = await db.query(query, { videoId: fullId });

    let rawVideo: any = null;
    if (Array.isArray(result)) {
      rawVideo = result[0];
    } else if (result && typeof result === 'object' && 'result' in result && Array.isArray((result as any).result)) {
      rawVideo = (result as any).result[0];
    }

    if (!rawVideo) return null;

    // Map fields
    let image = rawVideo.image;
    const videoUrl = rawVideo.url || rawVideo.videoEmbed;

    if (!image && videoUrl) {
      const ytThumb = getYouTubeThumbnail(videoUrl);
      if (ytThumb) {
        image = ytThumb;
      }
    }

    const video: Video = {
      ...rawVideo,
      id: rawVideo.id?.toString() || "",
      site: rawVideo.site?.toString() || "",
      editor: rawVideo.editor?.name || "Redaksi",
      image: image || "",
      url: videoUrl || ""
    };

    // 3. Set Cache
    if (video) {
      await redis.set(CACHE_KEY, JSON.stringify(video), {
        EX: CACHE_TTL.VIDEOS,
      });
    }

    return video;
  } catch (error) {
    console.error("Error fetching video detail:", error);
    return null;
  }
}

