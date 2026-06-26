/**
 * SurrealDB Operations Wrapper
 *
 * This module provides wrapper functions for all SurrealDB operations
 * using surreal.query() for consistency and better control.
 *
 * All operations have been converted from direct SurrealDB methods to query-based:
 * - surreal.create() → CREATE query
 * - surreal.update() → UPDATE query
 * - surreal.delete() → DELETE query
 * - surreal.select() → SELECT query
 * - surreal.insert() → INSERT query
 * - surreal.upsert() → UPSERT query
 *
 * Benefits of using query-based approach:
 * - Better error handling and debugging
 * - More consistent parameter binding
 * - Easier to customize and extend
 * - Better performance monitoring
 * - Unified logging and tracing
 *
 * All operations include automatic reconnection, timeout handling, and error recovery.
 */

import { querySurreal, connectSurreal, type DatabaseConfig } from "./surrealdb-client";

// Store custom configuration for different apps
let customConfig: {
  endpoint?: string;
  namespace?: string;
  database?: string;
  username?: string;
  password?: string;
} | null = null;

/**
 * Set custom SurrealDB configuration for the current app context
 * This allows different apps to use different database endpoints
 * @param config - Database configuration
 */
export function setSurrealConfig(config: {
  endpoint?: string;
  namespace?: string;
  database?: string;
  username?: string;
  password?: string;
}) {
  customConfig = config;
}

/**
 * Get current SurrealDB configuration
 * @returns Current configuration or null if using default
 */
export function getSurrealConfig() {
  return customConfig;
}

/**
 * Execute a raw SurrealQL query with optional custom configuration
 * @param query - SurrealQL query string
 * @param bindings - Query parameters
 * @param customDbConfig - Optional custom database configuration
 * @returns Query results
 */
export async function executeQueryWithConfig<T extends unknown[] = any[]>(
  query: string,
  bindings?: Record<string, any>,
  config?: DatabaseConfig
): Promise<T> {
  return await querySurreal<T>(query, bindings, config);
}

/**
 * Create a custom SurrealOperations instance with specific database configuration
 * This is useful for apps that need to use different database endpoints
 * @param customDbConfig - Custom database configuration
 * @returns SurrealOperations instance with custom configuration
 */
