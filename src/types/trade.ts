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
 * Trade API type definitions for the Webull OpenAPI TypeScript SDK.
 *
 * This module defines request interfaces, response interfaces, and the
 * ITradeClient interface for the Webull Trade API.
 *
 * All interfaces match the Java SDK v3 model definitions.
 */

import type { PaginatedResult } from './common';

// ─── Trade Enums ─────────────────────────────────────────────────────────────

/**
 * Order side indicating whether to buy or sell.
 */
export type OrderSide = 'BUY' | 'SELL';

/**
 * Order type determining how the order is executed.
 *
 * - `'MARKET'` — Execute immediately at the current market price.
 * - `'LIMIT'` — Execute only at the specified limit price or better.
 * - `'STOP_LOSS'` — Trigger a market order when the stop price is reached.
 * - `'STOP_LOSS_LIMIT'` — Trigger a limit order when the stop price is reached.
 * - `'TRAILING_STOP_LOSS'` — A stop order that trails the market price.
 * - `'ENHANCED_LIMIT'` — Enhanced limit order (HK market).
 * - `'AT_AUCTION'` — At-auction order (HK market).
 * - `'AT_AUCTION_LIMIT'` — At-auction limit order (HK market).
 */
export type OrderType =
  | 'MARKET'
  | 'LIMIT'
  | 'STOP_LOSS'
  | 'STOP_LOSS_LIMIT'
  | 'TRAILING_STOP_LOSS'
  | 'ENHANCED_LIMIT'
  | 'AT_AUCTION'
  | 'AT_AUCTION_LIMIT';

/**
 * Time-in-force specifying how long an order remains active.
 *
 * - `'DAY'` — Order expires at the end of the trading day.
 * - `'GTC'` — Good-til-cancelled; remains active until filled or manually cancelled.
 * - `'GTD'` — Good-til-date; remains active until a specified expiration date.
 */
export type TimeInForce = 'DAY' | 'GTC' | 'GTD';

/**
 * Trading session indicating when the order can be executed.
 *
 * - `'CORE'` — Regular market hours only.
 * - `'ALL'` — Regular + extended hours (pre-market and after-hours).
 * - `'NIGHT'` — Night session only.
 * - `'ALL_DAY'` — Overnight trading session (8pm-8pm ET).
 */
export type TradingSession = 'CORE' | 'ALL' | 'NIGHT' | 'ALL_DAY';

/**
 * Order status indicating the current state of an order.
 */
export type OrderStatus =
  | 'PENDING'
  | 'NEW'
  | 'PARTIALLY_FILLED'
  | 'FILLED'
  | 'CANCELLED'
  | 'REJECTED'
  | 'EXPIRED'
  | 'FAILED';

/**
 * Account type classification.
 */
export type AccountType = 'CASH' | 'MARGIN' | 'IRA';

/**
 * Position side indicating the direction of a held position.
 */
export type PositionSide = 'LONG' | 'SHORT';

// ─── Token Management Interfaces ─────────────────────────────────────────────

/** Response from createToken. */
export interface CreateTokenResponse {
  token?: string;
  expires?: string;
  status?: string;
}

/** Response from checkToken. */
export interface CheckTokenResponse {
  token?: string;
  expires?: string;
  status?: string;
}

// ─── Account Interfaces ──────────────────────────────────────────────────────

/**
 * A single account entry returned by listAccount.
 * Matches Java SDK v3/Account.java.
 */
export interface Account {
  userId?: string;
  accountId?: string;
  accountNumber?: string;
  accountType?: string;
  accountLabel?: string;
  accountClass?: string;
}

/**
 * Per-currency asset details within an account balance.
 * Matches Java SDK v3/AccountAssetInfo.java.
 */
