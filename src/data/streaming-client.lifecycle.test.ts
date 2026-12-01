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
import { EventEmitter } from 'node:events';

/** A minimal stand-in for an mqtt.js client. */
class FakeMqtt extends EventEmitter {
  connected = false;
  end = vi.fn((_force?: boolean, _opts?: unknown, cb?: () => void) => {
    if (cb) cb();
  });
}

let fake: FakeMqtt;
const connectMock = vi.fn();
vi.mock('mqtt', () => ({ default: { connect: (...args: unknown[]) => connectMock(...args) } }));

import { DataStreamingClient } from './streaming-client';
import { NetworkError } from '../core/errors';
import type { SdkConfig, IHttpClient, IEndpointResolver, IRetryPolicy } from '../types/common';
import type { MarketData, NoticeData } from '../types/streaming';

const sdkConfig: SdkConfig = { appKey: 'AK', appSecret: 'SEC', region: 'us' };
const resolver: IEndpointResolver = { resolve: vi.fn().mockReturnValue('data-api.webull.com') };

function makeClient(retry?: Partial<IRetryPolicy>, config = {}) {
  const http: IHttpClient & { request: ReturnType<typeof vi.fn> } = { request: vi.fn().mockResolvedValue({}) };
  const policy: IRetryPolicy = {
    shouldRetry: vi.fn().mockReturnValue(false),
    getDelay: vi.fn().mockReturnValue(1),
    ...retry,
  };
  return { http, client: new DataStreamingClient(sdkConfig, http, config, resolver, policy) };
}

/** Connects the client against the fake broker. */
async function connect(client: DataStreamingClient): Promise<void> {
  const pending = client.connect();
  await vi.waitFor(() => expect(connectMock).toHaveBeenCalled());
  fake.connected = true;
  fake.emit('connect');
  await pending;
}

