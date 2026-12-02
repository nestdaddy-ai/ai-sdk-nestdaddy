import { tool } from 'ai';
import { z } from 'zod';

const DEFAULT_BASE_URL = 'https://nestdaddy.com';

export interface NestDaddyOptions {
  /** NestDaddy API key. Defaults to the NESTDADDY_API_KEY environment variable. */
  apiKey?: string;
  /** API base URL. */
  baseUrl?: string;
  /** Default number of results per search (1-50). Default 10. */
  numResults?: number;
  /** Default age limit for news searches, in days (1-120). Default 30. */
  newsDays?: number;
  /** Default two-letter country code for news searches, for example "US" or "GB". */
  country?: string;
  /** Default maximum characters returned by readPage (500-30000). Default 8000. */
  maxChars?: number;
  /** Per-request timeout in milliseconds. Default 30000. */
  timeoutMs?: number;
  /** Custom fetch, used by tests. */
  fetch?: typeof fetch;
}

export class NestDaddyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NestDaddyError';
  }
}

const clamp = (value: number | undefined, fallback: number, low: number, high: number) =>
  Math.max(low, Math.min(high, Math.trunc(value ?? fallback)));

const pick = (items: unknown, fields: string[]) =>
  (Array.isArray(items) ? items : [])
    .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
    .map(item =>
      Object.fromEntries(
        fields.filter(f => item[f] !== undefined && item[f] !== null && item[f] !== '').map(f => [f, item[f]]),
      ),
    );

function client(options: NestDaddyOptions) {
  const apiKey = options.apiKey ?? process.env.NESTDADDY_API_KEY;
  if (!apiKey) {
    throw new NestDaddyError('Set NESTDADDY_API_KEY or pass apiKey. Get a key at https://nestdaddy.com/dashboard');
  }
  const baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
  const doFetch = options.fetch ?? fetch;
  const timeoutMs = options.timeoutMs ?? 30000;

  return async (path: string, params: Record<string, string | number | undefined>, signal?: AbortSignal) => {
    const url = new URL(baseUrl + path);
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== '') url.searchParams.set(key, String(value));
    }
    const timeout = AbortSignal.timeout(timeoutMs);
    let response: Response;
    try {
      response = await doFetch(url, {
        headers: { 'X-API-Key': apiKey, Accept: 'application/json', 'User-Agent': 'nestdaddy-ai-sdk' },
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch (error) {
      throw new NestDaddyError(`Could not reach NestDaddy: ${(error as Error).name}`);
    }
    let data: unknown;
    try {
      data = await response.json();
    } catch {
      throw new NestDaddyError(`Unexpected response from NestDaddy (HTTP ${response.status})`);
    }
    if (!response.ok || typeof data !== 'object' || data === null) {
      const body = (data ?? {}) as { message?: string; error?: string };
      throw new NestDaddyError(`NestDaddy API error ${response.status}: ${body.message ?? body.error ?? 'request failed'}`);
    }
    return data as Record<string, unknown>;
  };
}

/** Web search with NestDaddy's own index. */
export const webSearch = (options: NestDaddyOptions = {}) => {
  const get = client(options);
  return tool({
    description:
      'Search the web with NestDaddy. Use short key words, not a whole sentence. Returns title, url, snippet and domain for each result.',
    inputSchema: z.object({
      query: z.string().trim().min(2).describe('Key words to search for, at least two characters.'),
      numResults: z.number().int().min(1).max(50).optional().describe('Number of results to return (1-50).'),
    }),
    execute: async ({ query, numResults }, { abortSignal }) => {
      const data = await get(
        '/api/v1/search',
        { q: query, limit: clamp(numResults, options.numResults ?? 10, 1, 50) },
        abortSignal,
      );
      const results = pick(data.results, ['title', 'url', 'snippet', 'domain', 'type']);
      return { query, count: results.length, results };
    },
  });
};

/** Real-time news search, newest and best match first. */
export const newsSearch = (options: NestDaddyOptions = {}) => {
  const get = client(options);
  return tool({
    description:
      'Search real-time news from around the world, newest and best match first. Use key words a headline would use, in the local language for local news.',
    inputSchema: z.object({
      query: z.string().trim().min(2).describe('Key words a headline would use.'),
      country: z
        .string()
        .length(2)
        .optional()
        .describe('Two-letter country code such as US, GB, IN or SG. Leave empty for worldwide news.'),
      days: z.number().int().min(1).max(120).optional().describe('Only news from the last N days (1-120).'),
      numResults: z.number().int().min(1).max(50).optional().describe('Number of articles to return (1-50).'),
    }),
    execute: async ({ query, country, days, numResults }, { abortSignal }) => {
      const data = await get(
        '/api/v1/news/search',
        {
          q: query,
          country: (country ?? options.country)?.toUpperCase(),
          days: clamp(days, options.newsDays ?? 30, 1, 120),
          limit: clamp(numResults, options.numResults ?? 10, 1, 50),
        },
        abortSignal,
      );
      const results = pick(data.results, [
        'title',
        'url',
        'source_domain',
        'published_timestamp',
        'summary',
        'description',
        'country',
      ]);
      return { query, count: results.length, results };
    },
  });
};

/** Clean full text of a page or article. */
export const readPage = (options: NestDaddyOptions = {}) => {
  const get = client(options);
  return tool({
    description:
      'Read the clean full text of a web page or news article. Use it on the best search result before you rely on its details.',
    inputSchema: z.object({
      url: z.string().url().describe('The full http(s) address of the page.'),
      maxChars: z.number().int().min(500).max(30000).optional().describe('Maximum characters to return (500-30000).'),
    }),
    execute: async ({ url, maxChars }, { abortSignal }) => {
      const data = await get(
        '/api/v1/extract',
        { url, max_chars: clamp(maxChars, options.maxChars ?? 8000, 500, 30000) },
        abortSignal,
      );
      const keep = ['title', 'final_url', 'author', 'published', 'text', 'truncated', 'length'];
      return Object.fromEntries(keep.filter(k => data[k] !== undefined && data[k] !== null && data[k] !== '').map(k => [k, data[k]]));
    },
  });
};

/** All three tools, ready to pass as `tools`. */
export const nestdaddyTools = (options: NestDaddyOptions = {}) => ({
  webSearch: webSearch(options),
  newsSearch: newsSearch(options),
  readPage: readPage(options),
});
