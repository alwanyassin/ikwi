import { db } from "./dto";
import { serializeObject } from "@/utils/db";
import { redis } from "./redis";

const CACHE_TTL = {
  MEMBERS: 300, // 5 minutes
};

export interface Member {
  gender: string;
  id: string;
  image: string;
  membership: {
    company: {
      logo: string;
      name: string;
      type: string;
      website: string;
    };
    province: {
      id: string;
      name: string;
    };
    city: {
      id: string;
      name: string;
    };
    education: string;
    end: Date;
    profession: string;
    start: Date;
    status: string;
  };
  name: string;
  end: Date;
  type: string;
  profession: string;
  membershipId: string;
  memberType: string;
  ukwId: string;
}

export async function getMembers(
  searchQuery: string | null = null,
  offset: number = 0,
  limit: number = 20,
  provinceName: string | null = null,
  regencyName: string | null = null
): Promise<Member[]> {
  const CACHE_KEY = `members:search:${searchQuery || "all"}:${provinceName || "all"}:${regencyName || "all"}:${offset}:${limit}`;

  try {
    // 1. Check Cache
    const cachedData = await redis.get(CACHE_KEY);
    if (cachedData) {
      return JSON.parse(cachedData) as Member[];
    }

    // 2. Cache Miss: Fetch from DB using direct query for flexibility
    let query = `SELECT * FROM member WHERE type::is::string(name)`;
    const queryParams: any = { limit: limit, start: offset };

    if (searchQuery) {
      query += ` AND type::is::string(name) AND string::lowercase(name) CONTAINS string::lowercase($searchQuery)`;
      queryParams.searchQuery = searchQuery;
    }

    if (provinceName) {
      query += ` AND province.name = $provinceName`;
      queryParams.provinceName = provinceName;
    }

    if (regencyName) {
      query += ` AND regency.name = $regencyName`;
      queryParams.regencyName = regencyName;
    }

    query += ` ORDER BY name ASC LIMIT $limit START $start FETCH membership, membership.company`;

    const [result] = await db.query(query, queryParams);

    // Result from db.query is an array of results for each statement.
    // We only have one statement, so result[0] is what we want (but checks are needed).
    // In @repo/db (surrealdb.js), query returns Result[].

    // Safety check for result structure
    // @ts-ignore - The type definition for query result might vary, but runtime it's an array
    const rawMembers = result && result.status === "OK" ? result.result : result;

    // If rawMembers is null or undefined (e.g. no results) make it empty array
    const membersList = Array.isArray(rawMembers) ? rawMembers : (rawMembers ? [rawMembers] : []);
    const members = serializeObject(membersList) as Member[];

    // 3. Set Cache
    if (members) {
      await redis.set(CACHE_KEY, JSON.stringify(members), {
        EX: CACHE_TTL.MEMBERS,
      });
    }

    return members;
  } catch (error) {
    console.error("Error fetching members:", error);
    return [];
  }
}

export async function getMemberDetail(memberId: string): Promise<Member | null> {
  const CACHE_KEY = `member:detail:${memberId}`;

  try {
    // 1. Check Cache
    const cachedData = await redis.get(CACHE_KEY);
    if (cachedData) {
      return JSON.parse(cachedData) as Member;
    }

    // 2. Cache Miss: Fetch from DB
    const result = await db.function("fn::api_get_member", [memberId]);
    const rawMember = Array.isArray(result) ? result[0] : result;
    const member = serializeObject(rawMember) as Member;

    // 3. Set Cache
    if (member) {
      await redis.set(CACHE_KEY, JSON.stringify(member), {
        EX: CACHE_TTL.MEMBERS,
      });
    }

    return member;
  } catch (error) {
    console.error("Error fetching member detail:", error);
    return null;
  }
}
