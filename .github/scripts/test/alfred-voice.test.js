const { test } = require('node:test');
const assert = require('node:assert/strict');
const { NOD_ODDS, remark, subject } = require('../alfred-voice.js');
const { renderAll } = require('./alfred-says.js');

const POOL = { lines: ['one', 'two', 'three'], nods: ['nod'] };
const SEEDS = Array.from({ length: 2000 }, (_, i) => `seed ${i}`);

test('the same seed always gets the same remark', () => {
    for (const seed of SEEDS.slice(0, 50)) assert.equal(remark({ seed, pool: POOL }), remark({ seed, pool: POOL }));
});

test('nods are rare, and every line gets its turn', () => {
    const said = SEEDS.map(seed => remark({ seed, pool: POOL }));
    const nods = said.filter(line => line === 'nod').length;
    // Around one in NOD_ODDS: rare enough to land, common enough to turn up
    assert.ok(Math.abs(nods / SEEDS.length - 1 / NOD_ODDS) < 0.03, `${nods} nods in ${SEEDS.length}`);
    for (const line of POOL.lines) assert.ok(said.includes(line), `"${line}" never came up`);
});

test('the remark in the last subject is never made twice running', () => {
    // A run of commits, each told what the one before it said
    let lastSaid = '';
    for (const seed of SEEDS) {
        const said = subject('☕', 'Card stamped', { seed, pool: POOL, lastSaid });
        assert.notEqual(said, lastSaid, `${seed} repeated "${said}"`);
        lastSaid = said;
    }
    // A pool of one has nothing else to say
    assert.equal(remark({ seed: 'x', pool: { lines: ['Only.'] }, lastSaid: '☕ Card stamped. Only.' }), 'Only.');
});

test('a pool without nods only uses its lines', () => {
    for (const seed of SEEDS.slice(0, 200)) assert.ok(POOL.lines.includes(remark({ seed, pool: { lines: POOL.lines } })));
});

test('remarks can use what the caller knows', () => {
    const pool = { lines: [({ n }) => `${n} of them`] };
    assert.equal(remark({ seed: 'x', pool, context: { n: 3 } }), '3 of them');
});

test('a subject is the fact, then the remark, on one line', () => {
    assert.equal(subject('☕', 'Card\nstamped', { seed: 'x', pool: { lines: ['Noted.'] } }), '☕ Card stamped. Noted.');
});

// Every remark Alfred can make, rendered with the context its caller passes,
// including the details Trakt sometimes leaves out (runtime, episode counts)
const POOLS = {
    coffee: require('../generate-commit-message.js').REMARKS,
    vida: require('../vida-fetcher.js').REMARKS,
    watching: require('../watching-fetcher.js').REMARKS,
    spotify: require('../spotify-data-fetcher.js').REMARKS
};
const FULL = { balance: 9, episodes: 4, total: 24, runtime: 166, aired: 19, onTheGo: 3, left: 1, season: 4, oldArtist: 'Francois van Coke' };
const CONTEXTS = [
    FULL,
    { ...FULL, balance: 3, left: 2, onTheGo: 1 },
    { ...FULL, total: undefined, runtime: null, aired: undefined }
];

test('every remark reads as a finished sentence and fits a commit subject', () => {
    for (const [source, pools] of Object.entries(POOLS)) {
        for (const [event, pool] of Object.entries(pools)) {
            for (const context of CONTEXTS) {
                for (const line of renderAll(pool, context)) {
                    const where = `${source}.${event}: "${line}"`;
                    assert.doesNotMatch(line, /undefined|null|NaN/, where);
                    assert.match(line, /[.?!]$/, where);
                    assert.ok(line.length <= 72, `${where} is ${line.length} characters`);
                    assert.doesNotMatch(line, /—/, `${where} has an em dash`);
                }
            }
        }
    }
});
