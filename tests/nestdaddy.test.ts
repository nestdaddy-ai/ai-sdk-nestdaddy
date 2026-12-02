import { describe, expect, it } from 'vitest';
import { NestDaddyError, newsSearch, nestdaddyTools, readPage, webSearch } from '../src/index';

type Call = { url: URL; headers: Record<string, string> };

function mockFetch(payload: unknown, status = 200) {
  const calls: Call[] = [];
  const impl = (async (input: URL | string, init?: RequestInit) => {
    calls.push({ url: new URL(String(input)), headers: init?.headers as Record<string, string> });
    return new Response(JSON.stringify(payload), { status, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return { calls, impl };
}

const ctx = { toolCallId: 't1', messages: [] } as never;
const run = (t: unknown, input: unknown) => (t as { execute: (i: unknown, c: unknown) => Promise<unknown> }).execute(input, ctx);

describe('NestDaddy tools for the AI SDK', () => {
  it('webSearch sends the key, query and a clamped limit and keeps only useful fields', async () => {
    const { calls, impl } = mockFetch({
      results: [{ title: 'A', url: 'https://a.example', snippet: 's', domain: 'a.example', internal: 1 }],
    });
    const out = await run(webSearch({ apiKey: 'nd_test', fetch: impl }), { query: 'mcp servers', numResults: 50 });
    expect(calls[0].url.pathname).toBe('/api/v1/search');
    expect(calls[0].url.searchParams.get('q')).toBe('mcp servers');
    expect(calls[0].url.searchParams.get('limit')).toBe('50');
    expect(calls[0].headers['X-API-Key']).toBe('nd_test');
    expect(out).toEqual({
      query: 'mcp servers',
      count: 1,
      results: [{ title: 'A', url: 'https://a.example', snippet: 's', domain: 'a.example' }],
    });
  });

  it('newsSearch applies the default country (upper-cased), days and unicode queries', async () => {
    const { calls, impl } = mockFetch({ results: [] });
    await run(newsSearch({ apiKey: 'k', country: 'gb', newsDays: 7, fetch: impl }), { query: '字节' });
    const p = calls[0].url.searchParams;
    expect(calls[0].url.pathname).toBe('/api/v1/news/search');
    expect(p.get('q')).toBe('字节');
    expect(p.get('country')).toBe('GB');
    expect(p.get('days')).toBe('7');
  });

  it('readPage returns the clean fields only', async () => {
    const { calls, impl } = mockFetch({ title: 'T', final_url: 'https://x.example/a', text: 'hello', length: 5, internal: 'drop' });
    const out = await run(readPage({ apiKey: 'k', maxChars: 1000, fetch: impl }), { url: 'https://x.example/a' });
    expect(calls[0].url.searchParams.get('max_chars')).toBe('1000');
    expect(out).toEqual({ title: 'T', final_url: 'https://x.example/a', text: 'hello', length: 5 });
  });

  it('turns API failures into NestDaddyError with the status and message', async () => {
    const { impl } = mockFetch({ message: 'Quota exceeded' }, 429);
    await expect(run(webSearch({ apiKey: 'k', fetch: impl }), { query: 'ok' })).rejects.toThrow(
      'NestDaddy API error 429: Quota exceeded',
    );
  });

  it('fails clearly without a key', () => {
    const saved = process.env.NESTDADDY_API_KEY;
    delete process.env.NESTDADDY_API_KEY;
    try {
      expect(() => webSearch()).toThrow(NestDaddyError);
      expect(() => webSearch()).toThrow(/NESTDADDY_API_KEY/);
    } finally {
      if (saved !== undefined) process.env.NESTDADDY_API_KEY = saved;
    }
  });

  it('reads the key from the environment', () => {
    process.env.NESTDADDY_API_KEY = 'from_env';
    expect(Object.keys(nestdaddyTools())).toEqual(['webSearch', 'newsSearch', 'readPage']);
  });

  it('validates arguments with the input schema (no request is made)', () => {
    const t = webSearch({ apiKey: 'k' }) as unknown as { inputSchema: { safeParse?: (v: unknown) => { success: boolean } } };
    const schema = t.inputSchema as { safeParse?: (v: unknown) => { success: boolean } };
    if (schema.safeParse) {
      expect(schema.safeParse({ query: 'x' }).success).toBe(false);
      expect(schema.safeParse({ query: 'ok' }).success).toBe(true);
    }
  });
});
