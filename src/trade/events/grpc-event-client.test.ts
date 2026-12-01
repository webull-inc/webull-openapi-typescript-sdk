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
import * as path from 'node:path';
import protobuf from 'protobufjs';

/** Stand-in for a grpc ClientReadableStream. */
class FakeStream extends EventEmitter {
  cancel = vi.fn();
}

const h = vi.hoisted(() => ({
  streams: [] as unknown[],
  clientArgs: [] as unknown[][],
  subscribeArgs: [] as unknown[],
  metadataGenerator: null as null | ((params: unknown, cb: (err: Error | null, md?: unknown) => void) => void),
  serviceMissing: false,
  metadataSetShouldThrow: false,
}));

vi.mock('@grpc/proto-loader', () => ({
  load: vi.fn().mockResolvedValue({}),
}));

vi.mock('@grpc/grpc-js', () => {
  class FakeMetadata {
    values = new Map<string, string>();
    set(key: string, value: string): void {
      if (h.metadataSetShouldThrow) throw new Error('metadata failure');
      this.values.set(key, value);
    }
  }
  class FakeServiceClient {
    constructor(...args: unknown[]) {
      h.clientArgs.push(args);
    }
    Subscribe(request: unknown): unknown {
      h.subscribeArgs.push(request);
      const stream = new (globalThis as unknown as { __FakeStream: new () => unknown }).__FakeStream();
      h.streams.push(stream);
      return stream;
    }
  }
  return {
    Metadata: FakeMetadata,
    loadPackageDefinition: () =>
      h.serviceMissing ? {} : { grpc: { trade: { event: { EventService: FakeServiceClient } } } },
    credentials: {
      createSsl: () => 'ssl',
      createFromMetadataGenerator: (gen: typeof h.metadataGenerator) => {
        h.metadataGenerator = gen;
        return 'call-credentials';
      },
      combineChannelCredentials: (...parts: unknown[]) => parts,
    },
  };
});

(globalThis as unknown as { __FakeStream: unknown }).__FakeStream = FakeStream;

import { GrpcEventClient } from './grpc-event-client';
import { AuthenticationError, ValidationError } from '../../core/errors';
import { EventType } from './types';
import type { SdkConfig, IRetryPolicy } from '../../types/common';
import type { TradeEvent } from './types';

const sdkConfig: SdkConfig = { appKey: 'AK', appSecret: 'SEC', region: 'us' };
const stream = (i = 0): FakeStream => h.streams[i] as FakeStream;

function wire(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { eventType: 1024, subscribeType: 3, contentType: 'application/json', payload: '{}', requestId: 'r1', timestamp: '1700000000000', ...extra };
}

