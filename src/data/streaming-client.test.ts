import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { DataStreamingClient } from './streaming-client';
import type { SdkConfig, IHttpClient, IEndpointResolver, IRetryPolicy } from '../types/common';

const mockMqttClient = {
  on: vi.fn(),
  end: vi.fn(),
  connected: false,
};

vi.mock('mqtt', () => ({
  default: { connect: vi.fn(() => mockMqttClient) },
}));

vi.mock('./quote-message-decoder', () => ({
  QuoteMessageDecoder: class {
    load = vi.fn().mockResolvedValue(undefined);
    parseTopic = vi.fn().mockReturnValue(null);
    decode = vi.fn().mockReturnValue('decoded');
  },
  dataTypeFromTopic: (topic: string): number | undefined => {
    const map: Record<string, number> = {
      quote: 0,
      snapshot: 1,
      tick: 2,
      'event-quote': 3,
      'event-snapshot': 4,
      'event-tick': 5,
    };
    return map[topic];
  },
}));

const createSdkConfig = (): SdkConfig => ({ appKey: 'test-key', appSecret: 'test-secret', region: 'us' });
const createHttpClient = (): IHttpClient => ({ request: vi.fn().mockResolvedValue({}) });
const createResolver = (): IEndpointResolver => ({ resolve: vi.fn().mockReturnValue('data-api.webull.com') });
const createRetry = (): IRetryPolicy => ({ shouldRetry: vi.fn().mockReturnValue(false), getDelay: vi.fn().mockReturnValue(1000) });

describe('DataStreamingClient', () => {
  beforeEach(() => { vi.clearAllMocks(); mockMqttClient.on.mockReset(); mockMqttClient.end.mockReset(); });
  afterEach(() => { vi.restoreAllMocks(); });

  it('creates instance', () => {
    const c = new DataStreamingClient(createSdkConfig(), createHttpClient());
    expect(c).toBeInstanceOf(DataStreamingClient);
    expect(c.isConnected()).toBe(false);
  });

  it('connects with correct MQTT params', async () => {
    const mqtt = await import('mqtt');
    mockMqttClient.on.mockImplementation((e: string, h: (...a: unknown[]) => void) => {
      if (e === 'connect') setTimeout(() => h(), 0);
      return mockMqttClient;
    });
    const c = new DataStreamingClient(createSdkConfig(), createHttpClient(), undefined, createResolver(), createRetry());
    await c.connect();
    expect(vi.mocked(mqtt.default.connect)).toHaveBeenCalledWith(
      'mqtts://data-api.webull.com:1883',
      expect.objectContaining({ username: 'test-key', protocolVersion: 4 }),
    );
    expect(c.isConnected()).toBe(true);
  });

  it('subscribe calls HTTP API', async () => {
    mockMqttClient.on.mockImplementation((e: string, h: (...a: unknown[]) => void) => {
      if (e === 'connect') setTimeout(() => h(), 0);
      return mockMqttClient;
    });
    const http = createHttpClient();
    const c = new DataStreamingClient(createSdkConfig(), http, undefined, createResolver(), createRetry());
    await c.connect();
    await c.addSubscription({ symbols: ['AAPL'], category: 'US_STOCK', subTypes: ['SNAPSHOT'] });
    expect(http.request).toHaveBeenCalledWith(expect.objectContaining({
      method: 'POST',
      path: '/market-data/streaming/subscribe',
      serviceType: 'quotes-api',
    }));
  });

  it('sends overnight_required in the subscribe body when provided', async () => {
    mockMqttClient.on.mockImplementation((e: string, h: (...a: unknown[]) => void) => {
      if (e === 'connect') setTimeout(() => h(), 0);
      return mockMqttClient;
    });
    const http = createHttpClient();
    const c = new DataStreamingClient(createSdkConfig(), http, undefined, createResolver(), createRetry());
    await c.connect();
    await c.addSubscription({
      symbols: ['AAPL'],
      category: 'US_STOCK',
      subTypes: ['SNAPSHOT'],
      overnightRequired: true,
    });
    expect(http.request).toHaveBeenCalledWith(expect.objectContaining({
      body: expect.objectContaining({ overnight_required: true }),
    }));
  });

  it('subscribes to event-contract streams', async () => {
    mockMqttClient.on.mockImplementation((e: string, h: (...a: unknown[]) => void) => {
      if (e === 'connect') setTimeout(() => h(), 0);
      return mockMqttClient;
    });
    const http = createHttpClient();
    const c = new DataStreamingClient(createSdkConfig(), http, undefined, createResolver(), createRetry());
    await c.connect();
    await c.addSubscription({ symbols: ['KXFOO'], category: 'US_EVENT', subTypes: ['EVENT_SNAPSHOT'] });
    expect(http.request).toHaveBeenCalledWith(expect.objectContaining({
      body: expect.objectContaining({ category: 'US_EVENT', sub_types: ['EVENT_SNAPSHOT'] }),
    }));
  });

  it('emits a decoded message for an event-contract topic', async () => {
    let msgHandler: ((t: string, p: Buffer) => void) | null = null;
    mockMqttClient.on.mockImplementation((e: string, h: (...a: unknown[]) => void) => {
      if (e === 'connect') setTimeout(() => h(), 0);
      if (e === 'message') msgHandler = h as (t: string, p: Buffer) => void;
      return mockMqttClient;
    });
    const c = new DataStreamingClient(createSdkConfig(), createHttpClient(), undefined, createResolver(), createRetry());
    const listener = vi.fn();
    c.on('message', listener);
    await c.connect();
    msgHandler!('event-snapshot', Buffer.from('x'));
    expect(listener).toHaveBeenCalledWith(expect.objectContaining({
      topic: 'event-snapshot',
      dataType: 4,
      payload: 'decoded',
    }));
  });

  it('emits a structured notice event for the notice topic', async () => {
    let msgHandler: ((t: string, p: Buffer) => void) | null = null;
    mockMqttClient.on.mockImplementation((e: string, h: (...a: unknown[]) => void) => {
      if (e === 'connect') setTimeout(() => h(), 0);
      if (e === 'message') msgHandler = h as (t: string, p: Buffer) => void;
      return mockMqttClient;
    });
    const c = new DataStreamingClient(createSdkConfig(), createHttpClient(), undefined, createResolver(), createRetry());
    const noticeListener = vi.fn();
    const messageListener = vi.fn();
    c.on('notice', noticeListener);
    c.on('message', messageListener);
    await c.connect();
    msgHandler!('notice', Buffer.from(JSON.stringify({ type: '1002', content: 'permission grabbed' })));
    expect(noticeListener).toHaveBeenCalledWith({ type: '1002', content: 'permission grabbed' });
    expect(messageListener).not.toHaveBeenCalled();
  });

  it('does not emit for echo topic', async () => {
    let msgHandler: ((t: string, p: Buffer) => void) | null = null;
    mockMqttClient.on.mockImplementation((e: string, h: (...a: unknown[]) => void) => {
      if (e === 'connect') setTimeout(() => h(), 0);
      if (e === 'message') msgHandler = h as (t: string, p: Buffer) => void;
      return mockMqttClient;
    });
    const c = new DataStreamingClient(createSdkConfig(), createHttpClient(), undefined, createResolver(), createRetry());
    const listener = vi.fn();
    c.on('message', listener);
    await c.connect();
    msgHandler!('echo', Buffer.alloc(0));
    expect(listener).not.toHaveBeenCalled();
  });
});
