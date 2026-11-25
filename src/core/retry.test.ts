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

import { describe, it, expect } from 'vitest';
import { DefaultRetryPolicy } from './retry';
import { ApiError, NetworkError, ValidationError, AuthenticationError } from './errors';

describe('DefaultRetryPolicy', () => {
  describe('constructor defaults', () => {
    it('uses default configuration when no config is provided', () => {
      const policy = new DefaultRetryPolicy();

      // Should retry on 429 (default retryable status)
      expect(policy.shouldRetry(1, new ApiError('rate limited', 429))).toBe(true);
      // Should not retry after 3 attempts
      expect(policy.shouldRetry(3, new ApiError('rate limited', 429))).toBe(false);
    });

    it('accepts custom configuration', () => {
      const policy = new DefaultRetryPolicy({
        maxAttempts: 5,
        backoff: 'fixed',
        baseDelay: 2000,
        maxDelay: 10000,
        retryableStatuses: [503],
      });

      // Should retry on 503 (custom retryable status)
      expect(policy.shouldRetry(1, new ApiError('unavailable', 503))).toBe(true);
      // Should not retry on 429 (not in custom list)
      expect(policy.shouldRetry(1, new ApiError('rate limited', 429))).toBe(false);
      // Should retry up to 5 attempts
      expect(policy.shouldRetry(4, new ApiError('unavailable', 503))).toBe(true);
      expect(policy.shouldRetry(5, new ApiError('unavailable', 503))).toBe(false);
    });
  });

  describe('shouldRetry', () => {
    const policy = new DefaultRetryPolicy({ maxAttempts: 3 });

    it('returns false when attempt >= maxAttempts', () => {
      expect(policy.shouldRetry(3, new ApiError('error', 500))).toBe(false);
      expect(policy.shouldRetry(4, new ApiError('error', 500))).toBe(false);
      expect(policy.shouldRetry(10, new NetworkError('timeout'))).toBe(false);
    });

    it('returns true for retryable ApiError status codes', () => {
      const retryableStatuses = [429, 500, 502, 503, 504];
      for (const status of retryableStatuses) {
        expect(policy.shouldRetry(1, new ApiError(`error ${status}`, status))).toBe(true);
      }
    });

    it('returns false for non-retryable ApiError status codes', () => {
      const nonRetryableStatuses = [400, 401, 403, 404, 405, 409, 422];
      for (const status of nonRetryableStatuses) {
        expect(policy.shouldRetry(1, new ApiError(`error ${status}`, status))).toBe(false);
      }
    });

    it('returns true for NetworkError when attempts remain', () => {
      expect(policy.shouldRetry(1, new NetworkError('connection refused'))).toBe(true);
      expect(policy.shouldRetry(2, new NetworkError('timeout'))).toBe(true);
    });

    it('returns false for NetworkError when attempts exhausted', () => {
      expect(policy.shouldRetry(3, new NetworkError('connection refused'))).toBe(false);
    });

    it('returns false for ValidationError', () => {
      expect(policy.shouldRetry(1, new ValidationError('invalid input'))).toBe(false);
    });

    it('returns false for AuthenticationError', () => {
      expect(policy.shouldRetry(1, new AuthenticationError('signing failed'))).toBe(false);
    });

    it('returns false for unknown error types', () => {
      expect(policy.shouldRetry(1, new Error('generic error'))).toBe(false);
      expect(policy.shouldRetry(1, 'string error')).toBe(false);
      expect(policy.shouldRetry(1, null)).toBe(false);
      expect(policy.shouldRetry(1, undefined)).toBe(false);
    });
  });

  describe('getDelay - fixed backoff', () => {
    const policy = new DefaultRetryPolicy({
      backoff: 'fixed',
      baseDelay: 2000,
    });

    it('returns constant baseDelay regardless of attempt', () => {
      expect(policy.getDelay(0)).toBe(2000);
      expect(policy.getDelay(1)).toBe(2000);
      expect(policy.getDelay(2)).toBe(2000);
      expect(policy.getDelay(5)).toBe(2000);
    });
  });

  describe('getDelay - exponential backoff', () => {
    const policy = new DefaultRetryPolicy({
      backoff: 'exponential',
      baseDelay: 1000,
      maxDelay: 30000,
    });

    it('increases delay exponentially with attempt number', () => {
      // Attempt 0: baseDelay * 2^0 = 1000 + jitter (up to 10%)
      const delay0 = policy.getDelay(0);
      expect(delay0).toBeGreaterThanOrEqual(1000);
      expect(delay0).toBeLessThanOrEqual(1100); // 1000 + 10% jitter

      // Attempt 1: baseDelay * 2^1 = 2000 + jitter
      const delay1 = policy.getDelay(1);
      expect(delay1).toBeGreaterThanOrEqual(2000);
      expect(delay1).toBeLessThanOrEqual(2200);

      // Attempt 2: baseDelay * 2^2 = 4000 + jitter
      const delay2 = policy.getDelay(2);
      expect(delay2).toBeGreaterThanOrEqual(4000);
      expect(delay2).toBeLessThanOrEqual(4400);
    });

    it('caps delay at maxDelay', () => {
      // Attempt 5: baseDelay * 2^5 = 32000, capped at 30000 + jitter
      const delay = policy.getDelay(5);
      expect(delay).toBeGreaterThanOrEqual(30000);
      expect(delay).toBeLessThanOrEqual(33000); // 30000 + 10% jitter

      // Very high attempt: still capped
      const delayHigh = policy.getDelay(20);
      expect(delayHigh).toBeGreaterThanOrEqual(30000);
      expect(delayHigh).toBeLessThanOrEqual(33000);
    });

    it('adds jitter to prevent thundering herd', () => {
      // Run multiple times and verify not all delays are identical
      const delays = Array.from({ length: 20 }, () => policy.getDelay(2));
      const uniqueDelays = new Set(delays);
      // With random jitter, we expect some variation (extremely unlikely all 20 are identical)
      expect(uniqueDelays.size).toBeGreaterThan(1);
    });
  });

  describe('static never()', () => {
    it('creates a policy that never retries', () => {
      const policy = DefaultRetryPolicy.never();

      // Should never retry regardless of error type
      expect(policy.shouldRetry(0, new ApiError('error', 500))).toBe(false);
      expect(policy.shouldRetry(0, new NetworkError('timeout'))).toBe(false);
      expect(policy.shouldRetry(0, new ApiError('rate limited', 429))).toBe(false);
    });
  });

  describe('edge cases', () => {
    it('handles maxAttempts of 1', () => {
      const policy = new DefaultRetryPolicy({ maxAttempts: 1 });
      expect(policy.shouldRetry(0, new ApiError('error', 500))).toBe(true);
      expect(policy.shouldRetry(1, new ApiError('error', 500))).toBe(false);
    });

    it('handles empty retryableStatuses', () => {
      const policy = new DefaultRetryPolicy({ retryableStatuses: [] });
      expect(policy.shouldRetry(0, new ApiError('error', 500))).toBe(false);
      expect(policy.shouldRetry(0, new ApiError('error', 429))).toBe(false);
      // NetworkError is still retryable (not based on status codes)
      expect(policy.shouldRetry(0, new NetworkError('timeout'))).toBe(true);
    });

    it('handles baseDelay of 0', () => {
      const policy = new DefaultRetryPolicy({ backoff: 'fixed', baseDelay: 0 });
      expect(policy.getDelay(0)).toBe(0);
    });
  });
});
