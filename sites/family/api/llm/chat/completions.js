// POST /api/llm/chat/completions -- Chhutti's own model proxy.
//
// agent-manifest.json's llm_router.base_url is "/api/llm". The runtime always
// calls `${base_url}/chat/completions` (skills/agentify-website/runtime/llm.js,
// LlmClient.chat) -- NOT `${base_url}` itself. This file's path is what makes
// that resolve: api/llm/chat/completions.js -> POST /api/llm/chat/completions.
// An earlier version of this project's plan missed this and would have 404'd
// every single chat turn (CHHUTTI_SPEC.md v1.5 S3.8).
//
// With publisher_funded: true and no visitor key, the browser sends this
// request with NO Authorization header at all (llm.js only sets one when
// this.apiKey is truthy) -- this function adds the real provider key,
// server-side, from an environment variable that is never in a published
// file. Any Authorization header the browser DOES send is ignored outright;
// upstream only ever sees this site's own key.
//
// Every non-2xx response here uses Content-Type: text/plain. llm.js reads
// that specifically: "A publisher-funded router's plain-text refusal ... is
// written for the visitor, so show it as it is" -- it takes the body text
// verbatim (truncated to 300 chars) as the chat's own error message. So the
// sentence written here IS what the family sees, for every error path, not
// just the over-cap one the spec calls out by name.
//
// SPENDING LIMIT -- read this before relying on it (CHHUTTI_SPEC.md v1.5 S3.8,
// fix 4 of a working review). The counters below are in-memory, per function
// instance. Fluid Compute may run several instances at once and restarts them
// on a cold start or a redeploy, so these counts are NOT shared and NOT
// durable -- they are a best-effort speed bump on ordinary traffic, not a
// guarantee. The real backstop is a HARD SPENDING CAP SET ON THE PROVIDER KEY
// ITSELF, in Otari's own dashboard, before this site ever goes live with a
// real key (plan Task 0). A shared, atomic store (such as a Redis instance
// from the Vercel Marketplace) would close this gap properly, but creating
// one needs the project owner's own approval first -- it has not been added.
// Until then, treat this file's caps as advisory, and the provider's own cap
// as the one that actually holds.

const PROVIDER_URL = 'https://api.otari.ai/api/v1/chat/completions';

// Kept in sync by hand with chhutti.hocon's llm_config.model_name. There is
// exactly one model this site offers; a request for any other is refused
// here even if a visitor's own tooling tries to pass bogus a `model`.
const ALLOWED_MODELS = new Set(['alibaba/qwen3.8-flash']);

// The runtime sends no max_tokens of its own (skills/agentify-website
// quickstart: "the runtime sends none"), so this proxy sets one -- otherwise
// a single turn's spend is unbounded on the provider's side, no matter what
// the caps below do.
const MAX_TOKENS = 600;

// Only these fields are ever forwarded upstream, read straight from the
// runtime's own LlmClient.chat (runtime/llm.js: `{model, messages, stream}`,
// plus `tools`/`tool_choice` when tools are offered) -- never the whole body
// as received, so an extra field a visitor's own tooling adds can't reach
// the provider through this site's key.
const FORWARDED_FIELDS = ['model', 'messages', 'stream', 'tools', 'tool_choice'];

const MAX_BODY_BYTES = 200_000; // generous for a short claim-triage turn
export const PER_IP_DAILY_CAP = 40;
export const MONTHLY_CAP = 2000;

// In-memory counters -- see the file-header note above. Not durable, not
// shared across instances; best effort only.
const dailyCounts = new Map(); // `${ip}:${yyyy-mm-dd}` -> count
let monthKey = monthStamp();
let monthCount = 0;

function monthStamp() {
  const d = new Date();
  return `${d.getUTCFullYear()}-${d.getUTCMonth()}`;
}

function dayStamp() {
  return new Date().toISOString().slice(0, 10);
}