export interface AccountCurrencyAsset {
  currency?: string;
  cashBalance?: string;
  marketValue?: string;
  settledCash?: string;
  unsettledCash?: string;
  buyingPower?: string;
  oneDayBuyingPower?: string;
  unrealizedProfitLoss?: string;
  availableWithdrawal?: string;
  heldAmount?: string;
  frozenAmount?: string;
  interestsUnpaid?: string;
  netLiquidationValue?: string;
  optionBuyingPower?: string;
  dayBuyingPower?: string;
  overnightBuyingPower?: string;
  nightTradingBuyingPower?: string;
  dayProfitLoss?: string;
  usedMargin?: string;
  usedMarginForOpenOrder?: string;
  initMargin?: string;
  maintenanceMargin?: string;
  intradayMargin?: string;
  marginExcess?: string;
  marginRatio?: string;
}

/**
 * Account balance information returned by balanceAccount.
 * Matches Java SDK v3/AccountBalanceInfo.java.
 */
export interface AccountBalanceInfo {
  totalAssetCurrency?: string;
  totalCashBalance?: string;
  totalUnrealizedProfitLoss?: string;
  totalMarketValue?: string;
  totalNetLiquidationValue?: string;
  totalDayProfitLoss?: string;
  dayTradesLeft?: string;
  maintenanceMargin?: string;
  usedMargin?: string;
  usedMarginForOpenOrder?: string;
  oneDayUsedMargin?: string;
  oneDayUsedMarginForOpenOrder?: string;
  initMargin?: string;
  intradayMargin?: string;
  marginExcess?: string;
  marginRatio?: string;
  openMarginCalls?: string[];
  accountCurrencyAssets?: AccountCurrencyAsset[];
}

// ─── Position Interfaces ─────────────────────────────────────────────────────

/**
 * Common position info for legs within a position.
 */
export interface CommonPositionInfo {
  itemId?: string;
  side?: string;
  quantity?: string;
  availableQuantity?: string;
  symbol?: string;
  costPrice?: string;
  lastPrice?: string;
  unrealizedProfitLoss?: string;
  accountTaxType?: string;
  optionType?: string;
  optionCategory?: string;
  optionExpireDate?: string;
  optionExercisePrice?: string;
  optionContractMultiplier?: string;
  optionContractDeliverable?: string;
  instrumentType?: string;
  marketValue?: string;
  dayProfitLoss?: string;
  dayRealizedProfitLoss?: string;
  expirationType?: string;
  proportion?: string;
}

/**
 * A single position held in an account, returned by positionsAccount.
 * Matches Java SDK v3/AccountPositionsInfo.java.
 */
export interface AccountPositionsInfo {
  positionId?: string;
  currency?: string;
  symbol?: string;
  symbolName?: string;
  optionStrategy?: string;
  quantity?: string;
  availableQuantity?: string;
  costPrice?: string;
  lastPrice?: string;
  unrealizedProfitLoss?: string;
  unrealizedProfitLossRate?: string;
  instrumentId?: string;
  instrumentType?: string;
  marketValue?: string;
  dayRealizedProfitLoss?: string;
  proportion?: string;
  eventOutcome?: string;
  accountTaxType?: string;
  baseCurrency?: string;
  fxRate?: string;
  baseCurrencyMarketValue?: string;
  exchangeCode?: string;
  legs?: CommonPositionInfo[];
}

/**
 * Position detail information (JP only), returned by positionDetailsAccount.
 * Matches Java SDK v3/AccountPositionDetailsInfo.java.
 */
export interface AccountPositionDetailsInfo {
  id?: string;
  accountId?: string;
  quantity?: string;
  marketValue?: string;
  symbol?: string;
  symbolName?: string;
  currency?: string;
  accountTaxType?: string;
  instrumentId?: string;
  contractId?: string;
  holdType?: string;
  marginType?: string;
  averagePrice?: string;
  unrealizedPl?: string;
  baseCurrency?: string;
  fxRate?: string;
  baseCurrencyMarketValue?: string;
  exchangeCode?: string;
}

// ─── Order Request Interfaces ────────────────────────────────────────────────

/**
 * Close contract specification for position closing.
 */
export interface CloseContract {
  contractId?: string;
  quantity?: string;
}

/**
 * Party ID specification for order routing.
 */
export interface NoPartyId {
  partyId?: string;
  partyIdSource?: string;
  partyRole?: string;
}

/**
 * A single leg in a multi-leg option order.
 * Matches Java SDK v3 OptionOrderItemLeg.
 */
