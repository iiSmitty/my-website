/**
 * Fetches my free Vida e Caffè coffees and writes data/vida-coffees.json for
 * the Vida box in Coffee Analytics (js/coffee-simple.js).
 *
 * My bank gives me three free coffees a week. Vida has no loyalty site to
 * read, so the count comes from my own voucher app (voucher.andresmit.co.za):
 * when I mark a voucher as scanned at the counter, it records the date. This
 * reads the count per day from its API, once a day. The voucher itself never
 * leaves the phone.
 *
 * Only dates are published, and only at the end of the day, so the site never
 * says where I am now.
 *
 * The file is only written when the count changes, so a quiet run doesn't
 * commit (and redeploy) the site. Any failure exits non-zero before writing,
 * so the site keeps showing the last good data.
 *
 * Usage: COFFEE_LOG_KEY=... node .github/scripts/vida-fetcher.js
 * COFFEE_LOG_KEY is the same key the voucher app's Worker has (its README).
 */

const fs = require('fs');
const path = require('path');
const { lastSaid, subject } = require('./alfred-voice.js');

const API = 'https://voucher.andresmit.co.za/api/coffees';
const DATA_PATH = path.join(__dirname, '..', '..', 'data', 'vida-coffees.json');

/** A failure that retrying won't fix: a missing or refused key */
class NoRetryError extends Error {}
const NO_RETRY_EXIT_CODE = 2;

async function fetchDays(key) {
    let response;
    try {
        response = await fetch(API, { headers: { authorization: `Bearer ${key}`, accept: 'application/json' } });
    } catch (error) {
        throw new Error('Could not reach the voucher app', { cause: error });
    }
    if (response.status === 401) throw new NoRetryError('The voucher app refused COFFEE_LOG_KEY');
    if (!response.ok) throw new Error(`The voucher app answered ${response.status}`);
    let body;
    try {
        body = await response.json();
    } catch (error) {
        throw new Error('The voucher app did not answer with JSON', { cause: error });
    }
    return readDays(body);
}

/** The coffees per day, oldest first, or an error if they aren't what's expected */
function readDays(body) {
    const days = body && body.days;
    if (!days || typeof days !== 'object' || Array.isArray(days)) throw new Error('No days in the answer');
    const entries = Object.entries(days);
    for (const [day, count] of entries) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isInteger(count) || count < 1) {
            throw new Error(`Unexpected day in the answer: ${day}=${count}`);
        }
    }
    return Object.fromEntries(entries.sort(([a], [b]) => a.localeCompare(b)));
}

const total = days => Object.values(days || {}).reduce((sum, count) => sum + count, 0);

/**
 * The file to write, or null when nothing changed. Only the day is known, so
 * lastCoffeeAt is noon that day in South Africa, or now if that's still to come.
 */
function nextData(stored, days, now) {
    if (JSON.stringify((stored && stored.days) || {}) === JSON.stringify(days)) return null;
    const lastDay = Object.keys(days).at(-1);
    const next = { days };
    if (lastDay) next.lastCoffeeAt = new Date(Math.min(Date.parse(`${lastDay}T12:00:00+02:00`), now.getTime())).toISOString();
    return { ...next, lastUpdated: now.toISOString() };
}

// --- Alfred's remarks (alfred-voice.js picks one) ---

const REMARKS = {
    coffee: {
        lines: [
            'The bank is paying, sir. For once.',
            'A most agreeable arrangement.',
            'I have thanked the bank on your behalf.',
            'Life is expensive, sir. This was not.',
            'Not a cent spent, sir. I checked.',
        ],
        nods: [
            'It\'s not about the money, sir. It\'s about the free coffee.',
        ],
    },
    corrected: {
        lines: [
            'The books are straight again, sir.',
            'A small correction to the record.',
        ],
    },
};

function buildMessage(before, after, lastSaid = '') {
    const had = total(before);
    const has = total(after);
    const say = (fact, pool) => subject('☕', fact, { seed: `vida:${has}:${Object.keys(after).at(-1)}`, lastSaid, pool });
    if (has <= had) return say(`Vida count corrected to ${has}`, REMARKS.corrected);
    if (has - had === 1) return say(`Free Vida #${has}`, REMARKS.coffee);
    return say(`${has - had} free Vidas, ${has} in all`, REMARKS.coffee);
}

// --- Main ---

function describeError(error) {
    const parts = [];
    for (let e = error; e instanceof Error && parts.length < 5; e = e.cause) {
        parts.push(e.code ? `${e.message} (${e.code})` : e.message);
    }
    return parts.join(': ');
}

function readStored() {
    try {
        return JSON.parse(fs.readFileSync(DATA_PATH, 'utf8').replace(/^\uFEFF/, ''));
    } catch (e) {
        return null; // first run
    }
}

async function main() {
    const key = process.env.COFFEE_LOG_KEY;
    if (!key) throw new NoRetryError('Missing required environment variable: COFFEE_LOG_KEY');

    const days = await fetchDays(key);
    const stored = readStored();
    const next = nextData(stored, days, new Date());
    if (!next) return console.log(`No change: ${total(days)} free coffees`);

    const message = buildMessage(stored && stored.days, days, lastSaid('vida'));
    fs.writeFileSync(DATA_PATH, JSON.stringify(next, null, 2) + '\n');
    console.log(message);
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `message=${message}\n`);
}

if (require.main === module) {
    main().catch(error => {
        console.error(describeError(error));
        process.exit(error instanceof NoRetryError ? NO_RETRY_EXIT_CODE : 1);
    });
}

module.exports = { NoRetryError, REMARKS, buildMessage, fetchDays, nextData, readDays };
