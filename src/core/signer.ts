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
 * HMAC Signature Composition for Webull OpenAPI Request Authentication.
 *
 * This module implements the Webull OpenAPI signing algorithm, which authenticates
 * every HTTP request using an HMAC-based signature. The algorithm is compatible
 * with the Java SDK's `DefaultSignatureComposer` and produces identical signatures
 * for the same inputs.
 *
 * ## Algorithm Overview
 *
 * 1. Generate signature headers (x-app-key, x-timestamp, x-signature-nonce, etc.)
 * 2. Merge signature headers with query parameters into a single parameter map
 * 3. Sort the parameter map alphabetically by key
 * 4. Build the sign string: URI + "&" + sorted key=value pairs joined by "&"
 * 5. If a request body exists, hash it with SHA-256 and append to the sign string
 * 6. URL-encode the entire sign string
 * 7. Compute HMAC-SHA256 with key = appSecret + "&"
 * 8. Base64-encode the HMAC digest to produce the final signature
 *
 * The v3 API always signs with HMAC-SHA256.
 *
 * ## Reference
 *
 * This implementation mirrors the Java SDK's:
 * - `DefaultSignatureComposer.java` — orchestrates the signing flow
 * - `HmacSHA256Signer.java` — performs the HMAC computation
 * - `SHA256Utils.java` — body hash computation
 *
 * @module core/signer
 */

import { createHmac, createHash, randomUUID } from 'node:crypto';
import type { ISigner, SignatureParams, SignResult, SignAlgorithm } from '../types/common';
import { AuthenticationError } from './errors';

// ─── Constants ───────────────────────────────────────────────────────────────

/**
 * Separator used to join parameters and URI components in the sign string.
 * Matches the Java SDK's `PARAMS_JOIN = "&"`.
 */
const PARAMS_JOIN = '&';

/**
 * Separator between key and value in sign parameter pairs.
 * Matches the Java SDK's `PARAM_KV_JOIN = "="`.
 */
const PARAM_KV_JOIN = '=';

/**
 * Suffix appended to the app secret to form the HMAC signing key.
 * The signing key is always `appSecret + "&"`.
 * Matches the Java SDK's `SECRET_TAILER = "&"`.
 */
const SECRET_TAILER = '&';

/**
 * Fixed signature version sent in the x-signature-version header.
 */
const SIGNATURE_VERSION = '1.0';

// ─── Deterministic Signing Function ──────────────────────────────────────────

/**
 * Options for the deterministic `composeSignature` function.
 *
 * This extends the standard signing parameters with optional overrides for
 * nonce and timestamp, enabling deterministic output for testing purposes.
 */
export interface ComposeSignatureOptions {
  /** Application key issued by Webull. */
  appKey: string;

  /** Application secret used as the HMAC signing key (with "&" suffix). */
  appSecret: string;

  /** Request URI path (e.g., "/trade/order/place"). */
  uri: string;

  /** Target hostname for the Host header (e.g., "api.webull.com"). */
  host: string;

  /** Query parameters to include in the signature computation. */
  queryParams?: Record<string, string>;

  /** Serialized request body (JSON string) to hash and include in signature. */
  body?: string;

  /** Signing algorithm. Defaults to 'HmacSHA256'. */
  algorithm?: SignAlgorithm;

  /**
   * Fixed nonce value for deterministic testing.
   * If not provided, a random UUID v4 is generated.
   */
  nonce?: string;

  /**
   * Fixed timestamp value for deterministic testing.
   * If not provided, the current UTC milliseconds are used.
   */
  timestamp?: string;
}

/**
 * Composes an HMAC signature for a Webull API request.
 *
 * This is the core signing function that implements the full algorithm.
 * It accepts optional fixed nonce and timestamp parameters to enable
 * deterministic output for unit testing and signature verification.
 *
 * The algorithm produces signatures identical to the Java SDK's
 * `DefaultSignatureComposer.getSign()` for the same inputs.
 *
 * @param options - Signing parameters including credentials, request details, and optional test overrides.
 * @returns The signature result containing the computed signature and all required headers.
 * @throws AuthenticationError if the HMAC computation fails (e.g., invalid key).
 *
 * @example
 * ```typescript
 * const result = composeSignature({
 *   appKey: 'my-app-key',
 *   appSecret: 'my-app-secret',
 *   uri: '/trade/order/place',
 *   host: 'api.webull.com',
 *   queryParams: { account_id: '12345' },
 *   body: '{"symbol":"AAPL","side":"BUY"}',
 *   algorithm: 'HmacSHA256',
 *   // Fixed values for testing:
 *   nonce: 'test-nonce-uuid',
 *   timestamp: '1700000000000',
 * });
 * console.log(result.signature); // Base64-encoded HMAC
 * console.log(result.headers);   // All signature headers to attach
 * ```
 */
