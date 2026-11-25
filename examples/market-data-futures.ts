/**
 * Futures Market Data Demo
 *
 * This example demonstrates futures-specific market data queries:
 *   - Futures products and instruments
 *   - Futures snapshots, bars, depth, ticks
 *
 * Run with: npx tsx examples/market-data-futures.ts
 */

import { WebullClient } from '../src/index';

// ─── Configuration ────────────────────────────────────────────────────────────
const your_app_key = '<your_app_key>';
const your_app_secret = '<your_app_secret>';
const region_id = '<region_id>';
const optional_api_endpoint = '<optional_api_endpoint>';

const endpoints: Record<string, string> = {};
if (!optional_api_endpoint.startsWith('<')) endpoints['quotes-api'] = optional_api_endpoint;

const client = new WebullClient({
  appKey: your_app_key,
  appSecret: your_app_secret,
  region: region_id as any,
  ...(Object.keys(endpoints).length > 0 ? { endpoints } : {}),
});

async function main() {
  console.log('=== Futures Products ===');
  try {
    const products = await client.data.getFuturesProducts('US_FUTURES');
    console.log(JSON.stringify(products, null, 2));
  } catch (e: any) { console.error('Failed:', e.message); }

  console.log('\n=== Futures Instruments (ES) ===');
  try {
    const instruments = await client.data.getFuturesInstruments({ symbols: 'ESZ5', category: 'US_FUTURES' });
    console.log(JSON.stringify(instruments, null, 2));
  } catch (e: any) { console.error('Failed:', e.message); }

  console.log('\n=== Futures Snapshot (ESZ5) ===');
  try {
    const snapshot = await client.data.getFuturesSnapshots({ symbols: 'ESZ5', category: 'US_FUTURES' });
    console.log(JSON.stringify(snapshot, null, 2));
  } catch (e: any) { console.error('Failed:', e.message); }

  console.log('\n=== Futures Bars (ESZ5) ===');
  try {
    const bars = await client.data.getFuturesBars({ symbols: 'ESZ5', category: 'US_FUTURES', timespan: 'M1' });
    console.log(JSON.stringify(bars, null, 2));
  } catch (e: any) { console.error('Failed:', e.message); }

  console.log('\n=== Futures Depth (ESZ5) ===');
  try {
    const depth = await client.data.getFuturesDepth({ symbol: 'ESZ5', category: 'US_FUTURES', depth: 5 });
    console.log(JSON.stringify(depth, null, 2));
  } catch (e: any) { console.error('Failed:', e.message); }

  console.log('\n=== Futures Ticks (ESZ5) ===');
  try {
    const ticks = await client.data.getFuturesTicks({ symbol: 'ESZ5', category: 'US_FUTURES', count: 10 });
    console.log(JSON.stringify(ticks, null, 2));
  } catch (e: any) { console.error('Failed:', e.message); }

  console.log('\nDone!');
}

main().catch((error) => {
  console.error('Error:', error.message || error);
  process.exit(1);
});
