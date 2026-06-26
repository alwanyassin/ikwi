import { type DatabaseConfig, SurrealOperations } from "@/utils/db";

export const db = SurrealOperations({
    url: import.meta.env.SURREAL_ENDPOINT || "",
    database: import.meta.env.SURREAL_DATABASE || "",
    namespace: import.meta.env.SURREAL_NAMESPACE || "",
    auth: {
        username: import.meta.env.SURREAL_USER || "",
        password: import.meta.env.SURREAL_PASSWORD || "",
    },
} as DatabaseConfig)