export function SurrealOperations(customDbConfig: DatabaseConfig) {
  return {

    // Override query functions to use custom configuration
    query: async <T extends unknown[] = any[]>(
      query: string,
      bindings?: Record<string, any>,
    ): Promise<T> => {
      return await executeQueryWithConfig<T>(query, bindings, customDbConfig);
    },

    transaction: async <T extends unknown[] = any[]>(
      queries: Array<{ query: string; bindings?: Record<string, any> }>,
    ): Promise<T> => {
      const transactionQueries = queries.map((q) => q.query);
      const transactionQuery = `
        BEGIN TRANSACTION;
        ${transactionQueries.join(";\n")};
        COMMIT TRANSACTION;
      `;

      // Merge all bindings
      const allBindings = queries.reduce((acc, q) => ({ ...acc, ...q.bindings }), {});

      return await executeQueryWithConfig<T>(transactionQuery, allBindings, customDbConfig);
    },

    // Override all other functions that use querySurreal internally
    create: async <T = any>(
      table: string,
      data?: Record<string, any>,
      id?: string,
    ): Promise<T> => {
      const targetTable = id ? `${table}:${id}` : table;

      if (data && Object.keys(data).length > 0) {
        const fields = Object.keys(data)
          .map((key) => `${key} = $${key}`)
          .join(", ");
        const query = `CREATE ${targetTable} SET ${fields}`;
        const result = await executeQueryWithConfig<T[][]>(query, data, customDbConfig);
        return result[0]?.[0] as T;
      } else {
        const query = `CREATE ${targetTable}`;
        const result = await executeQueryWithConfig<T[][]>(query, undefined, customDbConfig);
        return result[0]?.[0] as T;
      }
    },

    createMany: async <T = any>(
      table: string,
      dataArray: Record<string, any>[],
    ): Promise<T[]> => {
      if (!Array.isArray(dataArray) || dataArray.length === 0) {
        return [];
      }

      // Create queries for each record
      const queries = dataArray.map((data, index) => {
        const prefix = `record${index}_`;
        if (data && Object.keys(data).length > 0) {
          const fields = Object.keys(data)
            .map((key) => `${key} = $${prefix}${key}`)
            .join(", ");
          const query = `CREATE ${table} SET ${fields}, createAt = time::now(), updatedAt = time::now()`;
          const bindings: Record<string, any> = {};
          Object.keys(data).forEach((key) => {
            bindings[`${prefix}${key}`] = data[key];
          });
          return { query, bindings };
        } else {
          const query = `CREATE ${table}`;
          return { query, bindings: {} };
        }
      });

      // Execute all queries in a transaction for better performance
      const transactionQuery = `
        BEGIN TRANSACTION;
        ${queries.map((q) => q.query).join(";\n")};
        COMMIT TRANSACTION;
      `;

      // Merge all bindings
      const allBindings = queries.reduce((acc, q) => ({ ...acc, ...q.bindings }), {});

      try {
        const result = await executeQueryWithConfig<T[][]>(transactionQuery, allBindings, customDbConfig);
        // Flatten the result array
        return result.flat().filter((record: any) => record !== undefined) as T[];
      } catch (error) {
        // If transaction fails, fall back to individual inserts
        console.warn("Transaction failed, falling back to individual inserts:", error);
        const results = await Promise.all(
          queries.map(async (q) => {
            try {
              const result = await executeQueryWithConfig<T[][]>(q.query, q.bindings, customDbConfig);
              return result[0] || [];
            } catch (err) {
              console.error("Failed to create record:", err);
              return [];
            }
          }),
        );
        return results.flat();
      }
    },

    select: async <T = any>(
      target: string,
      where?: string,
      bindings?: Record<string, any>,
    ): Promise<T[]> => {
      const whereClause = where ? `WHERE ${where}` : "";
      const query = `SELECT * FROM ${target} ${whereClause}`;
      const result = await executeQueryWithConfig<T[][]>(query, bindings, customDbConfig);
      return result[0] || [];
    },

    update: async <T = any>(
      target: string,
      data: Record<string, any>,
      where?: string,
      bindings?: Record<string, any>,
    ): Promise<T[]> => {
      const fields = Object.keys(data)
        .map((key) => `${key} = $${key}`)
        .join(", ");
      const whereClause = where ? `WHERE ${where}` : "";
      const query = `UPDATE ${target} SET ${fields} ${whereClause}`;
      const result = await executeQueryWithConfig<T[][]>(query, { ...data, ...bindings }, customDbConfig);
      return result[0] || [];
    },

    merge: async <T = any>(
      target: string,
      data: Record<string, any>,
    ): Promise<T[]> => {
      const fields = Object.keys(data)
        .map((key) => `${key} = $${key}`)
        .join(", ");
      const query = `UPDATE ${target} MERGE { ${fields} }`;
      const result = await executeQueryWithConfig<T[][]>(query, data, customDbConfig);
      return result[0] || [];
    },

    delete: async <T = any>(
      target: string,
      where?: string,
      bindings?: Record<string, any>,
      returnBefore: boolean = false,
    ): Promise<T[]> => {
      const whereClause = where ? `WHERE ${where}` : "";
      const returnClause = returnBefore ? "RETURN BEFORE" : "";
      const query = `DELETE ${target} ${whereClause} ${returnClause}`;
      const result = await executeQueryWithConfig<T[][]>(query, bindings, customDbConfig);
      return result[0] || [];
    },

    insert: async <T = any>(
      table: string,
      data: Record<string, any> | Record<string, any>[],
    ): Promise<T[]> => {
      const query = `INSERT INTO ${table} $data`;
      const result = await executeQueryWithConfig<T[][]>(query, { data }, customDbConfig);
      return result[0] || [];
    },

    upsert: async <T = any>(
      target: string,
      data: Record<string, any>,
    ): Promise<T[]> => {
      const fields = Object.keys(data)
        .map((key) => `${key} = $${key}`)
        .join(", ");
      const query = `UPSERT ${target} SET ${fields}`;
      const result = await executeQueryWithConfig<T[][]>(query, data, customDbConfig);
      return result[0] || [];
    },

    get: async <T = any>(recordId: string): Promise<T | null> => {
      try {
        const result = await executeQueryWithConfig<T[][]>(`SELECT * FROM ${recordId}`, undefined, customDbConfig);
        return result[0]?.[0] || null;
      } catch (error) {
        return null;
      }
    },

    exists: async (recordId: string): Promise<boolean> => {
      try {
        const query = `SELECT count() > 0 as exists FROM ${recordId} GROUP ALL`;
        const result = await executeQueryWithConfig<[{ exists: boolean }[]]>(query, undefined, customDbConfig);
        return result[0]?.[0]?.exists || false;
      } catch (error) {
        return false;
      }
    },

    count: async (
      table: string,
      where?: string,
      bindings?: Record<string, any>,
    ): Promise<number> => {
      const whereClause = where ? `WHERE ${where}` : "";
      const query = `SELECT count() as total FROM ${table} ${whereClause} GROUP ALL`;
      const result = await executeQueryWithConfig<[{ total: number }[]]>(query, bindings, customDbConfig);
      return result[0]?.[0]?.total || 0;
    },

    paginate: async <T = any>(
      table: string,
      options: {
        page?: number;
        limit?: number;
        where?: string;
        orderBy?: string;
        select?: string;
        bindings?: Record<string, any>;
      } = {},
    ): Promise<{
      data: T[];
      total: number;
      page: number;
      limit: number;
      totalPages: number;
    }> => {
      const { page = 1, limit = 10, where = "", orderBy = "", select = "*", bindings = {} } = options;

      const offset = (page - 1) * limit;
      const whereClause = where ? `WHERE ${where}` : "";
      const orderClause = orderBy ? `ORDER BY ${orderBy}` : "";

      // Get data and count in parallel
      const dataQuery = `
        SELECT ${select} FROM ${table} 
        ${whereClause} 
        ${orderClause} 
        LIMIT ${limit} 
        START ${offset}
      `;

      const countQuery = `
        SELECT count() as total FROM ${table} ${whereClause} GROUP ALL
      `;

      const [dataResult, countResult] = await Promise.all([
        executeQueryWithConfig<T[][]>(dataQuery, bindings, customDbConfig),
        executeQueryWithConfig<[{ total: number }[]]>(countQuery, bindings, customDbConfig),
      ]);

      const data = dataResult[0] || [];
      const total = countResult[0]?.[0]?.total || 0;
      const totalPages = Math.ceil(total / limit);

      return {
        data,
        total,
        page,
        limit,
        totalPages,
      };
    },

    search: async <T = any>(
      table: string,
      searchTerm: string,
      fields: string[],
      options: {
        limit?: number;
        where?: string;
        orderBy?: string;
        bindings?: Record<string, any>;
      } = {},
    ): Promise<T[]> => {
      const { limit = 50, where = "", orderBy = "", bindings = {} } = options;

      const searchConditions = fields
        .map((field) => `string::lowercase(${field}) CONTAINS string::lowercase($searchTerm)`)
        .join(" OR ");

      const whereClause = where
        ? `WHERE (${searchConditions}) AND (${where})`
        : `WHERE (${searchConditions})`;

      const orderClause = orderBy ? `ORDER BY ${orderBy}` : "";

      const query = `
        SELECT * FROM ${table} 
        ${whereClause} 
        ${orderClause} 
        LIMIT ${limit}
      `;

      const result = await executeQueryWithConfig<T[][]>(query, { searchTerm, ...bindings }, customDbConfig);
      return result[0] || [];
    },

    batch: async <T = any>(
      operations: Array<{
        type: "create" | "select" | "update" | "delete" | "insert" | "upsert";
        target: string;
        data?: Record<string, any> | Record<string, any>[];
        where?: string;
        bindings?: Record<string, any>;
      }>,
    ): Promise<T[]> => {
      const queries = operations.map((op, index) => {
        const prefix = `op${index}_`;
        let query = "";
        let bindings: Record<string, any> = {};

        switch (op.type) {
          case "create":
            if (op.data && typeof op.data === "object" && !Array.isArray(op.data)) {
              const dataObj = op.data as Record<string, any>;
              const fields = Object.keys(dataObj)
                .map((key) => `${key} = $${prefix}${key}`)
                .join(", ");
              query = `CREATE ${op.target} SET ${fields}`;
              Object.keys(dataObj).forEach((key) => {
                bindings[`${prefix}${key}`] = dataObj[key];
              });
            } else {
              query = `CREATE ${op.target}`;
            }
            break;
          case "select":
            const whereClause = op.where ? `WHERE ${op.where}` : "";
            query = `SELECT * FROM ${op.target} ${whereClause}`;
            if (op.bindings) {
              Object.keys(op.bindings).forEach((key) => {
                bindings[`${prefix}${key}`] = op.bindings![key];
              });
            }
            break;
          case "update":
            if (op.data && typeof op.data === "object" && !Array.isArray(op.data)) {
              const dataObj = op.data as Record<string, any>;
              const fields = Object.keys(dataObj)
                .map((key) => `${key} = $${prefix}${key}`)
                .join(", ");
              const whereClause = op.where ? `WHERE ${op.where}` : "";
              query = `UPDATE ${op.target} SET ${fields} ${whereClause}`;
              Object.keys(dataObj).forEach((key) => {
                bindings[`${prefix}${key}`] = dataObj[key];
              });
            }
            break;
          case "delete":
            const deleteWhereClause = op.where ? `WHERE ${op.where}` : "";
            query = `DELETE ${op.target} ${deleteWhereClause}`;
            if (op.bindings) {
              Object.keys(op.bindings).forEach((key) => {
                bindings[`${prefix}${key}`] = op.bindings![key];
              });
            }
            break;
          case "insert":
            query = `INSERT INTO ${op.target} $${prefix}data`;
            bindings[`${prefix}data`] = op.data;
            break;
          case "upsert":
            if (op.data && typeof op.data === "object" && !Array.isArray(op.data)) {
              const dataObj = op.data as Record<string, any>;
              const fields = Object.keys(dataObj)
                .map((key) => `${key} = $${prefix}${key}`)
                .join(", ");
              query = `UPSERT ${op.target} SET ${fields}`;
              Object.keys(dataObj).forEach((key) => {
                bindings[`${prefix}${key}`] = dataObj[key];
              });
            }
            break;
          default:
            throw new Error(`Unsupported operation type: ${op.type}`);
        }

        return { query, bindings };
      });

      const batchQuery = queries.map((q) => q.query).join(";\n") + ";";
      const allBindings = queries.reduce((acc, q) => ({ ...acc, ...q.bindings }), {});

      return await executeQueryWithConfig<T[]>(batchQuery, allBindings, customDbConfig);
    },

    info: async <T = any>(target: "DB" | "NS" | string): Promise<T> => {
      const query =
        target === "DB" ? "INFO FOR DB" : target === "NS" ? "INFO FOR NS" : `INFO FOR TABLE ${target}`;

      const result = await executeQueryWithConfig<T[]>(query, undefined, customDbConfig);
      return result[0] as T;
    },

    relate: async <T = any>(
      from: string,
      relation: string,
      to: string,
      data?: Record<string, any>,
    ): Promise<T[]> => {
      const setClause = data
        ? "SET " +
        Object.keys(data)
          .map((key) => `${key} = $${key}`)
          .join(", ")
        : "";

      const query = `RELATE ${from}->${relation}->${to} ${setClause}`;
      const result = await executeQueryWithConfig<T[][]>(query, data, customDbConfig);
      return result[0] || [];
    },

    // Function operations
    function: async <T = any>(functionName: string, ...args: any[]): Promise<T> => {
      // If the first argument is an array and it's the only argument, spread it
      let actualArgs: any[];
      if (args.length === 1 && Array.isArray(args[0])) {
        actualArgs = args[0];
      } else {
        actualArgs = args;
      }

      const argsList = actualArgs.map((_, index) => `$arg${index}`).join(", ");
      const query = `RETURN ${functionName}(${argsList})`;

      const bindings: Record<string, any> = {};
      actualArgs.forEach((arg, index) => {
        bindings[`arg${index}`] = arg;
      });

      const result = await executeQueryWithConfig<T[]>(query, bindings, customDbConfig);
      return result[0] as T;
    },

    executeFunction: async <T = any>(
      functionCall: string,
      bindings?: Record<string, any>,
    ): Promise<T> => {
      const query = `RETURN ${functionCall}`;
      const result = await executeQueryWithConfig<T[]>(query, bindings, customDbConfig);
      return result[0] as T;
    },

    functionExists: async (functionName: string): Promise<boolean> => {
      try {
        const info = await executeQueryWithConfig<any>("INFO FOR DB", undefined, customDbConfig);
        return info?.functions && functionName in info.functions;
      } catch (error) {
        return false;
      }
    }
  };
}