describe('DataStreamingClient lifecycle', () => {
  beforeEach(() => {
    fake = new FakeMqtt();
    connectMock.mockReset();
    connectMock.mockImplementation(() => fake);
  });

  it('builds the broker url and options from the streaming config', async () => {
    const { client } = makeClient(undefined, {
      host: 'broker.example.com',
      port: 8883,
      tls: false,
      connectTimeout: 5000,
      readTimeout: 30000,
    });
    await connect(client);
    expect(connectMock).toHaveBeenCalledWith(
      'mqtt://broker.example.com:8883',
      expect.objectContaining({ username: 'AK', connectTimeout: 5000, keepalive: 30, reconnectPeriod: 0 }),
    );
    expect(client.isConnected()).toBe(true);
    expect(client.getSessionId()).toMatch(/^[0-9a-f]{32}$/);
  });

  it('does not reconnect when already connected', async () => {
    const { client } = makeClient();
    await connect(client);
    await client.connect();
    expect(connectMock).toHaveBeenCalledTimes(1);
  });

  it('rejects when the broker reports an error before connecting', async () => {
    const { client } = makeClient();
    const pending = client.connect();
    await vi.waitFor(() => expect(connectMock).toHaveBeenCalled());
    fake.emit('error', new Error('refused'));
    await expect(pending).rejects.toThrow(NetworkError);
  });

  it('rejects when the connection times out', async () => {
    const { client } = makeClient(undefined, { connectTimeout: 10 });
    await expect(client.connect()).rejects.toThrow(/timed out after 10ms/);
    expect(fake.end).toHaveBeenCalledWith(true);
  });

  it('re-emits errors that happen after connecting', async () => {
    const { client } = makeClient();
    await connect(client);
    const onError = vi.fn();
    client.on('error', onError);
    fake.emit('error', new Error('late'));
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'late' }));
  });

  it('emits disconnected when the broker goes offline', async () => {
    const { client } = makeClient();
    await connect(client);
    const onDisconnected = vi.fn();
    client.on('disconnected', onDisconnected);
    fake.emit('offline');
    expect(onDisconnected).toHaveBeenCalledWith('Connection went offline');
    expect(client.isConnected()).toBe(false);
  });

  describe('messages', () => {
    async function connected() {
      const ctx = makeClient();
      await connect(ctx.client);
      const messages: MarketData[] = [];
      ctx.client.on('message', (m: MarketData) => messages.push(m));
      return { ...ctx, messages };
    }

    it('decodes a typed topic', async () => {
      const { messages } = await connected();
      fake.emit('message', 'quote', Buffer.alloc(0));
      expect(messages[0]).toMatchObject({ topic: 'quote', dataType: 0 });
    });

    it('parses instrument topics like <id>-<type>-<interval>', async () => {
      const { messages } = await connected();
      fake.emit('message', '913256135-1-0', Buffer.alloc(0));
      expect(messages[0]).toMatchObject({ instrumentId: '913256135', dataType: 1 });
    });

    it('passes JSON through for topics without a data type', async () => {
      const { messages } = await connected();
      fake.emit('message', 'custom', Buffer.from('{"a":1}'));
      expect(messages[0]!.payload).toEqual({ a: 1 });
    });

    it('passes plain text through when the payload is not JSON', async () => {
      const { messages } = await connected();
      fake.emit('message', 'custom', Buffer.from('not json'));
      expect(messages[0]!.payload).toBe('not json');
    });

    it('emits notice events and ignores malformed notices', async () => {
      const { client } = await connected();
      const notices: NoticeData[] = [];
      client.on('notice', (n: NoticeData) => notices.push(n));
      fake.emit('message', 'notice', Buffer.from('{"code":"X"}'));
      fake.emit('message', 'notice', Buffer.from('oops'));
      expect(notices).toHaveLength(1);
    });

    it('ignores echo messages', async () => {
      const { messages } = await connected();
      fake.emit('message', 'echo', Buffer.from('ping'));
      expect(messages).toHaveLength(0);
    });
  });

  describe('subscriptions', () => {
    const params = { symbols: ['AAPL'], category: 'US_STOCK', subTypes: ['QUOTE'] } as never;

    it('includes depth when provided', async () => {
      const { http, client } = makeClient();
      await client.addSubscription({ ...(params as object), depth: 5 } as never);
      expect(http.request.mock.calls[0]![0].body.depth).toBe(5);
    });

    it('removeSubscription posts unsubscribe_all false and forgets the subscription', async () => {
      const { http, client } = makeClient();
      await client.addSubscription(params);
      await client.removeSubscription(params);
      expect(http.request.mock.calls[1]![0]).toMatchObject({
        path: '/market-data/streaming/unsubscribe',
        serviceType: 'api',
        body: { unsubscribe_all: false },
      });
    });

    it('removeAllSubscriptions posts unsubscribe_all true', async () => {
      const { http, client } = makeClient();
      await client.addSubscription(params);
      await client.removeAllSubscriptions();
      expect(http.request.mock.calls[1]![0].body).toMatchObject({ unsubscribe_all: true });
    });
  });

  describe('disconnect', () => {
    it('unsubscribes everything, closes the broker connection and emits disconnected', async () => {
      const { http, client } = makeClient();
      await connect(client);
      await client.addSubscription({ symbols: ['AAPL'], category: 'US_STOCK', subTypes: ['QUOTE'] } as never);
      const onDisconnected = vi.fn();
      client.on('disconnected', onDisconnected);
      await client.disconnect();
      expect(http.request).toHaveBeenCalledTimes(2);
      expect(fake.end).toHaveBeenCalled();
      expect(onDisconnected).toHaveBeenCalledWith('Client disconnected intentionally');
    });

    it('still closes when the unsubscribe request fails', async () => {
      const { http, client } = makeClient();
      await connect(client);
      await client.addSubscription({ symbols: ['AAPL'], category: 'US_STOCK', subTypes: ['QUOTE'] } as never);
      http.request.mockRejectedValue(new Error('down'));
      await expect(client.disconnect()).resolves.toBeUndefined();
      expect(fake.end).toHaveBeenCalled();
    });

    it('does not try to reconnect after an intentional disconnect', async () => {
      const { client } = makeClient({ shouldRetry: vi.fn().mockReturnValue(true) });
      await connect(client);
      await client.disconnect();
      fake.emit('close');
      expect(connectMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('reconnection', () => {
    it('emits an error once the retry policy gives up', async () => {
      const { client } = makeClient({ shouldRetry: vi.fn().mockReturnValue(false) });
      await connect(client);
      const onDisconnected = vi.fn();
      const errors: Error[] = [];
      client.on('disconnected', onDisconnected);
      client.on('error', (e: Error) => errors.push(e));
      fake.emit('close');
      expect(onDisconnected).toHaveBeenCalledWith('Connection lost unexpectedly');
      await vi.waitFor(() => expect(errors).toHaveLength(1));
      expect(errors[0]!.message).toContain('Reconnection failed after 0 attempts');
    });

    it('reconnects and restores subscriptions', async () => {
      const { http, client } = makeClient({
        shouldRetry: vi.fn().mockReturnValueOnce(true).mockReturnValue(false),
      });
      await connect(client);
      await client.addSubscription({ symbols: ['AAPL'], category: 'US_STOCK', subTypes: ['QUOTE'] } as never);
      const first = fake;
      const second = new FakeMqtt();
      connectMock.mockImplementation(() => second);
      first.emit('close');
      await vi.waitFor(() => expect(connectMock).toHaveBeenCalledTimes(2));
      second.connected = true;
      second.emit('connect');
      await vi.waitFor(() => expect(http.request).toHaveBeenCalledTimes(2));
      expect(http.request.mock.calls[1]![0].path).toBe('/market-data/streaming/subscribe');
    });

    it('reports a failed reconnection attempt and keeps retrying until the policy stops', async () => {
      const { client } = makeClient({
        shouldRetry: vi.fn().mockReturnValueOnce(true).mockReturnValue(false),
      });
      await connect(client);
      const errors: Error[] = [];
      client.on('error', (e: Error) => errors.push(e));
      const broken = new FakeMqtt();
      connectMock.mockImplementation(() => {
        setImmediate(() => broken.emit('error', new Error('still down')));
        return broken;
      });
      fake.emit('close');
      await vi.waitFor(() => expect(errors.length).toBe(2));
      expect(errors[0]!.message).toContain('Reconnection attempt 1 failed');
      expect(errors[1]!.message).toContain('Reconnection failed after 1 attempts');
    });
  });
});
