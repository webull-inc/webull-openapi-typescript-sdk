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
import { describe, it, expect, vi } from 'vitest';
import { DataClient } from './data-client';
import type { IHttpClient, HttpRequestOptions } from '../types/common';

/**
 * Routing guard: every public DataClient method must send exactly one request
 * through the `api` service type (the same host as the trading API), to a
 * market-data style path, with a known HTTP method.
 *
 * The methods take either a params object or positional strings, so each one
 * is called with a generic params object first and with positional strings
 * second. Per-method request shapes are covered in data-client.test.ts.
 */
// Documented enum values are used where the API defines them (rank_type DAY_1,
// sort_by CHANGE_RATIO, direction DESC, position OPEN, imbalance action PRE_OPEN);
// ids and free text are placeholders because the mock http client ignores them.
const GENERIC_PARAMS = {
  symbol: 'AAPL',
  symbols: 'AAPL,MSFT',
  category: 'US_STOCK',
  timespan: 'D',
  count: 1,
  id: 'ID1',
  postId: 'P1',
  newsId: 'N1',
  watchlistId: 'W1',
  name: 'list',
  content: 'text',
  instrumentIds: ['I1'],
  instrumentId: 'I1',
  market: 'US',
  rankType: 'DAY_1',
  keyword: 'apple',
  query: 'apple',
  institutionId: 'INS1',
  startDate: '2026-01-01',
  endDate: '2026-01-31',
  seriesTicker: 'S1',
  eventTicker: 'E1',
  instrumentTicker: 'T1',
  productId: 'PR1',
  productClassId: 'PC1',
  imbalanceActionType: 'PRE_OPEN',
  sortBy: 'CHANGE_RATIO',
  direction: 'DESC',
  sectorId: 'SEC1',
  text: 'hello',
  cik: '0000320193',
  position: 'OPEN',
} as Record<string, unknown>;

// Private helpers on the prototype are not endpoints.
const HELPERS = new Set(['constructor', 'validateRequired', 'boolToString']);
const METHODS = Object.getOwnPropertyNames(DataClient.prototype).filter(
  (name) => !HELPERS.has(name) && typeof (DataClient.prototype as never)[name] === 'function',
);

describe('DataClient routing', () => {
  it('exposes the expected number of public methods', () => {
    expect(METHODS.length).toBeGreaterThanOrEqual(80);
  });

  it.each(METHODS)('%s sends one request through the api service type', async (name) => {
    const request = vi.fn().mockResolvedValue({ data: [], items: [] });
    const client = new DataClient({ request } as IHttpClient);
    const method = (client as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>)[name]!;

    const attempts: unknown[][] = [
      [GENERIC_PARAMS],
      ['AAPL', 'US_STOCK', 'AAPL', 'AAPL'],
      ['W1', 'name', 1],
      ['W1', ['I1']],
      [],
    ];
    let called = false;
    for (const args of attempts) {
      request.mockClear();
      try {
        await method.apply(client, args);
      } catch {
        // Validation rejected this argument shape; try the next one.
      }
      if (request.mock.calls.length > 0) {
        called = true;
        break;
      }
    }

    expect(called, `${name} never reached the http client`).toBe(true);
    expect(request).toHaveBeenCalledTimes(1);
    const options = request.mock.calls[0]![0] as HttpRequestOptions;
    expect(options.serviceType).toBe('api');
    expect(['GET', 'POST', 'PUT', 'DELETE', 'PATCH']).toContain(options.method);
    expect(options.path.startsWith('/')).toBe(true);
  });
});

describe('DataClient optional request fields', () => {
  it('createWatchlist and updateWatchlist send only the fields that are given', async () => {
    const request = vi.fn().mockResolvedValue({});
    const client = new DataClient({ request } as IHttpClient);

    await client.createWatchlist('mine');
    expect(request.mock.calls[0]![0].body).toEqual({ name: 'mine' });
    await client.createWatchlist('mine', 2);
    expect(request.mock.calls[1]![0].body).toEqual({ name: 'mine', sort: 2 });

    await client.updateWatchlist('W1', 'renamed');
    expect(request.mock.calls[2]![0].body).toEqual({ watchlist_id: 'W1', name: 'renamed' });
    await client.updateWatchlist('W1', undefined, 3);
    expect(request.mock.calls[3]![0].body).toEqual({ watchlist_id: 'W1', sort: 3 });
  });
});