/**
 * Create a new record using SurrealQL CREATE statement
 * @param table - Table name
 * @param data - Data to insert
 * @param id - Optional specific ID
 * @returns Created record
 */
export async function createRecord<T = any>(
  table: string,
  data?: Record<string, any>,
  id?: string,
): Promise<T> {
  const targetTable = id ? `${table}:${id}` : table;

  if (data && Object.keys(data).length > 0) {
    const fields = Object.keys(data)
      .map((key) => `${key} = $${key}`)
      .join(", ");
    const query = `CREATE ${targetTable} SET ${fields}`;
    const result = await querySurreal<T[][]>(query, data);
    return result[0]?.[0] as T;
  } else {
    const query = `CREATE ${targetTable}`;
    const result = await querySurreal<T[][]>(query);
    return result[0]?.[0] as T;
  }
}

/**
 * Create multiple records using SurrealQL CREATE statement
 * @param table - Table name
 * @param dataArray - Array of data objects to insert
 * @returns Created records
 */
export async function createManyRecords<T = any>(
  table: string,
  dataArray: Record<string, any>[],
): Promise<T[]> {
  if (!Array.isArray(dataArray) || dataArray.length === 0) {
    return [];
  }

  // Create queries for each record
  const queries = dataArray.map((data, index) => {
    const prefix = `record${index}_`;
    if (data && Object.keys(data).length > 0) {
      const fields = Object.keys(data)
        .map((key) => `${key} = $${prefix}${key}`)
        .join(", ");
      const query = `CREATE ${table} SET ${fields}, createAt = time::now(), updatedAt = time::now()`;
      const bindings: Record<string, any> = {};
      Object.keys(data).forEach((key) => {
        bindings[`${prefix}${key}`] = data[key];
      });
      return { query, bindings };
    } else {
      const query = `CREATE ${table}`;
      return { query, bindings: {} };
    }
  });

  // Execute all queries in a transaction for better performance
  const transactionQuery = `
        BEGIN TRANSACTION;
        ${queries.map((q) => q.query).join(";\n")};
        COMMIT TRANSACTION;
    `;

  // Merge all bindings
  const allBindings = queries.reduce((acc, q) => ({ ...acc, ...q.bindings }), {});

  try {
    const result = await querySurreal<T[][]>(transactionQuery, allBindings);
    // Flatten the result array
    return result.flat().filter((record: any) => record !== undefined) as T[];
  } catch (error) {
    // If transaction fails, fall back to individual inserts
    console.warn("Transaction failed, falling back to individual inserts:", error);
    const results = await Promise.all(
      queries.map(async (q) => {
        try {
          const result = await querySurreal<T[][]>(q.query, q.bindings);
          return result[0] || [];
        } catch (err) {
          console.error("Failed to create record:", err);
          return [];
        }
      }),
    );
    return results.flat();
  }
}

