/**
 * Real-Time Streaming Demo (MQTT)
 *
 * This example subscribes to real-time market data via MQTT.
 * Two endpoints are needed:
 *   - api endpoint (http_host): for HTTP subscribe/unsubscribe API calls
 *   - quotes endpoint (mqtt_host): for MQTT data connection
 *
 * Run with: npx tsx examples/streaming.ts
 */

import { WebullClient } from '../src/index';

// ─── Configuration ────────────────────────────────────────────────────────────
const your_app_key = '<your_app_key>';
const your_app_secret = '<your_app_secret>';
const region_id = '<region_id>';
// http_host: used for HTTP subscribe/unsubscribe calls
const optional_api_endpoint = '<optional_api_endpoint>';
// mqtt_host: used for MQTT data connection
const optional_quotes_endpoint = '<optional_quotes_endpoint>';

const endpoints: Record<string, string> = {};
if (!optional_api_endpoint.startsWith('<')) endpoints['api'] = optional_api_endpoint;
if (!optional_quotes_endpoint.startsWith('<')) endpoints['quotes-api'] = optional_quotes_endpoint;

const client = new WebullClient({
  appKey: your_app_key,
  appSecret: your_app_secret,
  region: region_id as any,
  ...(Object.keys(endpoints).length > 0 ? { endpoints } : {}),
});

async function main() {
  console.log('=== Real-Time Streaming Demo ===');

  client.streaming.on('connected', () => console.log('[Connected]'));
  client.streaming.on('disconnected', (reason) => console.log('[Disconnected]', reason ?? ''));
  client.streaming.on('error', (error) => console.error('[Error]', error.message));
  client.streaming.on('message', (data) => console.log(JSON.stringify(data.payload, null, 2)));

  console.log('Connecting...');
  await client.streaming.connect();

  console.log('Subscribing to AAPL...');
  await client.streaming.addSubscription({
    symbols: ['AAPL'],
    category: 'US_STOCK',
    subTypes: ['QUOTE', 'SNAPSHOT', 'TICK'],
  });

  console.log('Listening... Press Ctrl+C to stop.\n');
  await new Promise<void>((resolve) => {
    process.on('SIGINT', () => resolve());
  });

  await client.streaming.disconnect();
  console.log('\nDone!');
}

main().catch((error) => {
  console.error('Error:', error.message || error);
  process.exit(1);
});
