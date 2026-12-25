import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.OTARI_API_KEY = 'test-key-not-a-real-secret';
const {
  POST,
  GET,
  PER_IP_DAILY_CAP,
  MONTHLY_CAP,
  __resetRateLimitsForTests,
} = await import('../api/llm/chat/completions.js');

const URL_STR = 'https://chhutti.example/api/llm/chat/completions';
const VALID_BODY = { model: 'alibaba/qwen3.8-flash', messages: [{ role: 'user', content: 'hi' }] };

function makeRequest(body, headers = {}) {
  return new Request(URL_STR, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

let realFetch;
beforeEach(() => {
  __resetRateLimitsForTests();
  realFetch = global.fetch;
});

function stubUpstreamSuccess() {
  global.fetch = async () =>
    new Response('data: {"choices":[{"delta":{"content":"ok"}}]}\n\ndata: [DONE]\n\n', {
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
    });
}

function restoreFetch() {
  global.fetch = realFetch;
}

// ---------------------------------------------------------------------------
// The wrong-path mistake this file's own existence prevents: the runtime
// always calls `${base_url}/chat/completions` (runtime/llm.js), never
// `${base_url}` bare. That is enforced by WHERE this file lives --
// api/llm/chat/completions.js -- not by anything this module's exports can
// check at the unit level: there is no handler at all at a bare /api/llm,
// so a request there 404s before any JS here runs. Task 2's own deploy
// check (`curl .../api/llm` expecting non-200/non-404-confusion, and
// `curl .../api/llm/chat/completions` expecting a real 4xx from THIS
// function) is the real verification for that -- recorded here so the
// requirement isn't silently dropped, not faked as a unit test.
// ---------------------------------------------------------------------------
test('wrong-path guard is structural (file location), verified at deploy time, not here', () => {
  assert.ok(true, 'see CHHUTTI_SPEC.md v1.4 S3.8 and the plan Task 2 Step 5');
});

test('GET is refused with plain text, 405', async () => {
  const res = await GET();
  assert.equal(res.status, 405);
  assert.match(res.headers.get('content-type'), /text\/plain/);
  assert.match(await res.text(), /only accepts POST/);
});

test('malformed JSON body is refused with plain text, 400', async () => {
  const res = await POST(makeRequest('not json at all'));
  assert.equal(res.status, 400);
  assert.match(res.headers.get('content-type'), /text\/plain/);
});

test('a body without a messages array is refused with plain text, 400', async () => {
  const res = await POST(makeRequest({ model: 'alibaba/qwen3.8-flash' }));
  assert.equal(res.status, 400);
  assert.match(await res.text(), /messages/);
});

test('a disallowed model is refused with plain text, 400 -- the server-side allowlist, not just the client-side one', async () => {
  const res = await POST(makeRequest({ model: 'some-other-provider/gpt-7', messages: [] }));
  assert.equal(res.status, 400);
  assert.match(res.headers.get('content-type'), /text\/plain/);
  assert.match(await res.text(), /not one this site offers/);
});

test('an oversized body is refused by real byte count, 413 -- even with no Content-Length header (fix 4: "Content-Length can be missing")', async () => {
  const oversized = {
    model: 'alibaba/qwen3.8-flash',
    messages: [{ role: 'user', content: 'x'.repeat(250_000) }],
  };
  // Headers() strips an explicit Content-Length (it's a forbidden header
  // name), so this also exercises the no-Content-Length-at-all path that
  // the real check has to cover, not just a declared-but-wrong one.
  const req = new Request(URL_STR, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(oversized),
  });
  const res = await POST(req);
  assert.equal(res.status, 413);
  assert.match(res.headers.get('content-type'), /text\/plain/);
});

test('a small body under the limit is read normally', async () => {
  stubUpstreamSuccess();
  try {
    const res = await POST(makeRequest(VALID_BODY));
    assert.equal(res.status, 200);
  } finally {
    restoreFetch();
  }
});

test('only the runtime\'s own fields (plus our max_tokens) reach the provider -- never the whole body as received', async () => {
  let seenBody = null;
  global.fetch = async (_url, init) => {
    seenBody = JSON.parse(init.body);
    return new Response('data: {}\n\n', { status: 200, headers: { 'content-type': 'text/event-stream' } });
  };
  try {
    await POST(
      makeRequest({
        ...VALID_BODY,
        tools: [{ type: 'function', function: { name: 'website_compute_turn' } }],
        tool_choice: 'auto',
        // Not a field the runtime ever sends, and not one this proxy should forward.
        something_a_visitor_added: 'should never reach the provider',
      })
    );
    assert.equal(seenBody.model, VALID_BODY.model);
    assert.deepEqual(seenBody.messages, VALID_BODY.messages);
    assert.equal(seenBody.max_tokens, 600, 'the proxy sets its own max_tokens -- the runtime sends none');
    assert.ok(seenBody.tools, 'tools, when present, are forwarded');
    assert.equal(seenBody.tool_choice, 'auto');
    assert.equal(seenBody.something_a_visitor_added, undefined, 'an unexpected field must not reach the provider');
  } finally {
    restoreFetch();
  }
});

test('never forwards the visitor\'s own Authorization header upstream', async () => {
  let seenAuth = null;
  global.fetch = async (_url, init) => {
    seenAuth = init.headers.Authorization;
    return new Response('data: {}\n\n', { status: 200, headers: { 'content-type': 'text/event-stream' } });
  };
  try {
    await POST(makeRequest(VALID_BODY, { Authorization: 'Bearer visitor-own-key-should-never-be-seen' }));
    assert.equal(seenAuth, 'Bearer test-key-not-a-real-secret', 'upstream must see only this site\'s own key');
  } finally {
    restoreFetch();
  }
});

test('on success, streams the upstream body and content-type back unchanged', async () => {
  const sseBody = 'data: {"choices":[{"delta":{"content":"It\'s the hospital\'s turn."}}]}\n\ndata: [DONE]\n\n';
  global.fetch = async () =>
    new Response(sseBody, { status: 200, headers: { 'content-type': 'text/event-stream; charset=utf-8' } });
  try {
    const res = await POST(makeRequest(VALID_BODY));
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/event-stream/);
    assert.equal(await res.text(), sseBody);
  } finally {
    restoreFetch();
  }
});

