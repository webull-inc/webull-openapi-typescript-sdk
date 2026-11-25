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
 * Retry policy implementation for resilient HTTP request handling.
 *
 * This module provides a configurable retry policy that determines when failed
 * requests should be retried and how long to wait between attempts. It supports
 * two backoff strategies:
 *
 * - **Fixed backoff**: Waits a constant delay between each retry attempt.
 *   Suitable for scenarios where the server is expected to recover quickly
 *   and consistent spacing is preferred.
 *
 * - **Exponential backoff with jitter**: Doubles the delay after each attempt
 *   (capped at a maximum), with a small random jitter added to prevent
 *   thundering herd problems when many clients retry simultaneously.
 *   This is the recommended default strategy for production use.
 *
 * ## Retry Conditions
 *
 * The policy retries on:
 * - **Rate limiting (429)**: The server is throttling requests; backing off allows recovery.
 * - **Server errors (500, 502, 503, 504)**: Transient server-side failures that often resolve on retry.
 * - **Network errors**: Connection failures, timeouts, and DNS resolution errors that may be transient.
 *
 * The policy does NOT retry on:
 * - **Client errors (4xx except 429)**: These indicate a problem with the request itself.
 * - **Authentication errors**: These require configuration changes, not retries.
 * - **Validation errors**: These are programming errors that retrying cannot fix.
 *
 * ## Usage Example
 *
 * ```typescript
 * import { DefaultRetryPolicy } from '@webull/openapi-sdk';
 *
 * // Use default configuration (3 attempts, exponential backoff)
 * const defaultPolicy = new DefaultRetryPolicy();
 *
 * // Custom configuration
 * const customPolicy = new DefaultRetryPolicy({
 *   maxAttempts: 5,
 *   backoff: 'fixed',
 *   baseDelay: 2000,
 *   retryableStatuses: [429, 503],
 * });
 *
 * // Never retry (useful for testing or one-shot requests)
 * const noRetry = DefaultRetryPolicy.never();
 * ```
 */

import type { IRetryPolicy, RetryConfig } from '../types/common';
import { ApiError, NetworkError } from './errors';

/**
 * Default retry policy implementation that supports fixed and exponential
 * backoff strategies with configurable retry conditions.
 *
 * This class implements the {@link IRetryPolicy} interface and provides
 * sensible defaults for handling transient failures in HTTP requests to
 * the Webull API.
 *
 * @example
 * ```typescript
 * const policy = new DefaultRetryPolicy({
 *   maxAttempts: 3,
 *   backoff: 'exponential',
 *   baseDelay: 1000,
 *   maxDelay: 30000,
 *   retryableStatuses: [429, 500, 502, 503, 504],
 * });
 *
 * // Check if a failed request should be retried
 * if (policy.shouldRetry(1, error)) {
 *   const delay = policy.getDelay(0); // delay before first retry
 *   await sleep(delay);
 *   // ... retry the request
 * }
 * ```
 */
export class DefaultRetryPolicy implements IRetryPolicy {
  /**
   * Maximum number of retry attempts before giving up.
   * After this many failed attempts, the last error is thrown to the caller.
   */
  private readonly maxAttempts: number;

  /**
   * Base delay in milliseconds between retry attempts.
   * For fixed backoff, this is the constant wait time.
   * For exponential backoff, this is multiplied by 2^attempt.
   */
  private readonly baseDelay: number;

  /**
   * Maximum delay in milliseconds (caps exponential growth).
   * Prevents excessively long waits when many retries are configured.
   */
  private readonly maxDelay: number;

  /**
   * Backoff strategy to use between retry attempts.
   * - 'fixed': constant delay equal to baseDelay
   * - 'exponential': delay doubles each attempt (with jitter), capped at maxDelay
   */
  private readonly backoff: 'fixed' | 'exponential';

  /**
   * Set of HTTP status codes that are considered retryable.
   * Only ApiErrors with a status code in this set will trigger a retry.
   */
  private readonly retryableStatuses: Set<number>;

  /**
   * Creates a new DefaultRetryPolicy with the given configuration.
   *
   * @param config - Optional retry configuration. All fields have sensible defaults:
   *   - `maxAttempts`: 3 (retry up to 3 times after the initial attempt)
   *   - `backoff`: 'exponential' (double delay each attempt with jitter)
   *   - `baseDelay`: 1000ms (1 second base delay)
   *   - `maxDelay`: 30000ms (30 second maximum delay cap)
   *   - `retryableStatuses`: [429, 500, 502, 503, 504]
   */
  constructor(config: RetryConfig = {}) {
    this.maxAttempts = config.maxAttempts ?? 3;
    this.baseDelay = config.baseDelay ?? 1000;
    this.maxDelay = config.maxDelay ?? 30000;
    this.backoff = config.backoff ?? 'exponential';
    this.retryableStatuses = new Set(config.retryableStatuses ?? [429, 500, 502, 503, 504]);
  }

