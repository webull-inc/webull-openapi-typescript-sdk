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
 * Trade API client for account management and order operations.
 *
 * This module provides the {@link TradeClient} class which implements the
 * {@link ITradeClient} interface. Every endpoint targets the v3 API surface
 * (`/trading/*`, `/trade/*`, `/auth/tokens/*`) and is sent with the
 * `x-version: v3` header by the underlying HTTP client.
 *
 * The TradeClient delegates HTTP communication to the injected {@link IHttpClient},
 * which handles signing, serialization, endpoint resolution, and retry logic.
 *
 * @module trade/trade-client
 */

import type { IHttpClient, PaginatedResult } from '../types/common';
import { ValidationError } from '../core/errors';
import type {
  ITradeClient,
  TradeOrderItem,
  Account,
  AccountBalanceInfo,
  AccountPositionsInfo,
  AccountPositionDetailsInfo,
  PreviewOrderResponse,
  TradeOrderResponse,
  TradeBatchPlaceResponse,
  OrderHistory,
  OrderExecution,
  Activity,
  TransferActivitiesRequest,
  TransferActivity,
  TradeCalendar,
  CreateTokenResponse,
  CheckTokenResponse,
} from '../types/trade';

// ─── API Path Constants ──────────────────────────────────────────────────────

/**
 * Trade API v3 endpoint paths.
 */
const TRADE_PATHS = {
  /** POST - Create a token for the 2FA authentication flow. */
  TOKEN_CREATE: '/auth/tokens/create',
  /** POST - Check token validity. */
  TOKEN_CHECK: '/auth/tokens/check',
  /** GET - List accounts. */
  ACCOUNT_LIST: '/trading/accounts/list',
  /** GET - Account balance. */
  ACCOUNT_BALANCE: '/trading/assets/balances/get',
  /** GET - Account positions. */
  ACCOUNT_POSITIONS: '/trading/assets/positions/list',
  /** GET - Position details (JP only). */
  POSITION_DETAILS: '/trading/assets/positions/get',
  /** POST - Preview an order. */
  ORDER_PREVIEW: '/trading/orders/preview',
  /** POST - Place a new order. */
  ORDER_PLACE: '/trading/orders/place',
  /** POST - Batch place orders (US only). */
  ORDER_BATCH_PLACE: '/trading/orders/batch-place',
  /** POST - Replace an existing order. */
  ORDER_REPLACE: '/trading/orders/replace',
  /** POST - Cancel an existing order. */
  ORDER_CANCEL: '/trading/orders/cancel',
  /** GET - Order detail. */
  ORDER_DETAIL: '/trading/orders/get',
  /** GET - Historical orders. */
  ORDER_HISTORY: '/trading/orders/historical-orders/list',
  /** GET - Open/pending orders. */
  ORDER_OPEN: '/trading/orders/open-orders/list',
  /** GET - Order executions (HK only). */
  ORDER_EXECUTIONS: '/trading/orders/executions/list',
  /** GET - Cash activities (US only). */
  ACTIVITIES: '/trading/activities/cash-activities/list',
  /** GET - Transfer activities list (US only). */
  TRANSFER_ACTIVITIES: '/trading/activities/transfer-activities/list',
  /** GET - Transfer activity detail (US only). */
  TRANSFER_ACTIVITY_DETAIL: '/trading/activities/transfer-activities/get',
  /** GET - Trade calendar. */
  TRADE_CALENDAR: '/trade/calendar',
} as const;

// ─── Query / Body Parameter Constants ────────────────────────────────────────

/**
 * Parameter names matching the Webull API specification.
 */