export interface OptionOrderItemLeg {
  id?: string;
  clientOrderId?: string;
  orderId?: string;
  side?: string;
  quantity?: string;
  market?: string;
  instrumentType?: string;
  symbol?: string;
  strikePrice?: string;
  optionExpireDate?: string;
  optionType?: string;
}

/**
 * A single order item in a trade order request.
 * Matches Java SDK v3/TradeOrderItem.java.
 */
export interface TradeOrderItem {
  clientOrderId?: string;
  comboType?: string;
  market?: string;
  instrumentType?: string;
  symbol?: string;
  side?: string;
  orderType?: string;
  timeInForce?: string;
  stopPrice?: string;
  limitPrice?: string;
  trailingLimitPriceOffset?: string;
  triggerPriceType?: string;
  quantity?: string;
  entrustType?: string;
  supportTradingSession?: string;
  trailingType?: string;
  trailingStopStep?: string;
  currentAsk?: string;
  currentBid?: string;
  accountTaxType?: string;
  tradeCurrency?: string;
  marginType?: string;
  expireDate?: string;
  senderSubId?: string;
  totalCashAmount?: string;
  optionStrategy?: string;
  eventOutcome?: string;
  algoType?: string;
  targetVolPercent?: string;
  maxTargetPercent?: string;
  algoStartTime?: string;
  algoEndTime?: string;
  positionIntent?: string;
  legInOrOut?: string;
  positionId?: string;
  legInStrategy?: string;
  closeContracts?: CloseContract[];
  noPartyIds?: NoPartyId[];
  legs?: OptionOrderItemLeg[];
}

// ─── Order Response Interfaces ───────────────────────────────────────────────

/**
 * Response from previewOrder.
 * Matches Java SDK v3 PreviewOrderResponse.
 */
export interface PreviewOrderResponse {
  estimatedCost?: string;
  estimatedTransactionFee?: string;
  currency?: string;
}

/**
 * Response from placeOrder, replaceOrder, cancelOrder.
 * Matches Java SDK v3 TradeOrderResponse.
 */
export interface TradeOrderResponse {
  clientOrderId?: string;
  orderId?: string;
  clientComboOrderId?: string;
  comboOrderId?: string;
}

/**
 * A single result in a batch place response.
 */
export interface BatchOrderResult {
  clientOrderId?: string;
  orderId?: string;
  errorCode?: string;
  message?: string;
}

/**
 * Response from batchPlaceOrder.
 * Matches Java SDK v3 TradeBatchPlaceResponse.
 */
export interface TradeBatchPlaceResponse {
  total?: number;
  success?: number;
  failed?: number;
  batchOrders?: BatchOrderResult[];
}

// ─── Order History Interfaces ────────────────────────────────────────────────

/**
 * Commission details for an order.
 */
export interface OrderCommissionItem {
  actualCommission?: string;
  receivableCommission?: string;
}

/**
 * Fee details for an order.
 */
export interface OrderFeeItem {
  type?: string;
  actualValue?: string;
  receivableValue?: string;
}

/**
 * A single leg in an order history item.
 */
export interface NOrderItemLeg {
  id?: string;
  quantity?: string;
  side?: string;
  market?: string;
  instrumentType?: string;
  symbol?: string;
  optionType?: string;
  optionExpireDate?: string;
  strikePrice?: string;
  optionCategory?: string;
  optionContractMultiplier?: string;
  optionContractDeliverable?: string;
  expirationType?: string;
}

/**
 * A single order item within an order history entry.
 * Matches Java SDK v3 NOrderItem.
 */
