import { db } from "./dto";
import { serializeObject } from "@/utils/db";
import { redis } from "./redis";

const CACHE_TTL = {
  ORGANIZATION_ADMINS: 300, // 5 minutes
};

export interface OrganizationAdministrator {
  createdAt: Date;
  endDate: Date | null;
  id: string;
  isActive: boolean;
  member: {
    company: string;
    id: string;
    image: string | null;
    name: string;
    facebook?: string | null;
    instagram?: string | null;
    twitter?: string | null;
    linkedin?: string | null;
  };
  organization: string;
  position: {
    id: string;
    level: number;
    name: string;
    order: number;
  };
  startDate: Date;
  updatedAt: Date;
}

/**
 * Fetch organization administrators from SurrealDB using fn::api_get_organization_administrators
 * Uses Redis caching.
 */
export async function getOrganizationAdministrators(
  siteId: string
): Promise<OrganizationAdministrator[]> {
  const CACHE_KEY = `organization_admins:${siteId}`;

  try {
    // 1. Check Cache
    const cachedData = await redis.get(CACHE_KEY);
    if (cachedData) {
      return JSON.parse(cachedData) as OrganizationAdministrator[];
    }

    // 2. Cache Miss: Fetch from DB
    const result = await db.function("fn::api_get_organization_administrators", [
      siteId,
    ]);

    // Handle potential array wrapping and serialize
    const rawData = Array.isArray(result) ? result : [result];
    // Flatten if it's nested array (common in some surreal responses) but usually function returns array directly
    const flatData = rawData.flat();

    const admins = serializeObject(flatData) as OrganizationAdministrator[];

    // 3. Set Cache
    if (admins && admins.length > 0) {
      await redis.set(CACHE_KEY, JSON.stringify(admins), {
        EX: CACHE_TTL.ORGANIZATION_ADMINS,
      });
    }

    return admins;
  } catch (error) {
    console.error("Error fetching organization administrators:", error);

    // Fallback to DB
    try {
      const result = await db.function("fn::api_get_organization_administrators", [
        siteId,
      ]);
      const rawData = Array.isArray(result) ? result : [result];
      return serializeObject(rawData.flat()) as OrganizationAdministrator[];
    } catch (dbError) {
      console.error("Fallback DB fetch failed:", dbError);
      return [];
    }
  }
}
