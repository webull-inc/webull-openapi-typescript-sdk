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
import { TradeClient } from './trade-client';
import { ValidationError } from '../core/errors';
import type { IHttpClient, HttpRequestOptions } from '../types/common';
import type { TradeOrderItem } from './types';

function createMockHttpClient(): IHttpClient & { request: ReturnType<typeof vi.fn> } {
  return { request: vi.fn().mockResolvedValue({}) };
}

const stockOrder = { market: 'US', instrumentType: 'EQUITY', symbol: 'AAPL' } as unknown as TradeOrderItem;
const optionOrder = {
  legs: [{ market: 'US', instrumentType: 'OPTION' }],
} as unknown as TradeOrderItem;

describe('TradeClient', () => {
  let http: ReturnType<typeof createMockHttpClient>;
  let client: TradeClient;

  const lastCall = (): HttpRequestOptions => http.request.mock.calls[0]![0] as HttpRequestOptions;

  beforeEach(() => {
    http = createMockHttpClient();
    client = new TradeClient(http);
  });

  it('throws ValidationError when constructed without an http client', () => {
    expect(() => new TradeClient(undefined as unknown as IHttpClient)).toThrow(ValidationError);
  });

  describe('token', () => {
    it('createToken posts an empty body', async () => {
      await client.createToken();
      expect(lastCall()).toMatchObject({ method: 'POST', path: '/auth/tokens/create', serviceType: 'api', body: {} });
    });

    it('checkToken posts the token', async () => {
      await client.checkToken('abc');
      expect(lastCall()).toMatchObject({ method: 'POST', path: '/auth/tokens/check', body: { token: 'abc' } });
    });

    it('checkToken rejects an empty token', async () => {
      await expect(client.checkToken('  ')).rejects.toThrow(ValidationError);
      expect(http.request).not.toHaveBeenCalled();
    });
  });

  describe('accounts', () => {
    it('listAccount', async () => {
      await client.listAccount();
      expect(lastCall()).toMatchObject({ method: 'GET', path: '/trading/accounts/list', serviceType: 'api' });
    });

    it('balanceAccount', async () => {
      await client.balanceAccount('A1');
      expect(lastCall()).toMatchObject({
        method: 'GET',
        path: '/trading/assets/balances/get',
        query: { account_id: 'A1' },
      });
    });

    it('positionsAccount', async () => {
      await client.positionsAccount('A1');
      expect(lastCall()).toMatchObject({
        method: 'GET',
        path: '/trading/assets/positions/list',
        query: { account_id: 'A1' },
      });
    });

    it('listPositionDetails returns a paginated result', async () => {
      http.request.mockResolvedValue({ data: [{ a: 1 }], paginationKey: 'next' });
      const res = await client.listPositionDetails('A1', 'I1', 'k');
      expect(lastCall()).toMatchObject({
        path: '/trading/assets/positions/get',
        query: { account_id: 'A1', instrument_id: 'I1', pagination_key: 'k' },
      });
      expect(res).toEqual({ items: [{ a: 1 }], paginationKey: 'next' });
    });

    it('paginated calls tolerate an empty response', async () => {
      http.request.mockResolvedValue(undefined);
      const res = await client.listOpenOrders('A1');
      expect(res).toEqual({ items: [], paginationKey: undefined });
    });

    it.each([
      ['balanceAccount', () => client.balanceAccount('')],
      ['positionsAccount', () => client.positionsAccount('')],
      ['listPositionDetails account', () => client.listPositionDetails('', 'I1')],
      ['listPositionDetails instrument', () => client.listPositionDetails('A1', '')],
    ])('rejects missing parameters: %s', async (_name, call) => {
      await expect(call()).rejects.toThrow(ValidationError);
      expect(http.request).not.toHaveBeenCalled();
    });

    it('rejects a non-string account id', async () => {
      await expect(client.balanceAccount(123 as unknown as string)).rejects.toThrow(/Expected a string/);
    });
  });

  describe('orders', () => {
    it('previewOrder wraps orders in new_orders and adds the combo id', async () => {
      await client.previewOrder('A1', [stockOrder], 'combo-1');
      expect(lastCall()).toMatchObject({
        method: 'POST',
        path: '/trading/orders/preview',
        body: { account_id: 'A1', new_orders: [stockOrder], client_combo_order_id: 'combo-1' },
      });
    });

    it('previewOrder omits the combo id when not given', async () => {
      await client.previewOrder('A1', [stockOrder]);
      expect(lastCall().body).toEqual({ account_id: 'A1', new_orders: [stockOrder] });
    });

    it('placeOrder sends the category header derived from a stock order', async () => {
      await client.placeOrder('A1', [stockOrder]);
      expect(lastCall()).toMatchObject({
        method: 'POST',
        path: '/trading/orders/place',
        headers: { category: 'US_EQUITY' },
      });
    });

    it('placeOrder derives the category from the option leg', async () => {
      await client.placeOrder('A1', [optionOrder], 'combo-1');
      expect(lastCall().headers).toEqual({ category: 'US_OPTION' });
      expect((lastCall().body as Record<string, unknown>).client_combo_order_id).toBe('combo-1');
    });

    it('placeOrder sends no category header when it cannot be derived', async () => {
      await client.placeOrder('A1', [{ symbol: 'AAPL' } as unknown as TradeOrderItem]);
      expect(lastCall().headers).toBeUndefined();
      http.request.mockClear();
      await client.placeOrder('A1', [{ legs: [{ instrumentType: 'EQUITY' }] } as unknown as TradeOrderItem]);
      expect(lastCall().headers).toBeUndefined();
    });

    it('batchPlaceOrder wraps orders in batch_orders', async () => {
      await client.batchPlaceOrder('A1', [stockOrder]);
      expect(lastCall()).toMatchObject({
        method: 'POST',
        path: '/trading/orders/batch-place',
        body: { account_id: 'A1', batch_orders: [stockOrder] },
        headers: { category: 'US_EQUITY' },
      });
    });

    it('replaceOrder wraps orders in modify_orders', async () => {
      await client.replaceOrder('A1', [stockOrder], 'combo-1');
      expect(lastCall()).toMatchObject({
        method: 'POST',
        path: '/trading/orders/replace',
        body: { account_id: 'A1', modify_orders: [stockOrder], client_combo_order_id: 'combo-1' },
      });
    });

    it('cancelOrder sends only account_id and client_order_id, as in the API reference', async () => {
      await client.cancelOrder('A1', 'O1');
      expect(lastCall()).toMatchObject({ method: 'POST', path: '/trading/orders/cancel' });
      expect(lastCall().body).toEqual({ account_id: 'A1', client_order_id: 'O1' });
    });

    it('cancelOrder has no combo order id parameter', async () => {
      // @ts-expect-error The cancel API does not accept client_combo_order_id.
      await client.cancelOrder('A1', 'O1', 'combo-1');
      expect(lastCall().body).toEqual({ account_id: 'A1', client_order_id: 'O1' });
    });

    it.each([
      ['previewOrder empty', () => client.previewOrder('A1', [])],
      ['placeOrder empty', () => client.placeOrder('A1', [])],
      ['batchPlaceOrder empty', () => client.batchPlaceOrder('A1', [])],
      ['replaceOrder empty', () => client.replaceOrder('A1', [])],
      ['placeOrder no account', () => client.placeOrder('', [stockOrder])],
      ['cancelOrder no order id', () => client.cancelOrder('A1', '')],
    ])('rejects invalid input: %s', async (_name, call) => {
      await expect(call()).rejects.toThrow(ValidationError);
      expect(http.request).not.toHaveBeenCalled();
    });

    it('getOrderDetail', async () => {
      await client.getOrderDetail('A1', 'O1');
      expect(lastCall()).toMatchObject({
        method: 'GET',
        path: '/trading/orders/get',
        query: { account_id: 'A1', client_order_id: 'O1' },
      });
    });

    it('getOrderDetail requires both ids', async () => {
      await expect(client.getOrderDetail('A1', '')).rejects.toThrow(ValidationError);
    });
  });

  describe('order queries', () => {
    it('listOrders', async () => {
      await client.listOrders('A1', 's', 'e', 'k');
      expect(lastCall()).toMatchObject({
        path: '/trading/orders/historical-orders/list',
        query: { account_id: 'A1', start_time: 's', end_time: 'e', pagination_key: 'k' },
      });
    });

    it('listOpenOrders', async () => {
      await client.listOpenOrders('A1', 'k');
      expect(lastCall()).toMatchObject({
        path: '/trading/orders/open-orders/list',
        query: { account_id: 'A1', pagination_key: 'k' },
      });
    });

    it('listOrderExecutions', async () => {
      await client.listOrderExecutions('A1', 'O1', 'd1', 'd2', 'k');
      expect(lastCall()).toMatchObject({
        path: '/trading/orders/executions/list',
        query: {
          account_id: 'A1',
          client_order_id: 'O1',
          start_date: 'd1',
          end_date: 'd2',
          pagination_key: 'k',
        },
      });
    });

    it('listActivities', async () => {
      // Values from the activity_types enum in the official API reference.
      await client.listActivities('A1', 'DEPOSIT,TRADE', '2025-01-05T22:59:59.012Z', '2025-01-06T22:59:59.012Z', 'k');
      expect(lastCall()).toMatchObject({
        query: {
          account_id: 'A1',
          activity_types: 'DEPOSIT,TRADE',
          start_time: '2025-01-05T22:59:59.012Z',
          end_time: '2025-01-06T22:59:59.012Z',
          pagination_key: 'k',
        },
      });
    });

    it('listTransferActivities maps every filter', async () => {
      await client.listTransferActivities({
        accountId: 'A1',
        transferMethod: 'ACATS,CRYPTO_TRANSFER',
        direction: 'INCOMING',
        status: 'PENDING,COMPLETED',
        acatsTransferTypes: 'FULL,PARTIAL',
        startTime: '2026-01-01T00:00:00Z',
        endTime: '2026-01-31T00:00:00Z',
        paginationKey: 'k',
      } as never);
      expect(lastCall().query).toEqual({
        account_id: 'A1',
        transfer_method: 'ACATS,CRYPTO_TRANSFER',
        direction: 'INCOMING',
        status: 'PENDING,COMPLETED',
        acats_transfer_types: 'FULL,PARTIAL',
        start_time: '2026-01-01T00:00:00Z',
        end_time: '2026-01-31T00:00:00Z',
        pagination_key: 'k',
      });
    });

    it('getTransferActivityDetail', async () => {
      await client.getTransferActivityDetail('A1', 'T1');
      expect(lastCall().query).toEqual({ account_id: 'A1', transfer_id: 'T1' });
    });

    it.each([
      ['listOrders', () => client.listOrders('')],
      ['listOpenOrders', () => client.listOpenOrders('')],
      ['listOrderExecutions', () => client.listOrderExecutions('')],
      ['listActivities', () => client.listActivities('')],
      ['listTransferActivities', () => client.listTransferActivities({ accountId: '' } as never)],
      ['getTransferActivityDetail', () => client.getTransferActivityDetail('A1', '')],
    ])('rejects missing parameters: %s', async (_name, call) => {
      await expect(call()).rejects.toThrow(ValidationError);
      expect(http.request).not.toHaveBeenCalled();
    });
  });
});
