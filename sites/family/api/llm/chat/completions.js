// POST /api/llm/chat/completions -- Chhutti's own model proxy.
//
// agent-manifest.json's llm_router.base_url is "/api/llm". The runtime always
// calls `${base_url}/chat/completions` (skills/agentify-website/runtime/llm.js,
// LlmClient.chat) -- NOT `${base_url}` itself. This file's path is what makes
// that resolve: api/llm/chat/completions.js -> POST /api/llm/chat/completions.
// An earlier version of this project's plan missed this and would have 404'd
// every single chat turn (CHHUTTI_SPEC.md v1.4 S3.8).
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

const PROVIDER_URL = 'https://api.otari.ai/api/v1/chat/completions';

// Kept in sync by hand with chhutti.hocon's llm_config.model_name. There is
// exactly one model this site offers; a request for any other is refused
// here even if a visitor's own tooling tries to pass bogus a `model`.
const ALLOWED_MODELS = new Set(['alibaba/qwen3.8-flash']);

const MAX_BODY_BYTES = 200_000; // generous for a short claim-triage turn
export const PER_IP_DAILY_CAP = 40;
export const MONTHLY_CAP = 2000;

// In-memory counters. Fluid Compute may run several instances, and a cold
// start zeroes these -- this is a hackathon-scale spending guard, not a
// durable rate limiter. The provider's own account-level spending cap
// (set when the key was created, per CHHUTTI_NOTES.md's Task 0) is the
// real backstop; this just keeps ordinary traffic from needing it.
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

  const contentLength = Number(request.headers.get('content-length') || '0');
  if (contentLength > MAX_BODY_BYTES) {
    return textResponse(413, 'That request is larger than this site accepts.');
  }

  let body;
  try {
    body = await request.json();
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
      body: JSON.stringify(body),
      signal: request.signal,
    });
  } catch {
    return textResponse(502, 'Could not reach the model provider. Please try again.');
  }

  // Count the call once we know it was actually sent upstream -- a request
  // this function refused above never counts against either cap.
  monthCount += 1;
  dailyCounts.set(dayKey, todayCount + 1);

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
