import { type ConnectionStatus, Surreal } from "surrealdb";

export interface DatabaseConfig {
  url: string;
  namespace: string;
  database: string;
  auth: {
    username: string;
    password: string;
  };
}

// Define the default database configuration
const DEFAULT_CONFIG: DatabaseConfig = {
  url: "http://127.0.0.1:8000/rpc",
  namespace: "better_auth",
  database: "better_auth",
  auth: {
    username: "root",
    password: "root",
  },
};

declare global {
  var _surreal: Surreal | undefined;
  var surrealConnectionPromise: Promise<Surreal> | undefined;
}

// Connection timeout in milliseconds
const CONNECTION_TIMEOUT = 10000; // 10 seconds
const MAX_RETRIES = 3;
const RETRY_DELAY = 1000; // 1 second

// Create a new Surreal instance with proper engine
const createSurrealInstance = () => {
  const db = new Surreal();
  return db;
};

const surreal = globalThis._surreal || createSurrealInstance();

// Helper function to wait with timeout
const withTimeout = <T>(promise: Promise<T>, timeoutMs: number): Promise<T> => {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`Operation timed out after ${timeoutMs}ms`)), timeoutMs),
    ),
  ]);
};

// Helper function to sleep
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Retry function with exponential backoff
const retryWithBackoff = async <T>(
  fn: () => Promise<T>,
  maxRetries: number = MAX_RETRIES,
  baseDelay: number = RETRY_DELAY,
): Promise<T> => {
  let lastError: Error;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error as Error;

      if (attempt === maxRetries) {
        throw lastError;
      }

      const delay = baseDelay * Math.pow(2, attempt);
      console.warn(`Connection attempt ${attempt + 1} failed, retrying in ${delay}ms...`, error);
      await sleep(delay);
    }
  }

  throw lastError!;
};

// Connection event handlers
const setupConnectionEventHandlers = (db: Surreal) => {
  // Handle connection close event
  db.subscribe("disconnected", () => {
    console.warn("SurrealDB connection closed unexpectedly");
    // Clear the connection promise to allow reconnection
    globalThis.surrealConnectionPromise = undefined;
  });

  // Handle connection error event
  db.subscribe("error", (error: Error) => {
    console.error("SurrealDB connection error:", error);
    // Clear the connection promise to allow reconnection
    globalThis.surrealConnectionPromise = undefined;
  });
};

export const connectSurreal = async ({ config }: { config: DatabaseConfig }): Promise<Surreal> => {
  // If there's already a connection promise in progress, wait for it
  if (globalThis.surrealConnectionPromise) {
    try {
      const existingConnection = await globalThis.surrealConnectionPromise;
      // Verify the connection is still healthy
      if (surreal.status === "connected") {
        try {
          await withTimeout(surreal.query("INFO FOR DB"), 3000);
          return existingConnection;
        } catch (error) {
          console.warn("Connection from promise is unhealthy, will reconnect...", error);
          globalThis.surrealConnectionPromise = undefined;
        }
      }
    } catch (error) {
      // If the previous connection failed, clear it and try again
      console.warn("Previous connection promise failed:", error);
      globalThis.surrealConnectionPromise = undefined;
    }
  }

  // Check if already connected and connection is healthy
  if (surreal.status === "connected") {
    try {
      // Test the connection with a simple query
      await withTimeout(surreal.query("INFO FOR DB"), 3000);
      return surreal;
    } catch (error) {
      console.warn("Existing connection is unhealthy, reconnecting...", error);
      // Connection is unhealthy, force close and reconnect
      try {
        await withTimeout(surreal.close(), 2000).catch(() => { });
      } catch (closeError) {
        console.warn("Error closing unhealthy connection:", closeError);
      }
      globalThis.surrealConnectionPromise = undefined;
    }
  }

  // Create connection promise to prevent multiple simultaneous connections
  globalThis.surrealConnectionPromise = retryWithBackoff(async () => {
    // Close any existing connection first
    if (surreal.status !== "disconnected") {
      try {
        console.log("Closing existing connection before reconnecting...");
        await withTimeout(surreal.close(), 3000);
        // Wait a bit for the connection to fully close
        await sleep(500);
      } catch (error) {
        console.warn("Error closing existing connection:", error);
      }
    }

    console.log(`Connecting to SurrealDB at ${config.url}...`);

    // Connect with timeout - don't pass auth in connect options for WebSocket
    await withTimeout(surreal.connect(config.url), CONNECTION_TIMEOUT);

    // Verify connection is established
    if (surreal.status !== "connected") {
      throw new Error("Connection established but status is not Connected");
    }

    // Explicitly sign in after connection is established
    console.log("Signing in to SurrealDB...");
    await withTimeout(surreal.signin({
      username: config.auth.username,
      password: config.auth.password,
    }), CONNECTION_TIMEOUT);

    // Explicitly set namespace and database
    await withTimeout(surreal.use({
      namespace: config.namespace,
      database: config.database,
    }), CONNECTION_TIMEOUT);

    // Setup event handlers for automatic reconnection
    setupConnectionEventHandlers(surreal);

    console.log("Successfully connected and authenticated to SurrealDB");
    return surreal;
  });

  try {
    const result = await globalThis.surrealConnectionPromise;

    if (process.env.NODE_ENV !== "production") {
      globalThis._surreal = surreal;
    }

    return result;
  } catch (error) {
    globalThis.surrealConnectionPromise = undefined;
    console.error("Failed to connect to SurrealDB after all retries:", error);
    throw error;
  }
};


