# Webull OpenAPI TypeScript SDK — Examples

This directory contains runnable demo scripts showing how to use the Webull OpenAPI TypeScript SDK.

## Prerequisites

- **Node.js 18+** (required for native fetch support)
- Install dependencies from the project root:

```bash
npm install
```

- Install `tsx` for running TypeScript directly (if not already installed):

```bash
npm install -D tsx
```

## Environment Variables

Set the following environment variables before running any example:

| Variable | Required | Description |
|----------|----------|-------------|
| `WEBULL_APP_KEY` | Yes | Your Webull OpenAPI application key |
| `WEBULL_APP_SECRET` | Yes | Your Webull OpenAPI application secret |
| `WEBULL_REGION` | No | API region: `us`, `hk`, `jp`, `sg` (defaults to `us`) |
| `WEBULL_ACCOUNT_ID` | No | Your trading account ID (needed for trade/order examples) |

Example (macOS/Linux):

```bash
export WEBULL_APP_KEY="your-app-key"
export WEBULL_APP_SECRET="your-app-secret"
export WEBULL_REGION="us"
export WEBULL_ACCOUNT_ID="your-account-id"
```

Example (Windows PowerShell):

```powershell
$env:WEBULL_APP_KEY = "your-app-key"
$env:WEBULL_APP_SECRET = "your-app-secret"
$env:WEBULL_REGION = "us"
$env:WEBULL_ACCOUNT_ID = "your-account-id"
```

## Running Examples

Run any example with `npx tsx`:

```bash
# Account information
npx tsx examples/account-info.ts

# Place an order (uses paper/sandbox credentials)
npx tsx examples/place-order.ts

# Market data queries
npx tsx examples/market-data.ts

# Real-time MQTT streaming
npx tsx examples/streaming.ts

# gRPC trade event streaming
npx tsx examples/trade-events.ts

# Watchlist management
npx tsx examples/watchlist.ts
```

## Examples Overview

| File | Description |
|------|-------------|
| `config.ts` | Shared configuration helper — reads credentials from environment |
| `account-info.ts` | List accounts, get balance, get positions |
| `place-order.ts` | Preview, place, check, and cancel a limit order |
| `market-data.ts` | Fetch bars, snapshots, quotes, and instrument info |
| `streaming.ts` | Connect to MQTT streaming, subscribe to real-time snapshots |
| `trade-events.ts` | Subscribe to gRPC trade events (order status changes) |
| `watchlist.ts` | Create, populate, list, and delete a watchlist |

## Notes

- These examples are for demonstration purposes. Use sandbox/paper trading credentials when testing order placement.
- Each file is self-contained and can be run independently.
- Error handling is included in every example — check the console output for details.
- The shared `config.ts` helper ensures credentials are never hardcoded.
