/**
 * Fetches what I'm watching from Trakt and writes data/watching.json for the
 * Videos folder on the desktop (js/watching.js):
 *
 *  - inProgress: up to three shows I've started but not finished, newest
 *                first, leaving out any I haven't touched for three months
 *  - previous:  the show I finished most recently
 *  - movies:    the last few movies I watched, newest first
 *
 * Reads the public Trakt profile with only a client ID. No OAuth, so there
 * are no expiring tokens for the workflow to rotate. Posters come from TMDB,
 * because Trakt doesn't allow hotlinking its images.
 *
 * The file is only written when something changed, so a quiet run doesn't
 * commit (and redeploy) the site. Any API failure exits non-zero before
 * writing, so the site keeps showing the last good data.
 *
 * Usage: TRAKT_CLIENT_ID=... TMDB_READ_TOKEN=... node .github/scripts/watching-fetcher.js
 */

const fs = require('fs');
const path = require('path');
const { lastSaid, subject } = require('./alfred-voice.js');

const TRAKT_USER = 'andrez-smit';
const TRAKT_API = 'https://api.trakt.tv';
const TMDB_API = 'https://api.themoviedb.org/3';
const DATA_PATH = path.join(__dirname, '..', '..', 'data', 'watching.json');
const MOVIE_COUNT = 3;
// We often have more than one series on the go. Past this many it stops
// being "what I'm watching" and becomes a backlog.
const IN_PROGRESS_COUNT = 3;
// A show I haven't touched for this long is one I gave up on, not one I'm watching
const IN_PROGRESS_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;
// History has one entry per viewing, so fetch extra to find enough different movies
const MOVIE_HISTORY_LIMIT = 20;

// Trakt requires a User-Agent naming the app; Node's default ("node") gets a 403
const USER_AGENT = 'watchstack/1.0 (+https://andresmit.co.za)';

// --- API clients -------------------------------------------------------------

// The start of the response body says why a call failed (e.g. a blocked request)
async function failure(label, response) {
    const body = (await response.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200);
    return new Error(`${label} failed: ${response.status} ${response.statusText}${body ? ` - ${body}` : ''}`);
}

async function getJson(url, headers) {
    const response = await fetch(url, { headers });
    if (!response.ok) throw await failure(`GET ${url}`, response);
    return { body: await response.json(), headers: response.headers };
}

function createTraktClient(clientId) {
    const headers = {
        'content-type': 'application/json',
        'user-agent': USER_AGENT,
        'trakt-api-version': '2',
        'trakt-api-key': clientId
    };

    async function get(pathname) {
        return (await getJson(`${TRAKT_API}${pathname}`, headers)).body;
    }

    // Follows X-Pagination-Page-Count and deep-merges each page's object
    async function getAllPages(pathname) {
        const separator = pathname.includes('?') ? '&' : '?';
        let merged = {};
        for (let page = 1; ; page++) {
            const { body, headers: responseHeaders } =
                await getJson(`${TRAKT_API}${pathname}${separator}page=${page}&limit=100`, headers);
            merged = mergeDeep(merged, body);
            const pageCount = Number(responseHeaders.get('x-pagination-page-count')) || 1;
            if (page >= pageCount) return merged;
        }
    }

    return { get, getAllPages };
}

function createTmdbClient(token) {
    const headers = { authorization: `Bearer ${token}`, accept: 'application/json', 'user-agent': USER_AGENT };

    // kind is 'tv' or 'movie'. A title TMDB doesn't know just has no poster.
    return async function posterFor(kind, tmdbId) {
        if (!tmdbId) return null;
        const response = await fetch(`${TMDB_API}/${kind}/${tmdbId}`, { headers });
        if (response.status === 404) return null;
        if (!response.ok) throw await failure(`TMDB ${kind}/${tmdbId}`, response);
        return (await response.json()).poster_path || null;
    };
}

// --- Deriving what to show -------------------------------------------------------

function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function mergeDeep(target, source) {
    const result = { ...target };
    for (const [key, value] of Object.entries(source || {})) {
        result[key] = isPlainObject(value) && isPlainObject(result[key]) ? mergeDeep(result[key], value) : value;
    }
    return result;
}

/**
 * `watched/shows?extended=min` maps show ID -> season ID -> episode ID ->
 * watch times. (The full response is documented to include seasons, but
 * Trakt leaves them out.) Returns show Trakt ID -> episodes watched.
 */
function countWatchedEpisodes(minimal) {
    if (!isPlainObject(minimal)) throw new Error('Unexpected Trakt response for watched/shows?extended=min');
    const counts = {};
    for (const [showId, seasons] of Object.entries(minimal)) {
        counts[showId] = Object.values(seasons || {})
            .reduce((total, episodes) => total + Object.keys(episodes || {}).length, 0);
    }
    return counts;
}

