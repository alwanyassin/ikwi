// Import koneksi 'db' yang sudah diinisialisasi dari file Anda
import { db } from "./dto";
import { serializeObject, StringRecordId } from "@/utils/db";
import { redis } from "./redis";

// Konstanta Cache TTL (Time To Live) dalam detik
const CACHE_TTL = {
    RECENT_POSTS: 300, // 5 menit
    POST_DETAIL: 600,  // 10 menit
};

// Definisikan tipe respon berdasarkan spesifikasi API SurrealDB Anda
// Ini akan memastikan tipe yang benar saat kita memproses data yang di-cache atau data baru.
export interface Post {
    authors: { id: string; name: string; username: string; facebook?: string | null; instagram?: string | null; quote?: string; twitter?: string | null; youtube?: string }[];
    category: { id: string; name: string; slug: string };
    description: string;
    editor: { id: string; name: string; image?: string | null | undefined; facebook?: string | null; instagram?: string | null; quote?: string; twitter?: string | null; username?: string; youtube?: string };
    id: string;
    image: { caption: string; path: string; };
    publishedAt: Date;
    site: { domain: string; id: string; name: string };
    relateds: {
        description: string;
        id: string;
        image: { caption: string; path: string; };
        publishedAt: Date;
        title: string;
        slug: string;
    }[];
    title: string;
    slug: string;
    updatedAt: Date;
}

/**
 * Fungsi untuk mengambil post terbaru menggunakan fn::api_get_recent_post
 * Menggunakan Redis Cache untuk performa.
 */
interface GetPostsOptions {
    offset?: number;
    limit?: number;
    sortBy?: string;
    sortOrder?: string;
}

export async function getPostsFromSurreal(siteId: string, optionsOrOffset: GetPostsOptions | number = 0, limitParam: number = 10): Promise<{ posts: Post[], total?: number }> {
    let offset = 0;
    let limit = 10;
    let sortBy = 'publishedAt';
    let sortOrder = 'desc';

    if (typeof optionsOrOffset === 'object') {
        offset = optionsOrOffset.offset || 0;
        limit = optionsOrOffset.limit || 10;
        sortBy = optionsOrOffset.sortBy || 'publishedAt';
        sortOrder = optionsOrOffset.sortOrder || 'desc';
    } else {
        offset = optionsOrOffset;
        limit = limitParam;
    }

    const CACHE_KEY = `posts:${siteId}:${offset}:${limit}`;

    try {
        // 1. Cek Cache
        const cachedData = await redis.get(CACHE_KEY);
        if (cachedData) {
            return { posts: JSON.parse(cachedData) as Post[] };
        }

        // 2. Cache Miss: Ambil dari SurrealDB
        // Note: Sort option might need a different DB function if supported, 
        // currently api_get_recent_post might only do recent (desc publishedAt).
        const result = await db.function("fn::api_get_recent_post", [siteId, offset, limit]);
        const posts = serializeObject(result) as Post[];

        // 3. Simpan ke Redis (hanya jika ada data)
        if (posts) {
            await redis.set(CACHE_KEY, JSON.stringify(posts), { EX: CACHE_TTL.RECENT_POSTS });
        }

        return { posts };

    } catch (error) {
        console.error("Error fetching posts (Redis/Surreal):", error);
        // Fallback: Coba ambil langsung dari DB jika Redis error, atau return kosong jika DB error
        try {
            const result = await db.function("fn::api_get_recent_post", [siteId, offset, limit]);
            const posts = serializeObject(result) as Post[];
            return { posts };
        } catch (dbError) {
            console.error("Fallback DB fetch failed:", dbError);
            return { posts: [] };
        }
    }
}

export async function getFeatured(siteId: string, type: string,): Promise<Post[]> {
    const CACHE_KEY = `featured:${siteId}:type:${type}`;

    try {
        // 1. Cek Cache
        const cachedData = await redis.get(CACHE_KEY);
        if (cachedData) {
            return JSON.parse(cachedData) as Post[];
        }

        // 2. Cache Miss: Ambil dari SurrealDB
        const result = await db.function("fn::api_get_featured", [new StringRecordId(siteId), type]);
        const posts = serializeObject(result) as Post[];

        // 3. Simpan ke Redis (hanya jika ada data)
        if (posts) {
            await redis.set(CACHE_KEY, JSON.stringify(posts), { EX: CACHE_TTL.RECENT_POSTS });
        }

        return posts;

    } catch (error) {
        console.error("Error fetching featured posts (Redis/Surreal):", error);
        // Fallback: Coba ambil langsung dari DB jika Redis error, atau return kosong jika DB error
        try {
            const result = await db.function("fn::api_get_featured", [siteId, type]);
            return serializeObject(result) as Post[];
        } catch (dbError) {
            console.error("Fallback DB fetch failed:", dbError);
            return [];
        }
    }
}

/**
 * Fungsi untuk mengambil post berdasarkan kategori menggunakan fn::api_get_post_by_category
 * Menggunakan Redis Cache.
 */