/**
 * Select records using SurrealQL SELECT statement
 * @param target - Table name or specific record ID
 * @param where - Optional WHERE clause
 * @param bindings - Optional query bindings
 * @returns Selected records
 */
export async function selectRecords<T = any>(
  target: string,
  where?: string,
  bindings?: Record<string, any>,
): Promise<T[]> {
  const whereClause = where ? `WHERE ${where}` : "";
  const query = `SELECT * FROM ${target} ${whereClause}`;
  const result = await querySurreal<T[][]>(query, bindings);
  return result[0] || [];
}

/**
 * Update records using SurrealQL UPDATE statement
 * @param target - Table name or specific record ID
 * @param data - Data to update
 * @param where - Optional WHERE clause for conditional updates
 * @param bindings - Optional additional bindings
 * @returns Updated records
 */
export async function updateRecord<T = any>(
  target: string,
  data: Record<string, any>,
  where?: string,
  bindings?: Record<string, any>,
): Promise<T[]> {
  const fields = Object.keys(data)
    .map((key) => `${key} = $${key}`)
    .join(", ");
  const whereClause = where ? `WHERE ${where}` : "";
  const query = `UPDATE ${target} SET ${fields} ${whereClause}`;
  const result = await querySurreal<T[][]>(query, { ...data, ...bindings });
  return result[0] || [];
}

