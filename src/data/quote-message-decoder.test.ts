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
import { describe, it, expect, beforeAll } from 'vitest';
import * as path from 'node:path';
import protobuf from 'protobufjs';
import { QuoteMessageDecoder, PayloadType, dataTypeFromTopic } from './quote-message-decoder';

const PROTO = path.resolve(__dirname, 'proto', 'quote_message.proto');

describe('dataTypeFromTopic', () => {
  it.each([
    ['quote', PayloadType.QUOTE],
    ['snapshot', PayloadType.SNAPSHOT],
    ['tick', PayloadType.TICK],
    ['event-quote', PayloadType.EVENT_QUOTE],
    ['event-snapshot', PayloadType.EVENT_SNAPSHOT],
    ['event-tick', PayloadType.EVENT_TICK],
  ])('maps %s', (topic, expected) => {
    expect(dataTypeFromTopic(topic)).toBe(expected);
  });

  it('returns undefined for unknown topics', () => {
    expect(dataTypeFromTopic('echo')).toBeUndefined();
  });
});

describe('QuoteMessageDecoder', () => {
  let decoder: QuoteMessageDecoder;
  let root: protobuf.Root;

  beforeAll(async () => {
    decoder = new QuoteMessageDecoder();
    await decoder.load();
    root = await protobuf.load(PROTO);
  });

  it('load() is idempotent', async () => {
    await decoder.load();
    await decoder.load();
  });

  it('loads once for concurrent callers', async () => {
    const fresh = new QuoteMessageDecoder();
    await Promise.all([fresh.load(), fresh.load()]);
    expect(fresh.decode(PayloadType.QUOTE, Buffer.alloc(0))).toMatchObject({ asks: [], bids: [] });
  });

  describe('parseTopic', () => {
    it('parses instrument, data type and interval', () => {
      expect(decoder.parseTopic('913256135-1-0')).toEqual({ instrumentId: '913256135', dataType: 1, interval: 0 });
    });

    it.each([[''], ['quote'], ['a-b'], ['a-x-1'], ['a-1-y']])('returns null for %j', (topic) => {
      expect(decoder.parseTopic(topic)).toBeNull();
    });
  });

  describe('decode', () => {
    function encode(typeName: string, value: Record<string, unknown>): Buffer {
      const type = root.lookupType(`openapi.message.${typeName}`);
      return Buffer.from(type.encode(type.create(value)).finish());
    }

    it('decodes a quote payload and keeps arrays and string fields', () => {
      const payload = encode('Quote', { basic: { instrumentId: '42' } });
      const decoded = decoder.decode(PayloadType.QUOTE, payload) as { basic: { instrumentId: string }; asks: unknown[] };
      expect(decoded.basic.instrumentId).toBe('42');
      expect(decoded.asks).toEqual([]);
    });

    it('decodes a tick payload', () => {
      const payload = encode('Tick', { basic: { instrumentId: '7' }, price: '10.5', volume: '100' });
      expect(decoder.decode(PayloadType.TICK, payload)).toMatchObject({ price: '10.5', volume: '100' });
    });

    it.each([
      ['Snapshot', PayloadType.SNAPSHOT],
      ['EventQuote', PayloadType.EVENT_QUOTE],
      ['EventSnapshot', PayloadType.EVENT_SNAPSHOT],
      ['EventTick', PayloadType.EVENT_TICK],
    ])('decodes an empty %s payload with defaults', (_name, dataType) => {
      expect(decoder.decode(dataType, Buffer.alloc(0))).toBeTypeOf('object');
    });

    it('falls back to the utf8 text for an unknown data type', () => {
      expect(decoder.decode(99, Buffer.from('hello'))).toBe('hello');
    });

    it('falls back to text before the protos are loaded', () => {
      const unloaded = new QuoteMessageDecoder();
      expect(unloaded.decode(PayloadType.QUOTE, Buffer.from('raw'))).toBe('raw');
    });
  });
});