// Graceful shutdown function
export const closeSurrealConnection = async (): Promise<void> => {
  try {
    if (surreal.status === "connected") {
      await withTimeout(surreal.close(), 5000);
      console.log("SurrealDB connection closed gracefully");
    }
  } catch (error) {
    console.error("Error closing SurrealDB connection:", error);
  } finally {
    globalThis._surreal = undefined;
    globalThis.surrealConnectionPromise = undefined;
  }
};

// Connection status getter
export const getSurrealStatus = (): ConnectionStatus => {
  return surreal.status;
};

// Enhanced query wrapper with automatic reconnection
export const querySurreal = async <T extends unknown[] = any[]>(
  query: string,
  bindings?: Record<string, any>,
  config?: DatabaseConfig, // Optional custom database connection
): Promise<T> => {
  let db: Surreal;
  let retries = 0;
  const maxRetries = MAX_RETRIES;

  // Use provided config or default config
  const dbConfig = config || DEFAULT_CONFIG;

  while (retries <= maxRetries) {
    try {
      // Use custom database connection if provided, otherwise use default connection
      db = await connectSurreal({ config: dbConfig });
      const result = await withTimeout(db.query<T>(query, bindings), CONNECTION_TIMEOUT);
      return result as T;
    } catch (error) {
      retries++;

      // Check if it's a connection-related error
      const isConnectionError =
        error instanceof Error &&
        (error.message.includes("timed out") ||
          error.message.includes("connection") ||
          error.message.includes("socket") ||
          error.message.includes("closed") ||
          error.message.includes("unavailable") ||
          error.message.includes("dropped") ||
          surreal.status !== "connected");

      if (!isConnectionError) {
        // Non-connection error, don't retry
        throw error;
      }

      console.warn(
        `Connection issue detected (${error.message}), attempt ${retries}/${maxRetries + 1}`,
      );

      // Force close the existing connection and clear the promise
      try {
        if (surreal.status !== "disconnected") {
          await withTimeout(surreal.close(), 2000).catch(() => { });
        }
      } catch (closeError) {
        console.warn("Error closing connection during retry:", closeError);
      }

      globalThis.surrealConnectionPromise = undefined;

      if (retries > maxRetries) {
        throw error;
      }

      // Wait before retrying with exponential backoff
      await sleep(RETRY_DELAY * Math.pow(2, retries - 1));
    }
  }

  throw new Error("Max retries exceeded");
};

// Process cleanup handlers
if (typeof process !== "undefined") {
  process.on("SIGINT", async () => {
    console.log("Received SIGINT, closing SurrealDB connection...");
    await closeSurrealConnection();
    process.exit(0);
  });

  process.on("SIGTERM", async () => {
    console.log("Received SIGTERM, closing SurrealDB connection...");
    await closeSurrealConnection();
    process.exit(0);
  });

  process.on("beforeExit", async () => {
    await closeSurrealConnection();
  });
}

export { surreal };
