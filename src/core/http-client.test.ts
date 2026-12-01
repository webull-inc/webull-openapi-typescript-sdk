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

import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as os from 'node:os';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import axios from 'axios';
import { HttpClient, sleep } from './http-client';
import { ApiError, NetworkError } from './errors';
import { createConsoleLogger } from './logger';
import type { ResolvedConfig } from '../config';
import type { ISigner, IEndpointResolver, IRetryPolicy, SignResult } from '../types/common';

// `vi.mock` factories are hoisted above regular variable declarations, so any
// mock function referenced inside the factory must be created via `vi.hoisted`.
const { mockAxiosRequest, mockAxiosModuleRequest } = vi.hoisted(() => ({
  mockAxiosRequest: vi.fn(),
  mockAxiosModuleRequest: vi.fn(),
}));
const mockAxiosInstance = { request: mockAxiosRequest };

vi.mock('axios', () => ({
  default: {
    create: vi.fn(() => mockAxiosInstance),
    // `TokenManager` (invoked internally for the auto-token flow) calls
    // `axios.request()` directly rather than via `axios.create()`, so the
    // mock module must expose both.
    request: mockAxiosModuleRequest,
  },
}));

// Helper to get the mock axios instance
function getMockAxios() {
  return mockAxiosInstance;
}

// ─── Test Fixtures ───────────────────────────────────────────────────────────

function createMockConfig(overrides?: Partial<ResolvedConfig>): ResolvedConfig {
  return {
    appKey: 'test-app-key',
    appSecret: 'test-app-secret',
    region: 'us',
    accessToken: '',
    endpoints: {},
    timeout: 15000,
    retry: {
      maxAttempts: 3,
      backoff: 'exponential',
      baseDelay: 1000,
      maxDelay: 30000,
      retryableStatuses: [429, 500, 502, 503, 504],
    },
    logger: createConsoleLogger('silent'),
    ...overrides,
  };
}

function createMockSigner(): ISigner {
  const mockSignResult: SignResult = {
    signature: 'mock-signature',
    headers: {
      'x-app-key': 'test-app-key',
      'x-timestamp': '1700000000000',
      'x-signature-version': '1.0',
      'x-signature-algorithm': 'HMAC-SHA256',
      'x-signature-nonce': 'mock-nonce',
      'x-signature': 'mock-signature',
      'Host': 'api.webull.com',
    },
  };
  return {
    sign: vi.fn().mockReturnValue(mockSignResult),
  };
}

function createMockEndpointResolver(): IEndpointResolver {
  return {
    resolve: vi.fn().mockReturnValue('api.webull.com'),
  };
}