describe('GrpcEventClient', () => {
  beforeEach(() => {
    h.streams.length = 0;
    h.clientArgs.length = 0;
    h.subscribeArgs.length = 0;
    h.metadataGenerator = null;
    h.serviceMissing = false;
    h.metadataSetShouldThrow = false;
    (globalThis as unknown as { __FakeStream: unknown }).__FakeStream = FakeStream;
  });

  describe('subscribe', () => {
    it('rejects an empty account list', async () => {
      await expect(new GrpcEventClient(sdkConfig).subscribe({ accounts: [] })).rejects.toThrow(ValidationError);
    });

    it('rejects a second concurrent subscription', async () => {
      const client = new GrpcEventClient(sdkConfig);
      await client.subscribe({ accounts: ['A1'] });
      await expect(client.subscribe({ accounts: ['A1'] })).rejects.toThrow(/already subscribed/);
    });

    it('connects to the resolved events host on port 443 and sends the accounts', async () => {
      const client = new GrpcEventClient(sdkConfig);
      await client.subscribe({ accounts: ['A1', 'A2'] });
      expect(h.clientArgs[0]![0]).toBe('events-api.webull.com:443');
      expect(h.subscribeArgs[0]).toMatchObject({ accounts: ['A1', 'A2'], contentType: '', payload: '' });
    });

    it('honours host and port overrides', async () => {
      const client = new GrpcEventClient(sdkConfig, { host: 'localhost', port: 9000 });
      await client.subscribe({ accounts: ['A1'] });
      expect(h.clientArgs[0]![0]).toBe('localhost:9000');
    });

    it.each([
      ['us', undefined, 3],
      ['hk', undefined, 1],
      ['us', 7, 7],
    ])('uses subscribe type for region %s with request type %s', async (region, requested, expected) => {
      const client = new GrpcEventClient({ ...sdkConfig, region: region as SdkConfig['region'] });
      await client.subscribe({ accounts: ['A1'], subscribeType: requested });
      expect((h.subscribeArgs[0] as { subscribeType: number }).subscribeType).toBe(expected);
    });

    it('fails and allows a retry when the proto has no EventService', async () => {
      h.serviceMissing = true;
      const client = new GrpcEventClient(sdkConfig);
      await expect(client.subscribe({ accounts: ['A1'] })).rejects.toThrow(/Failed to load EventService/);
      h.serviceMissing = false;
      await expect(client.subscribe({ accounts: ['A1'] })).resolves.toBeDefined();
    });
  });

  describe('events', () => {
    async function subscribed(config = {}) {
      const client = new GrpcEventClient(sdkConfig, config);
      const sub = await client.subscribe({ accounts: ['A1'] });
      const events: TradeEvent[] = [];
      const errors: Error[] = [];
      sub.on('data', (e) => events.push(e));
      sub.on('error', (e) => errors.push(e));
      return { client, sub, events, errors };
    }

    it('decodes a business event', async () => {
      const { events } = await subscribed();
      stream().emit('data', wire());
      expect(events).toEqual([
        {
          eventType: 1024,
          subscribeType: 3,
          contentType: 'application/json',
          payload: '{}',
          requestId: 'r1',
          timestamp: 1700000000000,
        },
      ]);
    });

    it('fills in defaults for a sparse message', async () => {
      const { events } = await subscribed();
      stream().emit('data', {});
      expect(events[0]).toEqual({
        eventType: EventType.SubscribeSuccess,
        subscribeType: 0,
        contentType: '',
        payload: '',
        requestId: '',
        timestamp: 0,
      });
    });

    it('turns authError into an AuthenticationError', async () => {
      const { events, errors } = await subscribed();
      stream().emit('data', wire({ eventType: EventType.AuthError, payload: 'bad key' }));
      expect(events).toHaveLength(0);
      expect(errors[0]).toBeInstanceOf(AuthenticationError);
      expect(errors[0]!.message).toContain('bad key');
    });

    it('uses a default message for authError without payload', async () => {
      const { errors } = await subscribed();
      stream().emit('data', wire({ eventType: EventType.AuthError, payload: '' }));
      expect(errors[0]!.message).toContain('invalid credentials');
    });

    it('turns numOfConnExceed into a named error', async () => {
      const { errors } = await subscribed();
      stream().emit('data', wire({ eventType: EventType.NumOfConnExceed, payload: '' }));
      expect(errors[0]!.name).toBe('NumOfConnExceedError');
      expect(errors[0]!.message).toContain('limit reached');
    });

    it('forwards stream errors', async () => {
      const { errors } = await subscribed();
      stream().emit('error', new Error('stream broke'));
      expect(errors[0]!.message).toBe('stream broke');
    });

    it('cancel() cancels the stream once and silences later events', async () => {
      const { sub, events, errors } = await subscribed();
      sub.cancel();
      sub.cancel();
      expect(stream().cancel).toHaveBeenCalledTimes(1);
      stream().emit('data', wire());
      stream().emit('error', new Error('late'));
      expect(events).toHaveLength(0);
      expect(errors).toHaveLength(0);
    });

    it('releases the client when the stream ends after cancel', async () => {
      const { client, sub } = await subscribed();
      sub.cancel();
      stream().emit('end');
      await expect(client.subscribe({ accounts: ['A1'] })).resolves.toBeDefined();
    });

    it('ends the subscription when the retry policy gives up', async () => {
      const { client, sub } = await subscribed({ retry: { maxAttempts: 0 } });
      const ended = vi.fn();
      sub.on('end', ended);
      stream().emit('end');
      expect(ended).toHaveBeenCalled();
      await expect(client.subscribe({ accounts: ['A1'] })).resolves.toBeDefined();
    });
  });

  describe('reconnection with the default retry policy', () => {
    it('reconnects after the stream ends unexpectedly', async () => {
      const client = new GrpcEventClient(sdkConfig, { retry: { backoff: 'fixed', baseDelay: 1, maxAttempts: 3 } });
      await client.subscribe({ accounts: ['A1'] });
      stream(0).emit('end');
      await vi.waitFor(() => expect(h.streams).toHaveLength(2));
    });

    it('stops after maxAttempts and ends the subscription', async () => {
      const client = new GrpcEventClient(sdkConfig, { retry: { backoff: 'fixed', baseDelay: 1, maxAttempts: 1 } });
      const sub = await client.subscribe({ accounts: ['A1'] });
      const ended = vi.fn();
      sub.on('end', ended);
      stream(0).emit('end');
      await vi.waitFor(() => expect(h.streams).toHaveLength(2));
      stream(1).emit('end');
      await vi.waitFor(() => expect(ended).toHaveBeenCalled());
      await new Promise((r) => setTimeout(r, 20));
      expect(h.streams).toHaveLength(2);
    });
  });

  describe('reconnect attempt counter', () => {
    const retry = { backoff: 'fixed' as const, baseDelay: 1, maxAttempts: 1 };

    it('resets after a reconnected stream delivers a message', async () => {
      const client = new GrpcEventClient(sdkConfig, { retry });
      await client.subscribe({ accounts: ['A1'] });
      stream(0).emit('end');
      await vi.waitFor(() => expect(h.streams).toHaveLength(2));
      stream(1).emit('data', wire());
      stream(1).emit('end');
      await vi.waitFor(() => expect(h.streams).toHaveLength(3));
      stream(2).emit('data', wire());
      stream(2).emit('end');
      await vi.waitFor(() => expect(h.streams).toHaveLength(4));
    });

    it('does not reset when the reconnected stream ends without any message', async () => {
      const client = new GrpcEventClient(sdkConfig, { retry });
      const sub = await client.subscribe({ accounts: ['A1'] });
      const ended = vi.fn();
      sub.on('end', ended);
      stream(0).emit('end');
      await vi.waitFor(() => expect(h.streams).toHaveLength(2));
      stream(1).emit('end');
      await vi.waitFor(() => expect(ended).toHaveBeenCalled());
      await new Promise((r) => setTimeout(r, 20));
      expect(h.streams).toHaveLength(2);
    });

    it('does not reset on an auth error, so bad credentials cannot reconnect forever', async () => {
      const client = new GrpcEventClient(sdkConfig, { retry });
      const sub = await client.subscribe({ accounts: ['A1'] });
      const ended = vi.fn();
      sub.on('error', () => undefined);
      sub.on('end', ended);
      stream(0).emit('end');
      await vi.waitFor(() => expect(h.streams).toHaveLength(2));
      stream(1).emit('data', wire({ eventType: EventType.AuthError }));
      stream(1).emit('end');
      await vi.waitFor(() => expect(ended).toHaveBeenCalled());
      await new Promise((r) => setTimeout(r, 20));
      expect(h.streams).toHaveLength(2);
    });
  });

  describe('reconnection', () => {
    /**
     * These tests inject a policy that retries exactly once, so each case
     * controls when reconnection stops without depending on backoff timing.
     */
    async function reconnecting() {
      const client = new GrpcEventClient(sdkConfig);
      const policy: IRetryPolicy = {
        shouldRetry: vi.fn().mockReturnValueOnce(true).mockReturnValue(false),
        getDelay: vi.fn().mockReturnValue(1),
      };
      (client as unknown as { retryPolicy: IRetryPolicy }).retryPolicy = policy;
      const sub = await client.subscribe({ accounts: ['A1'] });
      const events: TradeEvent[] = [];
      const errors: Error[] = [];
      sub.on('data', (e) => events.push(e));
      sub.on('error', (e) => errors.push(e));
      return { client, sub, events, errors, policy };
    }

    it('opens a new stream after the old one ends and delivers its events', async () => {
      const { events } = await reconnecting();
      stream(0).emit('end');
      await vi.waitFor(() => expect(h.streams).toHaveLength(2));
      stream(1).emit('data', wire({ requestId: 'after-reconnect' }));
      expect(events[0]!.requestId).toBe('after-reconnect');
    });

    it('maps auth and connection-limit events on the new stream to errors', async () => {
      const { errors } = await reconnecting();
      stream(0).emit('end');
      await vi.waitFor(() => expect(h.streams).toHaveLength(2));
      stream(1).emit('data', wire({ eventType: EventType.AuthError, payload: 'expired' }));
      stream(1).emit('data', wire({ eventType: EventType.NumOfConnExceed, payload: 'too many' }));
      stream(1).emit('error', new Error('broken'));
      expect(errors.map((e) => e.name)).toEqual(['AuthenticationError', 'NumOfConnExceedError', 'Error']);
    });

    it('cancelling after a reconnect cancels the new stream', async () => {
      const { sub } = await reconnecting();
      stream(0).emit('end');
      await vi.waitFor(() => expect(h.streams).toHaveLength(2));
      sub.cancel();
      expect(stream(1).cancel).toHaveBeenCalled();
      stream(1).emit('data', wire());
    });

    it('does not reconnect when cancelled before the delay elapses', async () => {
      const { sub } = await reconnecting();
      stream(0).emit('end');
      sub.cancel();
      await new Promise((r) => setTimeout(r, 20));
      expect(h.streams).toHaveLength(1);
    });

    it('ends for good when the new stream ends and the policy stops retrying', async () => {
      const { sub } = await reconnecting();
      const ended = vi.fn();
      sub.on('end', ended);
      stream(0).emit('end');
      await vi.waitFor(() => expect(h.streams).toHaveLength(2));
      stream(1).emit('end');
      expect(ended).toHaveBeenCalled();
    });

    it('reports a failure to reconnect', async () => {
      const { errors } = await reconnecting();
      h.serviceMissing = false;
      // Make the next Subscribe call throw.
      const original = h.streams.length;
      (globalThis as unknown as { __FakeStream: unknown }).__FakeStream = function () {
        throw new Error('cannot open stream');
      };
      stream(0).emit('end');
      await vi.waitFor(() => expect(errors.length).toBeGreaterThan(0));
      expect(errors[0]!.message).toContain('cannot open stream');
      expect(h.streams.length).toBe(original);
      (globalThis as unknown as { __FakeStream: unknown }).__FakeStream = FakeStream;
    });
  });

  describe('request signing', () => {
    async function credentials() {
      await new GrpcEventClient(sdkConfig).subscribe({ accounts: ['A1'] });
      return h.metadataGenerator!;
    }

    it('wraps SSL and call credentials together', async () => {
      await new GrpcEventClient(sdkConfig).subscribe({ accounts: ['A1'] });
      expect(h.clientArgs[0]![1]).toEqual(['ssl', 'call-credentials']);
    });

    it('produces the signature headers expected by the server', async () => {
      const generate = await credentials();
      const result = await new Promise<{ values: Map<string, string> }>((resolve, reject) => {
        generate({}, (err, md) => (err ? reject(err) : resolve(md as { values: Map<string, string> })));
      });
      expect([...result.values.keys()].sort()).toEqual([
        'x-app-key',
        'x-signature',
        'x-signature-algorithm',
        'x-signature-nonce',
        'x-signature-version',
        'x-timestamp',
      ]);
      expect(result.values.get('x-app-key')).toBe('AK');
      expect(result.values.get('x-signature-algorithm')).toBe('HMAC-SHA256');
      expect(result.values.get('x-signature-version')).toBe('1.0');
      expect(result.values.get('x-timestamp')).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
      expect(result.values.get('x-signature')).toMatch(/^[A-Za-z0-9+/]+=*$/);
    });

    it('reports a signing failure as an AuthenticationError', async () => {
      const generate = await credentials();
      h.metadataSetShouldThrow = true;
      const error = await new Promise<Error>((resolve) => {
        generate({}, (err) => resolve(err as Error));
      });
      expect(error).toBeInstanceOf(AuthenticationError);
      expect(error.message).toContain('metadata failure');
    });

    it('wraps a non-Error signing failure', async () => {
      const generate = await credentials();
      h.metadataSetShouldThrow = false;
      const spy = vi.spyOn(Date.prototype, 'toISOString').mockImplementation(() => {
        throw 'plain string failure';
      });
      const error = await new Promise<Error>((resolve) => generate({}, (err) => resolve(err as Error)));
      spy.mockRestore();
      expect(error.message).toContain('plain string failure');
    });
  });

  describe('request serialization', () => {
    it('matches the protobuf encoding of SubscribeRequest', async () => {
      const root = await protobuf.load(path.resolve(__dirname, 'events.proto'));
      const type = root.lookupType('grpc.trade.event.SubscribeRequest');
      const request = {
        subscribeType: 3,
        timestamp: 1700000000000,
        contentType: 'application/json',
        payload: '{"a":1}',
        accounts: ['ACC1', 'ACC2'],
      };
      const expected = Buffer.from(type.encode(type.create(request)).finish());
      const client = new GrpcEventClient(sdkConfig);
      const actual = (client as unknown as { serializeRequest(r: unknown): Buffer }).serializeRequest(request);
      expect(actual.equals(expected)).toBe(true);
    });

    it('omits empty and zero fields like proto3 does', () => {
      const request = { subscribeType: 0, timestamp: 0, contentType: '', payload: '', accounts: ['A'] };
      const client = new GrpcEventClient(sdkConfig);
      const actual = (client as unknown as { serializeRequest(r: unknown): Buffer }).serializeRequest(request);
      // Field 5 (accounts), wire type 2: tag 0x2a, length 1, then "A".
      expect([...actual]).toEqual([0x2a, 0x01, 0x41]);
    });
  });
});
