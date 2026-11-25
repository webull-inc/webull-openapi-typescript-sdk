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
 * Decoding of SSE trade event frames.
 *
 * The SSE channel pushes frames whose `data:` payload is a JSON object with
 * the same field shape as the gRPC `SubscribeResponse` message. Decoding a
 * frame yields a {@link TradeEvent} so that consumers of the SSE client and
 * the gRPC client observe identical event objects.
 *
 * @module trade/events/sse-subscribe-response
 */

import type { SseFrame } from './sse-parser';
import { EventType } from './types';
import type { TradeEvent } from './types';

// ─── SSE Frame Names ─────────────────────────────────────────────────────────

/**
 * Frame names pushed by the server on the `event:` line.
 */
export const SseEventName = {
  SubscribeSuccess: 'subscribeSuccess',
  Ping: 'ping',
  Business: 'event',
  SubscribeExpired: 'subscribeExpired',
  AuthError: 'authError',
  NumOfConnExceed: 'numOfConnExceed',
} as const;

/**
 * Fallback mapping from SSE frame name to {@link EventType}, used when a frame
 * carries no explicit `eventType` field in its payload.
 */
const EVENT_NAME_TO_EVENT_TYPE: Record<string, EventType> = {
  [SseEventName.SubscribeSuccess]: EventType.SubscribeSuccess,
  [SseEventName.Ping]: EventType.Ping,
  [SseEventName.AuthError]: EventType.AuthError,
  [SseEventName.NumOfConnExceed]: EventType.NumOfConnExceed,
  [SseEventName.SubscribeExpired]: EventType.SubscribeExpired,
};

/**
 * A decoded SSE frame paired with the trade event it represents.
 */
export interface SseSubscribeResponse {
  /** The raw SSE frame name (e.g. `subscribeSuccess`, `ping`, `event`). */
  event: string;
  /** The decoded trade event, matching the gRPC `SubscribeResponse` shape. */
  tradeEvent: TradeEvent;
}

/**
 * Shape of the JSON object carried in an SSE frame's `data:` payload.
 */
interface SseFramePayload {
  eventType?: number;
  subscribeType?: number;
  contentType?: string;
  payload?: string;
  requestId?: string;
  timestamp?: number;
}

/**
 * Decodes an SSE frame into a {@link SseSubscribeResponse}.
 *
 * The frame's `data` is parsed as JSON. When the payload omits `eventType`,
 * it is inferred from the frame name via {@link EVENT_NAME_TO_EVENT_TYPE}.
 *
 * @param frame - The raw SSE frame produced by the parser.
 * @returns The decoded response with event name and typed trade event.
 * @throws {Error} If the frame data is present but not a JSON object.
 */
export function decodeSseFrame(frame: SseFrame): SseSubscribeResponse {
  let fields: SseFramePayload = {};
  if (frame.data) {
    const parsed: unknown = JSON.parse(frame.data);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error(`unexpected sse data, not a json object: ${frame.data}`);
    }
    fields = parsed as SseFramePayload;
  }

  const eventType =
    fields.eventType ??
    EVENT_NAME_TO_EVENT_TYPE[frame.event] ??
    EventType.SubscribeSuccess;

  const tradeEvent: TradeEvent = {
    eventType,
    subscribeType: fields.subscribeType ?? 0,
    contentType: fields.contentType ?? '',
    payload: fields.payload ?? '',
    requestId: fields.requestId ?? '',
    timestamp: fields.timestamp ?? 0,
  };

  return { event: frame.event, tradeEvent };
}
