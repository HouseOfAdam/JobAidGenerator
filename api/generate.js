import { Ratelimit } from '@upstash/ratelimit';
import { kv } from '@vercel/kv';

// ----- Config ---------------------------------------------------------------

// Origins allowed to call this endpoint from a browser.
// Add your custom domain here when you move off vercel.app.
const ALLOWED_ORIGINS = [
  'https://job-aid-generator.vercel.app', // <-- replace with your actual Vercel URL
  'http://localhost:5173',                // local vite dev
  'http://localhost:3000',                // local vercel dev
];

// Hard caps on what we'll forward to Anthropic. Prevents a caller from
// asking for a 200k-token completion or switching to a pricier model.
const ALLOWED_MODELS = new Set([
  'claude-sonnet-4-20250514',
]);
const MAX_TOKENS_CEILING = 8000;
const MAX_PROMPT_CHARS = 60000; // ~15k tokens; tune to your real prompts

// Per-IP rate limit. Tune to actual usage patterns.
// Only constructed if KV env vars exist, so local dev without KV still works.
const ratelimit = process.env.KV_REST_API_URL
  ? new Ratelimit({
      redis: kv,
      limiter: Ratelimit.slidingWindow(20, '1 h'),
      analytics: true,
      prefix: 'jobaid_ratelimit',
    })
  : null;

// ----- Helpers --------------------------------------------------------------

function applyCors(req, res) {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-api-key');
}

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string') return fwd.split(',')[0].trim();
  return req.socket?.remoteAddress || 'unknown';
}

function validateBody(body) {
  if (!body || typeof body !== 'object') return 'Invalid request body';

  const { model, max_tokens, messages } = body;

  if (!ALLOWED_MODELS.has(model)) {
    return `Model not allowed. Permitted: ${[...ALLOWED_MODELS].join(', ')}`;
  }
  if (!Number.isInteger(max_tokens) || max_tokens < 1 || max_tokens > MAX_TOKENS_CEILING) {
    return `max_tokens must be an integer between 1 and ${MAX_TOKENS_CEILING}`;
  }
  if (!Array.isArray(messages) || messages.length === 0) {
    return 'messages must be a non-empty array';
  }

  const totalChars = messages.reduce((sum, m) => {
    if (typeof m?.content === 'string') return sum + m.content.length;
    if (Array.isArray(m?.content)) {
      return sum + m.content.reduce((s, c) => s + (typeof c?.text === 'string' ? c.text.length : 0), 0);
    }
    return sum;
  }, 0);

  if (totalChars > MAX_PROMPT_CHARS) {
    return `Prompt too large (${totalChars} chars, max ${MAX_PROMPT_CHARS})`;
  }

  return null;
}

// ----- Handler --------------------------------------------------------------

export default async function handler(req, res) {
  applyCors(req, res);

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  // Rate limit per IP (skipped if KV isn't configured).
  if (ratelimit) {
    const ip = getClientIp(req);
    const { success, limit, remaining, reset } = await ratelimit.limit(ip);
    res.setHeader('X-RateLimit-Limit', limit);
    res.setHeader('X-RateLimit-Remaining', remaining);
    res.setHeader('X-RateLimit-Reset', reset);
    if (!success) {
      return res.status(429).json({ error: 'Rate limit exceeded. Try again later.' });
    }
  }

  // Validate the request before spending any tokens.
  const validationError = validateBody(req.body);
  if (validationError) {
    return res.status(400).json({ error: validationError });
  }

  // Key: header (user-provided) takes precedence, otherwise server env var.
  const apiKey = req.headers['x-api-key'] || process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return res.status(400).json({
      error: 'No API key configured. Set ANTHROPIC_API_KEY in Vercel, or pass one via the UI.',
    });
  }

  try {
    const upstream = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(req.body),
    });

    const data = await upstream.json();
    return res.status(upstream.status).json(data);
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Upstream request failed' });
  }
}