const PARAMS = {
  ACCOUNT_ID: 'account_id',
  INSTRUMENT_ID: 'instrument_id',
  CLIENT_ORDER_ID: 'client_order_id',
  CLIENT_COMBO_ORDER_ID: 'client_combo_order_id',
  PAGINATION_KEY: 'pagination_key',
  START_TIME: 'start_time',
  END_TIME: 'end_time',
  START_DATE: 'start_date',
  END_DATE: 'end_date',
  ACTIVITY_TYPES: 'activity_types',
  MARKET: 'market',
  START: 'start',
  END: 'end',
  TRANSFER_METHOD: 'transfer_method',
  DIRECTION: 'direction',
  STATUS: 'status',
  ACATS_TRANSFER_TYPES: 'acats_transfer_types',
  TRANSFER_ID: 'transfer_id',
} as const;

/** Header used to route order placement by category (e.g. US_STOCK, US_OPTION). */
const CATEGORY_HEADER = 'category';

/** Service type used for all trade API endpoint resolution. */
const SERVICE_TYPE = 'api' as const;

// ─── Validation Helpers ──────────────────────────────────────────────────────

/**
 * Validates that a required string parameter is non-empty.
 *
 * @param paramName - The parameter name for the error message.
 * @param value - The value to validate.
 * @throws {ValidationError} If the value is empty, undefined, or not a string.
 */
function validateRequired(paramName: string, value: unknown): asserts value is string {
  if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) {
    throw new ValidationError(
      `Missing required parameter: ${paramName}. A non-empty string value must be provided.`,
    );
  }
  if (typeof value !== 'string') {
    throw new ValidationError(
      `Invalid parameter: ${paramName}. Expected a string but received ${typeof value}.`,
    );
  }
}

/**
 * Derives the `category` header value from the first order item, matching the
 * reference SDK behavior. Multi-leg option orders inspect the first OPTION leg;
 * single orders combine market and instrument type (e.g. `US_STOCK`).
 *
 * @param orders - The order items being submitted.
 * @returns The category string, or undefined when it cannot be derived.
 */
function deriveCategory(orders: TradeOrderItem[]): string | undefined {
  if (!orders || orders.length === 0) {
    return undefined;
  }
  const first = orders[0];
  if (!first) {
    return undefined;
  }
  if (first.legs && first.legs.length > 0) {
    const optionLeg = first.legs.find((leg) => leg.instrumentType === 'OPTION');
    if (optionLeg && optionLeg.market && optionLeg.instrumentType) {
      return `${optionLeg.market}_${optionLeg.instrumentType}`;
    }
    return undefined;
  }
  if (first.market && first.instrumentType) {
    return `${first.market}_${first.instrumentType}`;
  }
  return undefined;
}

/**
 * Normalizes a raw v3 paginated response (`{ data, paginationKey }`) into the
 * SDK's {@link PaginatedResult} shape (`{ items, paginationKey }`).
 *
 * @param response - The raw response returned by the HTTP client.
 * @returns A normalized paginated result.
 */
function toPaginatedResult<T>(response: unknown): PaginatedResult<T> {
  const body = (response ?? {}) as { data?: T[]; paginationKey?: string };
  return {
    items: body.data ?? [],
    paginationKey: body.paginationKey,
  };
}

// ─── TradeClient Class ───────────────────────────────────────────────────────

/**
 * Trade API client providing account management, order operations, activities,
 * instruments, and calendar queries. Implements the {@link ITradeClient} interface.
 *
 * ## Supported Regions
 *
 * Order and account operations support HK, US, SG, TH, AU, JP and other v3 regions.
 * `listPositionDetails` is JP only.
 * `batchPlaceOrder` is US only.
 * `listOrderExecutions` is HK only.
 * `listActivities` is US only.
 *
 * ## Error Handling
 *
 * - Missing or invalid parameters throw {@link ValidationError} synchronously.
 * - Network failures propagate as {@link NetworkError}.
 * - Non-2xx API responses propagate as {@link ApiError}.
 */
export class TradeClient implements ITradeClient {
  /** The HTTP client used for making signed API requests. */
  private readonly httpClient: IHttpClient;

