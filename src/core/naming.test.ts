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
import {
  camelToSnake,
  snakeToCamel,
  keysToSnakeCase,
  keysToCamelCase,
} from './naming';

// ─── camelToSnake ────────────────────────────────────────────────────────────

describe('camelToSnake', () => {
  it('converts standard camelCase to snake_case', () => {
    expect(camelToSnake('netLiquidation')).toBe('net_liquidation');
    expect(camelToSnake('clientOrderId')).toBe('client_order_id');
    expect(camelToSnake('accountId')).toBe('account_id');
  });

  it('converts single-word strings (no change needed)', () => {
    expect(camelToSnake('symbol')).toBe('symbol');
    expect(camelToSnake('price')).toBe('price');
  });

  it('handles consecutive uppercase letters (acronyms)', () => {
    expect(camelToSnake('XMLParser')).toBe('xml_parser');
    expect(camelToSnake('getHTTPSUrl')).toBe('get_https_url');
    expect(camelToSnake('parseJSON')).toBe('parse_json');
  });

  it('handles strings that are already snake_case', () => {
    expect(camelToSnake('already_snake')).toBe('already_snake');
    expect(camelToSnake('net_liquidation')).toBe('net_liquidation');
  });

  it('handles empty string', () => {
    expect(camelToSnake('')).toBe('');
  });

  it('handles single character', () => {
    expect(camelToSnake('a')).toBe('a');
    expect(camelToSnake('A')).toBe('a');
  });

  it('handles strings with numbers', () => {
    expect(camelToSnake('page1Size')).toBe('page1_size');
    expect(camelToSnake('item2Count')).toBe('item2_count');
    expect(camelToSnake('get10DayAvg')).toBe('get10_day_avg');
  });

  it('handles PascalCase (leading uppercase)', () => {
    expect(camelToSnake('OrderType')).toBe('order_type');
    expect(camelToSnake('AccountBalance')).toBe('account_balance');
  });
});

// ─── snakeToCamel ────────────────────────────────────────────────────────────

describe('snakeToCamel', () => {
  it('converts standard snake_case to camelCase', () => {
    expect(snakeToCamel('net_liquidation')).toBe('netLiquidation');
    expect(snakeToCamel('client_order_id')).toBe('clientOrderId');
    expect(snakeToCamel('account_id')).toBe('accountId');
  });

  it('handles single-word strings (no change needed)', () => {
    expect(snakeToCamel('symbol')).toBe('symbol');
    expect(snakeToCamel('price')).toBe('price');
  });

  it('handles strings that are already camelCase', () => {
    expect(snakeToCamel('alreadyCamel')).toBe('alreadyCamel');
    expect(snakeToCamel('netLiquidation')).toBe('netLiquidation');
  });

  it('handles empty string', () => {
    expect(snakeToCamel('')).toBe('');
  });

  it('handles single character', () => {
    expect(snakeToCamel('a')).toBe('a');
  });

  it('handles strings with numbers', () => {
    expect(snakeToCamel('page_1_size')).toBe('page1Size');
    expect(snakeToCamel('item_2_count')).toBe('item2Count');
    expect(snakeToCamel('get_10d_avg')).toBe('get10dAvg');
  });

  it('handles multiple consecutive underscores gracefully', () => {
    // Double underscores: only the pattern _[a-z0-9] is matched
    expect(snakeToCamel('some__value')).toBe('some_Value');
  });

  it('converts leading underscore followed by a letter', () => {
    // The pattern _[a-z0-9] matches leading underscores too
    expect(snakeToCamel('_private_field')).toBe('PrivateField');
  });
});

// ─── keysToSnakeCase ─────────────────────────────────────────────────────────