/**
 * Merge data into records using SurrealQL MERGE statement
 * @param target - Table name or specific record ID
 * @param data - Data to merge
 * @returns Merged records
 */
export async function mergeRecord<T = any>(
  target: string,
  data: Record<string, any>,
): Promise<T[]> {
  const fields = Object.keys(data)
    .map((key) => `${key} = $${key}`)
    .join(", ");
  const query = `UPDATE ${target} MERGE { ${fields} }`;
  const result = await querySurreal<T[][]>(query, data);
  return result[0] || [];
}

/**
 * Delete records using SurrealQL DELETE statement
 * @param target - Table name or specific record ID
 * @param where - Optional WHERE clause
 * @param bindings - Optional query bindings
 * @param returnBefore - Whether to return deleted records
 * @returns Deleted records (if returnBefore is true)
 */
export async function deleteRecord<T = any>(
  target: string,
  where?: string,
  bindings?: Record<string, any>,
  returnBefore: boolean = false,
): Promise<T[]> {
  const whereClause = where ? `WHERE ${where}` : "";
  const returnClause = returnBefore ? "RETURN BEFORE" : "";
  const query = `DELETE ${target} ${whereClause} ${returnClause}`;
  const result = await querySurreal<T[][]>(query, bindings);
  return result[0] || [];
}

/**
 * Insert records using SurrealQL INSERT statement
 * @param table - Table name
 * @param data - Data to insert (single record or array)
 * @returns Inserted records
 */
export async function insertRecords<T = any>(
  table: string,
  data: Record<string, any> | Record<string, any>[],
): Promise<T[]> {
  const query = `INSERT INTO ${table} $data`;
  const result = await querySurreal<T[][]>(query, { data });
  return result[0] || [];
}

