/**
 * Watchlist Management Demo
 *
 * This example shows how to:
 *   1. List existing watchlists
 *   2. Create a new watchlist
 *   3. Add instruments to the watchlist
 *   4. List instruments in the watchlist
 *   5. Delete the watchlist (cleanup)
 *
 * Run with: npx tsx examples/watchlist.ts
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
  console.log('=== Existing Watchlists ===');
  try {
    const watchlists = await client.data.getWatchlists();
    console.log(JSON.stringify(watchlists, null, 2));
  } catch (e: any) { console.error('Failed:', e.message); }

  console.log('\n=== Create Watchlist ===');
  let watchlistId: string | null = null;
  try {
    const result = await client.data.createWatchlist('SDK Demo Watchlist');
    watchlistId = result.watchlistId;
    console.log(JSON.stringify(result, null, 2));
  } catch (e: any) {
    console.error('Failed:', e.message);
    return;
  }

  console.log('\n=== Add Instruments ===');
  try {
    await client.data.addWatchlistInstruments(watchlistId, [
      { symbol: 'AAPL', category: 'US_STOCK' },
      { symbol: 'MSFT', category: 'US_STOCK' },
      { symbol: 'GOOGL', category: 'US_STOCK' },
    ]);
    console.log('OK');
  } catch (e: any) { console.error('Failed:', e.message); }

  console.log('\n=== Watchlist Contents ===');
  try {
    const contents = await client.data.getWatchlistInstruments(watchlistId);
    console.log(JSON.stringify(contents, null, 2));
  } catch (e: any) { console.error('Failed:', e.message); }

  console.log('\n=== Delete Watchlist ===');
  try {
    await client.data.deleteWatchlist(watchlistId);
    console.log('Deleted:', watchlistId);
  } catch (e: any) { console.error('Failed:', e.message); }

  console.log('\nDone!');
}

main().catch((error) => {
  console.error('Error:', error.message || error);
  process.exit(1);
});
