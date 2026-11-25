/**
 * Order Placement Demo
 *
 * This example shows the full order lifecycle:
 *   1. Preview an order
 *   2. Place a limit order
 *   3. Replace (modify) the order
 *   4. Check order detail
 *   5. Cancel the order
 *   6. Query open orders and order history
 *
 * IMPORTANT: Use sandbox/paper trading credentials when testing.
 *
 * Run with: npx tsx examples/place-order.ts
 */

import { WebullClient } from '../src/index';
import type { TradeOrderItem } from '../src/index';

// ─── Configuration ────────────────────────────────────────────────────────────
const your_app_key = '<your_app_key>';
const your_app_secret = '<your_app_secret>';
const region_id = '<region_id>';
const account_id = '<your_account_id>';
const optional_api_endpoint = '<optional_api_endpoint>';

const endpoints: Record<string, string> = {};
if (!optional_api_endpoint.startsWith('<')) endpoints['api'] = optional_api_endpoint;

const client = new WebullClient({
  appKey: your_app_key,
  appSecret: your_app_secret,
  region: region_id as any,
  ...(Object.keys(endpoints).length > 0 ? { endpoints } : {}),
});

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const clientOrderId = `ts_${Date.now()}`;

  // ─── Normal Equity Order ─────────────────────────────────────────────
  const order: TradeOrderItem = {
    clientOrderId,
    comboType: 'NORMAL',
    symbol: 'AAPL',
    market: 'US',
    instrumentType: 'EQUITY',
    entrustType: 'QTY',
    side: 'BUY',
    orderType: 'LIMIT',
    timeInForce: 'DAY',
    quantity: '1',
    limitPrice: '188',
    supportTradingSession: 'CORE',
  };

  console.log('=== Preview Order ===');
  try {
    const preview = await client.trade.previewOrder(account_id, [order]);
    console.log(JSON.stringify(preview, null, 2));
  } catch (e: any) { console.error('Preview failed:', e.message); }

  console.log('\n=== Place Order ===');
  const placeResult = await client.trade.placeOrder(account_id, [order]);
  console.log(JSON.stringify(placeResult, null, 2));
  await sleep(3000);

  console.log('\n=== Replace Order ===');
  try {
    const replaceResult = await client.trade.replaceOrder(account_id, [{
      clientOrderId,
      quantity: '2',
      limitPrice: '190',
    } as TradeOrderItem]);
    console.log(JSON.stringify(replaceResult, null, 2));
  } catch (e: any) { console.error('Replace failed:', e.message); }
  await sleep(3000);

  console.log('\n=== Cancel Order ===');
  try {
    const cancelResult = await client.trade.cancelOrder(account_id, clientOrderId);
    console.log(JSON.stringify(cancelResult, null, 2));
  } catch (e: any) { console.error('Cancel failed:', e.message); }

  console.log('\n=== Order Detail ===');
  try {
    const detail = await client.trade.getOrderDetail(account_id, clientOrderId);
    console.log(JSON.stringify(detail, null, 2));
  } catch (e: any) { console.error('Detail failed:', e.message); }

  console.log('\n=== Open Orders ===');
  try {
    const open = await client.trade.listOpenOrders(account_id);
    console.log(JSON.stringify(open, null, 2));
  } catch (e: any) { console.error('Open orders failed:', e.message); }

  console.log('\n=== Order History ===');
  try {
    const history = await client.trade.listOrders(account_id);
    console.log(JSON.stringify(history, null, 2));
  } catch (e: any) { console.error('History failed:', e.message); }

  console.log('\nDone!');
}

main().catch((error) => {
  console.error('Error:', error.message || error);
  process.exit(1);
});
