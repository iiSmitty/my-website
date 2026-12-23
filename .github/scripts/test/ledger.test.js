const { test } = require('node:test');
const assert = require('node:assert/strict');
const { record, composeMessage, emptyLedger, ordinal, monthKey } = require('../ledger.js');

const DAY = 24 * 60 * 60 * 1000;
const at = iso => Date.parse(iso);

// Shapes match data/coffee-stats.json, watching.json, sponsors.json, spotify-data.json and strava-pbs.json (November 2026)
function coffee(visits, lastVisitAt, extra = {}) {
    return { totalSiteVisits: visits, currentBalance: visits % 10, freeBeveragesRedeemed: 31, freeBeveragesAvailable: 1, lastVisitAt, ...extra };
}

function show(traktId, title, watched, aired, lastWatchedAt) {
    return { title, traktId, episode: { season: 1, number: watched }, watched, aired, lastWatchedAt };
}

function body(message) {
    return message.split('\n\n')[1];
}

// --- the message ---

test('the message is the subject, one paragraph of remarks, then trailers', () => {
    assert.equal(
        composeMessage('☕ Card stamped.', ['One.', 'Two.'], [['Ledger', '162 visits'], ['Entry', '24']]),
        '☕ Card stamped.\n\nOne. Two.\n\nLedger: 162 visits\nEntry: 24\n'
    );
});

test('no remarks leaves just the subject and the trailers', () => {
    assert.equal(composeMessage('☕ Tidied.', [], [['Entry', '3']]), '☕ Tidied.\n\nEntry: 3\n');
});

test('text from outside stays on one line', () => {
    assert.equal(composeMessage('📼 A\nB watched.', [], [['Watching', 'Line\none 3/9']]), '📼 A B watched.\n\nWatching: Line one 3/9\n');
});

test('ordinals', () => {
    assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 101, 111].map(ordinal),
        ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '101st', '111th']);
});

test('months are SAST: 23:30 UTC on 31 October is November in Johannesburg', () => {
    assert.equal(monthKey(at('2026-10-31T23:30:00Z')), '2026-11');
});

// --- entries ---

test('the entry number runs across all sources', () => {
    const { ledger, message } = record('sponsors', {
        ledger: { entries: 2 }, before: null, after: { sponsors: [] }, now: at('2026-11-16T08:00:00Z'),
        subject: '☕ Tidied.', context: { entriesElsewhere: 20 },
    });
    assert.equal(ledger.entries, 3);
    assert.match(message, /\nEntry: 23\n$/);
});

test('every 50th entry, a word about himself comes first', () => {
    const { message } = record('sponsors', {
        ledger: { entries: 9 }, before: null, after: { sponsors: [] }, now: at('2026-11-16T08:00:00Z'),
        subject: '☕ Tidied.', context: { entriesElsewhere: 40 },
    });
    assert.equal(body(message), 'My 50th entry in this log, sir. I keep a copy.');
});

test('the ledger passed in is left alone', () => {
    const ledger = { entries: 1, visitsByMonth: { '2026-11': 1 }, longestGap: null };
    const copy = JSON.parse(JSON.stringify(ledger));
    record('coffee', {
        ledger, before: coffee(160, '2026-11-10T08:00:00Z'), after: coffee(161, '2026-11-14T08:00:00Z'),
        now: at('2026-11-14T08:00:00Z'), subject: 'x',
    });
    assert.deepEqual(ledger, copy);
});

test('a missing or partial ledger starts from empty', () => {
    const now = Date.parse('2026-12-02T08:00:00Z');
    const { ledger } = record('watching', { ledger: { entries: 4 }, before: null, after: {}, now, subject: 'x' });
    assert.deepEqual(ledger, { ...emptyLedger('watching'), entries: 5, lastSubject: 'x', lastEntryAt: '2026-12-02T08:00:00.000Z' });
});

test('the ledger remembers the subject, so the next one can avoid repeating it', () => {
    const { ledger } = record('coffee', { ledger: null, before: null, after: {}, now: Date.now(), subject: '☕ Card\nstamped, 2/10. Noted.' });
    assert.equal(ledger.lastSubject, '☕ Card stamped, 2/10. Noted.');
});