  /**
   * Creates a new TradeClient instance.
   *
   * @param httpClient - The HTTP client for making signed API requests.
   * @throws {ValidationError} If httpClient is not provided.
   */
  constructor(httpClient: IHttpClient) {
    if (!httpClient) {
      throw new ValidationError('TradeClient requires an IHttpClient instance.');
    }
    this.httpClient = httpClient;
  }

  // ─── Token Management ──────────────────────────────────────────────

  /**
   * Creates a new token for the 2FA authentication flow.
   *
   * Calls `POST /auth/tokens/create`.
   *
   * @returns The token creation response.
   */
  async createToken(): Promise<CreateTokenResponse> {
    return this.httpClient.request<CreateTokenResponse>({
      method: 'POST',
      path: TRADE_PATHS.TOKEN_CREATE,
      serviceType: SERVICE_TYPE,
      body: {},
    });
  }

  /**
   * Checks the validity of a token.
   *
   * Calls `POST /auth/tokens/check`.
   *
   * @param token - The token string to check.
   * @returns The token status response.
   */
  async checkToken(token: string): Promise<CheckTokenResponse> {
    validateRequired('token', token);
    return this.httpClient.request<CheckTokenResponse>({
      method: 'POST',
      path: TRADE_PATHS.TOKEN_CHECK,
      serviceType: SERVICE_TYPE,
      body: { token },
    });
  }

  // ─── Account Management ──────────────────────────────────────────────

  /**
   * Retrieves the list of accounts.
   *
   * Calls `GET /trading/accounts/list`.
   *
   * @returns The list of accounts.
   */
  async listAccount(): Promise<Account[]> {
    return this.httpClient.request<Account[]>({
      method: 'GET',
      path: TRADE_PATHS.ACCOUNT_LIST,
      serviceType: SERVICE_TYPE,
    });
  }

  /**
   * Retrieves balance details for a specific account.
   *
   * Calls `GET /trading/assets/balances/get`.
   *
   * @param accountId - The unique account identifier.
   * @returns The account balance information.
   */
  async balanceAccount(accountId: string): Promise<AccountBalanceInfo> {
    validateRequired('accountId', accountId);
    return this.httpClient.request<AccountBalanceInfo>({
      method: 'GET',
      path: TRADE_PATHS.ACCOUNT_BALANCE,
      serviceType: SERVICE_TYPE,
      query: {
        [PARAMS.ACCOUNT_ID]: accountId,
      },
    });
  }

  /**
   * Retrieves positions for a specific account.
   *
   * Calls `GET /trading/assets/positions/list`.
   *
   * @param accountId - The unique account identifier.
   * @returns The list of positions.
   */
  async positionsAccount(accountId: string): Promise<AccountPositionsInfo[]> {
    validateRequired('accountId', accountId);
    return this.httpClient.request<AccountPositionsInfo[]>({
      method: 'GET',
      path: TRADE_PATHS.ACCOUNT_POSITIONS,
      serviceType: SERVICE_TYPE,
      query: {
        [PARAMS.ACCOUNT_ID]: accountId,
      },
    });
  }

  /**
   * Retrieves paginated position details for a specific instrument (JP only).
   *
   * Calls `GET /trading/assets/positions/get`.
   *
   * @param accountId - The unique account identifier.
   * @param instrumentId - The instrument identifier.
   * @param paginationKey - Cursor from the previous page. Omit for the first page.
   * @returns A page of position details plus the next cursor.
   */
  async listPositionDetails(
    accountId: string,
    instrumentId: string,
    paginationKey?: string,
  ): Promise<PaginatedResult<AccountPositionDetailsInfo>> {
    validateRequired('accountId', accountId);
    validateRequired('instrumentId', instrumentId);
    const response = await this.httpClient.request<unknown>({
      method: 'GET',
      path: TRADE_PATHS.POSITION_DETAILS,
      serviceType: SERVICE_TYPE,
      query: {
        [PARAMS.ACCOUNT_ID]: accountId,
        [PARAMS.INSTRUMENT_ID]: instrumentId,
        [PARAMS.PAGINATION_KEY]: paginationKey,
      },
    });
    return toPaginatedResult<AccountPositionDetailsInfo>(response);
  }

