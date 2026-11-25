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
 * MQTT streaming type definitions for the Webull OpenAPI TypeScript SDK.
 *
 * This module defines interfaces for the real-time market data streaming client
 * that uses MQTT protocol for low-latency data delivery. It includes configuration
 * types, subscription parameters, market data payloads, and the client interface.
 *
 * @module types/streaming
 */

import type { RetryConfig } from './common';

// ─── Proxy Configuration ─────────────────────────────────────────────────────

/**
 * Proxy configuration for MQTT connections through firewalls or corporate networks.
 *
 * Supports SOCKS4, SOCKS5, and HTTP proxy protocols with optional authentication.
 *
 * @example
 * ```typescript
 * const proxy: ProxyConfig = {
 *   protocol: 'socks5',
 *   host: '127.0.0.1',
 *   port: 1080,
 *   auth: { username: 'user', password: 'pass' },
 * };
 * ```
 */
export interface ProxyConfig {
  /** The proxy protocol to use. */
  protocol: 'socks4' | 'socks5' | 'http';

  /** The proxy server hostname or IP address. */
  host: string;

  /** The proxy server port number. */
  port: number;

  /** Optional authentication credentials for the proxy server. */
  auth?: {
    /** Proxy username. */
    username: string;
    /** Proxy password. */
    password: string;
  };
}

// ─── Streaming Configuration ─────────────────────────────────────────────────

/**
 * Configuration options for the MQTT streaming client.
 *
 * All fields are optional and have sensible defaults. The MQTT host is resolved
 * from the configured region if not explicitly provided.
 *
 * @example
 * ```typescript
 * const streamingConfig: StreamingConfig = {
 *   tls: true,
 *   connectTimeout: 5000,
 *   readTimeout: 60000,
 *   retry: { maxAttempts: 5, backoff: 'exponential' },
 * };
 * ```
 */
export interface StreamingConfig {
  /** MQTT host override. Resolved from the `quotes-api` endpoint if not set. */
  host?: string;

  /** MQTT port. Defaults to 8883 for TLS connections, 1883 for non-TLS. */
  port?: number;

  /**
   * gRPC gateway host override (token + subscribe management).
   * Resolved from the `quotes-api` endpoint if not set.
   *
   * In production this is typically the same host as the MQTT endpoint; in UAT
   * the gRPC and MQTT endpoints may differ (matching the Python SDK, which
   * accepts a separate gRPC host and MQTT host).
   */
  grpcHost?: string;

  /** gRPC gateway port. Defaults to 443. */
  grpcPort?: number;

  /** Whether to use TLS for the MQTT connection. Defaults to `true`. */
  tls?: boolean;

  /** Connection timeout in milliseconds. Defaults to 5000 (5 seconds). */
  connectTimeout?: number;

  /**
   * Read timeout / MQTT keepalive interval in milliseconds.
   * The MQTT keepalive is derived as `Math.floor(readTimeout / 1000)` seconds.
   * Defaults to 60000 (60 seconds).
   */
  readTimeout?: number;

  /** Proxy configuration for connecting through firewalls. */
  proxy?: ProxyConfig;

  /** Retry policy configuration for automatic reconnection on connection loss. */
  retry?: RetryConfig;
}

// ─── Subscription Parameters ─────────────────────────────────────────────────

/**
 * Parameters for subscribing to real-time market data streams.
 *
 * Subscriptions are registered via the HTTP API and then the MQTT client
 * receives data on the corresponding topic.
 *
 * @example
 * ```typescript
 * const params: SubscriptionParams = {
 *   symbols: ['AAPL', 'MSFT', 'GOOGL'],
 *   category: 'US_STOCK',
 *   subTypes: ['SNAPSHOT', 'TICK'],
 *   depth: '10',
 * };
 * ```
 */
export interface SubscriptionParams {
  /** Array of instrument symbols to subscribe to (e.g., ['AAPL', 'TSLA']). */
  symbols: string[];

  /**
   * Market category for the symbols. Canonical values:
   * `CN_STOCK`, `HK_STOCK`, `HK_ETF`, `HK_FUTURES`, `US_STOCK`, `US_ETF`,
   * `US_OPTION`, `US_FUTURES`, `US_CRYPTO`, `US_EVENT`.
   */
  category: string;

  /**
   * Data subscription types to receive. Canonical values:
   * `QUOTE`, `SNAPSHOT`, `TICK` (stock/quote streams) and
   * `EVENT_QUOTE`, `EVENT_SNAPSHOT`, `EVENT_TICK` (event-contract streams).
   */
  subTypes: string[];

  /**
   * Level 2 subscription depth.
   * 10 levels by default, up to 50 levels for US stocks.
   */
  depth?: string;

  /** Whether to include overnight/night session data. Defaults to false. */
  overnightRequired?: boolean;
}

// ─── Market Data Payload ─────────────────────────────────────────────────────

/**
 * Decoded market data message received from the MQTT stream.
 *
 * The `topic` field identifies the data type (e.g., quote, snapshot, tick),
 * and the `payload` contains the decoded data as a JSON-compatible object.
 * The `raw` field preserves the original binary payload for custom decoding.
 */
