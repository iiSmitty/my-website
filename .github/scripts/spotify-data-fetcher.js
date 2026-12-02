/**
 * Saves my top artists and tracks of the last month from Spotify to
 * data/spotify-data.json, for the Spotify window and PC Health.
 *
 * Alfred commits the result, so this also prints an in-character commit
 * message for what changed, and passes it to the workflow as the step output
 * `message`. The file is rewritten every run (lastUpdated always moves), so
 * there is always something to commit.
 *
 * No dependencies: Node's built-in fetch does the talking.
 */

const fs = require('fs');
const path = require('path');
const { lastSaid, subject } = require('./alfred-voice.js');

const DATA_PATH = path.join(__dirname, '..', '..', 'data', 'spotify-data.json');
const TOKEN_ENDPOINT = 'https://accounts.spotify.com/api/token';
const TOP_ITEMS_ENDPOINT = 'https://api.spotify.com/v1/me/top';
const TIME_RANGE = 'short_term'; // roughly the last four weeks
const TOP_ARTISTS = 5;
const TOP_TRACKS = 10;
const REQUEST_TIMEOUT_MS = 15000;

// --- Spotify --------------------------------------------------------------------------

/**
 * A failure that retrying won't fix, such as missing credentials or a
 * refresh token Spotify no longer accepts. The workflow only retries other
 * failures: a 5xx, a 429, a timeout or a dropped connection.
 */
class NoRetryError extends Error {}
const NO_RETRY_EXIT_CODE = 2;

/**
 * Whether Spotify refused us outright. 400 and 401 from the token endpoint
 * mean a revoked refresh token or a bad client; 401 and 403 from the API mean
 * a token without the user-top-read scope. A 429 or a 5xx is worth retrying.
 */
function isRefusal(url, status) {
    if (url === TOKEN_ENDPOINT) return status === 400 || status === 401;
    return status === 401 || status === 403;
}

async function spotifyJson(url, options) {
    const response = await fetch(url, { ...options, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    const text = await response.text();
    if (!response.ok) {
        const detail = `${url}: HTTP ${response.status} ${text.replace(/\s+/g, ' ').slice(0, 200)}`;
        throw isRefusal(url, response.status) ? new NoRetryError(`Spotify refused, not retrying: ${detail}`) : new Error(detail);
    }
    return JSON.parse(text);
}

async function getAccessToken({ clientId, clientSecret, refreshToken }) {
    const data = await spotifyJson(TOKEN_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            grant_type: 'refresh_token',
            refresh_token: refreshToken,
            client_id: clientId,
            client_secret: clientSecret
        }).toString()
    });
    return data.access_token;
}

async function fetchTopItems(accessToken, type, limit) {
    const url = `${TOP_ITEMS_ENDPOINT}/${type}?${new URLSearchParams({ time_range: TIME_RANGE, limit: String(limit) })}`;
    const data = await spotifyJson(url, { headers: { Authorization: `Bearer ${accessToken}` } });
    return data.items || [];
}

// --- Shaping --------------------------------------------------------------------------

function firstImage(images) {
    return Array.isArray(images) && images.length > 0 ? images[0].url : null;
}

function processArtists(artists) {
    return artists.map(artist => ({
        name: artist.name,
        image: firstImage(artist.images),
        genres: artist.genres,
        popularity: artist.popularity,
        uri: artist.uri,
        url: artist.external_urls.spotify
    }));
}

