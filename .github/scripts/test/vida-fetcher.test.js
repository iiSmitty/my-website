const { test } = require('node:test');
const assert = require('node:assert/strict');
const { NoRetryError, REMARKS, buildMessage, fetchDays, nextData, readDays } = require('../vida-fetcher.js');
const { withLastCoffee } = require('../last-coffee.js');
const { assertSays } = require('./alfred-says.js');

const NOW = new Date('2026-12-23T15:00:00Z');

/** Runs `fn` with fetch answering `response`, and returns the requests made */
async function withFetch(response, fn) {
    const real = globalThis.fetch;
    const requests = [];
    globalThis.fetch = async (url, options) => {
        requests.push({ url, options });
        if (response instanceof Error) throw response;
        return response;
    };
    try {
        await fn();
    } finally {
        globalThis.fetch = real;
    }
    return requests;
}

// --- Reading the count ---

test('asks the voucher app with the key', async () => {
    const [{ url, options }] = await withFetch(Response.json({ days: { '2026-12-23': 1 } }), async () => {
        assert.deepEqual(await fetchDays('secret'), { '2026-12-23': 1 });
    });
    assert.equal(url, 'https://voucher.andresmit.co.za/api/coffees');
    assert.equal(options.headers.authorization, 'Bearer secret');
});

test('a refused key is not retried, anything else is', async () => {
    await withFetch(Response.json({}, { status: 401 }), () => assert.rejects(fetchDays('x'), NoRetryError));
    for (const response of [Response.json({}, { status: 503 }), new Response('<html>'), new TypeError('fetch failed')]) {
        await withFetch(response, () => assert.rejects(fetchDays('x'), error => !(error instanceof NoRetryError)));
    }
});

test('days are put in order, and anything odd is refused', () => {
    assert.deepEqual(Object.keys(readDays({ days: { '2026-12-23': 1, '2026-12-21': 2 } })), ['2026-12-21', '2026-12-23']);
    assert.deepEqual(readDays({ days: {} }), {});
    for (const body of [null, {}, { days: [] }, { days: { today: 1 } }, { days: { '2026-12-23': 0 } }, { days: { '2026-12-23': '1' } }]) {
        assert.throws(() => readDays(body), JSON.stringify(body));
    }
});

// --- The file ---

test('nothing is written when the count is the same', () => {
    assert.equal(nextData({ days: {} }, {}, NOW), null);
    assert.equal(nextData(null, {}, NOW), null);
    assert.equal(nextData({ days: { '2026-12-21': 1 }, lastUpdated: 'x' }, { '2026-12-21': 1 }, NOW), null);
});

test('the last coffee is noon on its day, never in the future', () => {
    const days = { '2026-12-21': 1, '2026-12-23': 1 };
    assert.deepEqual(nextData({ days: {} }, days, NOW), { days, lastCoffeeAt: '2026-12-23T10:00:00.000Z', lastUpdated: NOW.toISOString() });
    const early = new Date('2026-12-23T07:00:00Z');
    assert.equal(nextData(null, days, early).lastCoffeeAt, early.toISOString());
});

// --- What Alfred says ---

test('a coffee, several, and a correction', () => {
    assertSays(buildMessage({}, { '2026-12-23': 1 }), '☕', 'Free Vida #1', REMARKS.coffee);
    assertSays(buildMessage({ '2026-12-21': 1 }, { '2026-12-21': 1, '2026-12-23': 2 }), '☕', '2 free Vidas, 3 in all', REMARKS.coffee);
    assertSays(buildMessage({ '2026-12-21': 2 }, { '2026-12-21': 1 }), '☕', 'Vida count corrected to 1', REMARKS.corrected);
    assertSays(buildMessage({ '2026-12-21': 2 }, {}), '☕', 'Vida count corrected to 0', REMARKS.corrected);
});

// --- The last coffee, Seattle or Vida ---

test('the later of Seattle and Vida counts, and the rest of the stats stay', () => {
    const seattle = { totalSiteVisits: 162, lastVisitAt: '2026-12-13T12:00:22.820Z' };
    assert.deepEqual(withLastCoffee(seattle, { lastCoffeeAt: '2026-12-21T10:00:00.000Z' }), { totalSiteVisits: 162, lastVisitAt: '2026-12-21T10:00:00.000Z' });
    assert.equal(withLastCoffee(seattle, { lastCoffeeAt: '2026-12-01T10:00:00.000Z' }), seattle);
    assert.equal(withLastCoffee(seattle, { days: {} }), seattle);
    assert.equal(withLastCoffee(seattle, null), seattle);
    assert.deepEqual(withLastCoffee(null, { lastCoffeeAt: '2026-12-21T10:00:00.000Z' }), { lastVisitAt: '2026-12-21T10:00:00.000Z' });
    assert.equal(withLastCoffee(null, null), null);
});
