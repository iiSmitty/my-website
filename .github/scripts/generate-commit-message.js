/**
 * Generates an in-character "Alfred Pennyworth" commit message for coffee-stats
 * updates, based on what actually changed between the committed file and the
 * freshly scraped working-tree file.
 *
 * Old values come from the last commit (git show HEAD:data/coffee-stats.json),
 * new values from the working tree. Prints a single line to stdout for use as
 * `git commit -m "$(node ... )"`. Always prints *something* — never throws.
 */

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { lastSaid, subject } = require('./alfred-voice.js');

const DATA_PATH = path.join(__dirname, '..', '..', 'data', 'coffee-stats.json');
const MILESTONE_STEP = 50; // special line every 50th visit (200, 250, 300, ...)

function parseJson(raw) {
    return JSON.parse(raw.replace(/^﻿/, '')); // tolerate a stray BOM
}

function readNew() {
    try {
        return parseJson(fs.readFileSync(DATA_PATH, 'utf8'));
    } catch (e) {
        return {};
    }
}

function readOld() {
    try {
        const raw = execSync('git show HEAD:data/coffee-stats.json', {
            encoding: 'utf8',
            stdio: ['pipe', 'pipe', 'ignore'],
        });
        return parseJson(raw);
    } catch (e) {
        return {}; // no prior commit / first run
    }
}

// --- Alfred's remarks (alfred-voice.js picks one) ---

const REMARKS = {
    // A banked free coffee actually drunk
    redeemed: {
        lines: [
            'On the house, sir.',
            'I trust it was a flat white.',
            'The card has done its duty.',
            'The cheapest cup in the ledger, sir.',
        ],
        nods: [
            'The only heist this city permits, sir.',
            'Some men aren\'t looking for anything logical, sir. Like paying.',
        ],
    },
    // A free coffee earned: ten points on the card, banked for later
    earned: {
        lines: [
            'Ten stamps, one reward. Tidy accounting.',
            'I shall guard it with my life, sir.',
            'Prudent as ever, sir.',
            'The card starts again. As do we.',
        ],
        nods: [
            'If you are good at something, never do it for free. Except coffee, sir.',
        ],
    },
    milestone: {
        lines: [
            'A round number, sir. Allow me a moment of quiet pride.',
            'I shall note it in the ledger.',
            'The barista ought to be told, sir. I shan\'t be the one to tell them.',
        ],
        nods: [
            'You either die a hero, sir, or live to see a card this full.',
        ],
    },
    stamped: {
        lines: [
            'The usual, I presume?',
            'Steadily closing in, sir.',
            'Patience, sir. And caffeine.',
            'I shall keep count.',
            ({ balance }) => balance === 9 ? 'One more, sir. I can almost taste it.' : 'A most disciplined campaign, sir.',
        ],
        nods: [
            'Endure, sir. The card will reward you in time.',
        ],
    },
    visited: {
        lines: [
            'A reliable habit, if I may say.',
            'The barista knows the order by heart, sir.',
            'All accounted for.',
        ],
    },
    refreshed: {
        lines: [
            'All in order, sir.',
            'Nothing further to report.',
        ],
    },
};

// True when both files have the field and it went up. A file from before the
// free coffee stats were recorded has neither free coffee field.
function rose(oldStats, newStats, field) {
    return Number.isFinite(oldStats[field]) && Number.isFinite(newStats[field]) &&
        newStats[field] > oldStats[field];
}

// `lastSaid` is Alfred's last coffee subject (his ledger keeps it), so he
// doesn't repeat a remark
function buildMessage(oldStats, newStats, lastSaid = '') {
    const oldTotal = Number(oldStats.totalSiteVisits) || 0;
    const newTotal = Number(newStats.totalSiteVisits) || 0;
    const oldBal = Number(oldStats.currentBalance) || 0;
    const newBal = Number(newStats.currentBalance) || 0;
    // Differs on every change to the card, so the remarks rotate
    const seed = `coffee:${newTotal}:${newBal}:${newStats.freeBeveragesRedeemed}:${newStats.freeBeveragesAvailable}`;
    const say = (fact, pool, context) => subject('☕', fact, { seed, lastSaid, pool, context });

    // 1. Free coffee redeemed.
    if (rose(oldStats, newStats, 'freeBeveragesRedeemed')) {
        return say(`Free coffee #${newStats.freeBeveragesRedeemed} redeemed`, REMARKS.redeemed);
    }

    // 2. Free coffee earned — balance wrapped (e.g. 9 -> 0) or one more banked.
    if (newBal < oldBal || rose(oldStats, newStats, 'freeBeveragesAvailable')) {
        return say('A free coffee banked', REMARKS.earned);
    }

    // 3. Milestone visit — crossed a multiple of MILESTONE_STEP.
    if (Math.floor(newTotal / MILESTONE_STEP) > Math.floor(oldTotal / MILESTONE_STEP)) {
        const milestone = Math.floor(newTotal / MILESTONE_STEP) * MILESTONE_STEP;
        return say(`Visit #${milestone}`, REMARKS.milestone);
    }

    // 4. Balance ticked up.
    if (newBal > oldBal) {
        return say(`Card stamped, ${newBal}/10`, REMARKS.stamped, { balance: newBal });
    }

    // 5. Total moved but balance flat (or any other forward change).
    if (newTotal > oldTotal) {
        return say(`Visit #${newTotal} logged`, REMARKS.visited);
    }

    return say('Coffee stats refreshed', REMARKS.refreshed);
}

if (require.main === module) {
    process.stdout.write(buildMessage(readOld(), readNew(), lastSaid('coffee')));
}

module.exports = { REMARKS, buildMessage };
