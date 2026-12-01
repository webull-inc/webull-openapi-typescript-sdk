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
import { describe, it, expect } from 'vitest';
import { DataClient } from './data/data-client';
import { TradeClient } from './trade/trade-client';

/**
 * Legacy endpoints that are not part of the current API and must not be
 * exposed by the SDK: GET /market-data/eod-bars, GET /instrument/corp-action
 * and GET /trade/calendar.
 */
describe('legacy endpoints', () => {
  it.each([
    [DataClient, 'getEodBars'],
    [DataClient, 'getCorpAction'],
    [TradeClient, 'getTradeCalendar'],
  ])('%o does not expose %s', (Cls, method) => {
    expect(method in (Cls as { prototype: object }).prototype).toBe(false);
  });
});
