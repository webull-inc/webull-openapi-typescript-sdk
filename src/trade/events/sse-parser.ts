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
 * Minimal Server-Sent Events (SSE) frame parser.
 *
 * Turns a raw byte/string chunk stream into discrete SSE frames made of an
 * event name and a data payload. The parser follows the SSE wire format:
 *
 * - A frame is terminated by a blank line.
 * - `event:` sets the frame's event name.
 * - `data:` lines accumulate; multiple `data:` lines in one frame are joined
 *   with a newline.
 * - Lines starting with `:` are comments (used by the server as heartbeats)
 *   and are ignored.
 * - `id` and `retry` fields are not used by this channel.
 *
 * @module trade/events/sse-parser
 */

/**
 * Default event name used when the server omits the `event` field.
 */
export const DEFAULT_EVENT_NAME = 'message';

const FIELD_EVENT = 'event';
const FIELD_DATA = 'data';

/**
 * A single decoded SSE frame.
 */
export interface SseFrame {
  /** The frame's event name (e.g. `subscribeSuccess`, `ping`, `event`). */
  event: string;
  /** The raw `data:` payload, a JSON string for this channel. */
  data: string;
}

/**
 * Incremental SSE parser.
 *
 * Feed arbitrary chunks (as they arrive from the HTTP stream) via
 * {@link push}; complete frames are returned as they are recognized. The
 * parser keeps internal state between pushes, so partial lines split across
 * chunk boundaries are handled correctly.
 *
 * @example
 * ```typescript
 * const parser = new SseParser();
 * stream.on('data', (chunk: Buffer) => {
 *   for (const frame of parser.push(chunk)) {
 *     console.log(frame.event, frame.data);
 *   }
 * });
 * ```
 */
export class SseParser {
  /** Buffered text that has not yet formed a complete line. */
  private buffer = '';

  /** Event name of the frame currently being assembled. */
  private eventName: string | null = null;

  /** Accumulated `data:` lines of the frame currently being assembled. */
  private dataLines: string[] = [];

  /**
   * Feeds a chunk of the stream to the parser and returns any frames that
   * became complete as a result.
   *
   * @param chunk - A chunk of the SSE stream, either a Buffer or string.
   * @returns The list of frames completed by this chunk (possibly empty).
   */
  push(chunk: Buffer | string): SseFrame[] {
    const text = typeof chunk === 'string' ? chunk : chunk.toString('utf8');
    this.buffer += text;

    const frames: SseFrame[] = [];
    let newlineIndex: number;
    // Process every complete line currently in the buffer. A line ends at a
    // '\n'; a trailing '\r' (CRLF) is stripped.
    while ((newlineIndex = this.buffer.indexOf('\n')) !== -1) {
      let line = this.buffer.slice(0, newlineIndex);
      this.buffer = this.buffer.slice(newlineIndex + 1);
      if (line.endsWith('\r')) {
        line = line.slice(0, -1);
      }
      const frame = this.consumeLine(line);
      if (frame) {
        frames.push(frame);
      }
    }
    return frames;
  }

  /**
   * Processes one complete line, updating the in-progress frame.
   *
   * @param line - A single line without its trailing newline.
   * @returns A completed frame when the line is a frame terminator (blank
   *   line), otherwise null.
   */
  private consumeLine(line: string): SseFrame | null {
    if (line === '') {
      // Blank line terminates the current frame.
      return this.flush();
    }
    if (line.startsWith(':')) {
      // Comment line (heartbeat), ignore.
      return null;
    }
    const colonIndex = line.indexOf(':');
    let field: string;
    let value: string;
    if (colonIndex === -1) {
      field = line;
      value = '';
    } else {
      field = line.slice(0, colonIndex);
      value = line.slice(colonIndex + 1);
      if (value.startsWith(' ')) {
        value = value.slice(1);
      }
    }
    if (field === FIELD_EVENT) {
      this.eventName = value;
    } else if (field === FIELD_DATA) {
      this.dataLines.push(value);
    }
    // Other fields (id, retry) are intentionally ignored.
    return null;
  }

  /**
   * Finalizes the in-progress frame if any field has been collected.
   *
   * @returns The completed frame, or null when there is nothing to emit.
   */
  private flush(): SseFrame | null {
    if (this.eventName === null && this.dataLines.length === 0) {
      return null;
    }
    const frame: SseFrame = {
      event: this.eventName ?? DEFAULT_EVENT_NAME,
      data: this.dataLines.join('\n'),
    };
    this.eventName = null;
    this.dataLines = [];
    return frame;
  }
}