// --- vida ---

test('a free Vida: the month so far, the total, and a quiet notice closed', () => {
    const { ledger, message } = record('vida', {
        ledger: null, before: { days: { '2026-11-30': 3 } }, after: { days: { '2026-11-30': 3, '2026-12-21': 1, '2026-12-23': 1 } },
        now: at('2026-12-23T15:00:00Z'), subject: '☕ 2 free Vidas, 5 in all.', context: { quietNotice: 7 },
    });
    assert.equal(message, '☕ 2 free Vidas, 5 in all.\n\n2 free coffees in December so far. Normal service resumes, sir.\n\nCloses #7\n\nVida: 5 free\nEntry: 1\n');
    assert.equal(ledger.entries, 1);
});

test('a corrected Vida count is not a coffee', () => {
    const { message } = record('vida', {
        ledger: null, before: { days: { '2026-12-21': 2 } }, after: { days: {} },
        now: at('2026-12-23T15:00:00Z'), subject: 'x', context: { quietNotice: 7 },
    });
    assert.equal(message, 'x\n\nVida: 0 free\nEntry: 1\n');
});

// --- coffee ---

test('a visit: the month count, with the ledger and card as trailers', () => {
    const { ledger, message } = record('coffee', {
        ledger: { entries: 17, visitsByMonth: { '2026-11': 2 }, longestGap: { days: 30, endedAt: '2026-01-05T08:00:00Z' } },
        before: coffee(160, '2026-11-10T08:00:00Z'), after: coffee(161, '2026-11-14T08:00:00Z'),
        now: at('2026-11-14T08:00:00Z'), subject: '☕ A fresh visit logged — 1/10.', context: { entriesElsewhere: 5 },
    });
    assert.equal(message, '☕ A fresh visit logged — 1/10.\n\nThe 3rd visit this month.\n\nLedger: 161 visits, 31 free, 1 in reserve\nCard: 1/10\nEntry: 23\n');
    assert.equal(ledger.visitsByMonth['2026-11'], 3);
});

test('a visit after a week away is mentioned', () => {
    const { message } = record('coffee', {
        ledger: { visitsByMonth: {}, longestGap: { days: 30, endedAt: '2026-01-05T08:00:00Z' } },
        before: coffee(160, '2026-11-01T08:00:00Z'), after: coffee(161, '2026-11-12T09:00:00Z'),
        now: at('2026-11-12T09:00:00Z'), subject: 'x',
    });
    assert.equal(body(message), 'The first visit in 11 days. The 1st visit this month.');
});

test('the longest gap on record is noted and remembered', () => {
    const { ledger, message } = record('coffee', {
        ledger: { visitsByMonth: {}, longestGap: { days: 9, endedAt: '2026-01-05T08:00:00Z' } },
        before: coffee(160, '2026-10-20T08:00:00Z'), after: coffee(161, '2026-11-12T08:00:00Z'),
        now: at('2026-11-12T08:00:00Z'), subject: 'x',
    });
    assert.match(body(message), /^The first visit in 23 days, the longest gap in my records\./);
    assert.deepEqual(ledger.longestGap, { days: 23, endedAt: '2026-11-12T08:00:00.000Z' });
});

test('several visits in one report, and overtaking last month', () => {
    const { message } = record('coffee', {
        ledger: { visitsByMonth: { '2026-10': 5, '2026-11': 4 } },
        before: coffee(158, '2026-11-13T08:00:00Z'), after: coffee(160, '2026-11-14T08:00:00Z'),
        now: at('2026-11-14T08:00:00Z'), subject: 'x',
    });
    assert.equal(body(message), '2 visits since my last report. That makes 6 this month, already more than all of October.');
});

test('overtaking last month is only said once', () => {
    const { message } = record('coffee', {
        ledger: { visitsByMonth: { '2026-10': 5, '2026-11': 6 } },
        before: coffee(160, '2026-11-13T08:00:00Z'), after: coffee(161, '2026-11-14T08:00:00Z'),
        now: at('2026-11-14T08:00:00Z'), subject: 'x',
    });
    assert.equal(body(message), 'The 7th visit this month.');
});

