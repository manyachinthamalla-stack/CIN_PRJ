import { checkBatch } from '../lib/validator.js';

export default {
  async fetch(request) {
    if (request.method !== 'POST') {
      return Response.json(
        { error: 'Use POST to check identifiers.' },
        { status: 405, headers: { Allow: 'POST' } },
      );
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: 'The request must contain valid JSON.' }, { status: 400 });
    }

    const result = checkBatch(body?.input);
    if (result.error) {
      const oversized = result.code === 'INPUT_TOO_LONG' || result.code === 'TOO_MANY_IDENTIFIERS';
      return Response.json(result, { status: oversized ? 413 : 400 });
    }

    return Response.json(result);
  },
};
