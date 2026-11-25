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
 * Data API request and response type definitions.
 *
 * This module re-exports all data-related types from the central type definitions
 * at `src/types/data.ts`. This provides a convenient import path for consumers
 * working directly with the data module.
 *
 * @module data/types
 *
 * @example
 * ```typescript
 * import type { BarsRequest, BarsResponse, IDataClient } from './types';
 * ```
 */
export type {
  // Enums / type aliases
  Timespan,
  MarketCategory,
  DataTradingSession,

  // Bars
  BarsRequest,
  BatchBarsRequest,
  Bar,
  BarsResponse,
  BatchBarsResponse,
  BatchBarsItem,

  // Quotes
  QuoteRequest,
  QuoteLevel,
  QuoteResponse,

  // Snapshots
  SnapshotsRequest,
  Snapshot,

  // Ticks
  TicksRequest,
  Tick,
  TicksResponse,

  // Instruments
  InstrumentsRequest,
  InstrumentInfo,
  InstrumentsResponse,

  // Futures
  FuturesBarsRequest,
  FuturesSnapshotsRequest,
  FuturesDepthRequest,
  DepthLevel,
  DepthResponse,
  FuturesTicksRequest,

  // Crypto
  CryptoSnapshotsRequest,
  CryptoBarsRequest,

  // Event Market
  EventCategory,
  EventSeriesListRequest,
  EventSeries,
  EventEventsRequest,
  EventEvent,
  EventInstrumentsRequest,
  EventInstrument,
  EventSnapshotsRequest,
  EventSnapshot,
  EventDepthRequest,
  EventDepthLevel,
  EventDepthResponse,
  EventBarsRequest,
  EventBarsItem,
  EventTicksRequest,
  EventTickRecord,
  EventTicksResponse,

  // Watchlist
  Watchlist,
  CreateWatchlistRequest,
  CreateWatchlistResponse,
  UpdateWatchlistRequest,
  DeleteWatchlistRequest,
  WatchlistInstrumentsListRequest,
  WatchlistInstrumentItem,
  WatchlistInstrumentsResponse,
  AddWatchlistInstrumentsRequest,
  RemoveWatchlistInstrumentsRequest,
  UpdateWatchlistInstrumentsRequest,

  // Stock Footprint
  FootprintRequest,
  FootprintBar,
  FootprintItem,

  // NOII
  NoiiBarsRequest,
  NoiiBar,
  NoiiBarsResponse,
  NoiiSnapshotRequest,
  NoiiSnapshotResponse,

  // Company Profile
  CompanyProfileRequest,
  CompanyProfile,

  // Analyst
  AnalystTargetPriceRequest,
  AnalystTargetPrice,
  AnalystRatingRequest,
  AnalystRating,

  // Capital Flow & Fundamentals
  CapitalFlow,
  IndustryComparison,
  SecFiling,
  EarningsCalendar,
  DividendCalendar,
  ForecastEps,
  FundSplit,
  FundRating,
  FundPerformance,
  FundNetValue,
  FundHolding,
  FundFile,
  FundDividend,
  FundBrief,
  FundAllocation,
  FinancialIndicators,
  FinancialIncome,
  FinancialCashflow,
  FinancialBalanceSheet,
  FinancialAlert,

  // Screener
  GainersLosersRequest,
  MostActiveRequest,
  MarketSectorsRequest,
  MarketSectorsDetailRequest,
  HighDividendRequest,
  FiftyTwoWeekRequest,
  ScreenerItem,
  ScreenerResponse,
  ScreenerStock,
  MarketSector,
  MarketSectorDetail,
  HighDividendStock,
  FiftyTwoWeekStock,

  // EOD Bars & Corporate Actions
  EodBarsRequest,
  EodBar,
  CorpActionRequest,
  CorpAction,

  // Futures Products & Product Classes
  FuturesProductsRequest,
  FuturesProduct,
  FuturesProductClassesRequest,
  FuturesProductClass,
  FuturesInstrumentsRequest,
  FuturesInstrument,

  // Futures Footprint
  FuturesFootprintRequest,

  // Option Market Data
  OptionBarsRequest,
  OptionBar,
  OptionTicksRequest,
  OptionTickItem,
  OptionTick,
  OptionSnapshotsRequest,
  OptionSnapshot,
  OptionContractsRequest,
  OptionContract,

  // Crypto Instrument
  CryptoInstrumentsRequest,
  CryptoInstrument,

  // Client interface
  IDataClient,
} from '../types/data';