  /**
   * Creates a retry policy that never retries (0 max attempts).
   *
   * Useful for testing scenarios or one-shot requests where retry behavior
   * is not desired.
   *
   * @returns A DefaultRetryPolicy configured to never retry any request.
   *
   * @example
   * ```typescript
   * const noRetry = DefaultRetryPolicy.never();
   * noRetry.shouldRetry(0, new Error('any error')); // always returns false
   * ```
   */
  static never(): DefaultRetryPolicy {
    return new DefaultRetryPolicy({ maxAttempts: 0 });
  }

  /**
   * Determines whether a failed request should be retried based on the
   * current attempt number and the type of error encountered.
   *
   * The decision logic is:
   * 1. If the attempt number has reached or exceeded maxAttempts, do not retry.
   * 2. If the error is an ApiError, retry only if its status code is in the
   *    configured set of retryable statuses (e.g., 429, 500, 502, 503, 504).
   * 3. If the error is a NetworkError (connection failure, timeout, DNS error),
   *    always retry since these are typically transient.
   * 4. For any other error type, do not retry (e.g., ValidationError,
   *    AuthenticationError, or unknown errors).
   *
   * @param attempt - The current attempt number (1-based). For example, after the
   *   first failed request, attempt=1. After the second failure, attempt=2.
   * @param error - The error that caused the request to fail.
   * @returns `true` if the request should be retried, `false` otherwise.
   *
   * @example
   * ```typescript
   * const policy = new DefaultRetryPolicy({ maxAttempts: 3 });
   *
   * // Retry on rate limiting (attempt 1 of 3)
   * policy.shouldRetry(1, new ApiError('Rate limited', 429)); // true
   *
   * // Don't retry client errors
   * policy.shouldRetry(1, new ApiError('Bad request', 400)); // false
   *
   * // Don't retry when attempts exhausted
   * policy.shouldRetry(3, new ApiError('Server error', 500)); // false
   *
   * // Always retry network errors (if attempts remain)
   * policy.shouldRetry(1, new NetworkError('Connection refused')); // true
   * ```
   */
  shouldRetry(attempt: number, error: unknown): boolean {
    if (attempt >= this.maxAttempts) return false;

    if (error instanceof ApiError) {
      return this.retryableStatuses.has(error.statusCode);
    }

    if (error instanceof NetworkError) {
      return true;
    }

    return false;
  }

  /**
   * Computes the delay in milliseconds to wait before the next retry attempt.
   *
   * For **fixed** backoff, returns the constant `baseDelay` regardless of attempt number.
   *
   * For **exponential** backoff, computes `min(baseDelay * 2^attempt, maxDelay)` and
   * adds a small random jitter (up to 10% of the computed delay) to prevent
   * thundering herd problems when multiple clients retry simultaneously.
   *
   * @param attempt - The current attempt number (0-based for delay calculation).
   *   Attempt 0 means "delay before the first retry", attempt 1 means "delay
   *   before the second retry", etc.
   * @returns The delay in milliseconds before the next retry should be attempted.
   *
   * @example
   * ```typescript
   * const policy = new DefaultRetryPolicy({
   *   backoff: 'exponential',
   *   baseDelay: 1000,
   *   maxDelay: 30000,
   * });
   *
   * // Exponential growth: ~1000ms, ~2000ms, ~4000ms, ~8000ms, ...
   * policy.getDelay(0); // ~1000 + jitter
   * policy.getDelay(1); // ~2000 + jitter
   * policy.getDelay(2); // ~4000 + jitter
   * policy.getDelay(4); // ~16000 + jitter
   * policy.getDelay(5); // ~30000 + jitter (capped at maxDelay)
   * ```
   */
  getDelay(attempt: number): number {
    if (this.backoff === 'fixed') {
      return this.baseDelay;
    }

    // Exponential backoff: baseDelay * 2^attempt, capped at maxDelay
    const delay = Math.min(this.baseDelay * Math.pow(2, attempt), this.maxDelay);

    // Add random jitter (up to 10% of the computed delay) to prevent
    // thundering herd when multiple clients retry at the same time
    const jitter = delay * 0.1 * Math.random();

    return delay + jitter;
  }
}