/**
 * Upsert records using SurrealQL UPSERT statement
 * @param target - Table name or specific record ID
 * @param data - Data to upsert
 * @returns Upserted records
 */
export async function upsertRecord<T = any>(
  target: string,
  data: Record<string, any>,
): Promise<T[]> {
  const fields = Object.keys(data)
    .map((key) => `${key} = $${key}`)
    .join(", ");
  const query = `UPSERT ${target} SET ${fields}`;
  const result = await querySurreal<T[][]>(query, data);
  return result[0] || [];
}

/**
 * Execute a raw SurrealQL query
 * @param query - SurrealQL query string
 * @param bindings - Query parameters
 * @returns Query results
 */
export async function executeQuery<T extends unknown[] = any[]>(
  query: string,
  bindings?: Record<string, any>,
): Promise<T> {
  return await querySurreal<T>(query, bindings);
}

/**
 * Execute multiple queries in a transaction
 * @param queries - Array of query objects with query string and bindings
 * @returns Transaction results
 */
export async function executeTransaction<T extends unknown[] = any[]>(
  queries: Array<{ query: string; bindings?: Record<string, any> }>,
): Promise<T> {
  const transactionQueries = queries.map((q) => q.query);
  const transactionQuery = `
        BEGIN TRANSACTION;
        ${transactionQueries.join(";\n")};
        COMMIT TRANSACTION;
    `;

  // Merge all bindings
  const allBindings = queries.reduce((acc, q) => ({ ...acc, ...q.bindings }), {});

  return await querySurreal<T>(transactionQuery, allBindings);
}

/**
 * Get a single record by ID
 * @param recordId - Record ID (e.g., "users:123" or "users", "123")
 * @returns Single record or null
 */
export async function getRecord<T = any>(recordId: string): Promise<T | null> {
  try {
    const result = await selectRecords<T>(recordId);
    return result[0] || null;
  } catch (error) {
    return null;
  }
}

/**
 * Check if a record exists
 * @param recordId - Record ID to check
 * @returns Boolean indicating existence
 */
export async function recordExists(recordId: string): Promise<boolean> {
  try {
    const query = `SELECT count() > 0 as exists FROM ${recordId} GROUP ALL`;
    const result = await querySurreal<[{ exists: boolean }[]]>(query);
    return result[0]?.[0]?.exists || false;
  } catch (error) {
    return false;
  }
}

/**
 * Count records in a table or query result
 * @param table - Table name
 * @param where - Optional WHERE clause
 * @param bindings - Optional query bindings
 * @returns Count number
 */
export async function countRecords(
  table: string,
  where?: string,
  bindings?: Record<string, any>,
): Promise<number> {
  const whereClause = where ? `WHERE ${where}` : "";
  const query = `SELECT count() as total FROM ${table} ${whereClause} GROUP ALL`;
  const result = await querySurreal<[{ total: number }[]]>(query, bindings);
  return result[0]?.[0]?.total || 0;
}

/**
 * Execute a query with pagination
 * @param table - Table name
 * @param options - Pagination and filtering options
 * @returns Paginated results
 */
export async function paginatedQuery<T = any>(
  table: string,
  options: {
    page?: number;
    limit?: number;
    where?: string;
    orderBy?: string;
    select?: string;
    bindings?: Record<string, any>;
  } = {},
): Promise<{
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}> {
  const { page = 1, limit = 10, where = "", orderBy = "", select = "*", bindings = {} } = options;

  const offset = (page - 1) * limit;
  const whereClause = where ? `WHERE ${where}` : "";
  const orderClause = orderBy ? `ORDER BY ${orderBy}` : "";

  // Get data and count in parallel
  const dataQuery = `
        SELECT ${select} FROM ${table} 
        ${whereClause} 
        ${orderClause} 
        LIMIT ${limit} 
        START ${offset}
    `;

  const countQuery = `
        SELECT count() as total FROM ${table} ${whereClause} GROUP ALL
    `;

  const [dataResult, countResult] = await Promise.all([
    querySurreal<T[][]>(dataQuery, bindings),
    querySurreal<[{ total: number }[]]>(countQuery, bindings),
  ]);

  const data = dataResult[0] || [];
  const total = countResult[0]?.[0]?.total || 0;
  const totalPages = Math.ceil(total / limit);

  return {
    data,
    total,
    page,
    limit,
    totalPages,
  };
}

/**
 * Search records with full-text search
 * @param table - Table name
 * @param searchTerm - Search term
 * @param fields - Fields to search in
 * @param options - Additional options
 * @returns Search results
 */
