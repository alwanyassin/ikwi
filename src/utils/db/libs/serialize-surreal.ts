/**
 * Utility functions to serialize SurrealDB objects for use in Client Components
 * These functions convert SurrealDB record ID objects and other complex objects
 * to plain JavaScript values that can be safely passed to Client Components
 */

// Helper function to check if an object is a SurrealDB record ID
export function isSurrealRecordId(obj: any): boolean {
  // Check for standard SurrealDB record ID structure (tb and id)
  // Or newer driver structure (rid or similar)
  if (obj && typeof obj === "object") {
    // Traditional {tb, id}
    if (obj.tb && obj.id) return true;

    // Newer {rid} or {id} where it's a RecordId object
    if (obj.rid) return true;

    // Check for objects with toJSON method that might be SurrealDB record IDs
    if (typeof obj.toJSON === "function") {
      try {
        const json = obj.toJSON();
        return json && typeof json === "object" && ((json.tb && json.id) || json.rid);
      } catch (error) {
        return false;
      }
    }
  }

  return false;
}

// Helper function to convert SurrealDB record ID to string
export function convertRecordIdToString(recordId: any): string {
  if (!isSurrealRecordId(recordId)) {
    return String(recordId);
  }

  // Handle objects with toJSON method
  if (typeof recordId.toJSON === "function") {
    try {
      const json = recordId.toJSON();
      if (json) {
        if (json.tb && json.id) return `${json.tb}:${json.id}`;
        if (json.rid) return String(json.rid);
      }
    } catch (error) {
      // Fall back to manual extraction
    }
  }

  // Handle standard record ID objects or new ones
  if (recordId.tb && recordId.id) {
    return `${recordId.tb}:${recordId.id}`;
  }

  if (recordId.rid) {
    return String(recordId.rid);
  }

  throw new Error("Unable to convert record ID to string format");
}

// Maximum depth to prevent infinite recursion
const MAX_DEPTH = 100;

// Helper function to serialize a single value with depth tracking
function serializeValue(value: any, depth: number = 0): any {
  // Prevent infinite recursion
  if (depth > MAX_DEPTH) {
    console.warn("Max depth reached in serializeValue, returning value as-is");
    return value;
  }

  // Handle null/undefined
  if (value === null || value === undefined) {
    return value;
  }

  // Handle SurrealDB record ID objects
  if (isSurrealRecordId(value)) {
    // If it's a record ID with toJSON method, extract the values
    if (typeof value.toJSON === "function") {
      try {
        const json = value.toJSON();
        if (json && json.tb && json.id) {
          return `${json.tb}:${json.id}`;
        }
      } catch (error) {
        // Fall back to manual extraction
        if (value.tb && value.id) {
          return `${value.tb}:${value.id}`;
        }
      }
    }
    // Standard record ID object
    if (value.tb && value.id) {
      return `${value.tb}:${value.id}`;
    }
  }

  // Handle arrays - recursively serialize each element
  if (Array.isArray(value)) {
    return value.map((item) => serializeValue(item, depth + 1));
  }

  // Handle plain objects - recursively serialize each property
  if (typeof value === "object" && value.constructor === Object) {
    const result: any = {};
    for (const [key, val] of Object.entries(value)) {
      result[key] = serializeValue(val, depth + 1);
    }
    return result;
  }

  // Handle Date objects
  if (value instanceof Date) {
    return value.toISOString();
  }

  // Handle objects with toJSON method (like SurrealDB objects)
  if (typeof value === "object" && typeof value.toJSON === "function") {
    try {
      const jsonValue = value.toJSON();
      // If toJSON returns a primitive, return it directly
      if (jsonValue === null || jsonValue === undefined || typeof jsonValue !== "object") {
        return jsonValue;
      }
      // Otherwise, recursively serialize the result to handle nested record IDs
      return serializeValue(jsonValue, depth + 1);
    } catch (error) {
      // If toJSON fails, fall back to serializing the object properties
      console.warn("toJSON method failed, falling back to property serialization", error);
      const result: any = {};
      for (const key of Object.keys(value)) {
        try {
          result[key] = serializeValue(value[key], depth + 1);
        } catch (error) {
          console.warn(`Failed to serialize property ${key}`, error);
          result[key] = "[Circular]";
        }
      }
      return result;
    }
  }

  // Handle other object types (like Set, Map, etc.) by converting to plain objects
  if (typeof value === "object") {
    // Try to convert to a plain object
    try {
      // For common object types, provide specific handling
      if (value instanceof Set) {
        return serializeValue(Array.from(value), depth + 1);
      }
      if (value instanceof Map) {
        return serializeValue(Object.fromEntries(value), depth + 1);
      }
      // For other objects, try to serialize their enumerable properties
      const result: any = {};
      for (const key of Object.keys(value)) {
        result[key] = serializeValue(value[key], depth + 1);
      }
      return result;
    } catch (error) {
      console.warn("Failed to serialize complex object, returning string representation", error);
      return String(value);
    }
  }

  // Return primitive values as-is
  return value;
}

/**
 * Serialize a SurrealDB object or array of objects for use in Client Components
 *
 * This function handles:
 * - SurrealDB record ID objects (converts to string representation)
 * - Arrays (including deeply nested arrays)
 * - Nested objects (including deeply nested objects)
 * - Date objects (converts to ISO string)
 * - Objects with toJSON methods
 * - Primitive values (passes through unchanged)
 *
 * @param obj The object or array of objects to serialize
 * @returns A plain JavaScript object or array that can be safely passed to Client Components
 *
 * @example
 * // Serializing a single object
 * const user = { id: { tb: 'user', id: '123' }, name: 'John' };
 * const serializedUser = serializeObject(user);
 * // Result: { id: 'user:123', name: 'John' }
 *
 * @example
 * // Serializing an array of objects
 * const users = [
 *   { id: { tb: 'user', id: '123' }, name: 'John' },
 *   { id: { tb: 'user', id: '456' }, name: 'Jane' }
 * ];
 * const serializedUsers = serializeObject(users);
 * // Result: [
 * //   { id: 'user:123', name: 'John' },
 * //   { id: 'user:456', name: 'Jane' }
 * // ]
 *
 * @example
 * // Serializing deeply nested structures
 * const complexData = {
 *   id: { tb: 'course', id: 'abc' },
 *   title: 'My Course',
 *   modules: [
 *     {
 *       id: { tb: 'module', id: '1' },
 *       title: 'Module 1',
 *       lessons: [
 *         { id: { tb: 'lesson', id: '1' }, title: 'Lesson 1' }
 *       ]
 *     }
 *   ]
 * };
 * const serializedData = serializeObject(complexData);
 */
export function serializeObject<T>(obj: T): T {
  return serializeValue(obj, 0);
}

/**
 * Serialize an array of SurrealDB objects for use in Client Components
 *
 * This is a convenience function that is equivalent to serializeObject when
 * used with arrays, but makes the intent clearer when working specifically
 * with arrays of objects.
 *
 * @param arr The array of objects to serialize
 * @returns A plain JavaScript array that can be safely passed to Client Components
 */
export function serializeArray<T>(arr: T[]): T[] {
  return serializeValue(arr, 0);
}