test('a free cup redeemed without a visit adds no remark', () => {
    const { ledger, message } = record('coffee', {
        ledger: { visitsByMonth: { '2026-11': 2 } },
        before: coffee(161, '2026-11-14T08:00:00Z', { freeBeveragesRedeemed: 30, freeBeveragesAvailable: 2 }),
        after: coffee(161, '2026-11-14T08:00:00Z'),
        now: at('2026-11-15T08:00:00Z'), subject: '☕ Free coffee #31 acquired.',
    });
    assert.equal(message, '☕ Free coffee #31 acquired.\n\nLedger: 161 visits, 31 free, 1 in reserve\nCard: 1/10\nEntry: 1\n');
    assert.deepEqual(ledger.visitsByMonth, { '2026-11': 2 });
});

test('the very first data file is not a visit', () => {
    const { message } = record('coffee', { ledger: null, before: null, after: coffee(161), now: Date.now(), subject: 'x' });
    assert.equal(body(message).startsWith('Ledger:'), true);
});

// --- watching ---

const firstSeen = '2026-10-01T08:00:00.000Z';

test('episodes are counted from what the ledger last saw, per show', () => {
    const { ledger, message } = record('watching', {
        ledger: { shows: { 1399: { title: 'House', watched: 60, firstSeenAt: '2026-11-10T08:00:00Z', firstWatched: 60 } } },
        before: { inProgress: [show(1399, 'House', 60, 177, '2026-11-08T20:00:00Z')] },
        after: { inProgress: [show(1399, 'House', 62, 177, '2026-11-15T20:00:00Z')] },
        now: at('2026-11-16T02:00:00Z'), subject: '📼 House S3E16 watched.',
    });
    assert.equal(ledger.episodesByMonth['2026-11'], 2);
    assert.equal(ledger.shows[1399].watched, 62);
    assert.equal(message, '📼 House S3E16 watched.\n\n2 episodes this month so far.\n\nWatching: House 62/177\nEntry: 1\n');
});

test('a show that drops out of the list and comes back is not counted twice', () => {
    const ledger = { shows: { 1399: { title: 'House', watched: 62, firstSeenAt: firstSeen, firstWatched: 50 } }, episodesByMonth: { '2026-11': 2 } };
    const { ledger: next } = record('watching', {
        ledger, before: { inProgress: [] },
        after: { inProgress: [show(1399, 'House', 63, 177, '2026-11-20T20:00:00Z')] },
        now: at('2026-11-23T02:00:00Z'), subject: 'x',
    });
    assert.equal(next.episodesByMonth['2026-11'], 3);
});

test('episodes count in the month they were watched', () => {
    const { ledger } = record('watching', {
        ledger: { shows: { 1399: { title: 'House', watched: 60, firstSeenAt: firstSeen, firstWatched: 50 } } },
        before: {}, after: { inProgress: [show(1399, 'House', 61, 177, '2026-10-31T20:00:00Z')] },
        now: at('2026-11-02T02:00:00Z'), subject: 'x',
    });
    assert.deepEqual(ledger.episodesByMonth, { '2026-10': 1 });
});

test('a finished series counts its last episodes and adds to the tally', () => {
    const { ledger, message } = record('watching', {
        ledger: { seriesFinished: 1, shows: { 155536: { title: 'Reacher', watched: 30, firstSeenAt: firstSeen, firstWatched: 24 } } },
        before: { inProgress: [show(155536, 'Reacher', 30, 32, '2026-09-10T19:00:00Z')], previous: null },
        after: { inProgress: [], previous: { title: 'Reacher', traktId: 155536, episodes: 32, finishedAt: '2026-09-16T19:00:00Z' } },
        now: at('2026-09-21T02:00:00Z'), subject: '📼 Reacher finished.',
    });
    assert.equal(ledger.seriesFinished, 2);
    assert.equal(ledger.shows[155536], undefined);
    assert.deepEqual(ledger.episodesByMonth, { '2026-09': 2 });
    assert.equal(body(message), 'The 2nd series finished since I began keeping count. 2 episodes this month so far.');
});