  // ─── Order Operations ────────────────────────────────────────────────

  /**
   * Previews an order without submitting it.
   *
   * Calls `POST /trading/orders/preview`.
   *
   * @param accountId - The unique account identifier.
   * @param orders - The order items to preview.
   * @param comboOrderId - Optional combo order ID for multi-leg orders.
   * @returns The preview response with estimated costs.
   */
  async previewOrder(
    accountId: string,
    orders: TradeOrderItem[],
    comboOrderId?: string,
  ): Promise<PreviewOrderResponse> {
    validateRequired('accountId', accountId);
    if (!orders || orders.length === 0) {
      throw new ValidationError('Missing required parameter: orders must be a non-empty array.');
    }

    const body: Record<string, unknown> = {
      [PARAMS.ACCOUNT_ID]: accountId,
      new_orders: orders,
    };
    if (comboOrderId) {
      body[PARAMS.CLIENT_COMBO_ORDER_ID] = comboOrderId;
    }

    return this.httpClient.request<PreviewOrderResponse>({
      method: 'POST',
      path: TRADE_PATHS.ORDER_PREVIEW,
      serviceType: SERVICE_TYPE,
      body,
    });
  }

  /**
   * Places a new order.
   *
   * Calls `POST /trading/orders/place`. A `category` header is derived from the
   * first order (e.g. `US_STOCK`, `US_OPTION`) to match the reference SDKs.
   *
   * @param accountId - The unique account identifier.
   * @param orders - The order items to place (must be non-empty).
   * @param comboOrderId - Optional combo order ID for multi-leg orders.
   * @returns The order response with clientOrderId and orderId.
   */
  async placeOrder(
    accountId: string,
    orders: TradeOrderItem[],
    comboOrderId?: string,
  ): Promise<TradeOrderResponse> {
    validateRequired('accountId', accountId);
    if (!orders || orders.length === 0) {
      throw new ValidationError('Missing required parameter: orders must be a non-empty array.');
    }

    const body: Record<string, unknown> = {
      [PARAMS.ACCOUNT_ID]: accountId,
      new_orders: orders,
    };
    if (comboOrderId) {
      body[PARAMS.CLIENT_COMBO_ORDER_ID] = comboOrderId;
    }

    return this.httpClient.request<TradeOrderResponse>({
      method: 'POST',
      path: TRADE_PATHS.ORDER_PLACE,
      serviceType: SERVICE_TYPE,
      body,
      headers: this.categoryHeader(orders),
    });
  }

  /**
   * Places a batch of orders (US only).
   *
   * Calls `POST /trading/orders/batch-place`.
   *
   * @param accountId - The unique account identifier.
   * @param orders - The order items to batch place (must be non-empty).
   * @returns The batch place response with per-order results.
   */
  async batchPlaceOrder(accountId: string, orders: TradeOrderItem[]): Promise<TradeBatchPlaceResponse> {
    validateRequired('accountId', accountId);
    if (!orders || orders.length === 0) {
      throw new ValidationError('Missing required parameter: orders must be a non-empty array.');
    }

    const body: Record<string, unknown> = {
      [PARAMS.ACCOUNT_ID]: accountId,
      batch_orders: orders,
    };

    return this.httpClient.request<TradeBatchPlaceResponse>({
      method: 'POST',
      path: TRADE_PATHS.ORDER_BATCH_PLACE,
      serviceType: SERVICE_TYPE,
      body,
      headers: this.categoryHeader(orders),
    });
  }

