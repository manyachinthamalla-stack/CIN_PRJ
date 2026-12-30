import assert from 'node:assert/strict';
import { test } from 'node:test';
import handler from '../api/check.js';

const URL = 'https://example.test/api/check';

function post(body) {
  return handler.fetch(new Request(URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }));
}

test('POST returns JSON results for every submitted identifier', async () => {
  const response = await post({ input: 'L17110MH1973PLC019786\nAAA-1234\nWRONG' });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /application\/json/);
  const body = await response.json();
  assert.deepEqual(body.summary, { total: 3, valid: 2, invalid: 1 });
  assert.equal(body.results[0].state, 'Maharashtra');
  assert.equal(body.results[1].identifierType, 'LLPIN');
  assert.equal(body.results[2].valid, false);
});

test('invalid identifiers alone still return successful batch validation', async () => {
  const response = await post({ input: 'XXX\nAAA1234' });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).summary, { total: 2, valid: 0, invalid: 2 });
});

test('returns 400 for missing, wrongly typed or empty input', async () => {
  for (const body of [null, {}, { input: [] }, { input: ' \n' }]) {
    const response = await post(body);
    assert.equal(response.status, 400);
    assert.equal(typeof (await response.json()).error, 'string');
  }
});

test('returns 400 for malformed JSON', async () => {
  const request = new Request(URL, { method: 'POST', body: '{bad json}' });
  const response = await handler.fetch(request);
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /valid JSON/);
});

test('returns 413 for either batch limit', async () => {
  const tooLong = await post({ input: 'x'.repeat(50001) });
  assert.equal(tooLong.status, 413);
  assert.equal((await tooLong.json()).code, 'INPUT_TOO_LONG');

  const tooMany = await post({ input: Array(1001).fill('AAA-1234').join('\n') });
  assert.equal(tooMany.status, 413);
  assert.equal((await tooMany.json()).code, 'TOO_MANY_IDENTIFIERS');
});

test('returns 405 and an Allow header for unsupported methods', async () => {
  const response = await handler.fetch(new Request(URL));
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('allow'), 'POST');
});
