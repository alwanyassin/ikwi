// Import koneksi 'db' yang sudah diinisialisasi dari file Anda
import { db } from "./dto";
import { redis } from './redis'; // Pastikan path ini benar

// Definisikan tipe respon berdasarkan spesifikasi API SurrealDB Anda
// Ini akan memastikan tipe yang benar saat kita memproses data yang di-cache atau data baru.
export interface Site {
    id: string;
    title: string;
    name: string;
    description: string;
    domain: string;
    keyword: string;
    secretKey: string | null;
}

const SITE_CACHE_EXPIRATION_SECONDS = 60 * 60 * 24; // Cache selama 24 jam untuk data domain yang jarang berubah
const REFRESH_INTERVAL_SECONDS = 10 * 60; // Update background setiap 10 menit

async function backgroundUpdate(cacheKey: string, fetchFn: () => Promise<any>, isJson: boolean = true) {
    const lockKey = `${cacheKey}:revalidating`;
    const lastUpdateKey = `${cacheKey}:last_update`;

    // Try to acquire a lock to avoid concurrent updates (30 seconds lock)
    const acquired = await redis.set(lockKey, 'true', { EX: 30, NX: true });
    if (!acquired) return;

    try {
        console.log(`[Background Update] Memulai update untuk ${cacheKey}`);
        const data = await fetchFn();
        if (data) {
            const value = isJson ? JSON.stringify(data) : data;
            await redis.set(cacheKey, value, { EX: SITE_CACHE_EXPIRATION_SECONDS });
            await redis.set(lastUpdateKey, Date.now().toString(), { EX: SITE_CACHE_EXPIRATION_SECONDS });
            console.log(`[Background Update] Berhasil update cache untuk ${cacheKey}`);
        }
    } catch (error) {
        console.error(`[Background Update] Gagal update cache untuk ${cacheKey}:`, error);
    } finally {
        await redis.del(lockKey);
    }
}
/**
 * Mengambil Site ID berdasarkan HOSTNAME yang diatur di Environment Variable (.env) 
 * dan menggunakan Redis Cache.
 * * Fungsi ini tidak memerlukan argumen karena membaca langsung dari process.env.
 * * @returns Promise<string | null> Site ID (e.g., 'site:17rbiobwgaobothn1u5j')
 */
export async function getSiteIdByHostname(domain: string): Promise<string | null> {

    // Ambil HOSTNAME dari environment variable
    // const hostname = import.meta.env.DOMAIN;

    if (!domain) {
        console.error("ENVIRONMENT ERROR: HOSTNAME environment variable tidak diatur di .env atau process.env.");
        return null;
    }

    const CACHE_KEY = `site:id:${domain}`;
    const LAST_UPDATE_KEY = `${CACHE_KEY}:last_update`;

    const fetchFromDB = async () => {
        const result = await db.function("fn::api_get_site_by_domain", [domain]);
        return result?.id?.id ? 'site:' + result.id.id : null;
    };

    try {
        // 1. Cek Cache
        const cachedId = await redis.get(CACHE_KEY);
        if (cachedId) {
            console.log(`[Site Cache Hit] ID ditemukan di Redis untuk ${domain}`);
            
            // Trigger background update jika sudah lebih dari 10 menit
            const lastUpdate = await redis.get(LAST_UPDATE_KEY);
            const now = Date.now();
            if (!lastUpdate || (now - parseInt(lastUpdate)) > REFRESH_INTERVAL_SECONDS * 1000) {
                backgroundUpdate(CACHE_KEY, fetchFromDB, false);
            }
            
            return cachedId;
        }

        // 2. Cache Miss: Ambil dari SurrealDB
        console.log(`[Site Cache Miss] Mengambil Site data dari SurrealDB untuk ${domain}`);

        const siteId = await fetchFromDB();

        if (siteId) {
            // 3. Simpan ID ke Redis
            await redis.set(CACHE_KEY, siteId, { EX: SITE_CACHE_EXPIRATION_SECONDS });
            await redis.set(LAST_UPDATE_KEY, Date.now().toString(), { EX: SITE_CACHE_EXPIRATION_SECONDS });
            console.log(`[Site Cache Set] ID disimpan di Redis: ${siteId}`);

            return siteId;
        }

        console.warn(`Site ID tidak ditemukan di SurrealDB untuk HOSTNAME: ${domain}`);
        return null;

    } catch (error) {
        console.error("Error fetching Site ID from SurrealDB:", error);
        return null;
    }
}

