/**
 * Copyright 2024 Webull
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * ...
 * MQTT streaming client for real-time market data.
 *
 * Architecture (from official docs https://developer.webull.com/apis/docs/market-data-api/data-streaming-api):
 *
 * 1. MQTT connect to data endpoint (port 1883 TCP or 8883 WebSocket)
 *    - ClientId = session_id (unique per connection)
 *    - Username = App Key
 *    - Password = any value
 *
 * 2. Subscribe/Unsubscribe via HTTP API (signed REST calls to the api endpoint)
 *
 * 3. Receive protobuf-encoded messages on MQTT topics (quote, snapshot, tick, notice, echo)
 */

import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import mqtt from 'mqtt';
import type { MqttClient, IClientOptions } from 'mqtt';
import type { SdkConfig, IHttpClient, IEndpointResolver, IRetryPolicy } from '../types/common';
import type {
  StreamingConfig,
  SubscriptionParams,
  MarketData,
  NoticeData,
  IDataStreamingClient,
} from '../types/streaming';
import { DefaultEndpointResolver } from '../core/endpoint-resolver';
import { DefaultRetryPolicy } from '../core/retry';
import { NetworkError } from '../core/errors';
import { QuoteMessageDecoder, dataTypeFromTopic } from './quote-message-decoder';

// ─── Constants ───────────────────────────────────────────────────────────────

/** Default MQTT port — Python SDK uses 1883 with TLS enabled. */
const DEFAULT_PORT = 1883;

/** Default connection timeout in milliseconds. */
const DEFAULT_CONNECT_TIMEOUT = 10_000;

/** Default keepalive in milliseconds (60 seconds). */
const DEFAULT_READ_TIMEOUT = 60_000;

/** MQTT protocol version 3.1.1 (as per official docs). */
const MQTT_PROTOCOL_VERSION = 4;

/** HTTP API path for subscribing (v3, called on the quotes-api endpoint). */
const SUBSCRIBE_PATH = '/market-data/streaming/subscribe';

/** HTTP API path for unsubscribing (v3). */
const UNSUBSCRIBE_PATH = '/market-data/streaming/unsubscribe';

/** Service type for the MQTT data endpoint. */
const QUOTES_SERVICE = 'quotes-api' as const;

/** Service type for the HTTP subscribe/unsubscribe API calls (v3 market-data). */
const SUBSCRIBE_SERVICE = 'quotes-api' as const;

// ─── DataStreamingClient ─────────────────────────────────────────────────────

export class DataStreamingClient extends EventEmitter implements IDataStreamingClient {
  private mqttClient: MqttClient | null = null;
  private readonly sdkConfig: SdkConfig;
  private readonly httpClient: IHttpClient;
  private readonly endpointResolver: IEndpointResolver;
  private readonly retryPolicy: IRetryPolicy;
  private readonly decoder: QuoteMessageDecoder;
  private readonly streamingConfig: StreamingConfig;

  /** session_id used as MQTT ClientId and in subscribe/unsubscribe calls. */
  private readonly sessionId: string;

  private readonly subscriptions: SubscriptionParams[] = [];
  private intentionalDisconnect = false;
  private connected = false;
  private reconnecting = false;

  constructor(
    sdkConfig: SdkConfig,
    httpClient: IHttpClient,
    streamingConfig?: StreamingConfig,
    endpointResolver?: IEndpointResolver,
    retryPolicy?: IRetryPolicy,
  ) {
    super();
    this.sdkConfig = sdkConfig;
    this.httpClient = httpClient;
    this.endpointResolver = endpointResolver ?? new DefaultEndpointResolver(sdkConfig.endpoints);
    this.retryPolicy = retryPolicy ?? new DefaultRetryPolicy(streamingConfig?.retry ?? sdkConfig.retry);
    this.decoder = new QuoteMessageDecoder();
    this.streamingConfig = streamingConfig ?? {};
    this.sessionId = randomUUID().replace(/-/g, '');
  }

  // ─── Public API ────────────────────────────────────────────────────────

