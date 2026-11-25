/**
 * Trade Events Demo (SSE Streaming)
 *
 * Subscribes to real-time trade events (order status changes, position and
 * option updates) via HTTP Server-Sent Events. This is a drop-in alternative
 * to the gRPC trade events demo. Only one subscription per app key may be
 * active across the gRPC and SSE channels.
 *
 * Run with: npx tsx examples/trade-events-sse.ts
 */

import { WebullClient, EventType, BusinessEventType, SubscribeStatus } from '../src/index';

// ─── Configuration ────────────────────────────────────────────────────────────
const your_app_key = '<your_app_key>';
const your_app_secret = '<your_app_secret>';
const region_id = '<region_id>';
const account_id = '<your_account_id>';
const optional_events_endpoint = '<optional_events_endpoint>';

const endpoints: Record<string, string> = {};
if (!optional_events_endpoint.startsWith('<')) endpoints['events-api'] = optional_events_endpoint;

const client = new WebullClient({
  appKey: your_app_key,
  appSecret: your_app_secret,
  region: region_id as any,
  ...(Object.keys(endpoints).length > 0 ? { endpoints } : {}),
  // For a non-production environment that is reached directly (no load
  // balancer), point at the gateway host and its HTTP port. The SSE endpoint
  // is served on the public gRPC port 9787 (9788 is internal and does not
  // serve SSE). In production you go through the LB on 443, so no port is set.
  // sseEvents: { host: optional_events_endpoint, port: 9787, tlsEnable: false },
});

async function main() {
  console.log('=== Trade Events Demo (SSE) ===');
  console.log('Subscribing to account:', account_id);

  const subscription = await client.sseEvents.subscribe({
    accounts: [account_id],
  });

  console.log('Subscription active. Listening for events...\n');

  subscription.on('data', (event) => {
    // Connection/control frames carry no business payload.
    if (event.eventType <= EventType.SubscribeExpired) {
      console.log('[control]', EventType[event.eventType]);
      return;
    }

    const payload = event.payload ? JSON.parse(event.payload) : null;
    if (event.eventType === BusinessEventType.Order && event.subscribeType === SubscribeStatus.OrderStatusChanged) {
      console.log('[order]', payload);
    } else if (event.eventType === BusinessEventType.Position && event.subscribeType === SubscribeStatus.PositionStatusChanged) {
      console.log('[position]', payload);
    } else if (event.eventType === BusinessEventType.Option && event.subscribeType === SubscribeStatus.OptionStatusChanged) {
      console.log('[option]', payload);
    } else {
      console.log('[event]', event.eventType, event.subscribeType, payload);
    }
  });
  subscription.on('error', (error) => console.error('Stream error:', error.message));
  subscription.on('end', () => console.log('Stream ended.'));

  console.log('Press Ctrl+C to stop.\n');
  await new Promise<void>((resolve) => {
    process.on('SIGINT', () => { subscription.cancel(); resolve(); });
  });

  console.log('\nDone!');
}

main().catch((error) => {
  console.error('Error:', error.message || error);
  process.exit(1);
});
