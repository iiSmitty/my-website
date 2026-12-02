const { test } = require('node:test');
const assert = require('node:assert/strict');
const { REMARKS, collectWatching, countWatchedEpisodes, describeChange, latestDistinctMovies, mergeDeep, pickShows } = require('../watching-fetcher.js');
const { assertSays } = require('./alfred-says.js');

// Shapes match what Trakt actually returns for andrez-smit (October 2026)

function watchedShow(traktId, title, aired, lastWatchedAt, tmdb = traktId + 1000) {
    return {
        plays: 1,
        last_watched_at: lastWatchedAt,
        last_updated_at: lastWatchedAt,
        reset_at: null,
        show: { title, year: 2004, aired_episodes: aired, network: 'FOX', ids: { trakt: traktId, slug: title.toLowerCase(), tmdb } }
    };
}

// show ID -> season ID -> episode ID -> watch times, n episodes in one season
function minimalFor(entries) {
    const minimal = {};
    for (const [showId, episodes] of Object.entries(entries)) {
        const season = {};
        for (let i = 1; i <= episodes; i++) season[`${showId}0${i}`] = ['2026-10-01T14:45:00.000Z'];
        minimal[showId] = { [`${showId}9`]: season };
    }
    return minimal;
}

const NOW = Date.parse('2026-11-10T12:00:00.000Z');
const HOUSE = watchedShow(1399, 'House', 177, '2026-10-02T12:42:00.000Z');
const REACHER = watchedShow(2400, 'Reacher', 32, '2026-09-16T19:00:00.000Z');
const ABANDONED = watchedShow(3000, 'Lost', 121, '2025-01-01T19:00:00.000Z');
const TRAITORS = watchedShow(4000, 'The Celebrity Traitors', 19, '2026-11-09T17:59:00.000Z');
const SEVERANCE = watchedShow(5000, 'Severance', 19, '2026-10-20T20:00:00.000Z');

function fakeTrakt({ shows, minimal, movies = [], history = {} }) {
    const calls = [];
    return {
        calls,
        async get(pathname) {
            calls.push(pathname);
            if (pathname.includes('/watched/shows?extended=full')) return shows;
            if (pathname.includes('/history/movies')) return movies;
            const showHistory = pathname.match(/\/history\/shows\/(\d+)/);
            if (showHistory) return history[showHistory[1]] || [];
            throw new Error(`Unexpected call ${pathname}`);
        },
        async getAllPages(pathname) {
            calls.push(pathname);
            return minimal;
        }
    };
}

function fakePosters() {
    const calls = [];
    const lookup = async (kind, id) => {
        calls.push(`${kind}/${id}`);
        return `/${kind}-${id}.jpg`;
    };
    lookup.calls = calls;
    return lookup;
}

test('counts watched episodes per show across seasons', () => {
    const minimal = {
        1399: { 4016: { 74343: ['a'], 74344: ['b'] }, 4017: { 74400: ['c', 'd'] } },
        2400: {}
    };
    assert.deepEqual(countWatchedEpisodes(minimal), { 1399: 3, 2400: 0 });
    assert.throws(() => countWatchedEpisodes([]), /Unexpected Trakt response/);
});

test('merges paged responses without losing episodes of a show split across pages', () => {
    const merged = mergeDeep({ 1: { 10: { 100: ['a'] } } }, { 1: { 10: { 101: ['b'] } }, 2: { 20: {} } });
    assert.deepEqual(merged, { 1: { 10: { 100: ['a'], 101: ['b'] } }, 2: { 20: {} } });
});

const titles = entries => entries.map(entry => entry.show.title);

test('unfinished shows are in progress, newest first, and the latest finished one is previous', () => {
    const counts = { 1399: 31, 2400: 32, 4000: 10 };
    const { inProgress, previous } = pickShows([REACHER, HOUSE, TRAITORS], counts, null, NOW);
    assert.deepEqual(titles(inProgress), ['The Celebrity Traitors', 'House']);
    assert.equal(previous.show.title, 'Reacher');
});