  async connect(): Promise<void> {
    if (this.mqttClient && this.connected) return;
    this.intentionalDisconnect = false;

    await this.decoder.load();

    const host = this.streamingConfig.host
      ?? this.endpointResolver.resolve(this.sdkConfig.region, QUOTES_SERVICE);
    const port = this.streamingConfig.port ?? DEFAULT_PORT;
    const tls = this.streamingConfig.tls ?? true; // Python SDK uses TLS by default (port 8883)
    const protocol = tls ? 'mqtts' : 'mqtt';
    const brokerUrl = `${protocol}://${host}:${port}`;
    const connectTimeout = this.streamingConfig.connectTimeout ?? DEFAULT_CONNECT_TIMEOUT;
    const readTimeout = this.streamingConfig.readTimeout ?? DEFAULT_READ_TIMEOUT;

    const options: IClientOptions = {
      clientId: this.sessionId,
      username: this.sdkConfig.appKey,
      password: 'token', // Official docs: "Any value"
      connectTimeout,
      keepalive: Math.floor(readTimeout / 1000),
      protocolVersion: MQTT_PROTOCOL_VERSION,
      reconnectPeriod: 0,
      clean: true,
    };

    return new Promise<void>((resolve, reject) => {
      const client = mqtt.connect(brokerUrl, options);
      this.mqttClient = client;

      const timeoutId = setTimeout(() => {
        client.end(true);
        this.mqttClient = null;
        reject(new NetworkError(`MQTT connection timed out after ${connectTimeout}ms`));
      }, connectTimeout);

      client.on('connect', () => {
        clearTimeout(timeoutId);
        this.connected = true;
        this.reconnecting = false;
        this.emit('connected');
        resolve();
      });

      client.on('error', (err: Error) => {
        if (!this.connected) {
          clearTimeout(timeoutId);
          this.mqttClient = null;
          reject(new NetworkError(`MQTT connection failed: ${err.message}`, err));
        } else {
          this.emit('error', err);
        }
      });

      client.on('message', (topic: string, payload: Buffer) => {
        this.handleMessage(topic, payload);
      });

      client.on('close', () => {
        this.handleClose();
      });

      client.on('offline', () => {
        if (this.connected && !this.intentionalDisconnect) {
          this.connected = false;
          this.emit('disconnected', 'Connection went offline');
        }
      });
    });
  }

  async addSubscription(params: SubscriptionParams): Promise<void> {
    const body: Record<string, unknown> = {
      session_id: this.sessionId,
      symbols: params.symbols,
      category: params.category,
      sub_types: params.subTypes,
    };
    if (params.depth !== undefined) body.depth = params.depth;
    if (params.overnightRequired !== undefined) body.overnight_required = params.overnightRequired;

    await this.httpClient.request({
      method: 'POST',
      path: SUBSCRIBE_PATH,
      serviceType: SUBSCRIBE_SERVICE,
      body,
    });

    this.subscriptions.push(params);
  }

  async removeSubscription(params: SubscriptionParams): Promise<void> {
    await this.httpClient.request({
      method: 'POST',
      path: UNSUBSCRIBE_PATH,
      serviceType: SUBSCRIBE_SERVICE,
      body: {
        session_id: this.sessionId,
        symbols: params.symbols,
        category: params.category,
        sub_types: params.subTypes,
        unsubscribe_all: false,
      },
    });
    this.removeTrackedSubscription(params);
  }

  async removeAllSubscriptions(): Promise<void> {
    await this.httpClient.request({
      method: 'POST',
      path: UNSUBSCRIBE_PATH,
      serviceType: SUBSCRIBE_SERVICE,
      body: { session_id: this.sessionId, unsubscribe_all: true },
    });
    this.subscriptions.length = 0;
  }

  async disconnect(): Promise<void> {
    this.intentionalDisconnect = true;
    this.connected = false;

    try {
      if (this.subscriptions.length > 0) await this.removeAllSubscriptions();
    } catch { /* best effort */ }

    if (this.mqttClient) {
      await new Promise<void>((resolve) => {
        this.mqttClient!.end(false, {}, () => { this.mqttClient = null; resolve(); });
      });
    }
    this.emit('disconnected', 'Client disconnected intentionally');
  }

