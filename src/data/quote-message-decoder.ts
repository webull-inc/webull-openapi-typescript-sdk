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

/**
 * Decoder for real-time market-data payloads delivered over MQTT.
 *
 * The MQTT topic string selects the protobuf message used to decode the binary
 * payload. Stock/quote topics also carry the numeric data type used here:
 *
 * | dataType | subType        | topic           | protobuf message |
 * |----------|----------------|-----------------|------------------|
 * | 0        | QUOTE          | quote           | `Quote`          |
 * | 1        | SNAPSHOT       | snapshot        | `Snapshot`       |
 * | 2        | TICK           | tick            | `Tick`           |
 * | 3        | EVENT_QUOTE    | event-quote     | `EventQuote`     |
 * | 4        | EVENT_SNAPSHOT | event-snapshot  | `EventSnapshot`  |
 * | 5        | EVENT_TICK     | event-tick      | `EventTick`      |
 *
 * This mirrors the Java/Python SDK decoder dispatch.
 *
 * @module data/quote-message-decoder
 */

import * as path from 'node:path';
import protobuf from 'protobufjs';

/** Payload type constants matching the reference SubscribeType codes. */
export const PayloadType = {
  QUOTE: 0,
  SNAPSHOT: 1,
  TICK: 2,
  EVENT_QUOTE: 3,
  EVENT_SNAPSHOT: 4,
  EVENT_TICK: 5,
} as const;

/**
 * Maps an MQTT topic string to its numeric data type.
 * Returns `undefined` when the topic is not a recognized data topic.
 */
export function dataTypeFromTopic(topic: string): number | undefined {
  switch (topic) {
    case 'quote':
      return PayloadType.QUOTE;
    case 'snapshot':
      return PayloadType.SNAPSHOT;
    case 'tick':
      return PayloadType.TICK;
    case 'event-quote':
      return PayloadType.EVENT_QUOTE;
    case 'event-snapshot':
      return PayloadType.EVENT_SNAPSHOT;
    case 'event-tick':
      return PayloadType.EVENT_TICK;
    default:
      return undefined;
  }
}

/** Parsed representation of an MQTT quotes topic. */
export interface QuotesTopic {
  /** The instrument id segment. */
  instrumentId: string;
  /** The numeric data type (0 = quote, 1 = snapshot, 2 = tick). */
  dataType: number;
  /** The numeric interval segment. */
  interval: number;
}

const MESSAGE_PROTO = path.resolve(__dirname, 'proto', 'quote_message.proto');

/**
 * Lazily-initialised decoder that loads the message proto on first use.
 */
export class QuoteMessageDecoder {
  private quoteType: protobuf.Type | null = null;
  private snapshotType: protobuf.Type | null = null;
  private tickType: protobuf.Type | null = null;
  private eventQuoteType: protobuf.Type | null = null;
  private eventSnapshotType: protobuf.Type | null = null;
  private eventTickType: protobuf.Type | null = null;
  private loadPromise: Promise<void> | null = null;

  /** Loads the protobuf message types (idempotent). */
  async load(): Promise<void> {
    if (this.quoteType) return;
    if (!this.loadPromise) {
      this.loadPromise = protobuf.load(MESSAGE_PROTO).then((root) => {
        this.quoteType = root.lookupType('openapi.message.Quote');
        this.snapshotType = root.lookupType('openapi.message.Snapshot');
        this.tickType = root.lookupType('openapi.message.Tick');
        this.eventQuoteType = root.lookupType('openapi.message.EventQuote');
        this.eventSnapshotType = root.lookupType('openapi.message.EventSnapshot');
        this.eventTickType = root.lookupType('openapi.message.EventTick');
      });
    }
    await this.loadPromise;
  }

  /**
   * Parses an MQTT topic string into its components.
   *
   * @param topic - Topic in the form `{instrumentId}-{dataType}-{interval}`.
   * @returns The parsed topic, or `null` if the topic does not match the format.
   */
  parseTopic(topic: string): QuotesTopic | null {
    if (!topic) return null;
    const segments = topic.split('-');
    if (segments.length < 3) return null;
    const instrumentId = segments[0]!;
    const dataType = Number(segments[1]);
    const interval = Number(segments[2]);
    if (Number.isNaN(dataType) || Number.isNaN(interval)) return null;
    return { instrumentId, dataType, interval };
  }

  /**
   * Decodes a binary MQTT payload according to the topic's data type.
   *
   * Falls back to a UTF-8 string when the data type is unknown or the proto
   * types have not been loaded.
   *
   * @param dataType - The numeric data type from the topic.
   * @param payload - The raw binary payload.
   * @returns The decoded message object, or a UTF-8 string fallback.
   */
  decode(dataType: number, payload: Buffer): unknown {
    let type: protobuf.Type | null = null;
    switch (dataType) {
      case PayloadType.QUOTE:
        type = this.quoteType;
        break;
      case PayloadType.SNAPSHOT:
        type = this.snapshotType;
        break;
      case PayloadType.TICK:
        type = this.tickType;
        break;
      case PayloadType.EVENT_QUOTE:
        type = this.eventQuoteType;
        break;
      case PayloadType.EVENT_SNAPSHOT:
        type = this.eventSnapshotType;
        break;
      case PayloadType.EVENT_TICK:
        type = this.eventTickType;
        break;
      default:
        type = null;
    }

    if (!type) {
      return payload.toString('utf8');
    }

    const decoded = type.decode(payload);
    return type.toObject(decoded, {
      longs: String,
      enums: String,
      bytes: String,
      defaults: true,
      arrays: true,
      objects: true,
    });
  }
}