  /**
   * Replaces (modifies) an existing order.
   *
   * Calls `POST /trading/orders/replace`.
   *
   * @param accountId - The unique account identifier.
   * @param orders - The modified order items (must be non-empty).
   * @param comboOrderId - Optional combo order ID for multi-leg orders.
   * @returns The order response.
   */
  async replaceOrder(
    accountId: string,
    orders: TradeOrderItem[],
    comboOrderId?: string,
  ): Promise<TradeOrderResponse> {
    validateRequired('accountId', accountId);
    if (!orders || orders.length === 0) {
      throw new ValidationError('Missing required parameter: orders must be a non-empty array.');
    }

    const body: Record<string, unknown> = {
      [PARAMS.ACCOUNT_ID]: accountId,
      modify_orders: orders,
    };
    if (comboOrderId) {
      body[PARAMS.CLIENT_COMBO_ORDER_ID] = comboOrderId;
    }

    return this.httpClient.request<TradeOrderResponse>({
      method: 'POST',
      path: TRADE_PATHS.ORDER_REPLACE,
      serviceType: SERVICE_TYPE,
      body,
    });
  }

  /**
   * Cancels an existing order.
   *
   * Calls `POST /trading/orders/cancel`.
   *
   * @param accountId - The unique account identifier.
   * @param clientOrderId - The client order ID of the order to cancel.
   * @param comboOrderId - Optional combo order ID for multi-leg orders.
   * @returns The order response.
   */
  async cancelOrder(accountId: string, clientOrderId: string, comboOrderId?: string): Promise<TradeOrderResponse> {
    validateRequired('accountId', accountId);
    validateRequired('clientOrderId', clientOrderId);

    const body: Record<string, unknown> = {
      [PARAMS.ACCOUNT_ID]: accountId,
      [PARAMS.CLIENT_ORDER_ID]: clientOrderId,
    };
    if (comboOrderId) {
      body[PARAMS.CLIENT_COMBO_ORDER_ID] = comboOrderId;
    }

    return this.httpClient.request<TradeOrderResponse>({
      method: 'POST',
      path: TRADE_PATHS.ORDER_CANCEL,
      serviceType: SERVICE_TYPE,
      body,
    });
  }

  // ─── Order Queries ───────────────────────────────────────────────────

  /**
   * Retrieves full details for a specific order.
   *
   * Calls `GET /trading/orders/get`.
   *
   * @param accountId - The unique account identifier.
   * @param clientOrderId - The client order ID.
   * @returns The order detail.
   */
  async getOrderDetail(accountId: string, clientOrderId: string): Promise<OrderHistory> {
    validateRequired('accountId', accountId);
    validateRequired('clientOrderId', clientOrderId);
    return this.httpClient.request<OrderHistory>({
      method: 'GET',
      path: TRADE_PATHS.ORDER_DETAIL,
      serviceType: SERVICE_TYPE,
      query: {
        [PARAMS.ACCOUNT_ID]: accountId,
        [PARAMS.CLIENT_ORDER_ID]: clientOrderId,
      },
    });
  }

  /**
   * Retrieves paginated historical orders within a time range.
   *
   * Calls `GET /trading/orders/historical-orders/list`. Group orders are returned
   * together, so a single page may contain more items than expected.
   *
   * @param accountId - The unique account identifier.
   * @param startTime - Optional start time (format: yyyy-MM-dd'T'HH:mm:ss.SSSZ).
   * @param endTime - Optional end time (format: yyyy-MM-dd'T'HH:mm:ss.SSSZ).
   * @param paginationKey - Cursor from the previous page. Omit for the first page.
   * @returns A page of order history plus the next cursor.
   */
  async listOrders(
    accountId: string,
    startTime?: string,
    endTime?: string,
    paginationKey?: string,
  ): Promise<PaginatedResult<OrderHistory>> {
    validateRequired('accountId', accountId);
    const response = await this.httpClient.request<unknown>({
      method: 'GET',
      path: TRADE_PATHS.ORDER_HISTORY,
      serviceType: SERVICE_TYPE,
      query: {
        [PARAMS.ACCOUNT_ID]: accountId,
        [PARAMS.START_TIME]: startTime,
        [PARAMS.END_TIME]: endTime,
        [PARAMS.PAGINATION_KEY]: paginationKey,
      },
    });
    return toPaginatedResult<OrderHistory>(response);
  }