/**
 * A show is finished when I've watched every aired episode. It also stays
 * finished if it's the show I last recorded as finished and I haven't watched
 * anything of it since. Otherwise a returning series would flip back to "in
 * progress" the day its next season airs.
 */
function isFinished(entry, watchedCounts, stored) {
    const aired = entry.show.aired_episodes || 0;
    if (aired > 0 && (watchedCounts[entry.show.ids.trakt] || 0) >= aired) return true;

    const storedPrevious = stored && stored.previous;
    return !!storedPrevious &&
        storedPrevious.traktId === entry.show.ids.trakt &&
        storedPrevious.finishedAt === entry.last_watched_at;
}

/**
 * Picks the Trakt watched/shows entries for the in-progress list (newest
 * first) and the previous slot. `now` is a timestamp in milliseconds.
 */
function pickShows(watchedShows, watchedCounts, stored, now) {
    if (!Array.isArray(watchedShows)) throw new Error('Unexpected Trakt response for watched/shows');

    const byRecent = watchedShows
        .filter(entry => entry && entry.show && entry.show.ids && entry.last_watched_at)
        .sort((a, b) => Date.parse(b.last_watched_at) - Date.parse(a.last_watched_at));

    const since = now - IN_PROGRESS_DAYS * DAY_MS;
    const inProgress = byRecent
        .filter(entry => Date.parse(entry.last_watched_at) >= since && !isFinished(entry, watchedCounts, stored))
        .slice(0, IN_PROGRESS_COUNT);
    const previous = byRecent.find(entry => isFinished(entry, watchedCounts, stored)) || null;
    return { inProgress, previous };
}

/** The most recent viewing of each of the last `count` different movies, newest first */
function latestDistinctMovies(history, count) {
    const seen = new Set();
    return history
        .filter(entry => entry && entry.movie && entry.movie.ids && entry.watched_at)
        .sort((a, b) => Date.parse(b.watched_at) - Date.parse(a.watched_at))
        .filter(entry => !seen.has(entry.movie.ids.trakt) && seen.add(entry.movie.ids.trakt))
        .slice(0, count);
}

// Reuse the poster I already have for the same title, so a normal run makes no
// TMDB calls. `storedItems` is every stored item of the same kind.
async function posterFor(posterLookup, kind, tmdbId, storedItems) {
    if (!tmdbId) return null;
    const storedItem = storedItems.find(item => item && item.tmdbId === tmdbId && item.poster);
    return storedItem ? storedItem.poster : posterLookup(kind, tmdbId);
}

function showFields(show) {
    return {
        title: show.title,
        year: show.year || null,
        traktId: show.ids.trakt,
        tmdbId: show.ids.tmdb || null,
        slug: show.ids.slug || null
    };
}

/** Everything the Videos folder shows, from Trakt and TMDB */
async function collectWatching({ trakt, posterLookup, stored, now = Date.now() }) {
    const user = `/users/${TRAKT_USER}`;
    const [watchedShows, minimal, movieHistory] = await Promise.all([
        trakt.get(`${user}/watched/shows?extended=full`),
        trakt.getAllPages(`${user}/watched/shows?extended=min`),
        trakt.get(`${user}/history/movies?limit=${MOVIE_HISTORY_LIMIT}&extended=full`)
    ]);

    const watchedCounts = countWatchedEpisodes(minimal);
    const picked = pickShows(watchedShows, watchedCounts, stored, now);
    const before = slots(stored);
    // A show moving from in progress to finished keeps its poster
    const storedShows = [...before.inProgress, before.previous];

    const inProgress = await Promise.all(picked.inProgress.map(async entry => {
        const show = entry.show;
        const [latest] = await trakt.get(`${user}/history/shows/${show.ids.trakt}?limit=1`);
        const episode = latest && latest.episode;
        return {
            ...showFields(show),
            poster: await posterFor(posterLookup, 'tv', show.ids.tmdb, storedShows),
            episode: episode ? { season: episode.season, number: episode.number, title: episode.title || null } : null,
            watched: watchedCounts[show.ids.trakt] || 0,
            aired: show.aired_episodes || 0,
            lastWatchedAt: entry.last_watched_at
        };
    }));

    let previous = null;
    if (picked.previous) {
        const show = picked.previous.show;
        previous = {
            ...showFields(show),
            poster: await posterFor(posterLookup, 'tv', show.ids.tmdb, storedShows),
            episodes: watchedCounts[show.ids.trakt] || show.aired_episodes || 0,
            finishedAt: picked.previous.last_watched_at
        };
    }

    if (!Array.isArray(movieHistory)) throw new Error('Unexpected Trakt response for history/movies');
    const movies = [];
    for (const entry of latestDistinctMovies(movieHistory, MOVIE_COUNT)) {
        const movie = entry.movie;
        movies.push({
            title: movie.title,
            year: movie.year || null,
            traktId: movie.ids.trakt,
            tmdbId: movie.ids.tmdb || null,
            slug: movie.ids.slug || null,
            runtime: movie.runtime || null,
            poster: await posterFor(posterLookup, 'movie', movie.ids.tmdb, before.movies),
            watchedAt: entry.watched_at
        });
    }

    return { inProgress, previous, movies };
}

