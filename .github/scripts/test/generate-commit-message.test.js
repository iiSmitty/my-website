const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildMessage } = require('../generate-commit-message.js');

const BEFORE = { totalSiteVisits: 164, currentBalance: 0, freeBeveragesRedeemed: 26, freeBeveragesAvailable: 6 };

// The remark is picked from the data (alfred-voice.js), so one call per case is enough
function messages(oldStats, newStats) {
    return [buildMessage(oldStats, newStats)];
}

test('a redeemed free coffee is announced with the new count', () => {
    for (const message of messages(BEFORE, { ...BEFORE, freeBeveragesRedeemed: 27, freeBeveragesAvailable: 5 })) {
        assert.match(message, /^☕ /);
        assert.match(message, /27/);
    }
});

test('a free coffee banked is an earned reward, not a redemption', () => {
    const earned = messages(BEFORE, { ...BEFORE, totalSiteVisits: 165, currentBalance: 0, freeBeveragesAvailable: 7 });
    const wrapped = messages({ ...BEFORE, currentBalance: 9 }, { ...BEFORE, totalSiteVisits: 165, currentBalance: 0 });
    for (const message of [...earned, ...wrapped]) {
        assert.doesNotMatch(message, /redeem|claimed|cashed/i);
        assert.doesNotMatch(message, /\d+\/10|visits/);
    }
});

test('a file from before the free coffee stats does not count as a redemption', () => {
    const { freeBeveragesRedeemed, freeBeveragesAvailable, ...old } = BEFORE;
    for (const message of messages(old, BEFORE)) {
        assert.doesNotMatch(message, /redeem|claimed|cashed/i);
    }
});

test('a stamp toward the next reward shows the balance', () => {
    for (const message of messages(BEFORE, { ...BEFORE, totalSiteVisits: 165, currentBalance: 2 })) {
        assert.match(message, /2\/10|2 of 10/);
    }
});

test('the remark changes from one visit to the next, and nods stay rare', () => {
    const said = Array.from({ length: 200 }, (_, i) =>
        buildMessage({ totalSiteVisits: 300 + i, currentBalance: 1 }, { totalSiteVisits: 301 + i, currentBalance: 2 }));
    const nods = said.filter(message => message.endsWith('Endure, sir. The card will reward you in time.')).length;
    assert.ok(nods < 50, `${nods} nods in 200 visits`);
    assert.ok(new Set(said).size > 3);
});
