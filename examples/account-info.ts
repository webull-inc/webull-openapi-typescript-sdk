/**
 * Account Information Demo
 *
 * This example shows how to:
 *   1. List all accounts
 *   2. Get account balance
 *   3. Get account positions
 *
 * Run with: npx tsx examples/account-info.ts
 */

import { WebullClient } from '../src/index';

// ─── Configuration ────────────────────────────────────────────────────────────
const your_app_key = '<your_app_key>';
const your_app_secret = '<your_app_secret>';
const region_id = '<region_id>';
const account_id = '<your_account_id>';
// Optional: override endpoint for non-production environments.
// If not specified, the SDK resolves production endpoints from region_id.
const optional_api_endpoint = '<optional_api_endpoint>';

const endpoints: Record<string, string> = {};
if (!optional_api_endpoint.startsWith('<')) endpoints['api'] = optional_api_endpoint;

const client = new WebullClient({
  appKey: your_app_key,
  appSecret: your_app_secret,
  region: region_id as any,
  ...(Object.keys(endpoints).length > 0 ? { endpoints } : {}),
});

async function main() {
  console.log('=== Account List ===');
  const accounts = await client.trade.listAccount();
  console.log(JSON.stringify(accounts, null, 2));

  console.log('\n=== Account Balance ===');
  const balance = await client.trade.balanceAccount(account_id);
  console.log(JSON.stringify(balance, null, 2));

  console.log('\n=== Positions ===');
  const positions = await client.trade.positionsAccount(account_id);
  console.log(JSON.stringify(positions, null, 2));

  console.log('\nDone!');
}

main().catch((error) => {
  console.error('Error:', error.message || error);
  process.exit(1);
});
