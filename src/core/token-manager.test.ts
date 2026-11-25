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

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const mockRequest = vi.fn();
vi.mock('axios', () => ({
  default: { request: (...args: unknown[]) => mockRequest(...args) },
}));

import { TokenManager } from './token-manager';
import type { ResolvedConfig } from '../config';
import type { ISigner } from '../types/common';

const HOST = 'api.example.com';

function createSigner(): ISigner {
  return {
    sign: vi.fn(() => ({ headers: { 'x-signature': 'sig', 'x-timestamp': 't', 'x-signature-nonce': 'n' } })),
  } as unknown as ISigner;
}

function createConfig(): ResolvedConfig {
  return { appKey: 'app-key-0123456789', timeout: 1000 } as unknown as ResolvedConfig;
}

function sentBodies(apiPath: string): Array<Record<string, unknown>> {
  return mockRequest.mock.calls
    .map((c) => c[0] as { url: string; data?: string })
    .filter((c) => c.url.endsWith(apiPath))
    .map((c) => JSON.parse(c.data ?? '{}') as Record<string, unknown>);
}

describe('TokenManager', () => {
  let dir: string;
  let tokenFile: string;

  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mockRequest.mockReset();
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webull-token-'));
    tokenFile = path.join(dir, 'token.txt');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  function createManager(tokenCheckDurationSeconds = 10, tokenCheckIntervalSeconds = 5): TokenManager {
    return new TokenManager(createConfig(), createSigner(), {
      tokenDir: dir,
      tokenCheckDurationSeconds,
      tokenCheckIntervalSeconds,
    });
  }

  it('passes the locally cached token to create_token and does not call check first', async () => {
    fs.writeFileSync(tokenFile, 'local-token\n123\nPENDING\n');
    mockRequest.mockResolvedValueOnce({ status: 200, data: { token: 'local-token', expires: 999, status: 'NORMAL' } });

    const manager = createManager();
    await expect(manager.acquireToken(HOST)).resolves.toBe('local-token');

    expect(sentBodies('/auth/tokens/create')).toEqual([{ token: 'local-token' }]);
    expect(sentBodies('/auth/tokens/check')).toEqual([]);
  });

  it('sends an empty create_token body when there is no local token', async () => {
    mockRequest.mockResolvedValueOnce({ status: 200, data: { token: 't1', expires: 1, status: 'NORMAL' } });

    await createManager().acquireToken(HOST);

    expect(sentBodies('/auth/tokens/create')).toEqual([{}]);
  });

  // Credentials must never reach the logs in clear text. The token travels in
  // the request body of create_token (cached token) and check_token (polling),
  // so the body must not be logged.
  function allLogOutput(): string {
    return [...vi.mocked(console.log).mock.calls, ...vi.mocked(console.error).mock.calls]
      .map((args) => args.map(String).join(' '))
      .join('\n');
  }

  it('does not write the full token to the logs (cached token + check_token polling)', async () => {
    const token = 'LONG-TOKEN-0123456789-ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    fs.writeFileSync(tokenFile, `${token}\n123\nPENDING\n`);
    mockRequest
      .mockResolvedValueOnce({ status: 200, data: { token, expires: 1, status: 'PENDING' } })
      .mockResolvedValueOnce({ status: 200, data: { token, expires: 2, status: 'NORMAL' } });

    await createManager().acquireToken(HOST);

    // The token really is sent in the request bodies, so the log check below is meaningful.
    expect(sentBodies('/auth/tokens/create')).toEqual([{ token }]);
    expect(sentBodies('/auth/tokens/check')).toEqual([{ token }]);

    expect(allLogOutput()).not.toContain(token);
  });

  it('does not write the full request signature to the logs', async () => {
    const signature = 'SIGNATURE-0123456789-ABCDEFGHIJKLMNOPQRSTUVWXYZ=';
    const signer = {
      sign: vi.fn(() => ({
        headers: { 'x-signature': signature, 'x-timestamp': 't', 'x-signature-nonce': 'n' },
      })),
    } as unknown as ISigner;
    mockRequest.mockResolvedValueOnce({ status: 200, data: { token: 't1', expires: 1, status: 'NORMAL' } });

    await new TokenManager(createConfig(), signer, { tokenDir: dir }).acquireToken(HOST);

    expect(allLogOutput()).not.toContain(signature);
  });

  it('does not attach an unverified token to requests while polling', async () => {
    vi.useFakeTimers();
    mockRequest
      .mockResolvedValueOnce({ status: 200, data: { token: 't1', expires: 1, status: 'PENDING' } })
      .mockResolvedValueOnce({ status: 200, data: { token: 't1', expires: 1, status: 'PENDING' } })
      .mockResolvedValueOnce({ status: 200, data: { token: 't1', expires: 2, status: 'NORMAL' } });

    const manager = createManager();
    const promise = manager.acquireToken(HOST);

    // create_token (PENDING) and the first check_token (PENDING) have run.
    await vi.advanceTimersByTimeAsync(4999);
    expect(manager.getToken()).toBeNull();

    // Second check_token after the interval reports NORMAL.
    await vi.advanceTimersByTimeAsync(1);
    await expect(promise).resolves.toBe('t1');
    expect(manager.getToken()).toBe('t1');
    expect(fs.readFileSync(tokenFile, 'utf8')).toBe('t1\n2\nNORMAL');
  });

  it('runs the first check_token immediately without sleeping', async () => {
    vi.useFakeTimers();
    mockRequest
      .mockResolvedValueOnce({ status: 200, data: { token: 't1', expires: 1, status: 'PENDING' } })
      .mockResolvedValueOnce({ status: 200, data: { token: 't1', expires: 2, status: 'NORMAL' } });

    const promise = createManager().acquireToken(HOST);
    await vi.advanceTimersByTimeAsync(0);

    await expect(promise).resolves.toBe('t1');
    expect(sentBodies('/auth/tokens/check')).toEqual([{ token: 't1' }]);
  });

  it('persists the pending token on timeout so the next run continues the same session', async () => {
    vi.useFakeTimers();
    mockRequest.mockResolvedValue({ status: 200, data: { token: 't1', expires: 7, status: 'PENDING' } });

    const manager = createManager(10, 5);
    const promise = manager.acquireToken(HOST);
    const assertion = expect(promise).rejects.toThrow(/timed out/);
    await vi.advanceTimersByTimeAsync(20000);
    await assertion;

    expect(manager.getToken()).toBeNull();
    expect(fs.readFileSync(tokenFile, 'utf8')).toBe('t1\n7\nPENDING');

    // A new manager (next run) must pass the pending token to create_token.
    const next = createManager();
    mockRequest.mockReset();
    mockRequest.mockResolvedValueOnce({ status: 200, data: { token: 't1', expires: 8, status: 'NORMAL' } });
    await next.acquireToken(HOST);
    expect(sentBodies('/auth/tokens/create')).toEqual([{ token: 't1' }]);
  });

  it('throws when check_token reports INVALID or EXPIRED', async () => {
    mockRequest
      .mockResolvedValueOnce({ status: 200, data: { token: 't1', expires: 1, status: 'PENDING' } })
      .mockResolvedValueOnce({ status: 200, data: { token: 't1', expires: 1, status: 'EXPIRED' } });

    await expect(createManager().acquireToken(HOST)).rejects.toThrow(/Status: EXPIRED/);
  });

  it('throws when create_token returns no token or status', async () => {
    mockRequest.mockResolvedValueOnce({ status: 200, data: { token: 't1' } });
    await expect(createManager().acquireToken(HOST)).rejects.toThrow(/Failed to create token/);
  });

  it('shares one in-flight acquisition and propagates its failure to all callers', async () => {
    mockRequest.mockResolvedValueOnce({ status: 200, data: {} });

    const manager = createManager();
    const a = manager.acquireToken(HOST);
    const b = manager.acquireToken(HOST);

    await expect(a).rejects.toThrow(/Failed to create token/);
    await expect(b).rejects.toThrow(/Failed to create token/);
    expect(sentBodies('/auth/tokens/create')).toHaveLength(1);
  });

  it('throws when check_token returns a response with missing fields', async () => {
    mockRequest
      .mockResolvedValueOnce({ status: 200, data: { token: 't1', expires: 1, status: 'PENDING' } })
      .mockResolvedValueOnce({ status: 200, data: { token: 't1', status: 'NORMAL' } });

    await expect(createManager().acquireToken(HOST)).rejects.toThrow(/Failed to check token/);
  });

  it('loads the local token as-is without status or expiry checks', () => {
    fs.writeFileSync(tokenFile, 'local\n1\nPENDING\n');
    expect(createManager().getToken()).toBe('local');
  });
});
