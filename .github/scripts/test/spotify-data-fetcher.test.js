const { test } = require('node:test');
const assert = require('node:assert/strict');
const { NoRetryError, REMARKS, describeChange, formatDuration, isRefusal, processArtists, processTracks, spotifyJson } = require('../spotify-data-fetcher.js');
const { assertSays } = require('./alfred-says.js');

function data(artists, tracks) {
    return {
        topArtists: artists.map(name => ({ name })),
        topTracks: tracks.map(([name, artist]) => ({ name, artist }))
    };
}

test('a new top artist is named, with the one it replaced', () => {
    const before = data(['Ramones'], [['Exile', 'Francois van Coke']]);
    const after = data(['Francois van Coke'], [['Exile', 'Francois van Coke']]);
    assertSays(describeChange(before, after), '🎧', 'Francois van Coke has taken the top spot from Ramones', REMARKS.newTop, { oldArtist: 'Ramones' });
});

test('a new top track is named when the top artist holds', () => {
    const before = data(['Ramones'], [['Exile', 'Francois van Coke']]);
    const after = data(['Ramones'], [['Pyro', 'Kings of Leon']]);
    assertSays(describeChange(before, after), '🎧', 'New favourite: Pyro by Kings of Leon', REMARKS.newTrack);
});

test('an unchanged top gets a quieter line', () => {
    const same = data(['Ramones'], [['Exile', 'Francois van Coke']]);
    assertSays(describeChange(same, same), '🎧', 'Ramones still tops the charts', REMARKS.same);
    // A new run gets a new seed, so a steady chart doesn't repeat itself every week
    const lines = new Set(['01', '08', '15', '22', '29'].map(day =>
        describeChange(same, { ...same, lastUpdated: `2026-11-${day}T08:00:00.000Z` })));
    assert.ok(lines.size > 1);
});

test('a first run, or an empty month, still gets a message', () => {
    assertSays(describeChange(null, data(['Ramones'], [])), '🎧', 'The Spotify records are filed', REMARKS.filed);
    assertSays(describeChange(data(['Ramones'], []), data([], [])), '🎧', 'Nothing on the gramophone this month', REMARKS.silent);
});

test('names from Spotify cannot break the message onto two lines', () => {
    const before = data(['Ramones'], []);
    const after = data(['Line\nBreak'], []);
    assert.doesNotMatch(describeChange(before, after), /\n/);
});

test('Spotify items are shaped the way the Spotify window expects', () => {
    const [artist] = processArtists([{
        name: 'Ramones', images: [{ url: 'a.jpg' }], genres: ['punk'], popularity: 70,
        uri: 'spotify:artist:1', external_urls: { spotify: 'https://open.spotify.com/artist/1' }
    }]);
    assert.deepEqual(artist, {
        name: 'Ramones', image: 'a.jpg', genres: ['punk'], popularity: 70,
        uri: 'spotify:artist:1', url: 'https://open.spotify.com/artist/1'
    });

    const [track] = processTracks([{
        name: 'Exile', artists: [{ name: 'A' }, { name: 'B' }], album: { name: 'LP', images: [] },
        duration_ms: 187000, popularity: 50, uri: 'spotify:track:1', external_urls: { spotify: 'https://open.spotify.com/track/1' }
    }]);
    assert.deepEqual(track, {
        name: 'Exile', artist: 'A, B', album: 'LP', albumImage: null, duration: '3:07',
        popularity: 50, uri: 'spotify:track:1', url: 'https://open.spotify.com/track/1'
    });
});

test('durations are minutes and zero-padded seconds', () => {
    assert.equal(formatDuration(65000), '1:05');
    assert.equal(formatDuration(600000), '10:00');
});

// --- Retrying ---------------------------------------------------------------------------

const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const API_URL = 'https://api.spotify.com/v1/me/top/artists';

test('a revoked refresh token or bad client is not worth retrying', () => {
    assert.equal(isRefusal(TOKEN_URL, 400), true);
    assert.equal(isRefusal(TOKEN_URL, 401), true);
});

test('a token without the scope is not worth retrying', () => {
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

test('a 503 from the API throws a plain error, so the workflow retries it', async () => {
    await withResponse(503, 'Turnstile Unavailable', async () => {
        await assert.rejects(spotifyJson(API_URL, {}), error => {
            assert.ok(!(error instanceof NoRetryError));
            assert.match(error.message, /HTTP 503 Turnstile Unavailable/);
            return true;
        });
    });
});

test('a refused refresh token throws a NoRetryError', async () => {
    await withResponse(400, '{"error":"invalid_grant"}', async () => {
        await assert.rejects(spotifyJson(TOKEN_URL, {}), NoRetryError);
    });
});

test('a good response is parsed', async () => {
    await withResponse(200, '{"items":[]}', async () => {
        assert.deepEqual(await spotifyJson(API_URL, {}), { items: [] });
    });
});
