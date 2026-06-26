import { db } from "./dto";
import { redis } from "./redis";
import { getSiteIdByHostname } from "./siteService";

const CACHE_TTL = {
  PHOTOS: 300, // 5 minutes
};

export interface Photo {
  id: string;
  title: string;
  image: string;
  slug: string;
  description?: string;
  body?: string;
  createdAt: Date;
  editor?: string;
  totalImages: number;
  images?: {
    caption: string;
    path: string;
    photographer: string;
    source: string;
  }[];
}

export async function getPhotos(limit: number = 6, offset: number = 0, hostname: string): Promise<Photo[]> {
  const siteId = await getSiteIdByHostname(hostname);
  const CACHE_KEY = `photos_v3:${siteId || 'all'}:${limit}:${offset}`;

  try {
    // 1. Check Cache
    const cachedData = await redis.get(CACHE_KEY);
    if (cachedData) {
      const parsed = JSON.parse(cachedData);
      return Array.isArray(parsed) ? parsed : [];
    }

    // 2. Cache Miss: Fetch from DB
    let query = `
      SELECT 
        *,
        (SELECT name FROM user WHERE id = $parent.editor) as editor_data
      FROM photo 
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

    let rawPhotos: any[] = [];
    if (Array.isArray(result)) {
      rawPhotos = result;
    } else if (result && typeof result === 'object' && 'result' in result && Array.isArray((result as any).result)) {
      rawPhotos = (result as any).result;
    }

    const photos: Photo[] = rawPhotos.map((p: any) => {
      // Get first image path if available
      let image = "";
      let totalImages = 0;
      if (p.images && Array.isArray(p.images)) {
        if (p.images.length > 0) {
          image = p.images[0].path;
        }
        totalImages = p.images.length;
      }

      return {
        ...p,
        id: p.id?.toString() || "",
        site: p.site?.toString() || "",
        editor: p.editor_data?.[0]?.name || p.editor_data?.[0] || "Redaksi",
        image: image || "",
        slug: p.slug || "",
        title: p.title || "",
        description: p.description || "",
        createdAt: p.createdAt,
        totalImages,
        images: p.images || []
      };
    });

    // 3. Set Cache
    if (photos.length > 0) {
      await redis.set(CACHE_KEY, JSON.stringify(photos), {
        EX: CACHE_TTL.PHOTOS,
      });
    }

    return photos;
  } catch (error) {
    console.error("Error fetching photos:", error);

    // Fallback to DB without cache if Redis fails
    try {
      let query = `
          SELECT 
            *,
            (SELECT name FROM user WHERE id = $parent.editor) as editor_data
          FROM photo 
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

      let rawPhotos: any[] = [];
      if (Array.isArray(result)) {
        rawPhotos = result;
      } else if (result && typeof result === 'object' && 'result' in result && Array.isArray((result as any).result)) {
        rawPhotos = (result as any).result;
      }

      const photos: Photo[] = rawPhotos.map((p: any) => {
        let image = "";
        let totalImages = 0;
        if (p.images && Array.isArray(p.images)) {
          if (p.images.length > 0) {
            image = p.images[0].path;
          }
          totalImages = p.images.length;
        }

        return {
          ...p,
          id: p.id?.toString() || "",
          site: p.site?.toString() || "",
          editor: p.editor_data?.[0]?.name || p.editor_data?.[0] || "Redaksi",
          image: image || "",
          slug: p.slug || "",
          title: p.title || "",
          description: p.description || "",
          createdAt: p.createdAt,
          totalImages,
          images: p.images || []
        };
      });

      return photos;
    } catch (dbError) {
      return [];
    }
  }
}

export async function countPhotos(hostname: string): Promise<number> {
  const siteId = await getSiteIdByHostname(hostname);
  const CACHE_KEY = `photos_count_v1:${siteId || 'all'}`;

  try {
    const cached = await redis.get(CACHE_KEY);
    if (cached) return parseInt(cached);

    let query = `SELECT count() as total FROM photo WHERE status = 'PUBLISH'`;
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
    console.error("Error counting photos:", error);
    return 0;
  }
}

export async function getPhotoDetail(photoId: string): Promise<Photo | null> {
  const CACHE_KEY = `photo:detail:${photoId}`;

  try {
    // 1. Check Cache
    const cachedData = await redis.get(CACHE_KEY);
    if (cachedData) {
      return JSON.parse(cachedData) as Photo;
    }

    // 2. Cache Miss: Fetch from DB
    const query = `
      SELECT 
        *
      FROM photo 
      WHERE id = $photoId OR id = type::thing($photoId)
      FETCH editor
    `;

    let fullId = photoId;
    if (!fullId.startsWith("photo:")) {
      fullId = `photo:${photoId}`;
    }

    const [result] = await db.query(query, { photoId: fullId });

    let rawPhoto: any = null;
    if (Array.isArray(result)) {
      rawPhoto = result[0];
    } else if (result && typeof result === 'object' && 'result' in result && Array.isArray((result as any).result)) {
      rawPhoto = (result as any).result[0];
    }

    if (!rawPhoto) return null;

    let image = "";
    let totalImages = 0;
    if (rawPhoto.images && Array.isArray(rawPhoto.images)) {
      if (rawPhoto.images.length > 0) {
        image = rawPhoto.images[0].path;
      }
      totalImages = rawPhoto.images.length;
    }

    const photo: Photo = {
      ...rawPhoto,
      id: rawPhoto.id?.toString() || "",
      site: rawPhoto.site?.toString() || "",
      editor: rawPhoto.editor?.name || "Redaksi",
      image: image || "",
      slug: rawPhoto.slug || "",
      title: rawPhoto.title || "",
      description: rawPhoto.description || "",
      createdAt: rawPhoto.createdAt,
      totalImages,
      images: rawPhoto.images || []
    };

    // 3. Set Cache
    if (photo) {
      await redis.set(CACHE_KEY, JSON.stringify(photo), {
        EX: CACHE_TTL.PHOTOS,
      });
    }

    return photo;
  } catch (error) {
    console.error("Error fetching photo detail:", error);
    return null;
  }
}