test('a busy week, and no coffee to go with it', () => {
    const { message } = record('watching', {
        ledger: { shows: { 1399: { title: 'House', watched: 60, firstSeenAt: '2026-11-10T08:00:00Z', firstWatched: 60 } } },
        before: {}, after: { inProgress: [show(1399, 'House', 66, 177, '2026-11-15T20:00:00Z')] },
        now: at('2026-11-16T02:00:00Z'), subject: 'x', context: { coffee: { lastVisitAt: '2026-11-03T08:00:00Z' } },
    });
    assert.match(body(message), /^6 episodes since my last report, and no coffee since 3 November\./);
});

test('a busy week with recent coffee says nothing about coffee', () => {
    const { message } = record('watching', {
        ledger: { shows: { 1399: { title: 'House', watched: 60, firstSeenAt: '2026-11-10T08:00:00Z', firstWatched: 60 } } },
        before: {}, after: { inProgress: [show(1399, 'House', 66, 177, '2026-11-15T20:00:00Z')] },
        now: at('2026-11-16T02:00:00Z'), subject: 'x', context: { coffee: { lastVisitAt: '2026-11-14T08:00:00Z' } },
    });
    assert.match(body(message), /^6 episodes since my last report\. /);
});

test('a forecast once the ledger has watched a show long enough', () => {
    // 12 episodes in 6 weeks (2 a week), 115 to go: about 57 weeks
    const { message } = record('watching', {
        ledger: { shows: { 1399: { title: 'House', watched: 61, firstSeenAt: '2026-10-05T02:00:00Z', firstWatched: 50 } } },
        before: {}, after: { inProgress: [show(1399, 'House', 62, 177, '2026-11-15T20:00:00Z')] },
        now: at('2026-11-16T02:00:00Z'), subject: 'x',
    });
    assert.match(body(message), /^At the present rate, House concludes in December 2027\. I have pencilled it in\./);
});

test('no forecast from too little to go on', () => {
    const { message } = record('watching', {
        ledger: { shows: { 1399: { title: 'House', watched: 61, firstSeenAt: '2026-11-01T02:00:00Z', firstWatched: 50 } } },
        before: {}, after: { inProgress: [show(1399, 'House', 62, 177, '2026-11-15T20:00:00Z')] },
        now: at('2026-11-16T02:00:00Z'), subject: 'x',
    });
    assert.doesNotMatch(body(message), /present rate/);
});

test('a show seen for the first time is remembered from where it stands', () => {
    const { ledger } = record('watching', {
        ledger: null, before: {}, after: { inProgress: [show(285631, 'The Celebrity Traitors', 4, 9, '2026-11-15T20:00:00Z')] },
        now: at('2026-11-16T02:00:00Z'), subject: 'x',
    });
    assert.deepEqual(ledger.shows[285631], { title: 'The Celebrity Traitors', watched: 4, firstSeenAt: '2026-11-16T02:00:00.000Z', firstWatched: 4 });
});

// --- sponsors ---

test('another coffee from a patron', () => {
    const { message } = record('sponsors', {
        ledger: null, before: { sponsors: [{ login: 'a', coffees: 2 }] }, after: { sponsors: [{ login: 'a', coffees: 3 }] },
        now: Date.now(), subject: '☕ Another round.', context: { coffee: { freeBeveragesRedeemed: 31 } },
    });
    assert.equal(message, '☕ Another round.\n\nThat makes 3 coffees from patrons in all.\n\nPatrons: 1, 3 coffees stood\nEntry: 1\n');
});

test('patrons overtaking the loyalty card is noted once', () => {
    const overtaking = record('sponsors', {
        ledger: null, before: { sponsors: [{ login: 'a', coffees: 31 }] }, after: { sponsors: [{ login: 'a', coffees: 32 }] },
        now: Date.now(), subject: 'x', context: { coffee: { freeBeveragesRedeemed: 31 } },
    });
    assert.match(body(overtaking.message), /more coffees than the loyalty card has given away\. I make no comment\./);

    const after = record('sponsors', {
        ledger: null, before: { sponsors: [{ login: 'a', coffees: 32 }] }, after: { sponsors: [{ login: 'a', coffees: 33 }] },
        now: Date.now(), subject: 'x', context: { coffee: { freeBeveragesRedeemed: 31 } },
    });
    assert.equal(body(after.message), 'That makes 33 coffees from patrons in all.');
});

