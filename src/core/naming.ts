/**
 * Copyright 2024 Webull
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     https://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * Naming convention conversion utilities for the Webull OpenAPI TypeScript SDK.
 *
 * This module provides automatic conversion between camelCase (used in TypeScript)
 * and snake_case (used by the Webull REST API wire format). This mirrors the
 * Java SDK's use of Gson with `FieldNamingPolicy.LOWER_CASE_WITH_UNDERSCORES`.
 *
 * ## Why This Exists
 *
 * The Webull API sends and receives JSON with snake_case keys (e.g., `net_liquidation`,
 * `client_order_id`), while TypeScript conventions use camelCase (e.g., `netLiquidation`,
 * `clientOrderId`). This module bridges that gap transparently so SDK users always
 * work with idiomatic camelCase types while the wire format remains snake_case.
 *
 * ## Conversion Rules
 *
 * - `camelToSnake`: Inserts an underscore before each uppercase letter and lowercases it.
 *   Consecutive uppercase letters (acronyms) are handled by splitting before the last
 *   uppercase letter in a sequence followed by a lowercase letter (e.g., "XMLParser" → "xml_parser").
 * - `snakeToCamel`: Removes underscores and capitalizes the following letter.
 * - Recursive key converters handle nested objects and arrays.
 * - Primitives, null, and undefined pass through unchanged.
 *
 * @module core/naming
 */

// ─── String Conversion ───────────────────────────────────────────────────────

/**
 * Converts a camelCase string to snake_case.
 *
 * Handles standard camelCase as well as acronyms (consecutive uppercase letters).
 * This matches Gson's `LOWER_CASE_WITH_UNDERSCORES` behavior.
 *
 * @param str - The camelCase string to convert.
 * @returns The snake_case equivalent.
 *
 * @example
 * ```typescript
 * camelToSnake("netLiquidation")  // "net_liquidation"
 * camelToSnake("clientOrderId")   // "client_order_id"
 * camelToSnake("accountId")       // "account_id"
 * camelToSnake("XMLParser")       // "xml_parser"
 * camelToSnake("getHTTPSUrl")     // "get_https_url"
 * camelToSnake("already_snake")   // "already_snake"
 * camelToSnake("")                // ""
 * ```
 */
export function camelToSnake(str: string): string {
  if (!str) return str;

  return str
    // Insert underscore between a lowercase/digit and an uppercase letter
    // e.g., "clientOrder" → "client_Order"
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    // Insert underscore between consecutive uppercase letters followed by lowercase
    // e.g., "XMLParser" → "XML_Parser" (then lowercased to "xml_parser")
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
    .toLowerCase();
}

/**
 * Converts a snake_case string to camelCase.
 *
 * Removes underscores and capitalizes the letter immediately following each underscore.
 * Leading underscores are preserved. Already-camelCase strings pass through unchanged.
 *
 * @param str - The snake_case string to convert.
 * @returns The camelCase equivalent.
 *
 * @example
 * ```typescript
 * snakeToCamel("net_liquidation")   // "netLiquidation"
 * snakeToCamel("client_order_id")   // "clientOrderId"
 * snakeToCamel("account_id")        // "accountId"
 * snakeToCamel("alreadyCamel")      // "alreadyCamel"
 * snakeToCamel("")                  // ""
 * ```
 */
export function snakeToCamel(str: string): string {
  if (!str) return str;

  return str.replace(/_([a-z0-9])/g, (_, char: string) => char.toUpperCase());
}

// ─── Recursive Key Conversion ────────────────────────────────────────────────

/**
 * Recursively converts all keys in an object (or array of objects) from camelCase to snake_case.
 *
 * - Objects: each key is converted; values are recursed into.
 * - Arrays: each element is recursed into (objects get key conversion, primitives pass through).
 * - Primitives (string, number, boolean, null, undefined): returned as-is.
 *
 * This is applied to request bodies before sending them to the Webull API.
 *
 * @param obj - The value to convert. Can be any JSON-compatible type.
 * @returns A new value with all object keys converted to snake_case.
 *
 * @example
 * ```typescript
 * keysToSnakeCase({ clientOrderId: "abc", orderType: "LIMIT" })
 * // { client_order_id: "abc", order_type: "LIMIT" }
 *
 * keysToSnakeCase({ nested: { avgFilledPrice: 150.5 } })
 * // { nested: { avg_filled_price: 150.5 } }
 *
 * keysToSnakeCase([{ accountId: "1" }, { accountId: "2" }])
 * // [{ account_id: "1" }, { account_id: "2" }]
 * ```
 */
export function keysToSnakeCase(obj: unknown): unknown {
  if (obj === null || obj === undefined) {
    return obj;
  }

  if (Array.isArray(obj)) {
    return obj.map((item) => keysToSnakeCase(item));
  }

  if (typeof obj === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
      result[camelToSnake(key)] = keysToSnakeCase(value);
    }
    return result;
  }

  // Primitives pass through unchanged
  return obj;
}

/**
 * Recursively converts all keys in an object (or array of objects) from snake_case to camelCase.
 *
 * - Objects: each key is converted; values are recursed into.
 * - Arrays: each element is recursed into (objects get key conversion, primitives pass through).
 * - Primitives (string, number, boolean, null, undefined): returned as-is.
 *
 * This is applied to response bodies after receiving them from the Webull API.
 *
 * @param obj - The value to convert. Can be any JSON-compatible type.
 * @returns A new value with all object keys converted to camelCase.
 *
 * @example
 * ```typescript
 * keysToCamelCase({ client_order_id: "abc", order_type: "LIMIT" })
 * // { clientOrderId: "abc", orderType: "LIMIT" }
 *
 * keysToCamelCase({ nested: { avg_filled_price: 150.5 } })
 * // { nested: { avgFilledPrice: 150.5 } }
 *
 * keysToCamelCase([{ account_id: "1" }, { account_id: "2" }])
 * // [{ accountId: "1" }, { accountId: "2" }]
 * ```
 */
export function keysToCamelCase(obj: unknown): unknown {
  if (obj === null || obj === undefined) {
    return obj;
  }

  if (Array.isArray(obj)) {
    return obj.map((item) => keysToCamelCase(item));
  }

  if (typeof obj === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
      result[snakeToCamel(key)] = keysToCamelCase(value);
    }
    return result;
  }

  // Primitives pass through unchanged
  return obj;
}