function createMockRetryPolicy(): IRetryPolicy {
  return {
    shouldRetry: vi.fn().mockReturnValue(false),
    getDelay: vi.fn().mockReturnValue(100),
  };
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('HttpClient', () => {
  let config: ResolvedConfig;
  let signer: ISigner;
  let resolver: IEndpointResolver;
  let retryPolicy: IRetryPolicy;
  let httpClient: HttpClient;

  beforeEach(() => {
    vi.clearAllMocks();
    mockAxiosModuleRequest.mockReset();
    config = createMockConfig();
    signer = createMockSigner();
    resolver = createMockEndpointResolver();
    retryPolicy = createMockRetryPolicy();
    // TokenManager persists to disk by default (conf/token.txt under cwd).
    // Point it at a unique throwaway directory so tests never touch real
    // repo files or collide with other test runs.
    httpClient = new HttpClient(config, signer, resolver, retryPolicy, {
      tokenDir: path.join(os.tmpdir(), `webull-sdk-test-${randomUUID()}`),
    });
  });

  describe('constructor', () => {
    it('creates an axios instance with the configured timeout', () => {
      expect(axios.create).toHaveBeenCalledWith({ timeout: 15000 });
    });

    it('uses custom timeout from config', () => {
      vi.clearAllMocks();
      const customConfig = createMockConfig({ timeout: 30000 });
      new HttpClient(customConfig, signer, resolver, retryPolicy);
      expect(axios.create).toHaveBeenCalledWith({ timeout: 30000 });
    });
  });

  describe('request - successful GET', () => {
    it('resolves endpoint, signs request, and returns response data', async () => {
      const mockResponse = { data: { accounts: [{ id: '123' }] } };
      getMockAxios().request.mockResolvedValueOnce(mockResponse);

      const result = await httpClient.request({
        method: 'GET',
        path: '/trade/account/list',
      });

      expect(result).toEqual({ accounts: [{ id: '123' }] });
      expect(resolver.resolve).toHaveBeenCalledWith('us', 'api');
      expect(signer.sign).toHaveBeenCalledWith({
        method: 'GET',
        uri: '/trade/account/list',
        host: 'api.webull.com',
        queryParams: undefined,
        body: undefined,
        algorithm: 'HMAC-SHA256',
      });
    });

    it('passes query parameters to signer and axios', async () => {
      getMockAxios().request.mockResolvedValueOnce({ data: {} });

      await httpClient.request({
        method: 'GET',
        path: '/data/bars',
        query: { symbol: 'AAPL', count: 10 },
      });

      expect(signer.sign).toHaveBeenCalledWith(
        expect.objectContaining({
          queryParams: { symbol: 'AAPL', count: '10' },
        }),
      );

      expect(getMockAxios().request).toHaveBeenCalledWith(
        expect.objectContaining({
          params: { symbol: 'AAPL', count: '10' },
        }),
      );
    });

    it('filters out undefined query parameters', async () => {
      getMockAxios().request.mockResolvedValueOnce({ data: {} });

      await httpClient.request({
        method: 'GET',
        path: '/data/bars',
        query: { symbol: 'AAPL', count: undefined, timespan: 'D' },
      });

      expect(signer.sign).toHaveBeenCalledWith(
        expect.objectContaining({
          queryParams: { symbol: 'AAPL', timespan: 'D' },
        }),
      );
    });
  });

  describe('request - successful POST', () => {
    it('serializes body to JSON and passes to signer', async () => {
      getMockAxios().request.mockResolvedValueOnce({ data: { orderId: 'ord-1' } });

      const body = { symbol: 'AAPL', side: 'BUY', quantity: 10 };
      const result = await httpClient.request({
        method: 'POST',
        path: '/trade/order/place',
        query: { account_id: '12345' },
        body,
      });

      expect(result).toEqual({ orderId: 'ord-1' });
      expect(signer.sign).toHaveBeenCalledWith(
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify(body),
        }),
      );

      // Verify Content-Type header is set
      expect(getMockAxios().request).toHaveBeenCalledWith(
        expect.objectContaining({
          data: JSON.stringify(body),
          headers: expect.objectContaining({
            'Content-Type': 'application/json',
          }),
        }),
      );
    });
  });

  describe('request - headers', () => {
    it('attaches x-version header with value v3 by default', async () => {
      getMockAxios().request.mockResolvedValueOnce({ data: {} });

      await httpClient.request({ method: 'GET', path: '/test' });

      expect(getMockAxios().request).toHaveBeenCalledWith(
        expect.objectContaining({
          headers: expect.objectContaining({
            'x-version': 'v3',
          }),
        }),
      );
    });

    it('attaches access token header when configured', async () => {
      const configWithToken = createMockConfig({ accessToken: 'my-access-token' });
      const client = new HttpClient(configWithToken, signer, resolver, retryPolicy);
      getMockAxios().request.mockResolvedValueOnce({ data: {} });

      await client.request({ method: 'GET', path: '/test' });

      expect(getMockAxios().request).toHaveBeenCalledWith(
        expect.objectContaining({
          headers: expect.objectContaining({
            'x-access-token': 'my-access-token',
          }),
        }),
      );
    });

    it('does not attach access token header when not configured', async () => {
      getMockAxios().request.mockResolvedValueOnce({ data: {} });

      await httpClient.request({ method: 'GET', path: '/test' });

      const callHeaders = getMockAxios().request.mock.calls[0]![0].headers;
      expect(callHeaders['x-access-token']).toBeUndefined();
    });

    it('includes signature headers from signer', async () => {
      getMockAxios().request.mockResolvedValueOnce({ data: {} });

      await httpClient.request({ method: 'GET', path: '/test' });

      expect(getMockAxios().request).toHaveBeenCalledWith(
        expect.objectContaining({
          headers: expect.objectContaining({
            'x-app-key': 'test-app-key',
            'x-signature': 'mock-signature',
            'x-signature-algorithm': 'HMAC-SHA256',
            'x-signature-nonce': 'mock-nonce',
            'x-timestamp': '1700000000000',
          }),
        }),
      );
    });

    it('allows caller-provided headers to override defaults', async () => {
      getMockAxios().request.mockResolvedValueOnce({ data: {} });

      await httpClient.request({
        method: 'GET',
        path: '/test',
        headers: { 'x-custom': 'value', 'x-version': 'v3' },
      });

      expect(getMockAxios().request).toHaveBeenCalledWith(
        expect.objectContaining({
          headers: expect.objectContaining({
            'x-custom': 'value',
            'x-version': 'v3',
          }),
        }),
      );
    });
  });

  describe('request - endpoint resolution', () => {
    it('uses custom endpoint override when configured', async () => {
      const configWithOverride = createMockConfig({
        endpoints: { 'api': 'custom-api.example.com' },
      });
      const client = new HttpClient(configWithOverride, signer, resolver, retryPolicy);
      getMockAxios().request.mockResolvedValueOnce({ data: {} });

      await client.request({ method: 'GET', path: '/test' });

      // Should NOT call the resolver since override exists
      expect(resolver.resolve).not.toHaveBeenCalled();
      expect(getMockAxios().request).toHaveBeenCalledWith(
        expect.objectContaining({
          url: 'https://custom-api.example.com/test',
        }),
      );
    });

    it('uses EndpointResolver when no override exists', async () => {
      getMockAxios().request.mockResolvedValueOnce({ data: {} });

      await httpClient.request({ method: 'GET', path: '/test' });

      expect(resolver.resolve).toHaveBeenCalledWith('us', 'api');
      expect(getMockAxios().request).toHaveBeenCalledWith(
        expect.objectContaining({
          url: 'https://api.webull.com/test',
        }),
      );
    });

    it('resolves different service types', async () => {
      getMockAxios().request.mockResolvedValueOnce({ data: {} });
      (resolver.resolve as ReturnType<typeof vi.fn>).mockReturnValueOnce('data-api.webull.com');

      await httpClient.request({
        method: 'GET',
        path: '/data/bars',
        serviceType: 'quotes-api',
      });

      expect(resolver.resolve).toHaveBeenCalledWith('us', 'quotes-api');
    });
  });

  describe('request - error handling', () => {
    it('wraps non-2xx responses into ApiError', async () => {
      const axiosError = {
        isAxiosError: true,
        response: {
          status: 400,
          data: { message: 'Invalid parameter' },
          headers: { 'x-request-id': 'req-123' },
        },
        message: 'Request failed with status code 400',
      };
      getMockAxios().request.mockRejectedValueOnce(axiosError);

      await expect(
        httpClient.request({ method: 'GET', path: '/test' }),
      ).rejects.toThrow(ApiError);

      try {
        await httpClient.request({ method: 'GET', path: '/test' });
      } catch (error) {
        // Reset for the actual assertion
      }
    });

    it('wraps timeout errors into NetworkError', async () => {
      const axiosError = {
        isAxiosError: true,
        response: undefined,
        request: {},
        code: 'ECONNABORTED',
        message: 'timeout of 15000ms exceeded',
      };
      getMockAxios().request.mockRejectedValueOnce(axiosError);

      await expect(
        httpClient.request({ method: 'GET', path: '/test' }),
      ).rejects.toThrow(NetworkError);
    });

    it('wraps connection errors into NetworkError', async () => {
      const axiosError = {
        isAxiosError: true,
        response: undefined,
        request: {},
        code: 'ECONNREFUSED',
        message: 'connect ECONNREFUSED 127.0.0.1:443',
      };
      getMockAxios().request.mockRejectedValueOnce(axiosError);

      await expect(
        httpClient.request({ method: 'GET', path: '/test' }),
      ).rejects.toThrow(NetworkError);
    });

    it('wraps unknown errors into NetworkError', async () => {
      getMockAxios().request.mockRejectedValueOnce(new Error('unexpected'));

      await expect(
        httpClient.request({ method: 'GET', path: '/test' }),
      ).rejects.toThrow(NetworkError);
    });

    it('extracts request ID from response headers', async () => {
      const axiosError = {
        isAxiosError: true,
        response: {
          status: 500,
          data: { message: 'Internal error' },
          headers: { 'x-request-id': 'req-abc-123' },
        },
        message: 'Request failed',
      };
      getMockAxios().request.mockRejectedValueOnce(axiosError);

      try {
        await httpClient.request({ method: 'GET', path: '/test' });
      } catch (error) {
        expect(error).toBeInstanceOf(ApiError);
        expect((error as ApiError).requestId).toBe('req-abc-123');
        expect((error as ApiError).statusCode).toBe(500);
      }
    });
  });

  describe('request - logging', () => {
    const failure = {
      isAxiosError: true,
      response: {
        status: 400,
        data: { message: 'Bad request', account_number: 'ACCT-SECRET-123' },
        headers: { 'x-request-id': 'req-42' },
      },
      message: 'Request failed',
    };

    function clientWithLogger(lines: string[]): HttpClient {
      const record = (level: string) => (m: string) => { lines.push(`${level} ${m}`); };
      return new HttpClient(
        createMockConfig({ logger: { debug: record('debug'), info: record('info'), warn: record('warn'), error: record('error') } }),
        signer, resolver, retryPolicy,
        { tokenDir: path.join(os.tmpdir(), `webull-sdk-test-${randomUUID()}`) },
      );
    }

    it('logs failures at debug level with request id and server message, not the raw body', async () => {
      const lines: string[] = [];
      getMockAxios().request.mockRejectedValueOnce(failure);

      await expect(clientWithLogger(lines).request({ method: 'GET', path: '/test' })).rejects.toThrow(ApiError);

      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatch(/^debug Request failed: GET \/test -> 400 request-id:req-42 message:Bad request$/);
      expect(lines.join('\n')).not.toContain('ACCT-SECRET-123');
    });

    it('writes nothing to the console for a failed request with the default logger', async () => {
      const spies = (['log', 'debug', 'info', 'warn', 'error'] as const)
        .map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
      const defaultConfig = { ...createMockConfig() } as Partial<ResolvedConfig>;
      delete defaultConfig.logger;
      const client = new HttpClient(defaultConfig as ResolvedConfig, signer, resolver, retryPolicy, {
        tokenDir: path.join(os.tmpdir(), `webull-sdk-test-${randomUUID()}`),
      });
      getMockAxios().request.mockRejectedValueOnce(failure);

      await expect(client.request({ method: 'GET', path: '/test' })).rejects.toThrow(ApiError);

      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    });
  });

  describe('request - POST is never retried', () => {
    // A POST may already have been processed by the server (e.g. an order was
    // created but the response timed out). Re-sending it could duplicate the
    // order, so POST requests must fail immediately.
    it('does not retry a POST that times out, even if the policy would allow it', async () => {
      const timeoutError = {
        isAxiosError: true,
        code: 'ECONNABORTED',
        message: 'timeout of 15000ms exceeded',
      };
      getMockAxios().request.mockRejectedValueOnce(timeoutError);
      (retryPolicy.shouldRetry as ReturnType<typeof vi.fn>).mockReturnValue(true);

      await expect(
        httpClient.request({ method: 'POST', path: '/trading/orders/place', body: { symbol: 'AAPL' } }),
      ).rejects.toThrow(NetworkError);

      expect(getMockAxios().request).toHaveBeenCalledTimes(1);
      expect(retryPolicy.shouldRetry).not.toHaveBeenCalled();
    });

    it('does not retry a POST that gets a retryable status (503)', async () => {
      const axiosError = {
        isAxiosError: true,
        response: { status: 503, data: { message: 'Service unavailable' }, headers: {} },
        message: 'Request failed',
      };
      getMockAxios().request.mockRejectedValueOnce(axiosError);
      (retryPolicy.shouldRetry as ReturnType<typeof vi.fn>).mockReturnValue(true);

      await expect(
        httpClient.request({ method: 'POST', path: '/trading/orders/place', body: { symbol: 'AAPL' } }),
      ).rejects.toThrow(ApiError);

      expect(getMockAxios().request).toHaveBeenCalledTimes(1);
    });

    it('still retries a GET with the same failure', async () => {
      const timeoutError = {
        isAxiosError: true,
        code: 'ECONNABORTED',
        message: 'timeout of 15000ms exceeded',
      };
      getMockAxios().request
        .mockRejectedValueOnce(timeoutError)
        .mockResolvedValueOnce({ data: { ok: true } });
      (retryPolicy.shouldRetry as ReturnType<typeof vi.fn>).mockReturnValueOnce(true);

      const result = await httpClient.request({ method: 'GET', path: '/test' });

      expect(result).toEqual({ ok: true });
      expect(getMockAxios().request).toHaveBeenCalledTimes(2);
    });
  });

  describe('request - retry logic', () => {
    it('retries on retryable errors when policy allows', async () => {
      const axiosError = {
        isAxiosError: true,
        response: {
          status: 503,
          data: { message: 'Service unavailable' },
          headers: {},
        },
        message: 'Request failed',
      };

      // First call fails, second succeeds
      getMockAxios().request
        .mockRejectedValueOnce(axiosError)
        .mockResolvedValueOnce({ data: { success: true } });

      // Allow retry on first attempt
      (retryPolicy.shouldRetry as ReturnType<typeof vi.fn>)
        .mockReturnValueOnce(true);

      const result = await httpClient.request({ method: 'GET', path: '/test' });

      expect(result).toEqual({ success: true });
      expect(getMockAxios().request).toHaveBeenCalledTimes(2);
      expect(retryPolicy.getDelay).toHaveBeenCalledWith(0);
    });

    it('does not retry when policy says no', async () => {
      const axiosError = {
        isAxiosError: true,
        response: {
          status: 400,
          data: { message: 'Bad request' },
          headers: {},
        },
        message: 'Request failed',
      };
      getMockAxios().request.mockRejectedValueOnce(axiosError);
      (retryPolicy.shouldRetry as ReturnType<typeof vi.fn>).mockReturnValueOnce(false);

      await expect(
        httpClient.request({ method: 'GET', path: '/test' }),
      ).rejects.toThrow(ApiError);

      expect(getMockAxios().request).toHaveBeenCalledTimes(1);
    });

    it('throws last error when retries are exhausted', async () => {
      const axiosError = {
        isAxiosError: true,
        response: {
          status: 503,
          data: { message: 'Service unavailable' },
          headers: {},
        },
        message: 'Request failed',
      };

      getMockAxios().request
        .mockRejectedValueOnce(axiosError)
        .mockRejectedValueOnce(axiosError)
        .mockRejectedValueOnce(axiosError);

      (retryPolicy.shouldRetry as ReturnType<typeof vi.fn>)
        .mockReturnValueOnce(true)
        .mockReturnValueOnce(true)
        .mockReturnValueOnce(false);

      await expect(
        httpClient.request({ method: 'GET', path: '/test' }),
      ).rejects.toThrow(ApiError);

      expect(getMockAxios().request).toHaveBeenCalledTimes(3);
      expect(retryPolicy.getDelay).toHaveBeenCalledTimes(2);
    });

    it('re-signs request on each retry attempt', async () => {
      const axiosError = {
        isAxiosError: true,
        response: {
          status: 500,
          data: { message: 'Server error' },
          headers: {},
        },
        message: 'Request failed',
      };

      getMockAxios().request
        .mockRejectedValueOnce(axiosError)
        .mockResolvedValueOnce({ data: {} });

      (retryPolicy.shouldRetry as ReturnType<typeof vi.fn>).mockReturnValueOnce(true);

      await httpClient.request({ method: 'GET', path: '/test' });

      // Signer should be called twice (once per attempt)
      expect(signer.sign).toHaveBeenCalledTimes(2);
    });
  });

  describe('auto token management', () => {
    function invalidTokenError() {
      return {
        isAxiosError: true,
        response: {
          status: 401,
          data: { error_code: 'INVALID_TOKEN', message: 'Header x-access-token is missing or invalid.' },
          headers: {},
        },
        message: 'Request failed',
      };
    }

    it('skips the create/check token flow when token_check_enabled is false', async () => {
      // The business request fails with INVALID_TOKEN.
      getMockAxios().request.mockRejectedValueOnce(invalidTokenError());
      (retryPolicy.shouldRetry as ReturnType<typeof vi.fn>).mockReturnValueOnce(false);

      // TokenManager's GET /openapi/config call (via axios.request) reports disabled.
      mockAxiosModuleRequest.mockResolvedValueOnce({
        status: 200,
        data: { token_check_enabled: false },
      });

      await expect(
        httpClient.request({ method: 'GET', path: '/trading/accounts/list' }),
      ).rejects.toThrow(ApiError);

      // Only the config lookup should have gone out; no create_token call.
      expect(mockAxiosModuleRequest).toHaveBeenCalledTimes(1);
      const configCall = mockAxiosModuleRequest.mock.calls[0]![0] as { url: string };
      expect(configCall.url).toContain('/openapi/config');
    });

    it('runs the create/check token flow when token_check_enabled is true, then retries', async () => {
      // First business request fails with INVALID_TOKEN, retry succeeds.
      getMockAxios().request
        .mockRejectedValueOnce(invalidTokenError())
        .mockResolvedValueOnce({ data: { accounts: [] } });
      (retryPolicy.shouldRetry as ReturnType<typeof vi.fn>).mockReturnValueOnce(false);

      // TokenManager's config and create_token calls (both via axios.request).
      mockAxiosModuleRequest
        .mockResolvedValueOnce({ status: 200, data: { token_check_enabled: true } })
        .mockResolvedValueOnce({ status: 200, data: { token: 'new-token', expires: 1, status: 'NORMAL' } });

      const result = await httpClient.request({ method: 'GET', path: '/trading/accounts/list' });

      expect(result).toEqual({ accounts: [] });
      expect(getMockAxios().request).toHaveBeenCalledTimes(2);
      // config lookup + create_token
      expect(mockAxiosModuleRequest).toHaveBeenCalledTimes(2);
    });

    it('surfaces the real token creation error (e.g. 417) instead of the original 401', async () => {
      // Business request fails with INVALID_TOKEN.
      getMockAxios().request.mockRejectedValueOnce(invalidTokenError());

      // Config says enabled, then create_token fails with 417 2FA_VERIFY_FAILED.
      mockAxiosModuleRequest
        .mockResolvedValueOnce({ status: 200, data: { token_check_enabled: true } })
        .mockRejectedValueOnce({
          isAxiosError: true,
          response: {
            status: 417,
            data: { error_code: '2FA_VERIFY_FAILED', message: 'start 2FA verification failed.' },
            headers: { 'x-request-id': 'req-2fa' },
          },
          message: 'Request failed',
        });

      // The caller should receive the 417 error, not the original 401.
      await expect(
        httpClient.request({ method: 'GET', path: '/trading/accounts/list' }),
      ).rejects.toMatchObject({
        statusCode: 417,
        serverMessage: 'start 2FA verification failed.',
        requestId: 'req-2fa',
      });

      // The original business request was attempted only once (no retry after
      // the token flow surfaced its own error).
      expect(getMockAxios().request).toHaveBeenCalledTimes(1);
    });
  });
});

