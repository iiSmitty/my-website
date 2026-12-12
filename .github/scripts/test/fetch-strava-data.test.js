const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
    NoRetryError, REMARKS, countCompletedDistances, describeChange, isRefusal, sameRunningData, stravaJson
} = require('../fetch-strava-data.js');
const { assertSays } = require('./alfred-says.js');

// The shape of data/strava-pbs.json
function data(bests, counts = { '5k': 40, '10k': 12, half_marathon: 3, marathon: 0 }, lastUpdated = '2026-12-12T19:00:00.000Z') {
    const personalBests = {};
    for (const [key, [time, seconds]] of Object.entries(bests)) {
        personalBests[key] = { formatted_time: time, normalized_time: seconds };
    }
    return { personalBests, completedCounts: counts, lastUpdated };
}

// --- Alfred's message -------------------------------------------------------------------

test('a faster best is named with its time', () => {
    const before = data({ '5k': ['20:59', 1259], '10k': ['44:10', 2650] });
    const after = data({ '5k': ['20:41', 1241], '10k': ['44:10', 2650] });
    assertSays(describeChange(before, after), '🏃', 'New 5K best: 20:41', REMARKS.newBest);
});

test('several faster bests are listed together', () => {
    const before = data({ '5k': ['20:59', 1259], '10k': ['44:10', 2650], half_marathon: ['1:45:00', 6300] });
    const after = data({ '5k': ['20:41', 1241], '10k': ['43:50', 2630], half_marathon: ['1:44:00', 6240] });
    assertSays(describeChange(before, after), '🏃', 'New bests: 5K 20:41, 10K 43:50 and half marathon 1:44:00', REMARKS.newBest);
});

test('a first best at a distance counts as a new best', () => {
    const before = data({ '5k': ['20:59', 1259] });
    const after = data({ '5k': ['20:59', 1259], half_marathon: ['1:45:00', 6300] });
    assertSays(describeChange(before, after), '🏃', 'New half marathon best: 1:45:00', REMARKS.newBest);
});

test('runs without a new best are counted', () => {
    const bests = { '5k': ['20:59', 1259] };
    const before = data(bests);
    assertSays(describeChange(before, data(bests, { '5k': 41, '10k': 12, half_marathon: 3, marathon: 0 })), '🏃', 'Run logged', REMARKS.run);
    assertSays(describeChange(before, data(bests, { '5k': 42, '10k': 13, half_marathon: 3, marathon: 0 })), '🏃', '3 runs logged', REMARKS.run);
});

test('a change that is neither a faster best nor a new run is an update', () => {
    // A deleted activity: one fewer run, and the best it held falls back to a slower one
    const before = data({ '5k': ['20:41', 1241] });
    const after = data({ '5k': ['20:59', 1259] }, { '5k': 39, '10k': 12, half_marathon: 3, marathon: 0 });
    assertSays(describeChange(before, after), '🏃', 'The running log is updated', REMARKS.updated);
});

test('a first run with no stored file is filed', () => {
    assertSays(describeChange(null, data({ '5k': ['20:59', 1259] })), '🏃', 'The running log is filed', REMARKS.filed);
});

// --- Saving only on change --------------------------------------------------------------

test('the same bests and counts are not saved again, whenever they were fetched', () => {
    const stored = data({ '5k': ['20:59', 1259] }, undefined, '2026-03-20T07:04:57.988Z');
    const fetched = data({ '5k': ['20:59', 1259] });
    assert.equal(sameRunningData(stored, fetched), true);
    assert.equal(sameRunningData(stored, data({ '5k': ['20:41', 1241] })), false);
    assert.equal(sameRunningData(stored, data({ '5k': ['20:59', 1259] }, { '5k': 41, '10k': 12, half_marathon: 3, marathon: 0 })), false);
    assert.equal(sameRunningData(null, fetched), false);
});

test('runs are counted into the distance band they fall in', () => {
    const run = distance => ({ type: 'Run', distance });
    const counts = countCompletedDistances([
        run(3000), run(5000), run(9400), run(10000), run(21100), run(42195), run(0), { type: 'Ride', distance: 50000 }
    ]);
    assert.deepEqual(counts, { '5k': 2, '10k': 1, half_marathon: 1, marathon: 1 });
});

// --- Retrying ---------------------------------------------------------------------------

const TOKEN_URL = 'https://www.strava.com/oauth/token';
const API_URL = 'https://www.strava.com/api/v3/athlete/activities?per_page=200&page=1';

test('a revoked refresh token, or a token without the scope, is not worth retrying', () => {
    assert.equal(isRefusal(TOKEN_URL, 400), true);
    assert.equal(isRefusal(TOKEN_URL, 401), true);
    assert.equal(isRefusal(API_URL, 401), true);
    assert.equal(isRefusal(API_URL, 403), true);
});

test('rate limits and server errors are worth retrying', () => {
    for (const status of [429, 500, 502, 503, 504]) {
        assert.equal(isRefusal(TOKEN_URL, status), false, `token ${status}`);
        assert.equal(isRefusal(API_URL, status), false, `api ${status}`);
    }
});

async function withResponse(status, body, run) {
    const realFetch = global.fetch;
    global.fetch = async () => new Response(body, { status });
    try {
        return await run();
    } finally {
        global.fetch = realFetch;
    }
}

test('a 503 throws a plain error, so the workflow retries it', async () => {
    await withResponse(503, 'Service Unavailable', async () => {
        await assert.rejects(stravaJson(API_URL), error => {
            assert.ok(!(error instanceof NoRetryError));
            assert.match(error.message, /HTTP 503 Service Unavailable/);
            // The query string is left out of the message
            assert.doesNotMatch(error.message, /per_page/);
            return true;
        });
    });
});

test('a refused refresh token throws a NoRetryError', async () => {
    await withResponse(400, '{"message":"Bad Request","errors":[{"field":"refresh_token","code":"invalid"}]}', async () => {
        await assert.rejects(stravaJson(TOKEN_URL, { method: 'POST' }), NoRetryError);
    });
});

test('a good response is parsed', async () => {
    await withResponse(200, '[]', async () => {
        assert.deepEqual(await stravaJson(API_URL), []);
    });
});
