const { test } = require('node:test');
const assert = require('node:assert/strict');
const { latestWatchedAt, quietSpell, noticeBody, notices, decide, MARKER } = require('../quiet-week.js');

const at = iso => Date.parse(iso);

const coffee = lastVisitAt => ({ totalSiteVisits: 161, lastVisitAt });
const watching = (...times) => ({ inProgress: times.map((lastWatchedAt, i) => ({ title: `Show ${i}`, traktId: i + 1, lastWatchedAt })) });

// Shaped like GET /repos/{repo}/issues
function notice(number, state, createdAt, login = 'waynemanor-butler', body = `Text.\n\n${MARKER}\n`) {
    return { number, state, created_at: createdAt, user: { login }, body };
}

const spell = { coffeeAt: at('2026-11-03T08:00:00Z'), watchedAt: at('2026-11-02T19:00:00Z') };

// --- the rule ---

test('quiet when both the last coffee and the latest episode are over a week old', () => {
    const now = at('2026-11-12T17:00:00Z');
    assert.deepEqual(quietSpell(coffee('2026-11-03T08:00:00Z'), watching('2026-11-02T19:00:00Z'), now), spell);
});

test('a recent coffee, episode or film keeps the week from being quiet', () => {
    const now = at('2026-11-12T17:00:00Z');
    assert.equal(quietSpell(coffee('2026-11-10T08:00:00Z'), watching('2026-11-02T19:00:00Z'), now), null);
    assert.equal(quietSpell(coffee('2026-11-03T08:00:00Z'), watching('2026-11-11T19:00:00Z'), now), null);
    const film = { ...watching('2026-11-02T19:00:00Z'), movies: [{ title: 'Mr. Magoo', watchedAt: '2026-11-10T18:00:00Z' }] };
    assert.equal(quietSpell(coffee('2026-11-03T08:00:00Z'), film, now), null);
});

test('the last thing watched is the newest of episodes and films', () => {
    const data = { ...watching('2026-11-20T19:00:00Z'), movies: [{ title: 'Newer', watchedAt: '2026-11-22T18:00:00Z' }, { title: 'Older', watchedAt: '2026-10-01T18:00:00Z' }] };
    assert.equal(latestWatchedAt(data), at('2026-11-22T18:00:00Z'));
    assert.equal(latestWatchedAt({ movies: [{ title: 'Only a film', watchedAt: '2026-11-22T18:00:00Z' }] }), at('2026-11-22T18:00:00Z'));
    const olderFilm = { ...watching('2026-12-01T19:30:00Z'), movies: [{ title: 'Mr. Magoo', watchedAt: '2026-11-27T18:00:00Z' }] };
    assert.equal(latestWatchedAt(olderFilm), at('2026-12-01T19:30:00Z'));
});

test('the latest episode is the first show in progress, as on the site', () => {
    const now = at('2026-11-12T17:00:00Z');
    assert.equal(quietSpell(coffee('2026-11-03T08:00:00Z'), watching('2026-11-11T19:00:00Z', '2026-10-01T19:00:00Z'), now), null);
});

test('a series finished recently counts: its last episode moved to previous', () => {
    const now = at('2026-11-26T17:00:00Z');
    const data = { ...watching('2026-10-19T07:43:00Z'), previous: { title: 'Finished', finishedAt: '2026-11-24T18:30:00Z' } };
    assert.equal(latestWatchedAt(data), at('2026-11-24T18:30:00Z'));
    assert.equal(quietSpell(coffee('2026-11-14T08:00:00Z'), data, now), null);
});

test('an old finished series doesn\'t hide a newer episode in progress', () => {
    const data = { ...watching('2026-11-20T19:00:00Z'), previous: { title: 'Finished', finishedAt: '2026-09-01T19:00:00Z' } };
    assert.equal(latestWatchedAt(data), at('2026-11-20T19:00:00Z'));
    assert.equal(latestWatchedAt({ inProgress: [], previous: { finishedAt: '2026-09-01T19:00:00Z' } }), at('2026-09-01T19:00:00Z'));
});

test('unknown dates never make a week quiet', () => {
    const now = at('2027-01-01T17:00:00Z');
    assert.equal(quietSpell(coffee(undefined), watching('2026-11-02T19:00:00Z'), now), null);
    assert.equal(quietSpell(coffee('2026-11-03T08:00:00Z'), { inProgress: [] }, now), null);
    assert.equal(quietSpell(null, null, now), null);
});

test('exactly seven days is not yet quiet', () => {
    const now = at('2026-11-10T08:00:00Z');
    assert.equal(quietSpell(coffee('2026-11-03T08:00:00Z'), watching('2026-11-02T19:00:00Z'), now), null);
});

// --- the notice ---

test('the notice says when, in SAST, and nothing more', () => {
    assert.equal(noticeBody(spell),
        'No coffee logged since 3 November, and nothing watched since 2 November.\n\n' +
        'I mention it for the record only. This notice will close itself when either resumes.\n\n' +
        `${MARKER}\n`);
});

test('only Alfred\'s marked issues are notices', () => {
    const found = notices([
        notice(1, 'open', '2026-11-10T17:00:00Z'),
        notice(2, 'open', '2026-11-10T17:00:00Z', 'iiSmitty'),
        notice(3, 'open', '2026-11-10T17:00:00Z', 'waynemanor-butler', 'Something else'),
        { ...notice(4, 'open', '2026-11-10T17:00:00Z'), pull_request: {} },
    ]);
    assert.deepEqual(found.map(issue => issue.number), [1]);
});

// --- deciding ---

test('a quiet spell with no notice gets one', () => {
    const decision = decide(spell, []);
    assert.equal(decision.action, 'open');
    assert.equal(decision.body, noticeBody(spell));
});

test('a spell is noted once, open or closed by hand', () => {
    assert.deepEqual(decide(spell, [notice(12, 'open', '2026-11-10T17:00:00Z')]), { action: 'none' });
    assert.deepEqual(decide(spell, [notice(12, 'closed', '2026-11-10T17:00:00Z')]), { action: 'none' });
});

test('a notice from an earlier spell doesn\'t cover a new one', () => {
    assert.equal(decide(spell, [notice(9, 'closed', '2026-09-20T17:00:00Z')]).action, 'open');
});

test('an open notice that is no longer true is closed', () => {
    assert.deepEqual(decide(null, [notice(12, 'open', '2026-11-10T17:00:00Z')]), { action: 'close', number: 12 });
});

test('not quiet and nothing open: nothing to do', () => {
    assert.deepEqual(decide(null, [notice(12, 'closed', '2026-11-10T17:00:00Z')]), { action: 'none' });
    assert.deepEqual(decide(null, []), { action: 'none' });
});