export async function getSiteIdByField(hostname: string, field: string): Promise<any | null> {

    if (!hostname) {
        console.error("ENVIRONMENT ERROR: HOSTNAME environment variable tidak diatur di .env atau process.env.");
        return null;
    }

    const CACHE_KEY = `site:id:${hostname}:${field}`;
    const LAST_UPDATE_KEY = `${CACHE_KEY}:last_update`;

    const fetchFromDB = async () => {
        return await db.function("fn::api_get_site_by_field", [hostname, field]);
    };

    try {
        // 1. Cek Cache
        const cachedResult = await redis.get(CACHE_KEY);
        if (cachedResult) {
            console.log(`[Site Cache Hit] Data ditemukan di Redis untuk ${hostname} dan field ${field}`);
            
            // Trigger background update jika sudah lebih dari 10 menit
            const lastUpdate = await redis.get(LAST_UPDATE_KEY);
            const now = Date.now();
            if (!lastUpdate || (now - parseInt(lastUpdate)) > REFRESH_INTERVAL_SECONDS * 1000) {
                backgroundUpdate(CACHE_KEY, fetchFromDB, true);
            }
            
            return JSON.parse(cachedResult);
        }

        // 2. Cache Miss: Ambil dari SurrealDB
        console.log(`[Site Cache Miss] Mengambil Site data dari SurrealDB untuk ${hostname}`);

        const result = await fetchFromDB();

        if (result) {
            // 3. Simpan data ke Redis
            await redis.set(CACHE_KEY, JSON.stringify(result), { EX: SITE_CACHE_EXPIRATION_SECONDS });
            await redis.set(LAST_UPDATE_KEY, Date.now().toString(), { EX: SITE_CACHE_EXPIRATION_SECONDS });
            console.log(`[Site Cache Set] Data disimpan di Redis untuk ${hostname}:${field}`);

            return result;
        }

        return null;

    } catch (error) {
        console.error("Error fetching Site data from SurrealDB:", error);
        return null;
    }
}

export async function getSiteIdByFields(hostname: string, fields: string[]): Promise<any | null> {

    if (!hostname) {
        console.error("ENVIRONMENT ERROR: HOSTNAME environment variable tidak diatur di .env atau process.env.");
        return null;
    }

    const CACHE_KEY = `site:id:${hostname}:${fields.join("_")}`;
    const LAST_UPDATE_KEY = `${CACHE_KEY}:last_update`;

    const fetchFromDB = async () => {
        return await db.function("fn::api_get_site_by_fields", [hostname, fields]);
    };

    try {
        // 1. Cek Cache
        const cachedResult = await redis.get(CACHE_KEY);
        if (cachedResult) {
            console.log(`[Site Cache Hit] Data ditemukan di Redis untuk ${hostname} dan fields ${fields}`);
            
            // Trigger background update jika sudah lebih dari 10 menit
            const lastUpdate = await redis.get(LAST_UPDATE_KEY);
            const now = Date.now();
            if (!lastUpdate || (now - parseInt(lastUpdate)) > REFRESH_INTERVAL_SECONDS * 1000) {
                backgroundUpdate(CACHE_KEY, fetchFromDB, true);
            }
            
            return JSON.parse(cachedResult);
        }

        // 2. Cache Miss: Ambil dari SurrealDB
        console.log(`[Site Cache Miss] Mengambil Site data dari SurrealDB untuk ${hostname}`);

        const result = await fetchFromDB();

        if (result) {
            // 3. Simpan data ke Redis
            await redis.set(CACHE_KEY, JSON.stringify(result), { EX: SITE_CACHE_EXPIRATION_SECONDS });
            await redis.set(LAST_UPDATE_KEY, Date.now().toString(), { EX: SITE_CACHE_EXPIRATION_SECONDS });
            console.log(`[Site Cache Set] Data disimpan di Redis untuk ${hostname}:multi-fields`);

            return result;
        }

        return null;

    } catch (error) {
        console.error("Error fetching Site data from SurrealDB:", error);
        return null;
    }
}