export async function getPostsByCategory(siteId: string, categorySlug: string, offset: number, limit: number): Promise<Post[]> {
    const CACHE_KEY = `posts:${siteId}:category:${categorySlug}:${offset}:${limit}`;

    try {
        // 1. Cek Cache
        const cachedData = await redis.get(CACHE_KEY);
        if (cachedData) {
            return JSON.parse(cachedData) as Post[];
        }

        // 2. Cache Miss: Ambil dari SurrealDB
        const result = await db.function("fn::api_get_post_by_category", [siteId, categorySlug, offset, limit]);
        const posts = serializeObject(result) as Post[];

        // 3. Simpan ke Redis (hanya jika ada data)
        if (posts) {
            await redis.set(CACHE_KEY, JSON.stringify(posts), { EX: CACHE_TTL.RECENT_POSTS });
        }

        return posts;

    } catch (error) {
        console.error("Error fetching posts by category (Redis/Surreal):", error);
        // Fallback: Coba ambil langsung dari DB jika Redis error, atau return kosong jika DB error
        try {
            const result = await db.function("fn::api_get_post_by_category", [siteId, categorySlug, offset, limit]);
            return serializeObject(result) as Post[];
        } catch (dbError) {
            console.error("Fallback DB fetch failed:", dbError);
            return [];
        }
    }
}

export type PostDetail = Post & {
    body: string;
    createdAt: Date;
    deleted: boolean;
    discuss: boolean;
    editor: {
        facebook: string | null;
        id: string;
        image: string | null | undefined;
        instagram: string | null;
        name: string;
        quote: string;
        twitter: string | null;
        username: string;
        youtube: string;
    };
    id: string;
    image: {
        caption: string;
        path: string;
    };
    publishedAt: Date;
    relateds: {
        category: {
            id: string;
            name: string;
            slug: string;
        };
        createdAt: Date;
        id: string;
        image: {
            caption: string;
            path: string;
        };
        publishedAt: Date;
        scope: string;
        site: {
            domain: string;
            id: string;
            name: string;
            patterns: {
                article: {
                    id: string;
                    pattern: string;
                    regex: string;
                };
            };
        };
        slug: string;
        title: string;
        updatedAt: Date;
    }[];
    review: null;
    scope: string;
    site: {
        domain: string;
        id: string;
        name: string;
    };
    slug: string;
    status: string;
    tags: {
        id: string;
        name: string;
        slug: string;
    }[];
    title: string;
    topic: string | null | undefined;
    updatedAt: Date;
    visible: boolean;
}

/**
 * Fungsi untuk mengambil detail post menggunakan fn::api_get_post
 * Menggunakan Redis Cache.
 */
export async function getPostDetail(siteId: string, postId: string): Promise<PostDetail | null> {
    const CACHE_KEY = `post:${siteId}:id:${postId}`;

    try {
        // 1. Cek Cache
        const cachedData = await redis.get(CACHE_KEY);
        if (cachedData) {
            return JSON.parse(cachedData) as PostDetail;
        }

        // 2. Cache Miss: Ambil dari DB
        const result = await db.function("fn::api_get_post", [siteId, postId]);
        const post = serializeObject(result) as PostDetail;

        // 3. Simpan ke Redis
        if (post) {
            await redis.set(CACHE_KEY, JSON.stringify(post), { EX: CACHE_TTL.POST_DETAIL });
        }

        return post;
    } catch (error) {
        console.error("Error fetching post detail:", error);
        return null;
    }
}

/**
 * Fungsi helper untuk mengambil post berdasarkan slug
 * Menggunakan Redis Cache untuk menghindari query ID berulang.
 */
export async function getPostBySlug(siteId: string, slug: string): Promise<PostDetail | null> {
    const CACHE_KEY = `post:${siteId}:slug:${slug}`;

    try {
        // 1. Cek Cache (Full Post Object)
        const cachedData = await redis.get(CACHE_KEY);
        if (cachedData) {
            return JSON.parse(cachedData) as PostDetail;
        }

        // 2. Cache Miss: Cari ID dulu (karena API butuh ID)
        // Note: Kita tidak cache query ID ini secara terpisah karena kita akan cache hasil akhirnya.
        const query = `SELECT id FROM post WHERE slug = '${slug}' AND site = ${siteId} LIMIT 1`;
        const [result] = await db.query(query, { slug, siteId });

        const posts = result as { id: string }[];
        const postId = posts?.[0]?.id;

        if (!postId) {
            console.warn(`Post not found for slug: ${slug}`);
            return null;
        }

        // 3. Ambil Detail (ini mungkin hit cache internal getPostDetail, tapi kita perlu simpan cache slug juga)
        const post = await getPostDetail(siteId, postId);

        // 4. Simpan ke Redis dengan key Slug
        if (post) {
            await redis.set(CACHE_KEY, JSON.stringify(post), { EX: CACHE_TTL.POST_DETAIL });
        }

        return post;
    } catch (error) {
        console.error("Error fetching post by slug:", error);
        return null;
    }
}