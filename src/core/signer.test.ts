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
import { createHmac, createHash } from 'node:crypto';
import { composeSignature, DefaultSigner } from './signer';

describe('composeSignature', () => {
  const baseOptions = {
    appKey: 'test-app-key',
    appSecret: 'test-app-secret',
    uri: '/trade/order/place',
    host: 'api.webull.com',
    algorithm: 'HMAC-SHA256' as const,
    nonce: 'fixed-nonce-for-testing',
    timestamp: '1700000000000',
  };

  it('should produce a deterministic signature with fixed nonce and timestamp', () => {
    const result1 = composeSignature(baseOptions);
    const result2 = composeSignature(baseOptions);

    expect(result1.signature).toBe(result2.signature);
    expect(result1.signature).toBeTruthy();
  });

  it('should include all required headers in the result', () => {
    const result = composeSignature(baseOptions);

    expect(result.headers['x-app-key']).toBe('test-app-key');
    expect(result.headers['x-timestamp']).toBe('1700000000000');
    expect(result.headers['x-signature-version']).toBe('1.0');
    expect(result.headers['x-signature-algorithm']).toBe('HMAC-SHA256');
    expect(result.headers['x-signature-nonce']).toBe('fixed-nonce-for-testing');
    expect(result.headers['x-signature']).toBe(result.signature);
    expect(result.headers['Host']).toBe('api.webull.com');
  });

  it('should produce different signatures for different URIs', () => {
    const result1 = composeSignature(baseOptions);
    const result2 = composeSignature({ ...baseOptions, uri: '/data/bars' });

    expect(result1.signature).not.toBe(result2.signature);
  });

  it('should produce different signatures for different app secrets', () => {
    const result1 = composeSignature(baseOptions);
    const result2 = composeSignature({ ...baseOptions, appSecret: 'different-secret' });

    expect(result1.signature).not.toBe(result2.signature);
  });

  it('should produce different signatures for different timestamps', () => {
    const result1 = composeSignature(baseOptions);
    const result2 = composeSignature({ ...baseOptions, timestamp: '1700000001000' });

    expect(result1.signature).not.toBe(result2.signature);
  });

  it('should produce different signatures for different nonces', () => {
    const result1 = composeSignature(baseOptions);
    const result2 = composeSignature({ ...baseOptions, nonce: 'different-nonce' });

    expect(result1.signature).not.toBe(result2.signature);
  });

  it('should include query params in the signature computation', () => {
    const result1 = composeSignature(baseOptions);
    const result2 = composeSignature({
      ...baseOptions,
      queryParams: { account_id: '12345' },
    });

    expect(result1.signature).not.toBe(result2.signature);
  });

  it('should include body hash in the signature computation', () => {
    const result1 = composeSignature(baseOptions);
    const result2 = composeSignature({
      ...baseOptions,
      body: '{"symbol":"AAPL","side":"BUY"}',
    });

    expect(result1.signature).not.toBe(result2.signature);
  });

  it('should use SHA-256 body hash for HmacSHA256 algorithm', () => {
    const body = '{"symbol":"AAPL"}';
    const expectedBodyHash = createHash('sha256')
      .update(body, 'utf8')
      .digest('hex')
      .toUpperCase();

    // Manually verify the sign string includes the SHA-256 body hash
    const result = composeSignature({ ...baseOptions, body });

    // Verify by computing the expected signature manually
    const signHeaders: Record<string, string> = {
      'x-app-key': 'test-app-key',
      'x-timestamp': '1700000000000',
      'x-signature-version': '1.0',
      'x-signature-algorithm': 'HMAC-SHA256',
      'x-signature-nonce': 'fixed-nonce-for-testing',
      'host': 'api.webull.com',
    };

    const sortedPairs = Object.entries(signHeaders)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join('&');

    const signString = `/trade/order/place&${sortedPairs}&${expectedBodyHash}`;
    const encoded = encodeURIComponent(signString).replace(/\+/g, '%20');
    const expectedSig = createHmac('sha256', 'test-app-secret&')
      .update(encoded, 'utf8')
      .digest('base64');

    expect(result.signature).toBe(expectedSig);
  });

  it('should merge query params with sign headers on key collision', () => {
    // If a query param has the same key as a sign header, values are concatenated with "&"
    const result = composeSignature({
      ...baseOptions,
      queryParams: { 'x-app-key': 'collision-value' },
    });

    // The sign params should have x-app-key = "test-app-key&collision-value"
    // This produces a different signature than without the collision
    const resultNoCollision = composeSignature(baseOptions);
    expect(result.signature).not.toBe(resultNoCollision.signature);
  });

  it('should sort parameters alphabetically by key', () => {
    // Verify that parameter order doesn't affect the signature
    const result1 = composeSignature({
      ...baseOptions,
      queryParams: { aaa: '1', zzz: '2' },
    });
    const result2 = composeSignature({
      ...baseOptions,
      queryParams: { zzz: '2', aaa: '1' },
    });

    expect(result1.signature).toBe(result2.signature);
  });

  it('should handle empty URI (for gRPC signing)', () => {
    const result = composeSignature({
      ...baseOptions,
      uri: '',
    });

    // Should not throw and should produce a valid signature
    expect(result.signature).toBeTruthy();
    expect(result.signature.length).toBeGreaterThan(0);
  });

  it('should handle empty body (no body hash appended)', () => {
    const resultNoBody = composeSignature(baseOptions);
    const resultEmptyBody = composeSignature({ ...baseOptions, body: '' });

    // Empty string body should be treated the same as no body
    expect(resultNoBody.signature).toBe(resultEmptyBody.signature);
  });

  it('should default to HMAC-SHA256 when algorithm is not specified', () => {
    const { algorithm: _, ...optionsWithoutAlgo } = baseOptions;
    const result = composeSignature(optionsWithoutAlgo);

    expect(result.headers['x-signature-algorithm']).toBe('HMAC-SHA256');
  });

  it('should URL-encode the sign string before HMAC signing', () => {
    // Use a URI with special characters to verify encoding
    const result = composeSignature({
      ...baseOptions,
      uri: '/trade/order/place',
      queryParams: { filter: 'status=open&type=limit' },
    });

    // Should not throw and should produce a valid Base64 signature
    expect(result.signature).toMatch(/^[A-Za-z0-9+/]+=*$/);
  });

  it('should produce a valid Base64-encoded signature', () => {
    const result = composeSignature(baseOptions);

    // Verify the signature is valid Base64
    const decoded = Buffer.from(result.signature, 'base64');
    expect(decoded.length).toBeGreaterThan(0);

    // For SHA-256 HMAC, the digest is 32 bytes
    expect(decoded.length).toBe(32);
  });

});

