/**
 * Event Contract Market Data Demo
 *
 * This example demonstrates event contract (prediction market) data queries:
 *   - Event categories, series, events, instruments
 *   - Event snapshots, depth, bars, ticks
 *
 * Run with: npx tsx examples/market-data-event.ts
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
  console.log('=== Event Categories ===');
  try {
    const categories = await client.data.getEventCategories();
    console.log(JSON.stringify(categories, null, 2));
  } catch (e: any) { console.error('Failed:', e.message); }

  console.log('\n=== Event Series (ECONOMICS) ===');
  try {
    const series = await client.data.getEventSeriesList({ category: 'ECONOMICS' });
    console.log(JSON.stringify(series, null, 2));
  } catch (e: any) { console.error('Failed:', e.message); }

  const eventSymbol = 'KXRATECUTCOUNT';

  console.log(`\n=== Event Events (${eventSymbol}) ===`);
  try {
    const events = await client.data.getEventEvents({ seriesSymbol: eventSymbol });
    console.log(JSON.stringify(events, null, 2));
  } catch (e: any) { console.error('Failed:', e.message); }

  console.log(`\n=== Event Instruments (${eventSymbol}) ===`);
  try {
    const instruments = await client.data.getEventInstruments({ seriesSymbol: eventSymbol });
    console.log(JSON.stringify(instruments, null, 2));
  } catch (e: any) { console.error('Failed:', e.message); }

  const contractSymbol = 'KXRATECUTCOUNT-25DEC31-T10';

  console.log(`\n=== Event Snapshot (${contractSymbol}) ===`);
  try {
    const snapshot = await client.data.getEventSnapshots({ symbols: contractSymbol, category: 'US_EVENT' });
    console.log(JSON.stringify(snapshot, null, 2));
  } catch (e: any) { console.error('Failed:', e.message); }

  console.log(`\n=== Event Depth (${contractSymbol}) ===`);
  try {
    const depth = await client.data.getEventDepth({ symbol: contractSymbol, category: 'US_EVENT' });
    console.log(JSON.stringify(depth, null, 2));
  } catch (e: any) { console.error('Failed:', e.message); }

  console.log(`\n=== Event Bars (${contractSymbol}) ===`);
  try {
    const bars = await client.data.getEventBars({ symbols: contractSymbol, category: 'US_EVENT', timespan: 'M1', count: 10 });
    console.log(JSON.stringify(bars, null, 2));
  } catch (e: any) { console.error('Failed:', e.message); }

  console.log(`\n=== Event Ticks (${contractSymbol}) ===`);
  try {
    const ticks = await client.data.getEventTicks({ symbol: contractSymbol, category: 'US_EVENT', count: 10 });
    console.log(JSON.stringify(ticks, null, 2));
  } catch (e: any) { console.error('Failed:', e.message); }

  console.log('\nDone!');
}

main().catch((error) => {
  console.error('Error:', error.message || error);
  process.exit(1);
});