function textResponse(status, message) {
  return new Response(message, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

/**
 * Read the request body as text, refusing it the moment it grows past the
 * limit -- a missing or understated Content-Length header never lets a
 * larger body through, since this counts bytes actually read, not a
 * declared header (fix 4: "Check the real size of the body. Content-Length
 * can be missing.").
 *
 * :param request: The incoming Request.
 * :return: The body text.
 * :raises RangeError: When the body exceeds MAX_BODY_BYTES.
 */
async function readBodyWithRealSizeLimit(request) {
  if (!request.body) {
    return '';
  }
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let bytesRead = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytesRead += value.byteLength;
    if (bytesRead > MAX_BODY_BYTES) {
      await reader.cancel().catch(() => {});
      throw new RangeError('body too large');
    }
    text += decoder.decode(value, { stream: true });
  }
  text += decoder.decode();
  return text;
}

export async function POST(request) {
  // Reset the monthly counter when the month rolls over on this instance.
  const thisMonth = monthStamp();
  if (thisMonth !== monthKey) {
    monthKey = thisMonth;
    monthCount = 0;
  }

  if (monthCount >= MONTHLY_CAP) {
    return textResponse(
      429,
      'Chhutti has used its model budget for this month. Add your own key in AI model settings to keep chatting.'
    );
  }

  // Vercel sets this for every request; fall back defensively if it's ever absent.
  const ip = (request.headers.get('x-forwarded-for') || 'unknown').split(',')[0].trim();
  const dayKey = `${ip}:${dayStamp()}`;
  const todayCount = dailyCounts.get(dayKey) || 0;
  if (todayCount >= PER_IP_DAILY_CAP) {
    return textResponse(
      429,
      "You've reached today's free limit for this site. Add your own key in AI model settings to keep chatting."
    );
  }

  let rawText;
  try {
    rawText = await readBodyWithRealSizeLimit(request);
  } catch (err) {
    if (err instanceof RangeError) {
      return textResponse(413, 'That request is larger than this site accepts.');
    }
    return textResponse(400, 'Could not read the request body.');
  }

  let body;
  try {
    body = JSON.parse(rawText);
  } catch {
    return textResponse(400, 'Expected a JSON chat-completions request body.');
  }

  if (!body || typeof body !== 'object' || !Array.isArray(body.messages)) {
    return textResponse(400, 'Expected a chat-completions request with a "messages" array.');
  }
  if (!ALLOWED_MODELS.has(body.model)) {
    return textResponse(400, `Model "${body.model}" is not one this site offers.`);
  }

  const apiKey = process.env.OTARI_API_KEY;
  if (!apiKey) {
    // A real misconfiguration, not a visitor-facing cap -- but still plain
    // text, so it is at least readable if it ever reaches a visitor.
    return textResponse(500, 'This site is not configured with a model key yet.');
  }

  // Count the call BEFORE it reaches the provider, not after (fix 4: "Count
  // a request before calling the provider, not after. Otherwise many
  // requests at once can all pass the check" -- an after-the-fact count
  // lets a burst of concurrent requests all read the same under-cap value
  // and all proceed).
  monthCount += 1;
  dailyCounts.set(dayKey, todayCount + 1);

  // Forward only the fields the runtime actually sends, plus our own
  // max_tokens -- never the whole body as received.
  const upstreamBody = { max_tokens: MAX_TOKENS };
  for (const field of FORWARDED_FIELDS) {
    if (body[field] !== undefined) {
      upstreamBody[field] = body[field];
    }
  }

  let upstream;
  try {
    upstream = await fetch(PROVIDER_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        // Never the visitor's own Authorization header -- only ours, built
        // fresh from the environment variable above.
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(upstreamBody),
      signal: request.signal,
    });
  } catch {
    return textResponse(502, 'Could not reach the model provider. Please try again.');
  }

  // Stream the reply back unchanged -- this is the whole point of returning
  // upstream.body directly as the new Response's body: no buffering, no
  // re-encoding, byte for byte, exactly as Otari sent it.
  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      'Content-Type': upstream.headers.get('content-type') || 'application/json',
    },
  });
}

export async function GET() {
  return textResponse(405, 'This endpoint only accepts POST.');
}

// Test-only: the rate-limit state above is module-scoped so it survives
// across invocations on one instance, same as it would in production. Tests
// need to start each cap check from zero rather than carry counts between
// cases, so this resets it -- never called from request-handling code.
export function __resetRateLimitsForTests() {
  dailyCounts.clear();
  monthCount = 0;
  monthKey = monthStamp();
}
