/**
 * How Alfred picks what to say in a commit subject.
 *
 * Every subject is a plain fact followed by one of Alfred's remarks:
 *
 *     📼 House S3E21 watched. Just one more, I presume?
 *     ^^^^^^^^^^^^^^^^^^^^^^  ^^^^^^^^^^^^^^^^^^^^^^^^^
 *     the fact               the remark
 *
 * The fact always reads the same way, so the log stays easy to scan. The
 * remark comes from a pool, so the same event doesn't get the same line every
 * time. Now and then (one commit in NOD_ODDS) he swaps in a nod to the films
 * instead: rare on purpose, so it lands when it turns up.
 *
 * The choice is worked out from a seed rather than Math.random. Something that
 * differs between commits (an episode, a visit count) makes a good seed, and
 * the same data always gives the same message, which keeps it testable.
 *
 * A remark is a string, or a function of the context the caller passes.
 */

const fs = require('fs');
const path = require('path');

const NOD_ODDS = 8;
const LEDGER_DIR = path.join(__dirname, '..', '..', 'data', 'ledger');

// FNV-1a, then MurmurHash3's finaliser. Seeds that differ only in their last
// character (visit 301, 302, ...) would otherwise share their low bits, and
// those decide whether a nod comes up.
function hash(seed) {
    let h = 0x811c9dc5;
    for (const char of String(seed)) {
        h ^= char.codePointAt(0);
        h = Math.imul(h, 0x01000193);
    }
    h ^= h >>> 16;
    h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
    return h >>> 0;
}

function render(remark, context) {
    return typeof remark === 'function' ? remark(context) : remark;
}

// Which remark a seed lands on: a nod one time in NOD_ODDS when the pool has
// any, otherwise one of the regular lines
function choose(seed, { lines, nods = [] }) {
    const h = hash(seed);
    const nod = nods.length > 0 && h % NOD_ODDS === 0;
    return { nod, index: Math.floor(h / NOD_ODDS) % (nod ? nods.length : lines.length) };
}

/**
 * The remark for `seed`. `lastSaid` is the subject of Alfred's last commit
 * about the same thing (his ledger remembers it), so he doesn't make the same
 * remark twice running: a nod he just made gives way to a line, and a line to
 * the next one in the pool.
 */
function remark({ seed, pool, context = {}, lastSaid = '' }) {
    const { nod, index } = choose(seed, pool);
    const saidLastTime = text => lastSaid.endsWith(` ${text}`);

    if (nod) {
        const said = render(pool.nods[index], context);
        if (!saidLastTime(said)) return said;
    }
    const start = nod ? Math.floor(hash(seed) / NOD_ODDS) % pool.lines.length : index;
    for (let step = 0; step < pool.lines.length; step++) {
        const said = render(pool.lines[(start + step) % pool.lines.length], context);
        if (!saidLastTime(said)) return said;
    }
    return render(pool.lines[start], context); // a pool of one has no choice
}

/**
 * The subject of Alfred's last commit for a source, as his ledger
 * (ledger.js) recorded it, or '' if there isn't one yet.
 */
function lastSaid(source) {
    try {
        const ledger = JSON.parse(fs.readFileSync(path.join(LEDGER_DIR, `${source}.json`), 'utf8').replace(/^﻿/, ''));
        return typeof ledger.lastSubject === 'string' ? ledger.lastSubject : '';
    } catch (e) {
        return '';
    }
}

/** A whole subject line: emoji, fact, remark, kept to one line. */
function subject(emoji, fact, choice) {
    return `${emoji} ${fact}. ${remark(choice)}`.replace(/[\r\n]+/g, ' ');
}

module.exports = { NOD_ODDS, hash, lastSaid, remark, subject };
