// Test helper: the remark in a commit subject is picked from a pool, so tests
// pin the fact exactly and check the remark is one Alfred could have made.

const assert = require('node:assert/strict');

function renderAll(pool, context = {}) {
    return [...pool.lines, ...(pool.nods || [])].map(remark => typeof remark === 'function' ? remark(context) : remark);
}

function assertSays(message, emoji, fact, pool, context) {
    const prefix = `${emoji} ${fact}. `;
    assert.ok(message.startsWith(prefix), `expected "${message}" to start with "${prefix}"`);
    assert.ok(renderAll(pool, context).includes(message.slice(prefix.length)),
        `"${message.slice(prefix.length)}" is not one of Alfred's remarks for this`);
}

module.exports = { assertSays, renderAll };