export async function searchRecords<T = any>(
  table: string,
  searchTerm: string,
  fields: string[],
  options: {
    limit?: number;
    where?: string;
    orderBy?: string;
    bindings?: Record<string, any>;
  } = {},
): Promise<T[]> {
  const { limit = 50, where = "", orderBy = "", bindings = {} } = options;

  const searchConditions = fields
    .map((field) => `string::lowercase(${field}) CONTAINS string::lowercase($searchTerm)`)
    .join(" OR ");

  const whereClause = where
    ? `WHERE (${searchConditions}) AND (${where})`
    : `WHERE (${searchConditions})`;

  const orderClause = orderBy ? `ORDER BY ${orderBy}` : "";

  const query = `
        SELECT * FROM ${table} 
        ${whereClause} 
        ${orderClause} 
        LIMIT ${limit}
    `;

  const result = await querySurreal<T[][]>(query, { searchTerm, ...bindings });
  return result[0] || [];
}

/**
 * Batch operations for better performance
 * @param operations - Array of operations to execute
 * @returns Results of all operations
 */
export async function batchOperations<T = any>(
  operations: Array<{
    type: "create" | "select" | "update" | "delete" | "insert" | "upsert";
    target: string;
    data?: Record<string, any> | Record<string, any>[];
    where?: string;
    bindings?: Record<string, any>;
  }>,
): Promise<T[]> {
  const queries = operations.map((op, index) => {
    const prefix = `op${index}_`;
    let query = "";
    let bindings: Record<string, any> = {};

    switch (op.type) {
      case "create":
        if (op.data && typeof op.data === "object" && !Array.isArray(op.data)) {
          const dataObj = op.data as Record<string, any>;
          const fields = Object.keys(dataObj)
            .map((key) => `${key} = $${prefix}${key}`)
            .join(", ");
          query = `CREATE ${op.target} SET ${fields}`;
          Object.keys(dataObj).forEach((key) => {
            bindings[`${prefix}${key}`] = dataObj[key];
          });
        } else {
          query = `CREATE ${op.target}`;
        }
        break;
      case "select":
        const whereClause = op.where ? `WHERE ${op.where}` : "";
        query = `SELECT * FROM ${op.target} ${whereClause}`;
        if (op.bindings) {
          Object.keys(op.bindings).forEach((key) => {
            bindings[`${prefix}${key}`] = op.bindings![key];
          });
        }
        break;
      case "update":
        if (op.data && typeof op.data === "object" && !Array.isArray(op.data)) {
          const dataObj = op.data as Record<string, any>;
          const fields = Object.keys(dataObj)
            .map((key) => `${key} = $${prefix}${key}`)
            .join(", ");
          const whereClause = op.where ? `WHERE ${op.where}` : "";
          query = `UPDATE ${op.target} SET ${fields} ${whereClause}`;
          Object.keys(dataObj).forEach((key) => {
            bindings[`${prefix}${key}`] = dataObj[key];
          });
        }
        break;
      case "delete":
        const deleteWhereClause = op.where ? `WHERE ${op.where}` : "";
        query = `DELETE ${op.target} ${deleteWhereClause}`;
        if (op.bindings) {
          Object.keys(op.bindings).forEach((key) => {
            bindings[`${prefix}${key}`] = op.bindings![key];
          });
        }
        break;
      case "insert":
        query = `INSERT INTO ${op.target} $${prefix}data`;
        bindings[`${prefix}data`] = op.data;
        break;
      case "upsert":
        if (op.data && typeof op.data === "object" && !Array.isArray(op.data)) {
          const dataObj = op.data as Record<string, any>;
          const fields = Object.keys(dataObj)
            .map((key) => `${key} = $${prefix}${key}`)
            .join(", ");
          query = `UPSERT ${op.target} SET ${fields}`;
          Object.keys(dataObj).forEach((key) => {
            bindings[`${prefix}${key}`] = dataObj[key];
          });
        }
        break;
      default:
        throw new Error(`Unsupported operation type: ${op.type}`);
    }

    return { query, bindings };
  });

  const batchQuery = queries.map((q) => q.query).join(";\n") + ";";
  const allBindings = queries.reduce((acc, q) => ({ ...acc, ...q.bindings }), {});

  return await querySurreal<T[]>(batchQuery, allBindings);
}

/**
 * Get information about database, namespace, or table
 * @param target - 'DB', 'NS', or table name
 * @returns Information object
 */
export async function getInfo<T = any>(target: "DB" | "NS" | string): Promise<T> {
  const query =
    target === "DB" ? "INFO FOR DB" : target === "NS" ? "INFO FOR NS" : `INFO FOR TABLE ${target}`;

  const result = await querySurreal<T[]>(query);
  return result[0] as T;
}