export function composeSignature(options: ComposeSignatureOptions): SignResult {
  const {
    appKey,
    appSecret,
    uri,
    host,
    queryParams,
    body,
  } = options;

  // v3 uses HMAC-SHA256 for every host; default accordingly.
  const algorithm: SignAlgorithm = options.algorithm ?? 'HMAC-SHA256';

  // Use provided nonce/timestamp or generate fresh values.
  // Timestamp must be ISO 8601 format: YYYY-MM-DDThh:mm:ssZ (UTC only)
  // This matches the Python SDK's `common.get_iso_8601_date()` and the official docs.
  const timestamp = options.timestamp ?? new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const nonce = options.nonce ?? randomUUID();

  // ─── Step 1: Generate Signature Headers ──────────────────────────────────
  //
  // These headers identify the request for signature verification on the server.
  // They are included both in the outgoing HTTP headers AND in the sign parameter map.
  // The "host" key is lowercase in the sign params (matching the Java SDK behavior).
  const signHeaders: Record<string, string> = {
    'x-app-key': appKey,
    'x-timestamp': timestamp,
    'x-signature-version': SIGNATURE_VERSION,
    'x-signature-algorithm': algorithm,
    'x-signature-nonce': nonce,
    'host': host,
  };

  // ─── Step 2: Collect Sign Parameters ─────────────────────────────────────
  //
  // Merge signature headers and query parameters into a single map.
  // If a key exists in both maps, concatenate the values with "&".
  // This matches the Java SDK's behavior:
  //   queryParams.forEach((key, value) -> {
  //     if (signParams.containsKey(key)) {
  //       result = signParams.get(key) + "&" + value;
  //     } else {
  //       result = String.valueOf(value);
  //     }
  //     signParams.put(key, result);
  //   });
  const signParams: Record<string, string> = { ...signHeaders };

  if (queryParams) {
    for (const [key, value] of Object.entries(queryParams)) {
      if (signParams[key] !== undefined) {
        // Key collision: concatenate existing value with the query param value
        signParams[key] = signParams[key] + PARAMS_JOIN + value;
      } else {
        signParams[key] = value;
      }
    }
  }

  // ─── Step 3: Sort Parameters Alphabetically ──────────────────────────────
  //
  // Sort all parameter entries by key in ascending lexicographic order.
  // This ensures a canonical ordering so both client and server produce
  // the same sign string regardless of insertion order.
  const sortedEntries = Object.entries(signParams).sort(([a], [b]) => a.localeCompare(b));

  // ─── Step 4: Build Sign String ───────────────────────────────────────────
  //
  // Format: URI + "&" + key1=value1&key2=value2&...
  // If URI is empty (e.g., for gRPC signing), only the sorted params are used.
  // This matches the Java SDK's `buildSignString` method.
  const sortedPairs = sortedEntries
    .map(([key, value]) => `${key}${PARAM_KV_JOIN}${value}`)
    .join(PARAMS_JOIN);

  let signString: string;
  if (uri && uri.length > 0) {
    signString = `${uri}${PARAMS_JOIN}${sortedPairs}`;
  } else {
    signString = sortedPairs;
  }

  // ─── Step 5: Compute Body Hash (if body exists) ──────────────────────────
  //
  // When a request body is present, compute its hash and append to the sign string.
  // The v3 API always signs with HMAC-SHA256, so the body hash is SHA-256
  // (uppercase hex).
  //
  // This ensures the body cannot be tampered with without invalidating the signature.
  // The hash is appended AFTER the sorted params, separated by "&".
  if (body && body.length > 0) {
    const bodyHash = createHash('sha256')
      .update(body, 'utf8')
      .digest('hex')
      .toUpperCase();
    signString = signString + PARAMS_JOIN + bodyHash;
  }

  // ─── Step 6: URL-Encode the Entire Sign String ───────────────────────────
  //
  // The complete sign string is URL-encoded before HMAC signing.
  // This matches the Java SDK's:
  //   URLEncoder.encode(signString, "UTF-8").replaceAll("\\+", "%20")
  //
  // JavaScript's encodeURIComponent encodes spaces as "%20" by default,
  // but we explicitly replace "+" with "%20" for safety (matching Java behavior
  // where URLEncoder encodes spaces as "+" which then gets replaced).
  const encodedSignString = encodeURIComponent(signString).replace(/\+/g, '%20');

  // ─── Step 7: HMAC Sign ───────────────────────────────────────────────────
  //
  // Compute the HMAC digest of the URL-encoded sign string.
  // The HMAC key is always: appSecret + "&" (secret followed by ampersand).
  // The v3 API always signs with HMAC-SHA256.
  //
  // This matches the Java SDK's:
  //   Mac.getInstance("HmacSHA256").init(new SecretKeySpec(secret.getBytes(), "HmacSHA256"))
  const signingKey = appSecret + SECRET_TAILER;

  let signature: string;
  try {
    // ─── Step 8: Base64 Encode ───────────────────────────────────────────
    //
    // The raw HMAC digest bytes are Base64-encoded to produce the final
    // signature string. This matches the Java SDK's:
    //   DatatypeConverter.printBase64Binary(signData)
    signature = createHmac('sha256', signingKey)
      .update(encodedSignString, 'utf8')
      .digest('base64');
  } catch (error) {
    // Wrap crypto failures in AuthenticationError for consistent error handling.
    // This can happen if the crypto module is unavailable or the key is invalid.
    throw new AuthenticationError(
      `Failed to compute HMAC signature: ${error instanceof Error ? error.message : String(error)}`,
      error instanceof Error ? error : undefined,
    );
  }

  // ─── Build Result ────────────────────────────────────────────────────────
  //
  // Return the signature value and all headers that must be attached to the
  // outgoing HTTP request. The "Host" header uses title-case for HTTP compliance,
  // while the sign params used lowercase "host" for canonical sorting.
  return {
    signature,
    headers: {
      'x-app-key': appKey,
      'x-timestamp': timestamp,
      'x-signature-version': SIGNATURE_VERSION,
      'x-signature-algorithm': algorithm,
      'x-signature-nonce': nonce,
      'x-signature': signature,
      'Host': host,
    },
  };
}

