import { createClient } from "redis";

const redis = createClient({
  url: `redis://${import.meta.env.REDIS_HOST}:${import.meta.env.REDIS_PORT}`,
});

redis.on("error", (err) => console.log("Redis Client Error", err));

redis.connect().catch(console.error);

export { redis };