describe('keysToSnakeCase', () => {
  it('converts top-level object keys', () => {
    const input = { clientOrderId: 'abc', orderType: 'LIMIT', quantity: 10 };
    const expected = { client_order_id: 'abc', order_type: 'LIMIT', quantity: 10 };
    expect(keysToSnakeCase(input)).toEqual(expected);
  });

  it('converts nested object keys recursively', () => {
    const input = {
      orderInfo: {
        avgFilledPrice: 150.5,
        filledQuantity: 5,
      },
    };
    const expected = {
      order_info: {
        avg_filled_price: 150.5,
        filled_quantity: 5,
      },
    };
    expect(keysToSnakeCase(input)).toEqual(expected);
  });

  it('converts keys inside arrays', () => {
    const input = [
      { accountId: '1', accountType: 'CASH' },
      { accountId: '2', accountType: 'MARGIN' },
    ];
    const expected = [
      { account_id: '1', account_type: 'CASH' },
      { account_id: '2', account_type: 'MARGIN' },
    ];
    expect(keysToSnakeCase(input)).toEqual(expected);
  });

  it('handles arrays of primitives', () => {
    expect(keysToSnakeCase([1, 2, 3])).toEqual([1, 2, 3]);
    expect(keysToSnakeCase(['a', 'b'])).toEqual(['a', 'b']);
  });

  it('handles null and undefined', () => {
    expect(keysToSnakeCase(null)).toBeNull();
    expect(keysToSnakeCase(undefined)).toBeUndefined();
  });

  it('handles primitives', () => {
    expect(keysToSnakeCase(42)).toBe(42);
    expect(keysToSnakeCase('hello')).toBe('hello');
    expect(keysToSnakeCase(true)).toBe(true);
  });

  it('handles empty object', () => {
    expect(keysToSnakeCase({})).toEqual({});
  });

  it('handles deeply nested structures', () => {
    const input = {
      orderInfo: {
        tradeDetails: {
          deepValue: 'found',
        },
      },
    };
    const expected = {
      order_info: {
        trade_details: {
          deep_value: 'found',
        },
      },
    };
    expect(keysToSnakeCase(input)).toEqual(expected);
  });

  it('preserves null values in object fields', () => {
    const input = { clientOrderId: null, orderType: 'LIMIT' };
    const expected = { client_order_id: null, order_type: 'LIMIT' };
    expect(keysToSnakeCase(input)).toEqual(expected);
  });
});

// ─── keysToCamelCase ─────────────────────────────────────────────────────────

describe('keysToCamelCase', () => {
  it('converts top-level object keys', () => {
    const input = { client_order_id: 'abc', order_type: 'LIMIT', quantity: 10 };
    const expected = { clientOrderId: 'abc', orderType: 'LIMIT', quantity: 10 };
    expect(keysToCamelCase(input)).toEqual(expected);
  });

  it('converts nested object keys recursively', () => {
    const input = {
      order_info: {
        avg_filled_price: 150.5,
        filled_quantity: 5,
      },
    };
    const expected = {
      orderInfo: {
        avgFilledPrice: 150.5,
        filledQuantity: 5,
      },
    };
    expect(keysToCamelCase(input)).toEqual(expected);
  });

  it('converts keys inside arrays', () => {
    const input = [
      { account_id: '1', account_type: 'CASH' },
      { account_id: '2', account_type: 'MARGIN' },
    ];
    const expected = [
      { accountId: '1', accountType: 'CASH' },
      { accountId: '2', accountType: 'MARGIN' },
    ];
    expect(keysToCamelCase(input)).toEqual(expected);
  });

  it('handles arrays of primitives', () => {
    expect(keysToCamelCase([1, 2, 3])).toEqual([1, 2, 3]);
    expect(keysToCamelCase(['a', 'b'])).toEqual(['a', 'b']);
  });

  it('handles null and undefined', () => {
    expect(keysToCamelCase(null)).toBeNull();
    expect(keysToCamelCase(undefined)).toBeUndefined();
  });

  it('handles primitives', () => {
    expect(keysToCamelCase(42)).toBe(42);
    expect(keysToCamelCase('hello')).toBe('hello');
    expect(keysToCamelCase(true)).toBe(true);
  });

  it('handles empty object', () => {
    expect(keysToCamelCase({})).toEqual({});
  });

  it('handles deeply nested structures', () => {
    const input = {
      level_1: {
        level_2: {
          deep_value: 'found',
        },
      },
    };
    const expected = {
      level1: {
        level2: {
          deepValue: 'found',
        },
      },
    };
    expect(keysToCamelCase(input)).toEqual(expected);
  });

  it('preserves null values in object fields', () => {
    const input = { client_order_id: null, order_type: 'LIMIT' };
    const expected = { clientOrderId: null, orderType: 'LIMIT' };
    expect(keysToCamelCase(input)).toEqual(expected);
  });
});

// ─── Round-trip Consistency ──────────────────────────────────────────────────

describe('round-trip conversion', () => {
  it('camelCase → snake_case → camelCase preserves original keys', () => {
    const original = {
      clientOrderId: 'abc',
      orderType: 'LIMIT',
      avgFilledPrice: 150.5,
      nested: {
        timeInForce: 'DAY',
        tradingSession: 'CORE',
      },
    };
    const snaked = keysToSnakeCase(original);
    const restored = keysToCamelCase(snaked);
    expect(restored).toEqual(original);
  });

  it('snake_case → camelCase → snake_case preserves original keys', () => {
    const original = {
      client_order_id: 'abc',
      order_type: 'LIMIT',
      avg_filled_price: 150.5,
      nested: {
        time_in_force: 'DAY',
        trading_session: 'CORE',
      },
    };
    const cameled = keysToCamelCase(original);
    const restored = keysToSnakeCase(cameled);
    expect(restored).toEqual(original);
  });
});