  /**
   * Retrieves paginated open/pending orders.
   *
   * Calls `GET /trading/orders/open-orders/list`.
   *
   * @param accountId - The unique account identifier.
   * @param paginationKey - Cursor from the previous page. Omit for the first page.
   * @returns A page of open orders plus the next cursor.
   */
  async listOpenOrders(accountId: string, paginationKey?: string): Promise<PaginatedResult<OrderHistory>> {
    validateRequired('accountId', accountId);
    const response = await this.httpClient.request<unknown>({
      method: 'GET',
      path: TRADE_PATHS.ORDER_OPEN,
      serviceType: SERVICE_TYPE,
      query: {
        [PARAMS.ACCOUNT_ID]: accountId,
        [PARAMS.PAGINATION_KEY]: paginationKey,
      },
    });
    return toPaginatedResult<OrderHistory>(response);
  }

  /**
   * Retrieves paginated order executions within a date range (HK only).
   *
   * Calls `GET /trading/orders/executions/list`.
   *
   * @param accountId - The unique account identifier.
   * @param clientOrderId - Optional client order ID filter.
   * @param startDate - Optional start date (format: yyyy-MM-dd).
   * @param endDate - Optional end date (format: yyyy-MM-dd).
   * @param paginationKey - Cursor from the previous page. Omit for the first page.
   * @returns A page of executions plus the next cursor.
   */
  async listOrderExecutions(
    accountId: string,
    clientOrderId?: string,
    startDate?: string,
    endDate?: string,
    paginationKey?: string,
  ): Promise<PaginatedResult<OrderExecution>> {
    validateRequired('accountId', accountId);
    const response = await this.httpClient.request<unknown>({
      method: 'GET',
      path: TRADE_PATHS.ORDER_EXECUTIONS,
      serviceType: SERVICE_TYPE,
      query: {
        [PARAMS.ACCOUNT_ID]: accountId,
        [PARAMS.CLIENT_ORDER_ID]: clientOrderId,
        [PARAMS.START_DATE]: startDate,
        [PARAMS.END_DATE]: endDate,
        [PARAMS.PAGINATION_KEY]: paginationKey,
      },
    });
    return toPaginatedResult<OrderExecution>(response);
  }

  // ─── Activities ──────────────────────────────────────────────────────

  /**
   * Retrieves paginated cash activities within a time range (US only).
   *
   * Calls `GET /trading/activities/cash-activities/list`.
   *
   * @param accountId - The unique account identifier.
   * @param activityTypes - Optional comma-separated activity type filter.
   * @param startTime - Optional start time (format: yyyy-MM-dd'T'HH:mm:ss.SSSZ).
   * @param endTime - Optional end time (format: yyyy-MM-dd'T'HH:mm:ss.SSSZ).
   * @param paginationKey - Cursor from the previous page. Omit for the first page.
   * @returns A page of activities plus the next cursor.
   */
  async listActivities(
    accountId: string,
    activityTypes?: string,
    startTime?: string,
    endTime?: string,
    paginationKey?: string,
  ): Promise<PaginatedResult<Activity>> {
    validateRequired('accountId', accountId);
    const response = await this.httpClient.request<unknown>({
      method: 'GET',
      path: TRADE_PATHS.ACTIVITIES,
      serviceType: SERVICE_TYPE,
      query: {
        [PARAMS.ACCOUNT_ID]: accountId,
        [PARAMS.ACTIVITY_TYPES]: activityTypes,
        [PARAMS.START_TIME]: startTime,
        [PARAMS.END_TIME]: endTime,
        [PARAMS.PAGINATION_KEY]: paginationKey,
      },
    });
    return toPaginatedResult<Activity>(response);
  }