export interface MarketData {
  /** The MQTT topic the message was received on. */
  topic: string;

  /** The instrument id, when available on the decoded payload's basic header. */
  instrumentId?: string;

  /**
   * The numeric data type parsed from the topic:
   * 0 = quote (level 2), 1 = snapshot, 2 = tick,
   * 3 = event quote, 4 = event snapshot, 5 = event tick.
   */
  dataType?: number;

  /** The decoded payload data (protobuf message object, or string fallback). */
  payload: unknown;

  /** The raw binary payload buffer for custom decoding. */
  raw: Buffer;

  /** Timestamp when the message was received by the client. */
  receivedAt: number;
}

// ─── Notice Payload ──────────────────────────────────────────────────────────

/**
 * Structured notice message delivered on the `notice` MQTT topic.
 *
 * Two notice types are defined by the reference SDK:
 * - `'1001'` — connection status notice, carrying round-trip and drop metrics.
 * - `'1002'` — permission-grabbed notice (the market-data permission was taken
 *   over by another session), carrying a human-readable `content`.
 */
export interface NoticeData {
  /** Notice type: `'1001'` (status) or `'1002'` (permission grabbed). */
  type?: string;

  /** Round-trip time in milliseconds (status notices). */
  rtt?: number;

  /** Number of dropped messages (status notices). */
  drop?: number;

  /** Number of sent messages (status notices). */
  sent?: number;

  /** Human-readable content (permission-grabbed notices). */
  content?: string;
}

// ─── Data Streaming Client Interface ─────────────────────────────────────────

/**
 * Interface for the MQTT-based real-time market data streaming client.
 *
 * Provides methods for connection lifecycle management, subscription management,
 * and an event-driven interface for receiving market data updates.
 *
 * ## Connection Lifecycle
 *
 * 1. Call `connect()` to establish the MQTT connection
 * 2. Call `addSubscription()` to register data subscriptions
 * 3. Listen for 'message' events to receive market data
 * 4. Call `removeSubscription()` or `removeAllSubscriptions()` to unsubscribe
 * 5. Call `disconnect()` to cleanly close the connection
 *
 * ## Events
 *
 * - `'message'` — Emitted when market data is received
 * - `'notice'` — Emitted when a structured notice (status / permission-grabbed) is received
 * - `'connected'` — Emitted when the MQTT connection is established
 * - `'disconnected'` — Emitted when the connection is lost (with optional reason)
 * - `'error'` — Emitted when an error occurs
 *
 * @example
 * ```typescript
 * const client: IDataStreamingClient = new DataStreamingClient(sdkConfig);
 *
 * client.on('message', (data) => {
 *   console.log(`Received ${data.topic}:`, data.payload);
 * });
 *
 * client.on('error', (err) => console.error('Stream error:', err));
 *
 * await client.connect();
 * await client.addSubscription({
 *   symbols: ['AAPL'],
 *   category: 'US_STOCK',
 *   subTypes: ['SNAPSHOT'],
 * });
 * ```
 */
export interface IDataStreamingClient {
  /**
   * Establishes the MQTT connection to the streaming server.
   *
   * Resolves when the connection is successfully established.
   * Rejects if the connection fails or times out.
   */
  connect(): Promise<void>;

  /**
   * Registers a market data subscription via the HTTP API and subscribes
   * to the corresponding MQTT topic.
   *
   * @param params - Subscription parameters specifying symbols, category, and data types.
   */
  addSubscription(params: SubscriptionParams): Promise<void>;

  /**
   * Removes a specific market data subscription via the HTTP API.
   *
   * @param params - Subscription parameters identifying what to unsubscribe from.
   */
  removeSubscription(params: SubscriptionParams): Promise<void>;

  /**
   * Removes all active market data subscriptions.
   */
  removeAllSubscriptions(): Promise<void>;

  /**
   * Disconnects from the MQTT server and releases all resources.
   *
   * Automatically removes all subscriptions before closing the connection.
   */
  disconnect(): Promise<void>;

  /**
   * Registers an event listener for market data messages.
   *
   * @param event - The event name 'message'.
   * @param listener - Callback invoked with the decoded market data.
   */
  on(event: 'message', listener: (data: MarketData) => void): this;

  /**
   * Registers an event listener for structured notice messages.
   *
   * @param event - The event name 'notice'.
   * @param listener - Callback invoked with the decoded notice data.
   */
  on(event: 'notice', listener: (notice: NoticeData) => void): this;

  /**
   * Registers an event listener for successful connection.
   *
   * @param event - The event name 'connected'.
   * @param listener - Callback invoked when the MQTT connection is established.
   */
  on(event: 'connected', listener: () => void): this;

  /**
   * Registers an event listener for disconnection.
   *
   * @param event - The event name 'disconnected'.
   * @param listener - Callback invoked when the connection is lost.
   */
  on(event: 'disconnected', listener: (reason?: string) => void): this;

  /**
   * Registers an event listener for errors.
   *
   * @param event - The event name 'error'.
   * @param listener - Callback invoked when an error occurs.
   */
  on(event: 'error', listener: (error: Error) => void): this;
}