test('at most three shows are in progress', () => {
    const slowHorses = watchedShow(6000, 'Slow Horses', 30, '2026-10-01T20:00:00.000Z');
    const counts = { 1399: 31, 4000: 10, 5000: 10, 6000: 5 };
    const { inProgress } = pickShows([slowHorses, HOUSE, SEVERANCE, TRAITORS], counts, null, NOW);
    assert.deepEqual(titles(inProgress), ['The Celebrity Traitors', 'Severance', 'House']);
});

test('a show left alone for three months is no longer in progress', () => {
    const counts = { 1399: 31, 3000: 10 };
    // House was last watched 39 days before NOW, Lost almost two years
    assert.deepEqual(titles(pickShows([ABANDONED, HOUSE], counts, null, NOW).inProgress), ['House']);

    const later = Date.parse('2027-01-01T12:00:00.000Z');
    assert.deepEqual(pickShows([ABANDONED, HOUSE], counts, null, later).inProgress, []);
});

test('finishing a show moves it to previous and leaves the others in progress', () => {
    const counts = { 1399: 31, 4000: 19 };
    const { inProgress, previous } = pickShows([HOUSE, TRAITORS], counts, null, NOW);
    assert.deepEqual(titles(inProgress), ['House']);
    assert.equal(previous.show.title, 'The Celebrity Traitors');

    const { inProgress: none } = pickShows([TRAITORS], counts, null, NOW);
    assert.deepEqual(none, []);
});

test('a finished show stays finished when its next season airs', () => {
    // Reacher gained 8 aired episodes, but I haven't watched any of them
    const reacherS5 = watchedShow(2400, 'Reacher', 40, '2026-09-16T19:00:00.000Z');
    const stored = { previous: { traktId: 2400, finishedAt: '2026-09-16T19:00:00.000Z' } };
    const { inProgress, previous } = pickShows([reacherS5], { 2400: 32 }, stored, NOW);
    assert.deepEqual(inProgress, []);
    assert.equal(previous.show.title, 'Reacher');

    // Once I start season 5 it's in progress again
    const watchingS5 = watchedShow(2400, 'Reacher', 40, '2026-11-01T19:00:00.000Z');
    const restarted = pickShows([watchingS5], { 2400: 33 }, stored, NOW);
    assert.deepEqual(titles(restarted.inProgress), ['Reacher']);
    assert.equal(restarted.previous, null);
});

test('rejects a watched/shows response that is not a list', () => {
    assert.throws(() => pickShows({ error: 'nope' }, {}, null, NOW), /Unexpected Trakt response/);
});

test('collects every slot with episode details and posters', async () => {
    const trakt = fakeTrakt({
        shows: [REACHER, HOUSE, TRAITORS],
        minimal: minimalFor({ 1399: 31, 2400: 32, 4000: 10 }),
        movies: [{ watched_at: '2026-09-20T18:00:00.000Z', movie: { title: 'Dune: Part Two', year: 2024, runtime: 166, ids: { trakt: 500, slug: 'dune-part-two-2024', tmdb: 693134 } } }],
        history: {
            1399: [{ episode: { season: 2, number: 9, title: 'Deception' } }],
            4000: [{ episode: { season: 2, number: 9, title: 'Episode 9' } }]
        }
    });
    const posterLookup = fakePosters();

    const data = await collectWatching({ trakt, posterLookup, stored: null, now: NOW });

    assert.deepEqual(data.inProgress, [{
        title: 'The Celebrity Traitors', year: 2004, traktId: 4000, tmdbId: 5000, slug: 'the celebrity traitors',
        poster: '/tv-5000.jpg',
        episode: { season: 2, number: 9, title: 'Episode 9' },
        watched: 10, aired: 19, lastWatchedAt: '2026-11-09T17:59:00.000Z'
    }, {
        title: 'House', year: 2004, traktId: 1399, tmdbId: 2399, slug: 'house',
        poster: '/tv-2399.jpg',
        episode: { season: 2, number: 9, title: 'Deception' },
        watched: 31, aired: 177, lastWatchedAt: '2026-10-02T12:42:00.000Z'
    }]);
    assert.deepEqual(data.previous, {
        title: 'Reacher', year: 2004, traktId: 2400, tmdbId: 3400, slug: 'reacher',
        poster: '/tv-3400.jpg', episodes: 32, finishedAt: '2026-09-16T19:00:00.000Z'
    });
    assert.deepEqual(data.movies, [{
        title: 'Dune: Part Two', year: 2024, traktId: 500, tmdbId: 693134, slug: 'dune-part-two-2024',
        runtime: 166, poster: '/movie-693134.jpg', watchedAt: '2026-09-20T18:00:00.000Z'
    }]);
});