export interface NOrderItem {
  clientOrderId?: string;
  comboOrderId?: string;
  symbol?: string;
  side?: string;
  status?: string;
  orderType?: string;
  instrumentType?: string;
  orderId?: string;
  supportTradingSession?: string;
  entrustType?: string;
  totalQuantity?: string;
  filledQuantity?: string;
  remainQuantity?: string;
  placeTime?: string;
  placeTimeAt?: string;
  optionStrategy?: string;
  filledTime?: string;
  filledTimeAt?: string;
  filledPrice?: string;
  timeInForce?: string;
  limitPrice?: string;
  stopPrice?: string;
  trailingStopStep?: string;
  trailingType?: string;
  trailingLimitPriceOffset?: string;
  accountTaxType?: string;
  eventOutcome?: string;
  algoType?: string;
  targetVolPercent?: string;
  maxTargetPercent?: string;
  algoStartTime?: string;
  algoEndTime?: string;
  positionIntent?: string;
  legInOrOut?: string;
  positionId?: string;
  legInStrategy?: string;
  marginType?: string;
  tradeId?: string;
  closeContracts?: CloseContract[];
  legs?: NOrderItemLeg[];
  commission?: OrderCommissionItem;
  fees?: OrderFeeItem[];
  quantity?: string;
  comboType?: string;
  optionType?: string;
  optionExpireDate?: string;
  optionExercisePrice?: string;
  optionCategory?: string;
  optionContractMultiplier?: string;
}

/**
 * Order history entry returned by listOrders, openOrders, getOrderDetails.
 * Matches Java SDK v3 OrderHistory.
 */
export interface OrderHistory {
  clientOrderId?: string;
  clientComboOrderId?: string;
  comboType?: string;
  orders?: NOrderItem[];
}

// ─── Order Execution Interfaces ──────────────────────────────────────────────

/**
 * A single order execution (fill) record, returned by listOrderExecutions.
 * HK only.
 */
export interface OrderExecution {
  executionId?: string;
  clientOrderId?: string;
  orderId?: string;
  symbol?: string;
  side?: string;
  instrumentType?: string;
  filledQuantity?: string;
  filledPrice?: string;
  filledAmount?: string;
  currency?: string;
  commission?: string;
  filledTime?: string;
  filledTimeAt?: string;
}

// ─── Activity Interfaces ─────────────────────────────────────────────────────

/**
 * A single cash activity record, returned by listActivities. US only.
 * Matches Java SDK v3 Activity.
 */
export interface Activity {
  id?: string;
  accountId?: string;
  activityType?: string;
  activitySubType?: string;
  currency?: string;
  market?: string;
  symbol?: string;
  instrumentType?: string;
  quantity?: string;
  price?: string;
  netAmount?: string;
  grossAmount?: string;
  fee?: string;
  tax?: string;
  tradeDate?: string;
  settleDate?: string;
  bizTime?: string;
  description?: string;
}

// ─── Transfer Activity Interfaces ────────────────────────────────────────────

/**
 * Parameters for listing transfer activities (US only).
 *
 * Results are ordered by create time descending and routed to ACATS or crypto
 * transfer downstream by account type.
 */
export interface TransferActivitiesRequest {
  /** The unique account identifier. */
  accountId: string;
  /** Optional transfer method filter. */
  transferMethod?: string;
  /** Optional direction filter (e.g. IN/OUT). */
  direction?: string;
  /** Optional status filter. */
  status?: string;
  /** Optional ACATS transfer type filter. */
  acatsTransferTypes?: string;
  /** Optional start time. */
  startTime?: string;
  /** Optional end time. */
  endTime?: string;
  /** Optional pagination key returned by a previous response. */
  paginationKey?: string;
}

/**
 * A single transfer activity entry.
 *
 * Field shape is passed through from the server; common fields are typed and
 * any extra fields remain accessible.
 */
export interface TransferActivity {
  /** Transfer record identifier. */
  transferId?: string;
  /** Owning account identifier. */
  accountId?: string;
  [key: string]: unknown;
}

// ─── Trade Calendar Interfaces ───────────────────────────────────────────────

/**
 * A single trade calendar entry, returned by getTradeCalendar.
 */
export interface TradeCalendar {
  market?: string;
  date?: string;
  tradeDate?: string;
  open?: string;
  close?: string;
  isOpen?: boolean;
}

// ─── Trade Client Interface ──────────────────────────────────────────────────

/**
 * Interface for the Trade API client.
 *
 * Provides typed methods for account management, order operations,
 * and trade calendar queries.
 */
export interface ITradeClient {
  /**
   * Creates a new token for the 2FA authentication flow.
   * POST /auth/tokens/create
   */
  createToken(): Promise<CreateTokenResponse>;