test('at most two remarks', () => {
    const { message } = record('coffee', {
        ledger: { entries: 9, visitsByMonth: { '2026-10': 2, '2026-11': 2 }, longestGap: { days: 3 } },
        before: coffee(158, '2026-10-20T08:00:00Z'), after: coffee(160, '2026-11-14T08:00:00Z'),
        now: at('2026-11-14T08:00:00Z'), subject: 'x', context: { entriesElsewhere: 40 },
    });
    assert.equal(body(message), 'My 50th entry in this log, sir. I keep a copy. The first visit in 25 days, the longest gap in my records.');
});

// --- the quiet-week notice ---

test('a visit during a quiet-week notice closes it, plainly', () => {
    const { message } = record('coffee', {
        ledger: { visitsByMonth: {}, longestGap: { days: 88 } },
        before: coffee(160, '2026-11-01T08:00:00Z'), after: coffee(161, '2026-11-14T08:00:00Z'),
        now: at('2026-11-14T08:00:00Z'), subject: '☕ A fresh visit logged — 1/10.', context: { quietNotice: 12 },
    });
    assert.equal(message,
        '☕ A fresh visit logged — 1/10.\n\nThe first visit in 13 days. Normal service resumes, sir.\n\nCloses #12\n\n' +
        'Ledger: 161 visits, 31 free, 1 in reserve\nCard: 1/10\nEntry: 1\n');
});

