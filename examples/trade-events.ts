/**
 * Trade Events Demo (gRPC Streaming)
 *
 * Subscribes to real-time trade events (order status changes, fills, etc.)
 * via gRPC server-streaming.
 *
 * Run with: npx tsx examples/trade-events.ts
 */

import { WebullClient } from '../src/index';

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
});

async function main() {
  console.log('=== Trade Events Demo (gRPC) ===');
  console.log('Subscribing to account:', account_id);

  const subscription = await client.events.subscribe({
    accounts: [account_id],
  });

  console.log('Subscription active. Listening for events...\n');

  subscription.on('data', (event) => console.log(JSON.stringify(event, null, 2)));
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