  /**
   * Checks the validity of a token.
   * POST /auth/tokens/check
   */
  checkToken(token: string): Promise<CheckTokenResponse>;

  /**
   * Retrieves the list of accounts.
   * GET /trading/accounts/list
   */
  listAccount(): Promise<Account[]>;

  /**
   * Retrieves balance details for a specific account.
   * GET /trading/assets/balances/get
   */
  balanceAccount(accountId: string): Promise<AccountBalanceInfo>;

  /**
   * Retrieves positions for a specific account.
   * GET /trading/assets/positions/list
   */
  positionsAccount(accountId: string): Promise<AccountPositionsInfo[]>;

  /**
   * Retrieves paginated position details for a specific instrument (JP only).
   * GET /trading/assets/positions/get
   */
  listPositionDetails(
    accountId: string,
    instrumentId: string,
    paginationKey?: string,
  ): Promise<PaginatedResult<AccountPositionDetailsInfo>>;

  /**
   * Previews an order without submitting.
   * POST /trading/orders/preview
   */
  previewOrder(accountId: string, orders: TradeOrderItem[], comboOrderId?: string): Promise<PreviewOrderResponse>;

  /**
   * Places a new order.
   * POST /trading/orders/place
   */
  placeOrder(accountId: string, orders: TradeOrderItem[], comboOrderId?: string): Promise<TradeOrderResponse>;

  /**
   * Places a batch of orders (US only).
   * POST /trading/orders/batch-place
   */
  batchPlaceOrder(accountId: string, orders: TradeOrderItem[]): Promise<TradeBatchPlaceResponse>;

  /**
   * Replaces (modifies) an existing order.
   * POST /trading/orders/replace
   */
  replaceOrder(accountId: string, orders: TradeOrderItem[], comboOrderId?: string): Promise<TradeOrderResponse>;

  /**
   * Cancels an existing order.
   * POST /trading/orders/cancel
   */
  cancelOrder(accountId: string, clientOrderId: string, comboOrderId?: string): Promise<TradeOrderResponse>;

  /**
   * Retrieves full details for a specific order.
   * GET /trading/orders/get
   */
  getOrderDetail(accountId: string, clientOrderId: string): Promise<OrderHistory>;

  /**
   * Retrieves paginated historical orders within a time range.
   * GET /trading/orders/historical-orders/list
   */
  listOrders(
    accountId: string,
    startTime?: string,
    endTime?: string,
    paginationKey?: string,
  ): Promise<PaginatedResult<OrderHistory>>;

  /**
   * Retrieves paginated open/pending orders.
   * GET /trading/orders/open-orders/list
   */
  listOpenOrders(
    accountId: string,
    paginationKey?: string,
  ): Promise<PaginatedResult<OrderHistory>>;

  /**
   * Retrieves paginated order executions within a date range (HK only).
   * GET /trading/orders/executions/list
   */
  listOrderExecutions(
    accountId: string,
    clientOrderId?: string,
    startDate?: string,
    endDate?: string,
    paginationKey?: string,
  ): Promise<PaginatedResult<OrderExecution>>;

  /**
   * Retrieves paginated cash activities within a time range (US only).
   * GET /trading/activities/cash-activities/list
   */
  listActivities(
    accountId: string,
    activityTypes?: string,
    startTime?: string,
    endTime?: string,
    paginationKey?: string,
  ): Promise<PaginatedResult<Activity>>;

  /**
   * Lists transfer activities with pagination (US only).
   * GET /trading/activities/transfer-activities/list
   */
  listTransferActivities(params: TransferActivitiesRequest): Promise<PaginatedResult<TransferActivity>>;

  /**
   * Gets a single transfer activity by account and transfer id (US only).
   * GET /trading/activities/transfer-activities/get
   */
  getTransferActivityDetail(accountId: string, transferId: string): Promise<TransferActivity>;

  /**
   * Retrieves the trade calendar for a market and date range.
   * GET /trade/calendar
   */
  getTradeCalendar(market: string, start: string, end: string): Promise<TradeCalendar[]>;
}