test('an episode during a quiet-week notice closes it', () => {
    const { message } = record('watching', {
        ledger: { shows: { 1399: { title: 'House', watched: 62, firstSeenAt: '2026-11-10T08:00:00Z', firstWatched: 62 } } },
        before: {}, after: { inProgress: [show(1399, 'House', 63, 177, '2026-11-15T20:00:00Z')] },
        now: at('2026-11-16T02:00:00Z'), subject: 'x', context: { quietNotice: 7 },
    });
    assert.match(message, /\n\n1 episode this month so far\. Normal service resumes, sir\.\n\nCloses #7\n\n/);
});

test('a film during a quiet-week notice closes it', () => {
    const film = (traktId, title, watchedAt) => ({ traktId, title, watchedAt });
    const old = film(1842, 'Addams Family Values', '2026-09-30T19:00:00Z');
    const { message } = record('watching', {
        ledger: null, before: { movies: [old] }, after: { movies: [film(4725, 'Mr. Magoo', '2026-11-27T18:00:00Z'), old] },
        now: at('2026-11-28T05:23:00Z'), subject: 'x', context: { quietNotice: 7 },
    });
    assert.match(message, /\n\nNormal service resumes, sir\.\n\nCloses #7\n\n/);
});

test('the same films again leave the notice open', () => {
    const movies = [{ traktId: 4725, title: 'Mr. Magoo', watchedAt: '2026-11-27T18:00:00Z' }];
    const { message } = record('watching', {
        ledger: null, before: { movies }, after: { movies },
        now: at('2026-11-28T05:23:00Z'), subject: 'x', context: { quietNotice: 7 },
    });
    assert.doesNotMatch(message, /Closes|Normal service/);
});

test('a change that is not a coffee, an episode or a film leaves the notice open', () => {
    const redeemed = record('coffee', {
        ledger: null, before: coffee(161, '2026-11-01T08:00:00Z', { freeBeveragesRedeemed: 30 }), after: coffee(161, '2026-11-01T08:00:00Z'),
        now: at('2026-11-14T08:00:00Z'), subject: 'x', context: { quietNotice: 12 },
    });
    const patron = record('sponsors', {
        ledger: null, before: { sponsors: [] }, after: { sponsors: [{ login: 'a', coffees: 1 }] },
        now: at('2026-11-14T08:00:00Z'), subject: 'x', context: { quietNotice: 12 },
    });
    for (const { message } of [redeemed, patron]) {
        assert.doesNotMatch(message, /Closes|Normal service/);
    }
});

test('no notice, no closing line', () => {
    const { message } = record('coffee', {
        ledger: null, before: coffee(160, '2026-11-13T08:00:00Z'), after: coffee(161, '2026-11-14T08:00:00Z'),
        now: at('2026-11-14T08:00:00Z'), subject: 'x', context: { quietNotice: null },
    });
    assert.doesNotMatch(message, /Closes|Normal service/);
});

// --- spotify ---

function spotify(artists, track = ['Exile', 'Francois van Coke']) {
    return { topArtists: artists.map(name => ({ name })), topTracks: track ? [{ name: track[0], artist: track[1] }] : [] };
}

function spotifyEntry(ledger, before, after, now) {
    return record('spotify', { ledger, before, after, now: at(now), subject: '🎧 Filed.' });
}

test('the first Spotify entry starts the reign quietly, and names the top artist and track', () => {
    const { ledger, message } = spotifyEntry(null, spotify(['Ramones']), spotify(['Ramones']), '2026-11-30T00:30:00Z');
    assert.deepEqual(ledger.reign, { artist: 'Ramones', since: '2026-11-30T00:30:00.000Z' });
    assert.equal(message, '🎧 Filed.\n\nTop artist: Ramones\nTop track: Exile by Francois van Coke\nEntry: 1\n');
});

test('a top artist new to his records is noted as a first', () => {
    const ledger = { entries: 1, reign: { artist: 'Ramones', since: '2026-11-30T00:30:00Z' }, lastAtTop: { Ramones: '2026-11-30T00:30:00Z' } };
    const { ledger: next, message } = spotifyEntry(ledger, spotify(['Ramones']), spotify(['Kurt Darren', 'Ramones']), '2026-12-07T00:30:00Z');
    assert.equal(body(message), 'New to the top spot, in my records.');
    assert.equal(next.reign.artist, 'Kurt Darren');
});

test('an artist back at the top is told when they were last there', () => {
    const ledger = {
        entries: 5, reign: { artist: 'Kurt Darren', since: '2026-12-07T00:30:00Z' },
        lastAtTop: { Ramones: '2026-11-30T00:30:00Z', 'Kurt Darren': '2026-12-21T00:30:00Z' },
    };
    const { message } = spotifyEntry(ledger, spotify(['Kurt Darren', 'Ramones']), spotify(['Ramones', 'Kurt Darren']), '2026-12-28T00:30:00Z');
    assert.equal(body(message), 'Back at the top, last seen there on 30 November.');
});

test('a return after most of a year gives the month and year', () => {
    const ledger = { entries: 40, reign: { artist: 'Kurt Darren', since: '2027-03-01T00:30:00Z' }, lastAtTop: { Ramones: '2026-11-30T00:30:00Z' } };
    const { message } = spotifyEntry(ledger, spotify(['Kurt Darren', 'Ramones']), spotify(['Ramones', 'Kurt Darren']), '2027-11-29T00:30:00Z');
    assert.equal(body(message), 'Back at the top, last seen there in November 2026.');
});

test('a long run at the top gets a word, and beating the record is said once', () => {
    const ledger = {
        entries: 9, reign: { artist: 'Ramones', since: '2027-01-04T00:30:00Z' },
        longestReign: { artist: 'Kurt Darren', since: '2026-12-07T00:30:00Z', days: 21 }, lastAtTop: {},
    };
    const same = spotify(['Ramones']);
    const week2 = spotifyEntry(ledger, same, same, '2027-01-18T00:30:00Z');
    assert.equal(body(week2.message).startsWith('Top artist'), true); // 14 days: nothing to say yet

    const week4 = spotifyEntry(week2.ledger, same, same, '2027-02-01T00:30:00Z');
    assert.equal(body(week4.message), 'At the top since 4 January, the longest run in my records.');
    assert.deepEqual(week4.ledger.longestReign, { artist: 'Ramones', since: '2027-01-04T00:30:00Z', days: 28 });

    const week5 = spotifyEntry(week4.ledger, same, same, '2027-02-08T00:30:00Z');
    assert.equal(body(week5.message), 'At the top since 4 January.');
});

test('new names in the top five are listed, leaving out the top artist', () => {
    const before = spotify(['Ramones', 'Kurt Darren', 'Pyro']);
    const ledger = { entries: 3, reign: { artist: 'Ramones', since: '2026-11-30T00:30:00Z' }, lastAtTop: {} };
    const one = spotifyEntry(ledger, before, spotify(['Ramones', 'Kurt Darren', 'Die Heuwels Fantasties']), '2026-12-07T00:30:00Z');
    assert.equal(body(one.message), 'Die Heuwels Fantasties is new to the top five.');
    const three = spotifyEntry(ledger, before, spotify(['Ramones', 'A', 'B', 'C']), '2026-12-07T00:30:00Z');
    assert.equal(body(three.message), 'New to the top five: A, B and C.');
    const newTop = spotifyEntry(ledger, before, spotify(['Our Last Night', 'Ramones']), '2026-12-07T00:30:00Z');
    assert.equal(body(newTop.message), 'New to the top spot, in my records.');
});

test('an empty month is filed without remarks or a top artist', () => {
    const { ledger, message } = spotifyEntry({ entries: 2, reign: { artist: 'Ramones', since: '2026-11-30T00:30:00Z' } }, spotify(['Ramones']), spotify([], null), '2026-12-07T00:30:00Z');
    assert.equal(message, '🎧 Filed.\n\nEntry: 3\n');
    assert.equal(ledger.reign.artist, 'Ramones');
});

test('a Spotify entry never closes a quiet-week notice', () => {
    const { message } = record('spotify', {
        ledger: null, before: spotify(['Ramones']), after: spotify(['Kurt Darren']), now: at('2026-12-07T00:30:00Z'),
        subject: '🎧 Filed.', context: { quietNotice: 12 },
    });
    assert.doesNotMatch(message, /Closes #/);
});

// --- strava ---

function strava(lastUpdated, bests, counts = { '5k': 40, '10k': 12, half_marathon: 3, marathon: 0 }) {
    const personalBests = {};
    for (const [key, [time, seconds, startDate]] of Object.entries(bests)) {
        personalBests[key] = { formatted_time: time, normalized_time: seconds, start_date: startDate };
    }
    return { personalBests, completedCounts: counts, lastUpdated };
}

function stravaEntry(before, after, now) {
    return record('strava', { ledger: null, before, after, now: at(now), subject: '🏃 Filed.' });
}

test('a new best says how long the old one stood, and the trailers list bests and runs', () => {
    const before = strava('2026-12-01T19:00:00Z', { '5k': ['20:59', 1259, '2025-03-27T16:00:37Z'], '10k': ['44:10', 2650, '2026-11-20T16:00:00Z'] });
    const after = strava('2026-12-12T19:00:00Z', { '5k': ['20:41', 1241, '2026-12-12T16:00:00Z'], '10k': ['44:10', 2650, '2026-11-20T16:00:00Z'] },
        { '5k': 41, '10k': 12, half_marathon: 3, marathon: 0 });
    const { message } = stravaEntry(before, after, '2026-12-12T19:00:00Z');
    assert.equal(message, '🏃 Filed.\n\nThe old 5K best had stood since March 2025.\n\n' +
        'Bests: 5K 20:41, 10K 44:10\nRuns: 5K 41, 10K 12, half marathon 3, marathon 0\nEntry: 1\n');
});

test('a run after a month or more without one is mentioned', () => {
    const bests = { '5k': ['20:59', 1259, '2025-03-27T16:00:37Z'] };
    const back = stravaEntry(strava('2026-03-20T07:04:57Z', bests), strava('2026-12-12T19:00:00Z', bests), '2026-12-12T19:00:00Z');
    assert.equal(body(back.message), 'The first entry in the running log since 20 March.');
    const soon = stravaEntry(strava('2026-12-01T19:00:00Z', bests), strava('2026-12-12T19:00:00Z', bests), '2026-12-12T19:00:00Z');
    assert.ok(body(soon.message).startsWith('Bests:'));
});

test('a first Strava entry has no remarks', () => {
    const { message } = stravaEntry(null, strava('2026-12-12T19:00:00Z', {}, {}), '2026-12-12T19:00:00Z');
    assert.equal(message, '🏃 Filed.\n\nEntry: 1\n');
});