test('an unreachable provider is reported as a plain-text 502, not a crash', async () => {
  global.fetch = async () => {
    throw new Error('network down');
  };
  try {
    const res = await POST(makeRequest(VALID_BODY));
    assert.equal(res.status, 502);
    assert.match(res.headers.get('content-type'), /text\/plain/);
  } finally {
    restoreFetch();
  }
});

// ---------------------------------------------------------------------------
// test_proxy_over_cap_returns_byok_message -- the per-IP daily cap.
// ---------------------------------------------------------------------------
test('over the per-IP daily cap, returns 429 plain text offering BYOK (test_proxy_over_cap_returns_byok_message)', async () => {
  stubUpstreamSuccess();
  try {
    const ip = '203.0.113.50';
    let last;
    for (let i = 0; i < PER_IP_DAILY_CAP; i++) {
      last = await POST(makeRequest(VALID_BODY, { 'x-forwarded-for': ip }));
      assert.equal(last.status, 200, `request ${i + 1} should still be under the cap`);
    }
    // One more, now over the cap.
    const overCap = await POST(makeRequest(VALID_BODY, { 'x-forwarded-for': ip }));
    assert.equal(overCap.status, 429);
    assert.match(overCap.headers.get('content-type'), /text\/plain/);
    const text = await overCap.text();
    assert.match(text, /own key/i);
    assert.match(text, /AI model settings/i);

    // A different visitor (different IP) is unaffected by this one's cap.
    const otherVisitor = await POST(makeRequest(VALID_BODY, { 'x-forwarded-for': '198.51.100.7' }));
    assert.equal(otherVisitor.status, 200);
  } finally {
    restoreFetch();
  }
});

// ---------------------------------------------------------------------------
// test_proxy_over_cap_returns_byok_message -- the hard monthly cap, which
// applies across all visitors (and, per spec, would include the two desks'
// peer-network calls once Task 5 wires them through this same router).
// ---------------------------------------------------------------------------
test('over the hard monthly cap, returns 429 plain text offering BYOK, regardless of IP', async () => {
  stubUpstreamSuccess();
  try {
    for (let i = 0; i < MONTHLY_CAP; i++) {
      // Spread across many IPs so only the MONTHLY cap, not the per-IP one, is exercised.
      const res = await POST(makeRequest(VALID_BODY, { 'x-forwarded-for': `10.0.${Math.floor(i / 254)}.${(i % 254) + 1}` }));
      assert.equal(res.status, 200, `request ${i + 1} should still be under the monthly cap`);
    }
    const overCap = await POST(makeRequest(VALID_BODY, { 'x-forwarded-for': '10.99.99.99' }));
    assert.equal(overCap.status, 429);
    assert.match(overCap.headers.get('content-type'), /text\/plain/);
    const text = await overCap.text();
    assert.match(text, /own key/i);
    assert.match(text, /budget/i);
  } finally {
    restoreFetch();
  }
});

test('a request this proxy refuses before calling upstream never counts against either cap', async () => {
  let fetchCalls = 0;
  global.fetch = async () => {
    fetchCalls += 1;
    return new Response('data: {}\n\n', { status: 200, headers: { 'content-type': 'text/event-stream' } });
  };
  try {
    const ip = '203.0.113.60';
    await POST(makeRequest({ model: 'not-allowed', messages: [] }, { 'x-forwarded-for': ip })); // refused, 400
    await POST(makeRequest(VALID_BODY, { 'x-forwarded-for': ip })); // allowed, 200 -- should be the FIRST real call
    assert.equal(fetchCalls, 1, 'only the allowed request should have reached upstream');
  } finally {
    restoreFetch();
  }
});
