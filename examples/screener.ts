/**
 * Screener Demo
 *
 * This example demonstrates the market screener:
 *   - Top gainers / losers
 *   - Most active stocks
 *
 * Run with: npx tsx examples/screener.ts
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
  console.log('=== Top Gainers ===');
  try {
    const gainers = await client.data.getGainersLosers({ category: 'US_STOCK', rankType: 'GAINER', sortBy: 'change_ratio' });
    console.log(JSON.stringify(gainers, null, 2));
  } catch (e: any) { console.error('Failed:', e.message); }

  console.log('\n=== Top Losers ===');
  try {
    const losers = await client.data.getGainersLosers({ category: 'US_STOCK', rankType: 'LOSER', sortBy: 'change_ratio' });
    console.log(JSON.stringify(losers, null, 2));
  } catch (e: any) { console.error('Failed:', e.message); }

  console.log('\n=== Most Active ===');
  try {
    const active = await client.data.getMostActive({ category: 'US_STOCK' });
    console.log(JSON.stringify(active, null, 2));
  } catch (e: any) { console.error('Failed:', e.message); }

  console.log('\nDone!');
}

main().catch((error) => {
  console.error('Error:', error.message || error);
  process.exit(1);
});
