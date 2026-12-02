# @nestdaddy/ai-sdk

Give your [Vercel AI SDK](https://ai-sdk.dev) agent today's internet. Three tools backed by [NestDaddy](https://nestdaddy.com), a search service with its own crawler and index:

- `webSearch`: web results with title, url, snippet and domain.
- `newsSearch`: real-time news, filtered by age and country, newest and best match first.
- `readPage`: the clean full text of a page or article, so the model reads the source before it states details.

## Install

```bash
npm install @nestdaddy/ai-sdk ai
export NESTDADDY_API_KEY="your-key"
```

Get an API key at [nestdaddy.com/dashboard](https://nestdaddy.com/dashboard) (a free plan is available).

## Use it

```ts
import { generateText, isStepCount } from 'ai';
import { nestdaddyTools } from '@nestdaddy/ai-sdk';

const { text } = await generateText({
  model: 'openai/gpt-5-mini',
  prompt: 'What happened in AI today? Give 3 headlines with links.',
  tools: nestdaddyTools({ country: 'US', newsDays: 2 }),
  stopWhen: isStepCount(4),
});

console.log(text);
```

Or pick the tools one by one: `webSearch()`, `newsSearch()`, `readPage()`.

## Options

All optional: `apiKey` (otherwise `NESTDADDY_API_KEY`), `numResults` (default 10), `newsDays` (default 30), `country` (a default two-letter code such as `GB`), `maxChars` for `readPage` (default 8000), `baseUrl`, `timeoutMs`, `fetch`.

## Behaviour

- Arguments are validated with zod before any request: a one-character query, a bad country code or a URL without a scheme never reaches the API.
- API problems (bad key, used-up quota, network) throw `NestDaddyError` with the status and message, which the AI SDK passes back to the model as a tool error.
- Results are compact objects, never raw API payloads.

## Tests

```bash
npm install
npm test
```

The tests mock `fetch`, so they run offline.

## Links

- Guide: https://nestdaddy.com/integrations/vercel-ai-sdk
- API reference: https://nestdaddy.com/apis
- NestDaddy MCP server: https://nestdaddy.com/mcp

MIT licensed.