test('reuses stored posters instead of asking TMDB again', async () => {
    const trakt = fakeTrakt({ shows: [REACHER, HOUSE], minimal: minimalFor({ 1399: 31, 2400: 32 }) });
    const posterLookup = fakePosters();
    const stored = {
        inProgress: [{ tmdbId: 2399, poster: '/house.jpg' }],
        previous: { tmdbId: 3400, poster: '/reacher.jpg', traktId: 2400, finishedAt: REACHER.last_watched_at }
    };

    const data = await collectWatching({ trakt, posterLookup, stored, now: NOW });

    assert.equal(data.inProgress[0].poster, '/house.jpg');
    assert.equal(data.previous.poster, '/reacher.jpg');
    assert.deepEqual(posterLookup.calls, []);
});

test('a show that was in progress keeps its poster when it finishes', async () => {
    const trakt = fakeTrakt({ shows: [HOUSE], minimal: minimalFor({ 1399: 177 }) });
    const posterLookup = fakePosters();
    const stored = { inProgress: [{ tmdbId: 2399, poster: '/house.jpg' }] };

    const data = await collectWatching({ trakt, posterLookup, stored, now: NOW });

    assert.deepEqual(data.inProgress, []);
    assert.equal(data.previous.poster, '/house.jpg');
    assert.deepEqual(posterLookup.calls, []);
});

test('an empty profile gives empty slots', async () => {
    const trakt = fakeTrakt({ shows: [], minimal: {} });
    const data = await collectWatching({ trakt, posterLookup: fakePosters(), stored: null, now: NOW });
    assert.deepEqual(data, { inProgress: [], previous: null, movies: [] });
});

test('nothing changed means no commit', () => {
    const data = { inProgress: [{ traktId: 1, title: 'House' }], previous: null, movies: [] };
    assert.equal(describeChange({ lastUpdated: 'yesterday', ...data }, data), null);
});

test('describes what changed, in character', () => {
    const house = (number) => ({ traktId: 1399, title: 'House', episode: { season: 2, number }, lastWatchedAt: `day ${number}` });
    const severance = { traktId: 7, title: 'Severance', lastWatchedAt: 'a', aired: 19 };
    const reacher = { traktId: 2400, title: 'Reacher', episodes: 24 };
    const dune = { traktId: 500, title: 'Dune: Part Two', watchedAt: 'a', runtime: 166 };

    assertSays(describeChange({ inProgress: [house(9)] }, { inProgress: [house(10)] }),
        '📼', 'House S2E10 watched', REMARKS.watched);
    assertSays(describeChange({ inProgress: [house(9)] }, { inProgress: [severance, house(9)] }),
        '📼', 'Now showing: Severance', REMARKS.started, { aired: 19, onTheGo: 2 });
    // Going back to a show I'd paused: it moves to the top
    assertSays(describeChange({ inProgress: [severance, house(9)] }, { inProgress: [house(10), severance] }),
        '📼', 'House S2E10 watched', REMARKS.watched);
    assertSays(describeChange({ inProgress: [reacher] }, { previous: reacher }),
        '📼', 'Reacher finished', REMARKS.finished, { total: 24 });
    assertSays(describeChange({}, { movies: [dune] }),
        '🎬', 'Dune: Part Two watched', REMARKS.movie, { runtime: 166 });
    assertSays(describeChange({ movies: [dune] }, { movies: [{ ...dune, watchedAt: 'b' }] }),
        '🎬', 'Dune: Part Two watched again', REMARKS.rewatched);
    assert.match(describeChange({}, { inProgress: [{ traktId: 1, title: 'Line\nbreak' }] }), /^📼 Now showing: Line break\. [^\n]+$/);
    // A show I gave up on drops off with nothing new watched
    assertSays(describeChange({ inProgress: [severance, house(9)] }, { inProgress: [severance] }),
        '📼', 'The Videos folder has been tidied', REMARKS.tidied);
});