/**
 * Create relationships between records
 * @param from - Source record ID
 * @param relation - Relation name
 * @param to - Target record ID
 * @param data - Optional relation data
 * @returns Created relation
 */
export async function createRelation<T = any>(
  from: string,
  relation: string,
  to: string,
  data?: Record<string, any>,
): Promise<T[]> {
  const setClause = data
    ? "SET " +
    Object.keys(data)
      .map((key) => `${key} = $${key}`)
      .join(", ")
    : "";

  const query = `RELATE ${from}->${relation}->${to} ${setClause}`;
  const result = await querySurreal<T[][]>(query, data);
  return result[0] || [];
}

/**
 * SurrealDB Function Operations
 */

/**
 * Call a custom SurrealDB function
 * @param functionName - Name of the function to call
 * @param args - Arguments to pass to the function (can be individual args or an array)
 * @returns Function result
 */
export async function callFunction<T = any>(functionName: string, ...args: any[]): Promise<T> {
  // If the first argument is an array and it's the only argument, spread it
  let actualArgs: any[];
  if (args.length === 1 && Array.isArray(args[0])) {
    actualArgs = args[0];
  } else {
    actualArgs = args;
  }

  const argsList = actualArgs.map((_, index) => `$arg${index}`).join(", ");
  const query = `RETURN ${functionName}(${argsList})`;

  const bindings: Record<string, any> = {};
  actualArgs.forEach((arg, index) => {
    bindings[`arg${index}`] = arg;
  });

  const result = await querySurreal<T[]>(query, bindings);
  return result[0] as T;
}

/**
 * Add a comment using the fn::add_comment function
 * @param comment - Comment text
 * @param url - URL where the comment is posted
 * @param userId - User ID making the comment
 * @returns Comment creation result
 */
export async function addComment<T = any>(
  comment: string,
  url: string,
  userId: string,
): Promise<T> {
  const query = `RETURN fn::add_comment($comment, $url, $userId)`;
  const result = await querySurreal<T[]>(query, {
    comment,
    url,
    userId,
  });
  return result[0] as T;
}

/**
 * Execute a SurrealDB function with custom parameters
 * @param functionCall - Complete function call string (e.g., "fn::my_function($param1, $param2)")
 * @param bindings - Parameter bindings
 * @returns Function result
 */
export async function executeFunction<T = any>(
  functionCall: string,
  bindings?: Record<string, any>,
): Promise<T> {
  const query = `RETURN ${functionCall}`;
  const result = await querySurreal<T[]>(query, bindings);
  return result[0] as T;
}

/**
 * Check if a custom function exists
 * @param functionName - Name of the function to check
 * @returns Boolean indicating if function exists
 */
export async function functionExists(functionName: string): Promise<boolean> {
  try {
    const info = await getInfo<any>("DB");
    return info?.functions && functionName in info.functions;
  } catch (error) {
    return false;
  }
}

/**
 * Define a custom function in SurrealDB
 * @param functionName - Name of the function
 * @param parameters - Function parameters
 * @param body - Function body
 * @param comment - Optional function comment
 * @returns Success status
 */
export async function defineFunction(
  functionName: string,
  parameters: string[],
  body: string,
  comment?: string,
): Promise<boolean> {
  try {
    const paramsList = parameters.join(", ");
    const commentClause = comment ? `COMMENT "${comment}"` : "";
    const query = `DEFINE FUNCTION fn::${functionName}(${paramsList}) ${commentClause} {
            ${body}
        }`;

    await querySurreal(query);
    return true;
  } catch (error) {
    console.error(`Failed to define function ${functionName}:`, error);
    return false;
  }
}

/**
 * Remove a custom function from SurrealDB
 * @param functionName - Name of the function to remove
 * @returns Success status
 */
// export async function removeFunction(functionName: string): Promise<boolean> {
//     try {
//         const query = `REMOVE FUNCTION fn::${functionName}`;
//         await querySurreal(query);
//         return true;
//     } catch (error) {
//         console.error(`Failed to remove function ${functionName}:`, error);
//         return false;
//     }
// }

/**
 * Remove relationships between records
 * @param from - Source record ID
 * @param relation - Relation name
 * @param to - Target record ID (optional, removes all if not specified)
 * @returns Removed relations
 */
// export async function removeRelation<T = any>(
//     from: string,
//     relation: string,
//     to?: string
// ): Promise<T[]> {
//     const whereClause = to ? `WHERE out = ${to}` : '';
//     const query = `DELETE ${from}->${relation} ${whereClause} RETURN BEFORE`;
//     const result = await querySurreal<T[][]>(query);
//     return result[0] || [];
// }