/** "3:07" from milliseconds */
function formatDuration(ms) {
    const minutes = Math.floor(ms / 60000);
    const seconds = Math.floor((ms % 60000) / 1000);
    return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function processTracks(tracks) {
    return tracks.map(track => ({
        name: track.name,
        artist: track.artists.map(artist => artist.name).join(', '),
        album: track.album.name,
        albumImage: firstImage(track.album.images),
        duration: formatDuration(track.duration_ms),
        popularity: track.popularity,
        uri: track.uri,
        url: track.external_urls.spotify
    }));
}

// --- Commit message -------------------------------------------------------------------

function topName(list) {
    return Array.isArray(list) && list[0] && typeof list[0].name === 'string' ? list[0].name : null;
}

// Alfred's remarks (alfred-voice.js picks one)
const REMARKS = {
    silent: {
        lines: [
            'The records are filed regardless, sir.',
            'A quiet house, sir. I rather enjoyed it.'
        ]
    },
    newTop: {
        lines: [
            'Noted, sir.',
            'A changing of the guard, sir.',
            ({ oldArtist }) => `I shall move ${oldArtist} to a lower shelf.`,
            'The house will adjust, sir.'
        ],
        nods: [
            ({ oldArtist }) => `${oldArtist} lived long enough to see someone else on top, sir.`
        ]
    },
    newTrack: {
        lines: [
            'On repeat, I gather.',
            'I can hear it from the pantry, sir.',
            'I have learnt the chorus, sir. Not by choice.',
            'Played rather often, sir.'
        ],
        nods: [
            'Why do we play it again, sir? So we can learn the second verse.'
        ]
    },
    same: {
        lines: [
            'Another week of the same records, sir.',
            'The needle has worn a groove, sir.',
            'I have stopped putting the record away.',
            'Consistency, sir. I admire it, mostly.'
        ],
        nods: [
            'It is not who you are underneath, sir. It is what you play on repeat.'
        ]
    },
    filed: {
        lines: [
            'All in order, sir.',
            'Nothing further to report, sir.'
        ]
    }
};

/**
 * An in-character commit message for what changed at the top. `lastSaid` is
 * Alfred's last subject for it (his ledger keeps it), so he doesn't repeat a
 * remark. Alfred commits
 * the coffee and watching data too (generate-commit-message.js, watching-fetcher.js).
 */
function describeChange(before, after, lastSaid = '') {
    const oldArtist = topName(before && before.topArtists);
    const newArtist = topName(after.topArtists);
    const oldTrack = topName(before && before.topTracks);
    const newTrack = topName(after.topTracks);
    // A new seed every run (lastUpdated moves), so a steady chart doesn't get
    // the same line each week. `lastSaid` is last week's subject, from the ledger.
    const choice = { seed: `spotify:${newArtist}:${newTrack}:${after.lastUpdated || ''}`, lastSaid };

    if (!newArtist && !newTrack) {
        return subject('🎧', 'Nothing on the gramophone this month', { ...choice, pool: REMARKS.silent });
    }
    if (newArtist && oldArtist && newArtist !== oldArtist) {
        return subject('🎧', `${newArtist} has taken the top spot from ${oldArtist}`, { ...choice, pool: REMARKS.newTop, context: { oldArtist } });
    }
    if (newTrack && oldTrack && newTrack !== oldTrack) {
        return subject('🎧', `New favourite: ${newTrack} by ${after.topTracks[0].artist}`, { ...choice, pool: REMARKS.newTrack });
    }
    if (newArtist && oldArtist) {
        return subject('🎧', `${newArtist} still tops the charts`, { ...choice, pool: REMARKS.same });
    }
    return subject('🎧', 'The Spotify records are filed', { ...choice, pool: REMARKS.filed });
}

// --- Main -----------------------------------------------------------------------------

function readStored() {
    try {
        return JSON.parse(fs.readFileSync(DATA_PATH, 'utf8').replace(/^﻿/, ''));
    } catch (e) {
        return null; // first run
    }
}

async function main() {
    const credentials = {
        clientId: process.env.SPOTIFY_CLIENT_ID,
        clientSecret: process.env.SPOTIFY_CLIENT_SECRET,
        refreshToken: process.env.SPOTIFY_REFRESH_TOKEN
    };
    if (!credentials.clientId || !credentials.clientSecret || !credentials.refreshToken) {
        console.error('Missing required environment variables: SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET, SPOTIFY_REFRESH_TOKEN');
        process.exit(NO_RETRY_EXIT_CODE);
    }

    const accessToken = await getAccessToken(credentials);
    const [artists, tracks] = await Promise.all([
        fetchTopItems(accessToken, 'artists', TOP_ARTISTS),
        fetchTopItems(accessToken, 'tracks', TOP_TRACKS)
    ]);

    const next = {
        topArtists: processArtists(artists),
        topTracks: processTracks(tracks),
        lastUpdated: new Date().toISOString()
    };
    const message = describeChange(readStored(), next, lastSaid('spotify'));

    fs.writeFileSync(DATA_PATH, JSON.stringify(next, null, 2) + '\n');
    console.log(`Saved ${next.topArtists.length} artists and ${next.topTracks.length} tracks`);
    console.log(message);
    if (process.env.GITHUB_OUTPUT) {
        fs.appendFileSync(process.env.GITHUB_OUTPUT, `message=${message}\n`);
    }
}

if (require.main === module) {
    main().catch(error => {
        console.error(error.message);
        process.exit(error instanceof NoRetryError ? NO_RETRY_EXIT_CODE : 1);
    });
}

module.exports = { NoRetryError, REMARKS, describeChange, formatDuration, isRefusal, processArtists, processTracks, spotifyJson };