  isConnected(): boolean { return this.connected; }
  getSessionId(): string { return this.sessionId; }

  // ─── Private ───────────────────────────────────────────────────────────

  private handleMessage(topic: string, payload: Buffer): void {
    // The 'echo' topic is a heartbeat; nothing to decode or emit.
    if (topic === 'echo') return;

    // The 'notice' topic carries a JSON status / permission-grabbed message.
    if (topic === 'notice') {
      this.handleNotice(payload);
      return;
    }

    // Resolve the numeric data type from the topic. Known topics map directly;
    // otherwise fall back to the `instrumentId-dataType-interval` topic format.
    let dataType = dataTypeFromTopic(topic);
    let instrumentId: string | undefined;
    if (dataType === undefined) {
      const parsed = this.decoder.parseTopic(topic);
      if (parsed) {
        dataType = parsed.dataType;
        instrumentId = parsed.instrumentId;
      }
    }

    let decoded: unknown;
    if (dataType !== undefined) {
      decoded = this.decoder.decode(dataType, payload);
    } else {
      try { decoded = JSON.parse(payload.toString('utf8')); } catch { decoded = payload.toString('utf8'); }
    }

    // Prefer the instrument id from the decoded payload's basic header when present.
    if (!instrumentId && decoded && typeof decoded === 'object') {
      const basic = (decoded as { basic?: { instrumentId?: string } }).basic;
      if (basic && typeof basic.instrumentId === 'string') {
        instrumentId = basic.instrumentId;
      }
    }

    const marketData: MarketData = {
      topic,
      instrumentId,
      dataType,
      payload: decoded,
      raw: payload,
      receivedAt: Date.now(),
    };

    this.emit('message', marketData);
  }

  /**
   * Parses a `notice` topic payload into a structured {@link NoticeData} and
   * emits a `notice` event. Falls back silently if the payload is not JSON.
   */
  private handleNotice(payload: Buffer): void {
    let notice: NoticeData;
    try {
      notice = JSON.parse(payload.toString('utf8')) as NoticeData;
    } catch {
      // Malformed notice payloads are ignored rather than surfaced as errors.
      return;
    }
    this.emit('notice', notice);
  }

  private handleClose(): void {
    const wasConnected = this.connected;
    this.connected = false;
    if (this.intentionalDisconnect) return;
    if (wasConnected) this.emit('disconnected', 'Connection lost unexpectedly');
    this.attemptReconnection();
  }

  private async attemptReconnection(): Promise<void> {
    if (this.intentionalDisconnect || this.reconnecting) return;
    this.reconnecting = true;
    let attempt = 0;

    while (!this.intentionalDisconnect) {
      attempt++;
      if (!this.retryPolicy.shouldRetry(attempt, new NetworkError('Connection lost'))) {
        this.reconnecting = false;
        this.emit('error', new NetworkError(`Reconnection failed after ${attempt - 1} attempts.`));
        return;
      }
      await this.sleep(this.retryPolicy.getDelay(attempt - 1));
      if (this.intentionalDisconnect) { this.reconnecting = false; return; }

      try {
        if (this.mqttClient) { this.mqttClient.end(true); this.mqttClient = null; }
        await this.connect();
        const subs = [...this.subscriptions];
        this.subscriptions.length = 0;
        for (const p of subs) await this.addSubscription(p);
        this.reconnecting = false;
        return;
      } catch (err) {
        const error = err instanceof Error ? err : new Error(String(err));
        this.emit('error', new NetworkError(`Reconnection attempt ${attempt} failed: ${error.message}`, error));
      }
    }
    this.reconnecting = false;
  }

  private removeTrackedSubscription(params: SubscriptionParams): void {
    const idx = this.subscriptions.findIndex((s) =>
      s.category === params.category &&
      [...s.symbols].sort().join() === [...params.symbols].sort().join() &&
      [...s.subTypes].sort().join() === [...params.subTypes].sort().join(),
    );
    if (idx !== -1) this.subscriptions.splice(idx, 1);
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