// --- Change detection ------------------------------------------------------------

function slots(data) {
    const list = key => (data && Array.isArray(data[key])) ? data[key].filter(Boolean) : [];
    return {
        inProgress: list('inProgress'),
        previous: (data && data.previous) || null,
        movies: list('movies')
    };
}

function episodeCode(episode) {
    return episode ? ` S${episode.season}E${String(episode.number).padStart(2, '0')}` : '';
}

// --- Alfred's remarks (alfred-voice.js picks one) ---------------------------------

const REMARKS = {
    finished: {
        lines: [
            'Filed under read-only, sir.',
            'I have moved it to the archive.',
            'A clean finish, sir. The shelf awaits a successor.',
            ({ total }) => total ? `All ${total} episodes, sir. I have dusted the shelf.` : 'I have dusted the shelf, sir.',
            'Concluded. I shan\'t ask what comes next, sir. I suspect you know.'
        ],
        nods: [
            'I had hoped to see you at a café in Florence, sir. The sofa will do.'
        ]
    },
    movie: {
        lines: [
            'I trust the popcorn held up, sir.',
            'I have put the cushions back.',
            'A single sitting, sir. Very disciplined.',
            ({ runtime }) => runtime ? `${runtime} minutes, sir. I kept the kettle warm.` : 'I kept the kettle warm, sir.'
        ],
        nods: [
            'Some men just want to watch the world burn, sir. Others, films.'
        ]
    },
    rewatched: {
        lines: [
            'I shan\'t say a word, sir.',
            'Some things bear repeating, I gather.',
            'Back to a familiar cave, sir.'
        ],
        nods: [
            'Why do we watch it again, sir? So we can catch what we missed.'
        ]
    },
    started: {
        lines: [
            'A new series, sir? I shall fetch the popcorn.',
            'I have made room on the shelf.',
            ({ aired }) => aired ? `${aired} episodes so far, sir. I shall clear the diary.` : 'I shall clear the diary, sir.',
            ({ onTheGo }) => onTheGo > 1 ? `That makes ${onTheGo} on the go, sir. I am keeping a list.` : 'Just the one on the go, sir. How orderly.'
        ],
        nods: [
            'Why do we start new series, sir? So we can learn to finish them.'
        ]
    },
    // Watching more of a show: what he says depends on where it has got to
    nearlyDone: {
        lines: [
            ({ left }) => `${left === 1 ? 'One' : 'Two'} left, sir. I shall have the archive ready.`,
            ({ left }) => `${left === 1 ? 'The last one' : 'Two'} to go. I shan't make plans for the evening.`
        ]
    },
    halfway: {
        lines: [
            'Halfway, sir. I shan\'t say which half was better.',
            'The halfway mark, sir. I have noted it.'
        ]
    },
    newSeason: {
        lines: [
            ({ season }) => `Into season ${season}, sir. I have restocked the biscuits.`,
            ({ season }) => `Season ${season} begins. The story goes on, I gather.`
        ],
        nods: [
            ({ season }) => `You either die a hero, sir, or live long enough to see season ${season}.`
        ]
    },
    binge: {
        lines: [
            ({ episodes }) => `${episodes} episodes since my last report. Just one more, I presume?`,
            ({ episodes }) => `${episodes} in a row, sir. I have stopped counting the "just one more"s.`,
            ({ episodes }) => `${episodes} episodes. I took the liberty of bringing a blanket.`
        ],
        nods: [
            'It is not who you are underneath, sir. It is what you binge.'
        ]
    },
    watched: {
        lines: [
            'Just one more, I presume?',
            'I shall keep the kettle on.',
            'I have marked the page, sir.',
            'Progress, sir. Steady progress.',
            'The story continues, I gather.'
        ],
        nods: [
            'Why do we watch one more, sir? So we can learn to watch another.',
            'Endure, sir. The next episode will not watch itself.'
        ]
    },
    tidied: {
        lines: [
            'I shan\'t pry, sir.',
            'Some things are best left on the shelf.'
        ],
        nods: [
            'Not the show the evening deserved, sir, I take it.'
        ]
    }
};

