import { afterEach, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { apiRequest, envelope } from '@/lib/api';

const resultSchema = envelope(z.string());

afterEach(() => vi.unstubAllGlobals());

it('keeps the request reference while showing a safe message for server errors', async () => {
  vi.stubGlobal('fetch', async () =>
    Response.json(
      {
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Detalle interno de prueba',
          requestId: 'trace-500',
        },
      },
      { status: 500 },
    ),
  );
  await expect(apiRequest('/users', resultSchema)).rejects.toMatchObject({
    status: 500,
    code: 'INTERNAL_SERVER_ERROR',
    requestId: 'trace-500',
    message: 'El servidor no pudo completar la solicitud. Intenta de nuevo.',
  });
});

it('preserves the business error when the request reference is malformed', async () => {
  vi.stubGlobal('fetch', async () =>
    Response.json(
      { error: { code: 'INVALID_INPUT', message: 'Revisa el nombre.', requestId: 'bad ref' } },
      { status: 400 },
    ),
  );
  await expect(apiRequest('/businesses', resultSchema)).rejects.toMatchObject({
    code: 'INVALID_INPUT',
    message: 'Revisa el nombre.',
    requestId: undefined,
  });
});

it('correlates a successful HTTP response that fails schema validation', async () => {
  vi.stubGlobal('fetch', async () =>
    Response.json({ data: [], meta: { requestId: 'trace-response' } }),
  );
  await expect(apiRequest('/users', resultSchema)).rejects.toMatchObject({
    code: 'INVALID_RESPONSE',
    requestId: 'trace-response',
  });
});

it('lets a cancelled response remain a cancellation', async () => {
  const controller = new AbortController();
  const reason = new DOMException('Aborted', 'AbortError');
  vi.stubGlobal('fetch', async () => ({
    json: async () => {
      controller.abort(reason);
      throw reason;
    },
  }));
  await expect(apiRequest('/users', resultSchema, { signal: controller.signal })).rejects.toBe(
    reason,
  );
});