// ─── DefaultSigner Class ─────────────────────────────────────────────────────

/**
 * Default implementation of the ISigner interface.
 *
 * This class wraps the `composeSignature` function and provides the ISigner
 * interface expected by the HttpClient. It holds the app credentials and
 * delegates all signing logic to the stateless `composeSignature` function.
 *
 * Each call to `sign()` generates a fresh nonce and timestamp, ensuring
 * every request has a unique signature (replay protection).
 *
 * @example
 * ```typescript
 * import { DefaultSigner } from './core/signer';
 *
 * const signer = new DefaultSigner('my-app-key', 'my-app-secret');
 *
 * const result = signer.sign({
 *   method: 'POST',
 *   uri: '/trade/order/place',
 *   host: 'api.webull.com',
 *   queryParams: { account_id: '12345' },
 *   body: '{"symbol":"AAPL"}',
 *   algorithm: 'HmacSHA256',
 * });
 *
 * // Attach result.headers to your HTTP request
 * ```
 */
export class DefaultSigner implements ISigner {
  /**
   * Creates a new DefaultSigner instance.
   *
   * @param appKey - The application key issued by Webull for API authentication.
   * @param appSecret - The application secret used for HMAC signing.
   */
  constructor(
    private readonly appKey: string,
    private readonly appSecret: string,
  ) {}

  /**
   * Signs a request using the Webull HMAC signature algorithm.
   *
   * Generates a fresh UUID v4 nonce and current UTC millisecond timestamp
   * for each invocation, ensuring every signature is unique.
   *
   * @param params - The request parameters to sign (URI, host, query params, body, algorithm).
   * @returns The computed signature and all headers to attach to the outgoing request.
   * @throws AuthenticationError if the HMAC computation fails.
   */
  sign(params: SignatureParams): SignResult {
    return composeSignature({
      appKey: this.appKey,
      appSecret: this.appSecret,
      uri: params.uri,
      host: params.host,
      queryParams: params.queryParams,
      body: params.body,
      algorithm: params.algorithm,
    });
  }
}