// Where a show has got to since last time, to pick the remarks to match
function showProgress(before, after) {
    const count = show => Number.isFinite(show.watched) ? show.watched : null;
    const episodes = count(after) !== null && count(before) !== null ? count(after) - count(before) : null;
    const left = count(after) !== null && Number.isFinite(after.aired) ? after.aired - count(after) : null;
    const season = after.episode && after.episode.season;
    const newSeason = !!(season && before.episode && season > before.episode.season);
    const halfway = !!(left !== null && episodes > 0 && count(after) * 2 >= after.aired && count(before) * 2 < after.aired);

    if (left === 1 || left === 2) return ['nearlyDone', { left }];
    if (episodes >= 3) return ['binge', { episodes }];
    if (newSeason) return ['newSeason', { season }];
    if (halfway) return ['halfway', {}];
    return ['watched', {}];
}

/**
 * An in-character commit message for what changed, or null when nothing did.
 * `lastSaid` is Alfred's last subject for this data (his ledger keeps it), so
 * he doesn't repeat a remark. He commits the coffee stats too
 * (generate-commit-message.js).
 */
function describeChange(stored, next, lastSaid = '') {
    const before = slots(stored);
    const after = slots(next);
    if (JSON.stringify(before) === JSON.stringify(after)) return null;

    const sameTitle = (a, b) => !!a && !!b && a.traktId === b.traktId;
    const started = after.inProgress.find(show => !before.inProgress.some(old => sameTitle(old, show)));
    // The newest show in progress, if I've watched more of it since last time
    const latest = after.inProgress[0];
    const latestBefore = latest && before.inProgress.find(old => sameTitle(old, latest));
    const watchedMore = latestBefore && latestBefore.lastWatchedAt !== latest.lastWatchedAt;
    const movie = after.movies[0];


    if (after.previous && !sameTitle(before.previous, after.previous)) {
        const show = after.previous;
        return subject('📼', `${show.title} finished`, {
            seed: `finished:${show.traktId}:${show.finishedAt}`, lastSaid, pool: REMARKS.finished, context: { total: show.episodes }
        });
    }
    if (movie && (!sameTitle(before.movies[0], movie) || before.movies[0].watchedAt !== movie.watchedAt)) {
        const choice = { seed: `movie:${movie.traktId}:${movie.watchedAt}`, lastSaid };
        // The same movie at the top again, watched later: a rewatch
        if (sameTitle(before.movies[0], movie)) {
            return subject('🎬', `${movie.title} watched again`, { ...choice, pool: REMARKS.rewatched });
        }
        return subject('🎬', `${movie.title} watched`, { ...choice, pool: REMARKS.movie, context: { runtime: movie.runtime } });
    }
    if (started) {
        return subject('📼', `Now showing: ${started.title}`, {
            seed: `started:${started.traktId}:${started.lastWatchedAt}`, lastSaid, pool: REMARKS.started,
            context: { aired: started.aired, onTheGo: after.inProgress.length }
        });
    }
    if (watchedMore) {
        const [kind, context] = showProgress(latestBefore, latest);
        return subject('📼', `${latest.title}${episodeCode(latest.episode)} watched`, {
            seed: `watched:${latest.traktId}:${latest.lastWatchedAt}`, lastSaid, pool: REMARKS[kind], context
        });
    }
    return subject('📼', 'The Videos folder has been tidied', {
        seed: `tidied:${after.inProgress.map(show => show.traktId).join(',')}`, lastSaid, pool: REMARKS.tidied
    });
}

// --- Main ----------------------------------------------------------------------------

function readStored() {
    try {
        return JSON.parse(fs.readFileSync(DATA_PATH, 'utf8').replace(/^﻿/, ''));
    } catch (e) {
        return null; // first run
    }
}

async function main() {
    const clientId = process.env.TRAKT_CLIENT_ID;
    const tmdbToken = process.env.TMDB_READ_TOKEN;
    if (!clientId || !tmdbToken) {
        console.error('Missing required environment variables: TRAKT_CLIENT_ID, TMDB_READ_TOKEN');
        process.exit(1);
    }

    const stored = readStored();
    const next = await collectWatching({
        trakt: createTraktClient(clientId),
        posterLookup: createTmdbClient(tmdbToken),
        stored
    });

    const message = describeChange(stored, next, lastSaid('watching'));
    if (!message) {
        console.log('No changes');
        return;
    }

    fs.writeFileSync(DATA_PATH, JSON.stringify({ lastUpdated: new Date().toISOString(), ...next }, null, 2) + '\n');
    console.log(message);
    if (process.env.GITHUB_OUTPUT) {
        fs.appendFileSync(process.env.GITHUB_OUTPUT, `message=${message}\n`);
    }
}

if (require.main === module) {
    main().catch(error => {
        console.error(error.message);
        process.exit(1);
    });
}

module.exports = { REMARKS, collectWatching, countWatchedEpisodes, describeChange, latestDistinctMovies, mergeDeep, pickShows };
