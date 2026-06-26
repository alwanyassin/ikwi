import { db } from "./dto";
import { serializeObject } from "@/utils/db";
import { redis } from "./redis";

const CACHE_TTL = {
  REGIONS: 3600 * 24, // 24 hours (regions rarely change)
};

export interface Province {
  id: string;
  name: string;
}

export interface Regency {
  id: string;
  name: string;
  province: string;
}

export interface District {
  id: string;
  name: string;
  regency: string;
}

export interface Village {
  id: string;
  name: string;
  district: string;
}

export interface RegionResponse {
  provinces: Province[];
  regencies: Regency[];
  districts: District[];
  villages: Village[];
}

/**
 * Fetch regions from SurrealDB using fn::api_get_regions
 * Supports optional filtering by provinceId, regencyId, and districtId.
 * Uses Redis caching.
 */
export async function getRegions(
  provinceId: string | null = null,
  regencyId: string | null = null,
  districtId: string | null = null
): Promise<RegionResponse | null> {
  // Create a unique cache key based on the parameters
  const CACHE_KEY = `regions:${provinceId || "all"}:${regencyId || "all"}:${districtId || "all"
    }`;

  try {
    // 1. Check Cache
    const cachedData = await redis.get(CACHE_KEY);
    if (cachedData) {
      return JSON.parse(cachedData) as RegionResponse;
    }

    // 2. Cache Miss: Fetch from DB
    // 2. Cache Miss: Fetch from DB
    const result = await db.function("fn::api_get_regions", [
      provinceId || null,
      regencyId || null,
      districtId || null,
    ]);

    // The result might be an array or object depending on how the function returns it.
    // Assuming it returns the object structure directly or wrapped in an array.
    // If wrapped in array (common in Surreal functions):
    const rawData = Array.isArray(result) ? result[0] : result;
    const data = serializeObject(rawData) as RegionResponse;

    // 3. Set Cache
    if (data) {
      await redis.set(CACHE_KEY, JSON.stringify(data), {
        EX: CACHE_TTL.REGIONS,
      });
    }

    return data;
  } catch (error) {
    console.error("Error fetching regions (Redis/Surreal):", error);

    // Fallback to DB
    try {
      const result = await db.function("fn::api_get_regions", [
        provinceId || null,
        regencyId || null,
        districtId || null,
      ]);
      return (Array.isArray(result) ? result[0] : result) as RegionResponse;
    } catch (dbError) {
      console.error("Fallback DB fetch failed:", dbError);
      return null;
    }
  }
}
