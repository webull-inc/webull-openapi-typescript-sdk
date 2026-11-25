/**
 * Copyright 2024 Webull
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     https://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * Trade API request and response type definitions.
 *
 * This module re-exports all trade-specific types from the central type definitions
 * at `src/types/trade.ts`. This allows consumers to import trade types from either
 * `@webull/openapi-sdk` (via the main entry point) or directly from the trade module.
 *
 * @module trade/types
 */

export type {
  // Enums / Union Types
  OrderSide,
  OrderType,
  TimeInForce,
  TradingSession,
  OrderStatus,
  AccountType,
  PositionSide,

  // Request Interfaces
  OptionOrderItemLeg,
  TradeOrderItem,

  // Response Interfaces
  Account,
  AccountBalanceInfo,
  AccountPositionsInfo,
  AccountPositionDetailsInfo,
  PreviewOrderResponse,
  TradeOrderResponse,
  TradeBatchPlaceResponse,
  OrderHistory,

  // Client Interface
  ITradeClient,
} from '../types/trade';
