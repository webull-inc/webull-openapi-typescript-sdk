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

import { SseParser, DEFAULT_EVENT_NAME } from './sse-parser';
import { decodeSseFrame } from './sse-subscribe-response';
import { signSseSubscribe, SseEventClient } from './sse-event-client';
import { EventType } from './types';
import type { SdkConfig } from '../../types/common';

describe('SseParser', () => {
  it('parses a complete frame terminated by a blank line', () => {
    const parser = new SseParser();
    const frames = parser.push('event: ping\ndata: {"eventType":1}\n\n');
    expect(frames).toEqual([{ event: 'ping', data: '{"eventType":1}' }]);
  });

  it('handles a frame split across multiple chunks', () => {
    const parser = new SseParser();
    expect(parser.push('event: subscri')).toEqual([]);
    expect(parser.push('beSuccess\ndata: {"a":1}')).toEqual([]);
    const frames = parser.push('\n\n');
    expect(frames).toEqual([{ event: 'subscribeSuccess', data: '{"a":1}' }]);
  });

  it('joins multiple data lines with a newline', () => {
    const parser = new SseParser();
    const frames = parser.push('event: event\ndata: line1\ndata: line2\n\n');
    expect(frames).toEqual([{ event: 'event', data: 'line1\nline2' }]);
  });

  it('ignores comment (heartbeat) lines', () => {
    const parser = new SseParser();
    const frames = parser.push(': heartbeat\ndata: {"x":1}\n\n');
    expect(frames).toEqual([{ event: DEFAULT_EVENT_NAME, data: '{"x":1}' }]);
  });

  it('handles CRLF line endings', () => {
    const parser = new SseParser();
    const frames = parser.push('event: ping\r\ndata: {}\r\n\r\n');
    expect(frames).toEqual([{ event: 'ping', data: '{}' }]);
  });

  it('handles a field line without a colon, no space after the colon, and ignores other fields', () => {
    const parser = new SseParser();
    const frames = parser.push('data\nevent:ping\ndata:x\nid: 7\nretry: 100\n\n');
    expect(frames).toEqual([{ event: 'ping', data: '\nx' }]);
  });

  it('emits multiple frames in a single chunk', () => {
    const parser = new SseParser();
    const frames = parser.push('event: ping\ndata: {}\n\nevent: ping\ndata: {}\n\n');
    expect(frames).toHaveLength(2);
  });
});

describe('decodeSseFrame', () => {
  it('maps frame name to event type when payload omits eventType', () => {
    const { tradeEvent } = decodeSseFrame({ event: 'authError', data: '{"payload":"bad creds"}' });
    expect(tradeEvent.eventType).toBe(EventType.AuthError);
    expect(tradeEvent.payload).toBe('bad creds');
  });

  it('prefers the explicit eventType field in the payload', () => {
    const { tradeEvent } = decodeSseFrame({
      event: 'event',
      data: '{"eventType":1024,"subscribeType":1,"contentType":"application/json","payload":"{}","requestId":"r1","timestamp":123}',
    });
    expect(tradeEvent.eventType).toBe(1024);
    expect(tradeEvent.subscribeType).toBe(1);
    expect(tradeEvent.contentType).toBe('application/json');
    expect(tradeEvent.requestId).toBe('r1');
    expect(tradeEvent.timestamp).toBe(123);
  });

  it('defaults missing fields', () => {
    const { tradeEvent } = decodeSseFrame({ event: 'ping', data: '{}' });
    expect(tradeEvent).toEqual({
      eventType: EventType.Ping,
      subscribeType: 0,
      contentType: '',
      payload: '',
      requestId: '',
      timestamp: 0,
    });
  });

  it('throws when the data is not a JSON object', () => {
    expect(() => decodeSseFrame({ event: 'event', data: '"a string"' })).toThrow();
    expect(() => decodeSseFrame({ event: 'event', data: '[1,2]' })).toThrow();
  });
});

describe('signSseSubscribe', () => {
  // Regression anchor: this exact signature was cross-verified against the
  // Python SDK's SSE signature_composer for the same fixed inputs.
  it('matches the Python SSE channel signature for fixed inputs', () => {
    const body = '{"subscribeType":7,"timestamp":1700000000000,"accounts":["ACC1"]}';
    const sig = signSseSubscribe('AK123', 'SEC456', body, {
      nonce: 'fixed-nonce',
      timestamp: '2026-10-20T07:00:00Z',
    });
    expect(sig).toBe('BBBHRHmTDaWrAPIjjnZZNVANwkA0ctxT+QOCNt2HuFY=');
  });

  it('produces a different signature when the body changes', () => {
    const opts = { nonce: 'n', timestamp: '2026-10-20T07:00:00Z' };
    const a = signSseSubscribe('AK', 'SEC', '{"a":1}', opts);
    const b = signSseSubscribe('AK', 'SEC', '{"a":2}', opts);
    expect(a).not.toBe(b);
  });
});

describe('SseEventClient throttled backoff', () => {
  const sdkConfig: SdkConfig = { appKey: 'AK', appSecret: 'SEC', region: 'us' };

  it('stays within [delay/2, delay] bounds and is capped at the max delay', () => {
    const client = new SseEventClient(sdkConfig, {
      retry: { throttledBaseDelay: 5000, throttledMaxDelay: 60000 },
    });
    // Access the private method for a focused unit test of the backoff math.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const compute = (attempt: number): number => (client as any).computeThrottledDelay(attempt);

    for (let attempt = 0; attempt < 6; attempt++) {
      const uncapped = Math.min(60000, 5000 * 2 ** attempt);
      for (let i = 0; i < 50; i++) {
        const delay = compute(attempt);
        // delay/2 + random(0, delay/2) => within [uncapped/2, uncapped]
        expect(delay).toBeGreaterThanOrEqual(uncapped / 2);
        expect(delay).toBeLessThanOrEqual(uncapped);
      }
    }
  });

  it('defaults to 5s base and 60s max throttled backoff', () => {
    const client = new SseEventClient(sdkConfig);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const compute = (attempt: number): number => (client as any).computeThrottledDelay(attempt);
    // Attempt 0: base 5000 => [2500, 5000]
    const first = compute(0);
    expect(first).toBeGreaterThanOrEqual(2500);
    expect(first).toBeLessThanOrEqual(5000);
    // High attempt is capped at 60000 => [30000, 60000]
    const high = compute(20);
    expect(high).toBeGreaterThanOrEqual(30000);
    expect(high).toBeLessThanOrEqual(60000);
  });
});