  /**
   * Lists transfer activities with pagination (US only).
   *
   * Calls `GET /trading/activities/transfer-activities/list`. Results are
   * ordered by create time descending and routed to ACATS or crypto transfer
   * downstream by account type. Each record is a summary view; detailed fields
   * are returned only by {@link getTransferActivityDetail}.
   *
   * @param params - The account id and optional filters.
   * @returns A page of transfer activities plus the next cursor.
   * @throws {ValidationError} If `accountId` is missing.
   */
  async listTransferActivities(
    params: TransferActivitiesRequest,
  ): Promise<PaginatedResult<TransferActivity>> {
    validateRequired('accountId', params.accountId);
    const response = await this.httpClient.request<unknown>({
      method: 'GET',
      path: TRADE_PATHS.TRANSFER_ACTIVITIES,
      serviceType: SERVICE_TYPE,
      query: {
        [PARAMS.ACCOUNT_ID]: params.accountId,
        [PARAMS.TRANSFER_METHOD]: params.transferMethod,
        [PARAMS.DIRECTION]: params.direction,
        [PARAMS.STATUS]: params.status,
        [PARAMS.ACATS_TRANSFER_TYPES]: params.acatsTransferTypes,
        [PARAMS.START_TIME]: params.startTime,
        [PARAMS.END_TIME]: params.endTime,
        [PARAMS.PAGINATION_KEY]: params.paginationKey,
      },
    });
    return toPaginatedResult<TransferActivity>(response);
  }

  /**
   * Gets a single transfer activity by account and transfer id (US only).
   *
   * Calls `GET /trading/activities/transfer-activities/get`. Returns the full
   * detail view, including fields not present in the summary list.
   *
   * @param accountId - The unique account identifier.
   * @param transferId - The transfer record identifier.
   * @returns The transfer activity detail.
   * @throws {ValidationError} If `accountId` or `transferId` is missing.
   */
  async getTransferActivityDetail(accountId: string, transferId: string): Promise<TransferActivity> {
    validateRequired('accountId', accountId);
    validateRequired('transferId', transferId);
    return this.httpClient.request<TransferActivity>({
      method: 'GET',
      path: TRADE_PATHS.TRANSFER_ACTIVITY_DETAIL,
      serviceType: SERVICE_TYPE,
      query: {
        [PARAMS.ACCOUNT_ID]: accountId,
        [PARAMS.TRANSFER_ID]: transferId,
      },
    });
  }

  // ─── Instruments & Calendar ──────────────────────────────────────────

  /**
   * Retrieves the trade calendar for a market and date range.
   *
   * Calls `GET /trade/calendar`.
   *
   * @param market - The market code.
   * @param start - The start date (format: yyyy-MM-dd).
   * @param end - The end date (format: yyyy-MM-dd).
   * @returns The list of trade calendar entries.
   */
  async getTradeCalendar(market: string, start: string, end: string): Promise<TradeCalendar[]> {
    validateRequired('market', market);
    validateRequired('start', start);
    validateRequired('end', end);
    return this.httpClient.request<TradeCalendar[]>({
      method: 'GET',
      path: TRADE_PATHS.TRADE_CALENDAR,
      serviceType: SERVICE_TYPE,
      query: {
        [PARAMS.MARKET]: market,
        [PARAMS.START]: start,
        [PARAMS.END]: end,
      },
    });
  }

  // ─── Private Helpers ─────────────────────────────────────────────────

  /**
   * Builds the optional `category` header for order placement.
   *
   * @param orders - The order items being submitted.
   * @returns A headers object with the category, or undefined when not derivable.
   */
  private categoryHeader(orders: TradeOrderItem[]): Record<string, string> | undefined {
    const category = deriveCategory(orders);
    return category ? { [CATEGORY_HEADER]: category } : undefined;
  }
}