describe('HttpClient token initialization and client source', () => {
  function build(overrides?: Partial<ResolvedConfig>) {
    const cfg = createMockConfig(overrides);
    const resolver = createMockEndpointResolver();
    const client = new HttpClient(cfg, createMockSigner(), resolver, createMockRetryPolicy(), {
      tokenDir: path.join(os.tmpdir(), `webull-sdk-test-${randomUUID()}`),
    });
    return { client, resolver };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    mockAxiosModuleRequest.mockReset();
  });

  it('initializeToken resolves the api host through the endpoint resolver', async () => {
    const { client, resolver } = build();
    mockAxiosModuleRequest.mockResolvedValue({ status: 200, data: { tokenCheckEnabled: false } });
    await client.initializeToken();
    expect(resolver.resolve).toHaveBeenCalledWith('us', 'api');
    expect(mockAxiosModuleRequest).toHaveBeenCalledTimes(1);
    expect(mockAxiosModuleRequest.mock.calls[0]![0].url).toBe('https://api.webull.com/openapi/config');
  });

  it('initializeToken prefers a configured endpoint override', async () => {
    const { client, resolver } = build({ endpoints: { api: 'custom.example.com' } });
    mockAxiosModuleRequest.mockResolvedValue({ status: 200, data: { tokenCheckEnabled: false } });
    await client.initializeToken('api');
    expect(resolver.resolve).not.toHaveBeenCalled();
    expect(mockAxiosModuleRequest.mock.calls[0]![0].url).toBe('https://custom.example.com/openapi/config');
  });

  it('sends the client source from the environment when set', async () => {
    vi.stubEnv('WEBULL_CLIENT_SOURCE', '  my-app  ');
    const { client } = build();
    getMockAxios().request.mockResolvedValue({ status: 200, data: {}, headers: {} });
    await client.request({ method: 'GET', path: '/x' });
    const headers = getMockAxios().request.mock.calls[0]![0].headers;
    expect(Object.values(headers)).toContain('my-app');
    vi.unstubAllEnvs();
  });

  it('wraps an axios error that has no response and a timeout code', async () => {
    const { client } = build();
    getMockAxios().request.mockRejectedValue({ isAxiosError: true, code: 'ETIMEDOUT', message: 'timeout' });
    await expect(client.request({ method: 'GET', path: '/x' })).rejects.toThrow(/timed out/);
  });
});

describe('sleep', () => {
  it('resolves after the specified delay', async () => {
    vi.useFakeTimers();
    const promise = sleep(1000);
    vi.advanceTimersByTime(1000);
    await promise;
    vi.useRealTimers();
  });

  it('resolves immediately for 0ms delay', async () => {
    vi.useFakeTimers();
    const promise = sleep(0);
    vi.advanceTimersByTime(0);
    await promise;
    vi.useRealTimers();
  });
});
