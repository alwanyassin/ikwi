import { db } from "./dto";
import { redis } from "./redis";

const CACHE_TTL = {
  RECENT_EVENTS: 300, // 5 minutes
  EVENT_DETAIL: 600, // 10 minutes
};

export interface Event {
  id: string;
  title: string;
  slug: string;
  start: Date;
  end: Date;
  image: string;
  location: string;
  site: {
    domain: string;
    id: string;
    name: string;
  };
  createdAt: Date;
}

export interface EventDetail extends Event {
  description: string;
  content: string;
  eventType: string;
  price: number | null;
  quota: number | null;
  speaker: string | null;
  status: string;
  tags: string;
  updatedAt: Date;
}

export async function getRecentEvents(
  siteId: string,
  offset: number = 0,
  limit: number = 4
): Promise<Event[]> {
  const CACHE_KEY = `events:recent:${siteId}:${offset}:${limit}`;

  try {
    // 1. Check Cache
    const cachedData = await redis.get(CACHE_KEY);
    if (cachedData) {
      return JSON.parse(cachedData) as Event[];
    }

    // 2. Cache Miss: Fetch from DB
    const result = await db.function("fn::api_get_recent_event", [
      siteId,
      offset,
      limit,
    ]);
    const events = result as Event[];

    // 3. Set Cache
    if (events) {
      await redis.set(CACHE_KEY, JSON.stringify(events), {
        EX: CACHE_TTL.RECENT_EVENTS,
      });
    }

    return events;
  } catch (error) {
    console.error("Error fetching recent events (Redis/Surreal):", error);
    // Fallback to DB
    try {
      const result = await db.function("fn::api_get_recent_event", [
        siteId,
        offset,
        limit,
      ]);
      return result as Event[];
    } catch (dbError) {
      console.error("Fallback DB fetch failed:", dbError);
      return [];
    }
  }
}

export async function getEventDetail(
  eventId: string
): Promise<EventDetail | null> {
  const CACHE_KEY = `event:detail:${eventId}`;

  try {
    // 1. Check Cache
    const cachedData = await redis.get(CACHE_KEY);
    if (cachedData) {
      return JSON.parse(cachedData) as EventDetail;
    }

    // 2. Cache Miss: Fetch from DB
    const result = await db.function("fn::api_get_event", [eventId]);
    const event = result as EventDetail;

    // 3. Set Cache
    if (event) {
      await redis.set(CACHE_KEY, JSON.stringify(event), {
        EX: CACHE_TTL.EVENT_DETAIL,
      });
    }

    return event;
  } catch (error) {
    console.error("Error fetching event detail (Redis/Surreal):", error);
    // Fallback to DB
    try {
      const result = await db.function("fn::api_get_event", [eventId]);
      return result as EventDetail;
    } catch (dbError) {
      console.error("Fallback DB fetch failed:", dbError);
      return null;
    }
  }
}