test('the remark fits where the show has got to', () => {
    const show = (season, number, watched, lastWatchedAt, aired = 100) =>
        ({ traktId: 1399, title: 'House', episode: { season, number }, watched, aired, lastWatchedAt });
    const said = (before, after) => describeChange({ inProgress: [before] }, { inProgress: [after] });

    assertSays(said(show(3, 17, 61, 'a'), show(3, 21, 65, 'b')), '📼', 'House S3E21 watched', REMARKS.binge, { episodes: 4 });
    assertSays(said(show(3, 22, 66, 'a'), show(4, 1, 67, 'b')), '📼', 'House S4E01 watched', REMARKS.newSeason, { season: 4 });
    assertSays(said(show(3, 22, 49, 'a'), show(3, 23, 50, 'b')), '📼', 'House S3E23 watched', REMARKS.halfway);
    assertSays(said(show(8, 20, 97, 'a'), show(8, 21, 98, 'b')), '📼', 'House S8E21 watched', REMARKS.nearlyDone, { left: 2 });
    assertSays(said(show(8, 21, 98, 'a'), show(8, 22, 99, 'b')), '📼', 'House S8E22 watched', REMARKS.nearlyDone, { left: 1 });
    // Without episode counts (older data) it falls back to the everyday remarks
    const bare = (number, lastWatchedAt) => ({ traktId: 1399, title: 'House', episode: { season: 3, number }, lastWatchedAt });
    assertSays(said(bare(1, 'a'), bare(2, 'b')), '📼', 'House S3E02 watched', REMARKS.watched);
});

function viewing(traktId, title, watchedAt) {
    return { watched_at: watchedAt, movie: { title, year: 2000, ids: { trakt: traktId, tmdb: traktId + 1000 } } };
}

test('the last three different movies, newest first, with a rewatch counted once', () => {
    const history = [
        viewing(1, 'Alien', '2026-09-01T19:00:00.000Z'),
        viewing(2, 'Heat', '2026-09-30T19:00:00.000Z'),
        viewing(1, 'Alien', '2026-09-28T19:00:00.000Z'),
        viewing(3, 'Jaws', '2026-09-20T19:00:00.000Z'),
        viewing(4, 'Up', '2026-08-01T19:00:00.000Z')
    ];
    const picked = latestDistinctMovies(history, 3);
    assert.deepEqual(picked.map(entry => entry.movie.title), ['Heat', 'Alien', 'Jaws']);
    // The rewatch keeps its latest date
    assert.equal(picked[1].watched_at, '2026-09-28T19:00:00.000Z');
});

test('reuses each stored movie poster by TMDB ID', async () => {
    const trakt = fakeTrakt({
        shows: [],
        minimal: {},
        movies: [viewing(2, 'Heat', '2026-09-30T19:00:00.000Z'), viewing(1, 'Alien', '2026-09-28T19:00:00.000Z')]
    });
    const posterLookup = fakePosters();
    const stored = { movies: [{ tmdbId: 1001, poster: '/alien.jpg' }] };

    const data = await collectWatching({ trakt, posterLookup, stored });

    assert.deepEqual(data.movies.map(movie => movie.poster), ['/movie-1002.jpg', '/alien.jpg']);
    assert.deepEqual(posterLookup.calls, ['movie/1002']);
});

test('the commit message names the newest movie', () => {
    const heat = { traktId: 2, title: 'Heat', watchedAt: 'b' };
    const alien = { traktId: 1, title: 'Alien', watchedAt: 'a' };
    assertSays(describeChange({ movies: [alien] }, { movies: [heat, alien] }), '🎬', 'Heat watched', REMARKS.movie);
});