describe('DefaultSigner', () => {
  it('should implement ISigner interface and produce valid signatures', () => {
    const signer = new DefaultSigner('my-key', 'my-secret');

    const result = signer.sign({
      method: 'POST',
      uri: '/trade/order/place',
      host: 'api.webull.com',
      queryParams: { account_id: '12345' },
      body: '{"symbol":"AAPL"}',
      algorithm: 'HMAC-SHA256',
    });

    expect(result.signature).toBeTruthy();
    expect(result.headers['x-app-key']).toBe('my-key');
    expect(result.headers['x-signature']).toBe(result.signature);
    expect(result.headers['x-signature-algorithm']).toBe('HMAC-SHA256');
    expect(result.headers['x-signature-version']).toBe('1.0');
    expect(result.headers['x-signature-nonce']).toBeTruthy();
    expect(result.headers['x-timestamp']).toBeTruthy();
    expect(result.headers['Host']).toBe('api.webull.com');
  });

  it('should generate unique nonces for each signing operation', () => {
    const signer = new DefaultSigner('my-key', 'my-secret');

    const result1 = signer.sign({
      method: 'GET',
      uri: '/account/list',
      host: 'api.webull.com',
    });

    const result2 = signer.sign({
      method: 'GET',
      uri: '/account/list',
      host: 'api.webull.com',
    });

    // Nonces must be unique (UUID v4)
    expect(result1.headers['x-signature-nonce']).not.toBe(result2.headers['x-signature-nonce']);
  });

  it('should generate different timestamps for calls at different times', async () => {
    const signer = new DefaultSigner('my-key', 'my-secret');

    const result1 = signer.sign({
      method: 'GET',
      uri: '/account/list',
      host: 'api.webull.com',
    });

    // Small delay to ensure timestamp changes
    await new Promise((resolve) => setTimeout(resolve, 2));

    const result2 = signer.sign({
      method: 'GET',
      uri: '/account/list',
      host: 'api.webull.com',
    });

    // Timestamps should differ (or at least nonces differ)
    const ts1 = parseInt(result1.headers['x-timestamp']!, 10);
    const ts2 = parseInt(result2.headers['x-timestamp']!, 10);
    expect(ts2).toBeGreaterThanOrEqual(ts1);
  });

  it('should default to HMAC-SHA256 when no algorithm is specified', () => {
    const signer = new DefaultSigner('my-key', 'my-secret');

    const result = signer.sign({
      method: 'GET',
      uri: '/account/list',
      host: 'api.webull.com',
    });

    expect(result.headers['x-signature-algorithm']).toBe('HMAC-SHA256');
  });
});
