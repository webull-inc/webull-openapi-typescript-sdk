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
  WebullSdkError,
  ValidationError,
  NetworkError,
  ApiError,
  AuthenticationError,
  ErrorCodes,
  parseApiError,
} from './errors';

describe('Error Hierarchy', () => {
  describe('WebullSdkError', () => {
    it('extends Error', () => {
      const error = new WebullSdkError('test', 'TEST_CODE');
      expect(error).toBeInstanceOf(Error);
      expect(error).toBeInstanceOf(WebullSdkError);
    });

    it('sets name, message, and code', () => {
      const error = new WebullSdkError('something went wrong', 'MY_CODE');
      expect(error.name).toBe('WebullSdkError');
      expect(error.message).toBe('something went wrong');
      expect(error.code).toBe('MY_CODE');
    });

    it('preserves cause when provided', () => {
      const cause = new Error('original');
      const error = new WebullSdkError('wrapped', 'WRAP', cause);
      expect(error.cause).toBe(cause);
    });

    it('cause is undefined when not provided', () => {
      const error = new WebullSdkError('no cause', 'NC');
      expect(error.cause).toBeUndefined();
    });
  });

  describe('ValidationError', () => {
    it('extends WebullSdkError', () => {
      const error = new ValidationError('missing field');
      expect(error).toBeInstanceOf(WebullSdkError);
      expect(error).toBeInstanceOf(Error);
    });

    it('has correct name and code', () => {
      const error = new ValidationError('region is invalid');
      expect(error.name).toBe('ValidationError');
      expect(error.code).toBe(ErrorCodes.VALIDATION_ERROR);
      expect(error.message).toBe('region is invalid');
    });
  });

  describe('NetworkError', () => {
    it('extends WebullSdkError', () => {
      const error = new NetworkError('timeout');
      expect(error).toBeInstanceOf(WebullSdkError);
      expect(error).toBeInstanceOf(Error);
    });

    it('has correct name and code', () => {
      const error = new NetworkError('connection refused');
      expect(error.name).toBe('NetworkError');
      expect(error.code).toBe(ErrorCodes.NETWORK_ERROR);
    });

    it('preserves cause', () => {
      const cause = new Error('ECONNREFUSED');
      const error = new NetworkError('connection refused', cause);
      expect(error.cause).toBe(cause);
    });
  });

  describe('ApiError', () => {
    it('extends WebullSdkError', () => {
      const error = new ApiError('bad request', 400);
      expect(error).toBeInstanceOf(WebullSdkError);
      expect(error).toBeInstanceOf(Error);
    });

    it('has correct name, code, and statusCode', () => {
      const error = new ApiError('not found', 404, 'req-123', 'Resource not found');
      expect(error.name).toBe('ApiError');
      expect(error.code).toBe(ErrorCodes.API_ERROR);
      expect(error.statusCode).toBe(404);
      expect(error.requestId).toBe('req-123');
      expect(error.serverMessage).toBe('Resource not found');
    });

    it('requestId and serverMessage are optional', () => {
      const error = new ApiError('server error', 500);
      expect(error.requestId).toBeUndefined();
      expect(error.serverMessage).toBeUndefined();
    });
  });

  describe('AuthenticationError', () => {
    it('extends WebullSdkError', () => {
      const error = new AuthenticationError('signing failed');
      expect(error).toBeInstanceOf(WebullSdkError);
      expect(error).toBeInstanceOf(Error);
    });

    it('has correct name and code', () => {
      const error = new AuthenticationError('invalid key');
      expect(error.name).toBe('AuthenticationError');
      expect(error.code).toBe(ErrorCodes.AUTH_ERROR);
    });

    it('preserves cause', () => {
      const cause = new Error('crypto failure');
      const error = new AuthenticationError('signing failed', cause);
      expect(error.cause).toBe(cause);
    });
  });

  describe('instanceof checks work across hierarchy', () => {
    it('ValidationError is not an ApiError', () => {
      const error = new ValidationError('bad input');
      expect(error).not.toBeInstanceOf(ApiError);
      expect(error).not.toBeInstanceOf(NetworkError);
      expect(error).not.toBeInstanceOf(AuthenticationError);
    });

    it('all subclasses are instanceof WebullSdkError', () => {
      const errors = [
        new ValidationError('v'),
        new NetworkError('n'),
        new ApiError('a', 400),
        new AuthenticationError('auth'),
      ];
      for (const error of errors) {
        expect(error).toBeInstanceOf(WebullSdkError);
      }
    });
  });
});

describe('parseApiError', () => {
  it('parses object body with message field', () => {
    const error = parseApiError(400, { message: 'Invalid order type' }, 'req-abc');
    expect(error).toBeInstanceOf(ApiError);
    expect(error.statusCode).toBe(400);
    expect(error.serverMessage).toBe('Invalid order type');
    expect(error.requestId).toBe('req-abc');
  });

  it('parses object body with msg field', () => {
    const error = parseApiError(403, { msg: 'Forbidden' });
    expect(error.statusCode).toBe(403);
    expect(error.serverMessage).toBe('Forbidden');
  });

  it('prefers message over msg', () => {
    const error = parseApiError(400, { message: 'primary', msg: 'secondary' });
    expect(error.serverMessage).toBe('primary');
  });

  it('handles string body', () => {
    const error = parseApiError(500, 'Internal Server Error');
    expect(error.statusCode).toBe(500);
    expect(error.serverMessage).toBe('Internal Server Error');
  });

  it('handles null body', () => {
    const error = parseApiError(502, null);
    expect(error.statusCode).toBe(502);
    expect(error.serverMessage).toBe('HTTP 502');
  });

  it('handles undefined body', () => {
    const error = parseApiError(503, undefined);
    expect(error.statusCode).toBe(503);
    expect(error.serverMessage).toBe('HTTP 503');
  });

  it('handles empty string body', () => {
    const error = parseApiError(504, '');
    expect(error.statusCode).toBe(504);
    expect(error.serverMessage).toBe('HTTP 504');
  });

  it('handles object body with no message fields', () => {
    const error = parseApiError(400, { error_code: 'SOME_CODE' });
    expect(error.serverMessage).toBe('HTTP 400');
  });

  it('constructs descriptive error message', () => {
    const error = parseApiError(429, { message: 'Rate limited' }, 'req-xyz');
    expect(error.message).toBe('Webull API error (429): Rate limited');
  });
});

describe('ErrorCodes', () => {
  it('contains all expected codes', () => {
    expect(ErrorCodes.VALIDATION_ERROR).toBe('VALIDATION_ERROR');
    expect(ErrorCodes.NETWORK_ERROR).toBe('NETWORK_ERROR');
    expect(ErrorCodes.API_ERROR).toBe('API_ERROR');
    expect(ErrorCodes.AUTH_ERROR).toBe('AUTH_ERROR');
  });
});
