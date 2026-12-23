// DEFRAG.EXE: the Disk Defragmenter, where every cheer the PC has ever had
// (PC Health, cf-mood/) is one block on drive C.
//
//   Defragment              sorts the blocks by what was picked
//   Check for bad clusters  marks the days a script did the cheering, and
//                           opens Dr. Watson's report on the busiest of them
//   Would you pass as human?  weighs your own picks against people's and the
//                           script's. It runs in the page and sends nothing
//
// The API only has totals per day, so the order of a day's blocks is made up,
// and a day is marked bad as a whole. Loaded the first time it's opened, by
// openDefragWindow() in desktop.js. The API is asked once per opening.

const DEFRAG_API = '/api/mood/stats';
const DEFRAG_TIMEOUT_MS = 5000;
const DEFRAG_SORT_MS = 7000;
const DEFRAG_CHECK_MS = 3500;

// The map, in pixels. Blocks are as big as they can be with every cheer on it.
const DEFRAG_WIDTH = 660;
const DEFRAG_HEIGHT = 440;
const DEFRAG_MAX_BLOCK = 20;
const DEFRAG_MIN_BLOCK = 3;
const DEFRAG_BAD_COLOUR = '#484848';

// In the order Defragment sorts them
const DEFRAG_ACTIONS = [
    { id: 'coffee', label: 'Pour a coffee', one: 'a coffee', many: 'coffees', colour: '#f00000' },
    { id: 'dust', label: 'Dust the fan', one: 'a dust-off', many: 'dust-offs', colour: '#d8a800' },
    { id: 'defrag', label: 'Run Defrag', one: 'a defrag', many: 'defrags', colour: '#b050d0' },
    { id: 'joke', label: 'Tell a joke', one: 'a joke', many: 'jokes', colour: '#00a0a0' },
    { id: 'pat', label: 'Pat the case', one: 'a pat', many: 'pats', colour: '#0000a8' }
];

// People like giving the PC coffee. A busy day with next to none of it isn't people.
const DEFRAG_BAD_MIN_CHEERS = 100;
const DEFRAG_BAD_MAX_COFFEE = 0.01;

// What Cloudflare's own graphs showed about a day, which the API can't know
const DEFRAG_CASE_NOTES = {
    '2026-11-12': {
        title: 'The night of 12 November 2026',
        facts: [['Ran for', 'about 9 and a half hours'], ['Came in through', '12+ Cloudflare locations']],
        damage: 'the PC was in a great mood all night.'
    }
};

// How sure the human test has to be, in bits: 7 is about 100 to 1. A coffee is
// worth about 10, so it can still win you over after a few of the script's picks.
const DEFRAG_SURE_BITS = 7;

const defragState = {
    // [{ day, counts: { coffee, ... }, total, requests, bad }], oldest first
    days: [],
    // The blocks in view and the order they're in, and how they're laid out
    blocks: [],
    order: [],
    cell: DEFRAG_MIN_BLOCK,
    cols: 1,
    perBlock: 1,
    sorted: false,
    checked: false,
    removed: false,
    // While something runs: { frame, stopSound }
    run: null,
    // Goes up every time it opens or closes, so a late answer is ignored
    visit: 0,
    returnFocus: null,
    bits: 0,
    picks: 0
};

// --- Helpers -----------------------------------------------------------------

const defragElement = id => document.getElementById(id);
const defragNumber = value => value.toLocaleString('en-US');

function defragDate(day, month = 'short') {
    return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', {
        day: 'numeric', month, year: 'numeric', timeZone: 'UTC'
    });
}

function isDefragOpen() {
    const win = defragElement('defragWindow');
    return Boolean(win && !win.hidden);
}

/** Cheers per action over some days, as { coffee: 213, ... } */
function defragTally(days) {
    return Object.fromEntries(DEFRAG_ACTIONS.map(({ id }) =>
        [id, days.reduce((sum, day) => sum + day.counts[id], 0)]));
}

const defragTotal = days => days.reduce((sum, day) => sum + day.total, 0);
const badDefragDays = () => defragState.days.filter(day => day.bad);
const goodDefragDays = () => defragState.days.filter(day => !day.bad);

// --- Data --------------------------------------------------------------------

/** The API's days, checked and oldest first. Days nobody cheered are left out. */
function parseDefragDays(json) {
    const count = value => (Number.isInteger(value) && value > 0 ? value : 0);
    return json.days
        .filter(row => row && /^\d{4}-\d{2}-\d{2}$/.test(row.day))
        .map(row => {
            const counts = Object.fromEntries(DEFRAG_ACTIONS.map(({ id }) => [id, count(row.cheers && row.cheers[id])]));
            const total = Object.values(counts).reduce((a, b) => a + b, 0);
            const bad = total >= DEFRAG_BAD_MIN_CHEERS && counts.coffee / total < DEFRAG_BAD_MAX_COFFEE;
            return { day: row.day, counts, total, requests: count(row.requests), bad };
        })
        .filter(day => day.total > 0)
        .sort((a, b) => a.day.localeCompare(b.day));
}

/** Resolves to { days }, or { problem } with why there aren't any */
async function fetchDefragDays() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DEFRAG_TIMEOUT_MS);
    try {
        // The same switch as PC Health's: anything but a clear yes makes no calls
        const features = await (await fetch('data/features.json', { signal: controller.signal })).json();
        if (!features || features.pcHealthShared !== true) return { problem: 'off' };

        const response = await fetch(DEFRAG_API, { cache: 'no-store', signal: controller.signal });
        const json = await response.json();
        if (json && json.resting === true) return { problem: 'resting' };
        if (json && json.error === 'disabled') return { problem: 'off' };
        if (!response.ok || !json || !Array.isArray(json.days)) return { problem: 'offline' };

        const days = parseDefragDays(json);
        return days.length ? { days } : { problem: 'empty' };
    } catch (e) {
        return { problem: 'offline' };
    } finally {
        clearTimeout(timer);
    }
}

const DEFRAG_PROBLEMS = {
    offline: 'Drive C isn\'t answering. The network may be down.',
    resting: 'Drive C has had a busy day and is resting until midnight UTC.',
    off: 'Drive C is switched off for now.',
    empty: 'Drive C is empty. Nobody has cheered up the PC yet.'
};

async function loadDefrag() {
    const visit = ++defragState.visit;
    showDefragMessage('Reading drive C...');
    const { days, problem } = await fetchDefragDays();
    if (visit !== defragState.visit) return;

    if (problem) {
        showDefragMessage(DEFRAG_PROBLEMS[problem], { retry: problem === 'offline' });
        return;
    }
    defragState.days = days;
    showDefragMessage('');
    layOutDefrag();
    renderDefrag(`${defragNumber(defragTotal(days))} cheers since ${defragDate(days[0].day)}, in date order.`);
}

// --- The map -----------------------------------------------------------------

// Every day's cheers, shuffled. Seeded by the date, so a day looks the same
// on every visit.
function shuffledDefragDay(day, perBlock) {
    const blocks = DEFRAG_ACTIONS.flatMap((action, rank) =>
        Array.from({ length: Math.ceil(day.counts[action.id] / perBlock) }, () => ({ day, action, rank })));
    let seed = Number(day.day.replace(/-/g, ''));
    for (let i = blocks.length - 1; i > 0; i--) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const j = Math.floor((seed / 4294967296) * (i + 1));
        [blocks[i], blocks[j]] = [blocks[j], blocks[i]];
    }
    return blocks;
}

/**
 * How big a block can be for these days to fit: { cell, perBlock }. Once one
 * block per cheer doesn't fit at the smallest size, a block stands for more.
 */
function fitDefragBlocks(days) {
    const room = cell => Math.floor(DEFRAG_WIDTH / cell) * Math.floor(DEFRAG_HEIGHT / cell);
    const total = defragTotal(days);
    for (let cell = DEFRAG_MAX_BLOCK; cell >= DEFRAG_MIN_BLOCK; cell--) {
        if (total <= room(cell)) return { cell, perBlock: 1 };
    }
    const largest = Math.max(...days.flatMap(day => Object.values(day.counts)));
    const needed = perBlock => days.reduce((sum, day) =>
        sum + Object.values(day.counts).reduce((blocks, count) => blocks + Math.ceil(count / perBlock), 0), 0);
    let perBlock = 2;
    while (needed(perBlock) > room(DEFRAG_MIN_BLOCK) && perBlock < largest) perBlock++;
    return { cell: DEFRAG_MIN_BLOCK, perBlock };
}

function sortedDefragOrder() {
    const { blocks, sorted } = defragState;
    const order = blocks.map((block, index) => index);
    return sorted ? order.sort((a, b) => blocks[a].rank - blocks[b].rank || a - b) : order;
}

function layOutDefrag() {
    const days = defragState.removed ? goodDefragDays() : defragState.days;
    const { cell, perBlock } = fitDefragBlocks(days);
    defragState.cell = cell;
    defragState.perBlock = perBlock;
    defragState.cols = Math.floor(DEFRAG_WIDTH / cell);
    defragState.blocks = days.flatMap(day => shuffledDefragDay(day, perBlock));
    defragState.order = sortedDefragOrder();
    drawDefragMap();
}

function drawDefragBlock(context, position, { moving = false, checked = defragState.checked } = {}) {
    const { blocks, order, cell, cols } = defragState;
    const block = blocks[order[position]];
    context.fillStyle = moving ? '#000000' : checked && block.day.bad ? DEFRAG_BAD_COLOUR : block.action.colour;
    context.fillRect((position % cols) * cell, Math.floor(position / cols) * cell, cell - 1, cell - 1);
}

function drawDefragMap() {
    const context = defragElement('defragMap').getContext('2d');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, DEFRAG_WIDTH, DEFRAG_HEIGHT);
    defragState.order.forEach((block, position) => drawDefragBlock(context, position));
}

function showDefragBlockUnder(event) {
    const { blocks, order, cell, cols, perBlock, checked, run } = defragState;
    if (run || !blocks.length) return;
    const col = Math.floor(event.offsetX / cell);
    const row = Math.floor(event.offsetY / cell);
    const block = col >= 0 && col < cols && row >= 0 ? blocks[order[row * cols + col]] : null;
    defragElement('defragPointer').textContent = block
        ? `${defragDate(block.day.day)}: ${perBlock === 1 ? block.action.one : block.action.many}${checked && block.day.bad ? ' (bad)' : ''}`
        : 'Free space';
}

function clearDefragPointer() {
    defragElement('defragPointer').textContent = 'Point at a block';
}

// --- Drawing the rest of the window --------------------------------------------

function showDefragMessage(text, { retry = false } = {}) {
    defragElement('defragMessage').hidden = !text;
    defragElement('defragMessageText').textContent = text;
    defragElement('defragRetry').hidden = !retry;
    defragElement('defragMap').hidden = Boolean(text);
    setDefragBusy(Boolean(text));
    if (text) {
        defragElement('defragLegend').replaceChildren();
        defragElement('defragStatus').textContent = '';
    }
}

// aria-disabled rather than disabled, so a button keeps focus while its job runs
function setDefragBusy(busy) {
    ['defragSort', 'defragCheck'].forEach(id => {
        defragElement(id).setAttribute('aria-disabled', String(busy));
    });
}

const canUseDefrag = () => !defragState.run && defragState.blocks.length > 0;

function renderDefragLegend() {
    const { checked, removed, days } = defragState;
    const tally = defragTally(checked ? goodDefragDays() : days);
    const items = DEFRAG_ACTIONS.map(action => [action.colour, action.many, tally[action.id]]);
    if (checked && !removed && badDefragDays().length) {
        items.push([DEFRAG_BAD_COLOUR, 'bad', defragTotal(badDefragDays())]);
    }

    defragElement('defragLegend').replaceChildren(...items.map(([colour, name, count]) => {
        const item = makeElement('li', null, `${name[0].toUpperCase()}${name.slice(1)} ${defragNumber(count)}`);
        const swatch = makeElement('span', 'defrag-swatch');
        swatch.style.backgroundColor = colour;
        item.prepend(swatch);
        return item;
    }));
    defragElement('defragMap').setAttribute('aria-label',
        `Map of drive C: ${items.map(([, name, count]) => `${defragNumber(count)} ${name}`).join(', ')}`);
}

/** Everything but the map, with `status` in the status bar and read out */
function renderDefrag(status) {
    const { sorted, checked, removed, perBlock } = defragState;
    const found = badDefragDays().length > 0;
    defragElement('defragScale').textContent = perBlock === 1 ? 'one block each' : `one block for every ${perBlock}`;
    defragElement('defragSort').textContent = sorted ? 'Back to date order' : 'Defragment';
    defragElement('defragCheck').textContent = !checked || !found ? 'Check for bad clusters'
        : removed ? 'Put them back' : 'Remove bad clusters';
    // It weighs people against the script, so it waits until you've met the script
    defragElement('defragHuman').hidden = !(checked && found);
    renderDefragLegend();
    defragElement('defragStatus').textContent = status;
    defragElement('defragLive').textContent = status;
}

// --- Running -------------------------------------------------------------------

function showDefragProgress(fraction) {
    const percent = Math.floor(fraction * 100);
    defragElement('defragBar').setAttribute('aria-valuenow', String(percent));
    defragElement('defragBarFill').style.width = `${fraction * 100}%`;
}

/**
 * Calls step(0 to 1) every frame for `duration` ms, with the drive at work,
 * then done(). Under reduced motion it goes straight to the end.
 */
function runDefrag(duration, step, done) {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
        step(1);
        done();
        return;
    }

    const run = { frame: 0, stopSound: null };
    defragState.run = run;
    setDefragBusy(true);
    clearDefragPointer();
    if (defragElement('defragSound').checked && typeof playDriveSound === 'function') {
        run.stopSound = playDriveSound(duration);
    }

    const start = performance.now();
    const tick = () => {
        const fraction = Math.min(1, (performance.now() - start) / duration);
        step(fraction);
        showDefragProgress(fraction);
        if (fraction < 1) {
            run.frame = requestAnimationFrame(tick);
            return;
        }
        stopDefragRun();
        done();
    };
    tick();
}

function silenceDefrag() {
    const { run } = defragState;
    if (run && run.stopSound) run.stopSound();
    if (run) run.stopSound = null;
}

function stopDefragRun() {
    if (!defragState.run) return;
    cancelAnimationFrame(defragState.run.frame);
    silenceDefrag();
    defragState.run = null;
    setDefragBusy(false);
    showDefragProgress(0);
}

// Sorts by swapping: each block in turn trades places with whatever is where
// it belongs, so every cheer stays on the map the whole way through
function sortDefrag() {
    if (!canUseDefrag()) return;
    defragState.sorted = !defragState.sorted;
    const { order, sorted, removed } = defragState;
    const target = sortedDefragOrder();
    const positionOf = [];
    order.forEach((block, position) => { positionOf[block] = position; });

    const context = defragElement('defragMap').getContext('2d');
    let next = 0;
    let moving = [];
    runDefrag(removed ? DEFRAG_SORT_MS / 2 : DEFRAG_SORT_MS, fraction => {
        moving.forEach(position => drawDefragBlock(context, position));
        moving = [];
        for (const end = Math.floor(fraction * target.length); next < end; next++) {
            const from = positionOf[target[next]];
            if (from === next) continue;
            const displaced = order[next];
            order[next] = target[next];
            order[from] = displaced;
            positionOf[target[next]] = next;
            positionOf[displaced] = from;
            moving.push(next, from);
        }
        moving.forEach(position => drawDefragBlock(context, position, { moving: true }));
        defragElement('defragStatus').textContent = `${Math.floor(fraction * 100)}% complete`;
    }, () => {
        drawDefragMap();
        renderDefrag(sorted ? 'Defragmented. Sorted by what was picked.'
            : 'In date order. The order within a day isn\'t recorded, so it\'s shuffled.');
    });
}

function checkDefrag() {
    if (!canUseDefrag()) return;
    const bad = badDefragDays();

    if (defragState.checked && bad.length) {
        defragState.removed = !defragState.removed;
        layOutDefrag();
        renderDefrag(defragState.removed
            ? `${defragNumber(defragTotal(goodDefragDays()))} cheers left. These look like people.`
            : `${defragNumber(defragTotal(bad))} bad clusters put back.`);
        return;
    }

    const context = defragElement('defragMap').getContext('2d');
    const { length } = defragState.order;
    let next = 0;
    runDefrag(DEFRAG_CHECK_MS, fraction => {
        for (const end = Math.floor(fraction * length); next < end; next++) {
            drawDefragBlock(context, next, { checked: true });
        }
        defragElement('defragStatus').textContent = `Checking cluster ${defragNumber(next)} of ${defragNumber(length)}`;
    }, () => {
        defragState.checked = true;
        renderDefrag(bad.length
            ? `${defragNumber(defragTotal(bad))} bad clusters found, on ${bad.length} ${bad.length === 1 ? 'day' : 'days'}.`
            : 'No bad clusters found. It all looks like people.');
        if (bad.length) openDefragReport();
    });
}

// --- Dr. Watson ------------------------------------------------------------------

/** The chance of a chi-square this high or higher, with 3 degrees of freedom */
function defragChiSquareP(chiSquare) {
    // erfc(x), Abramowitz and Stegun 7.1.26: right to 7 decimals
    const x = Math.sqrt(chiSquare / 2);
    const t = 1 / (1 + 0.3275911 * x);
    const erfc = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-x * x);
    return erfc + Math.sqrt((2 * chiSquare) / Math.PI) * Math.exp(-chiSquare / 2);
}

function renderDefragReport() {
    const bad = badDefragDays();
    const worst = bad.reduce((a, b) => (b.total > a.total ? b : a));
    const others = bad.filter(day => day !== worst);
    const notes = DEFRAG_CASE_NOTES[worst.day] || {};
    const people = goodDefragDays();

    // How evenly it picked from everything but coffee
    const rest = DEFRAG_ACTIONS.filter(action => action.id !== 'coffee').map(action => worst.counts[action.id]);
    const mean = rest.reduce((a, b) => a + b, 0) / rest.length;
    const chiSquare = rest.reduce((sum, count) => sum + (count - mean) ** 2 / mean, 0);
    const p = defragChiSquareP(chiSquare);

    const facts = [
        ['Cheers counted', defragNumber(worst.total)],
        ['Requests', defragNumber(worst.requests)],
        ...(notes.facts || []),
        ['Coffees', defragNumber(worst.counts.coffee)],
        ...(others.length ? [['Also seen on', others.map(day => defragDate(day.day)).join(', ')]] : [])
    ];
    const list = makeElement('dl', 'defrag-report-facts');
    facts.forEach(([term, value]) => list.append(makeElement('dt', null, term), makeElement('dd', null, value)));

    const paragraphs = [
        people.length && `On other days, ${Math.round((defragTally(people).coffee / defragTotal(people)) * 100)}% of cheers are coffees.`,
        `The other four: ${rest.map(defragNumber).join(' / ')}. Chi-square ${chiSquare.toFixed(2)}, 3 df, ` +
            `p ${p < 0.01 ? '< 0.01' : `= ${p.toFixed(2)}`}.${p > 0.05 ? ' As even as dice.' : ''}`,
        'Diagnosis: a script. People offer it coffee.',
        `Damage: ${notes.damage || 'the PC was in a great mood.'}`,
        'Whole days are marked bad, so a few real cheers went with them.'
    ].filter(Boolean);

    defragElement('defragReportText').replaceChildren(
        makeElement('h2', null, notes.title || defragDate(worst.day, 'long')),
        list,
        ...paragraphs.map(text => makeElement('p', null, text))
    );
}

function openDefragReport() {
    renderDefragReport();
    openDefragChild('defragReport', 0);
}

// --- Would you pass as human? ------------------------------------------------------

/**
 * What each pick says about you, in bits: log2 of how much likelier a person
 * is to pick it than the script. One is added to every count, so a button the
 * script never pressed is strong evidence and not infinite evidence.
 */
function defragEvidence() {
    const chances = days => {
        const tally = defragTally(days);
        const total = defragTotal(days) + DEFRAG_ACTIONS.length;
        return id => (tally[id] + 1) / total;
    };
    const person = chances(goodDefragDays());
    const script = chances(badDefragDays());
    return id => Math.log2(person(id) / script(id));
}

const isDefragSure = () => Math.abs(defragState.bits) >= DEFRAG_SURE_BITS;

function pickForHumanTest(id) {
    if (isDefragSure()) return;
    defragState.bits += defragEvidence()(id);
    defragState.picks++;
    renderHumanTest(id);
}

function resetHumanTest() {
    defragState.bits = 0;
    defragState.picks = 0;
    renderHumanTest();
}

function renderHumanTest(lastPick) {
    const { bits, picks } = defragState;
    const text = `${bits > 0 ? '+' : ''}${bits.toFixed(1)} bits`;
    const position = Math.min(Math.max(bits / DEFRAG_SURE_BITS, -1), 1);
    const meter = defragElement('defragMeter');
    meter.setAttribute('aria-valuenow', (position * DEFRAG_SURE_BITS).toFixed(1));
    meter.setAttribute('aria-valuetext', text);
    defragElement('defragNeedle').style.left = `${50 + position * 49}%`;
    defragElement('defragBits').textContent = text;

    const after = `${picks} ${picks === 1 ? 'pick' : 'picks'}`;
    const odds = `The odds are ${defragNumber(Math.round(2 ** Math.abs(bits)))} to 1.`;
    let verdict = '';
    if (isDefragSure()) {
        verdict = bits > 0
            ? `Person, after ${after}. ${odds}${lastPick === 'coffee' ? ' It was the coffee.' : ''}`
            : `Script, after ${after}. ${odds} Try offering it a coffee.`;
    } else if (picks) {
        verdict = `${after} so far. Not sure yet.`;
    }
    defragElement('defragVerdict').textContent = verdict;
    defragElement('defragPicks').querySelectorAll('[data-action]').forEach(button => {
        button.setAttribute('aria-disabled', String(isDefragSure()));
    });
}

function openHumanTest() {
    if (!isDefragOpen()) return;
    resetHumanTest();
    const report = defragElement('defragReport');
    openDefragChild('defragHumanTest', report.hidden ? 0 : report.offsetHeight + 8);
}

// --- Windows -------------------------------------------------------------------------

function buildDefragFrame(id, title, body) {
    const win = makeElement('div', 'win95-window defrag-window');
    win.id = id;
    win.hidden = true;
    win.tabIndex = -1;
    win.setAttribute('role', 'dialog');
    win.setAttribute('aria-labelledby', `${id}Title`);
    win.innerHTML = `
        <div class="win95-title-bar">
            <div class="win95-title" id="${id}Title"><span class="DefragIcon_16x16" aria-hidden="true"></span>${title}</div>
            <div class="win95-buttons">
                <button class="win95-button win95-minimize" type="button">_</button>
                <button class="win95-button win95-maximize" type="button">&#9633;</button>
                <button class="win95-button win95-close" type="button" aria-label="Close">&times;</button>
            </div>
        </div>
        ${body}`;
    return win;
}

function wireDefragFrame(win, close) {
    document.body.appendChild(win);
    win.querySelector('.win95-close').addEventListener('click', close);
    // Esc closes the one with focus, not every window on the desktop
    win.addEventListener('keydown', event => {
        if (event.key === 'Escape') close();
    });
    WindowManager.register(win);
}

function buildDefragWindows() {
    const win = buildDefragFrame('defragWindow', 'Disk Defragmenter', `
        <div class="defrag-body">
            <p class="defrag-intro">
                <span>Every time someone cheered up the PC, <span id="defragScale">one block each</span>.</span>
                <a href="${DEFRAG_API}" target="_blank" rel="noopener noreferrer">Raw data</a>
            </p>
            <div class="defrag-frame">
                <canvas id="defragMap" width="${DEFRAG_WIDTH}" height="${DEFRAG_HEIGHT}" role="img" aria-label="Map of drive C" hidden></canvas>
                <div class="defrag-message" id="defragMessage">
                    <p id="defragMessageText" role="status"></p>
                    <button class="win95-btn" type="button" id="defragRetry" hidden>Retry</button>
                </div>
            </div>
            <ul class="defrag-legend" id="defragLegend"></ul>
            <div class="defrag-bar" id="defragBar" role="progressbar" aria-label="Progress"
                 aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
                <div class="defrag-bar-fill" id="defragBarFill"></div>
            </div>
            <div class="defrag-buttons">
                <button class="win95-btn" type="button" id="defragSort">Defragment</button>
                <button class="win95-btn" type="button" id="defragCheck">Check for bad clusters</button>
                <button class="win95-btn" type="button" id="defragHuman" hidden>Would you pass as human?</button>
                <label class="defrag-sound"><input type="checkbox" id="defragSound" checked> Drive sound</label>
            </div>
        </div>
        <div class="defrag-statusbar">
            <span id="defragStatus"></span>
            <span id="defragPointer">Point at a block</span>
        </div>
        <div class="defrag-live" id="defragLive" role="status"></div>`);
    win.classList.add('defrag-window--main');

    const report = buildDefragFrame('defragReport', 'Dr. Watson', `
        <div class="defrag-body"><div class="defrag-report" id="defragReportText"></div></div>`);

    const human = buildDefragFrame('defragHumanTest', 'Would you pass as human?', `
        <div class="defrag-body">
            <p>Cheer up the PC as you normally would. Each pick is weighed against what people picked and what
                the script picked. Nothing is sent, so it doesn't count as a cheer.</p>
            <div class="defrag-picks" id="defragPicks"></div>
            <div class="defrag-meter" id="defragMeter" role="meter" aria-label="Script or person"
                 aria-valuemin="-${DEFRAG_SURE_BITS}" aria-valuemax="${DEFRAG_SURE_BITS}" aria-valuenow="0">
                <div class="defrag-needle" id="defragNeedle"></div>
            </div>
            <div class="defrag-meter-ends"><span>Script</span><span id="defragBits"></span><span>Person</span></div>
            <p class="defrag-verdict" id="defragVerdict" role="status"></p>
        </div>`);

    const picks = human.querySelector('#defragPicks');
    DEFRAG_ACTIONS.forEach(action => {
        const button = makeElement('button', 'win95-btn', action.label);
        button.type = 'button';
        button.dataset.action = action.id;
        button.addEventListener('click', () => pickForHumanTest(action.id));
        picks.append(button);
    });
    const again = makeElement('button', 'win95-btn', 'Start again');
    again.type = 'button';
    again.addEventListener('click', resetHumanTest);
    picks.append(again);

    wireDefragFrame(win, closeDefragWindow);
    wireDefragFrame(report, () => closeDefragChild('defragReport', 'defragCheck'));
    wireDefragFrame(human, () => closeDefragChild('defragHumanTest', 'defragHuman'));

    win.querySelector('#defragSort').addEventListener('click', sortDefrag);
    win.querySelector('#defragCheck').addEventListener('click', checkDefrag);
    win.querySelector('#defragHuman').addEventListener('click', openHumanTest);
    win.querySelector('#defragRetry').addEventListener('click', () => {
        // Retry is about to hide, so focus waits on the window
        win.focus({ preventScroll: true });
        loadDefrag();
    });
    win.querySelector('#defragSound').addEventListener('change', event => {
        if (!event.target.checked) silenceDefrag();
    });
    const map = win.querySelector('#defragMap');
    map.addEventListener('pointermove', showDefragBlockUnder);
    map.addEventListener('pointerleave', clearDefragPointer);
    return win;
}

const DEFRAG_GAP = 8;

// Dr. Watson and the human test open to the right of the map, `down` pixels
// from its top. Without the room, they open over it, a little apart.
function openDefragChild(id, down) {
    const child = defragElement(id);
    const wasOpen = WindowManager.open(child);
    if (!wasOpen) {
        const main = defragElement('defragWindow').getBoundingClientRect();
        const { width, height } = child.getBoundingClientRect();
        if (main.right + DEFRAG_GAP + width <= window.innerWidth) {
            const lowest = window.innerHeight - height - DEFRAG_GAP;
            child.style.left = `${main.right + DEFRAG_GAP}px`;
            child.style.top = `${Math.max(DEFRAG_GAP, Math.min(main.top + down, lowest))}px`;
        } else {
            centerInViewport(child);
            if (down) child.style.top = `${child.offsetTop + 32}px`;
        }
    }
    child.focus({ preventScroll: true });
}

function closeDefragChild(id, returnTo) {
    const child = defragElement(id);
    if (child.hidden) return;
    WindowManager.close(child);
    if (isDefragOpen()) defragElement(returnTo).focus({ preventScroll: true });
}

// In the middle, but far enough left that Dr. Watson fits beside it if the
// screen is wide enough for both
function placeDefragWindow(win) {
    centerInViewport(win);
    const reportWidth = 400;
    const left = (window.innerWidth - win.offsetWidth - DEFRAG_GAP - reportWidth) / 2;
    if (left >= DEFRAG_GAP) win.style.left = `${left}px`;
}

function showDefragWindow(opener) {
    const win = defragElement('defragWindow') || buildDefragWindows();
    const wasOpen = WindowManager.open(win);
    win.focus({ preventScroll: true });
    if (wasOpen) return;

    Object.assign(defragState, {
        days: [], blocks: [], order: [], sorted: false, checked: false, removed: false,
        returnFocus: opener && opener !== document.body && !win.contains(opener) ? opener : null
    });
    defragElement('defragSort').textContent = 'Defragment';
    defragElement('defragCheck').textContent = 'Check for bad clusters';
    defragElement('defragHuman').hidden = true;
    clearDefragPointer();
    placeDefragWindow(win);
    loadDefrag();
}

function closeDefragWindow() {
    const win = defragElement('defragWindow');
    if (win.hidden) return;

    defragState.visit++;
    stopDefragRun();
    ['defragReport', 'defragHumanTest'].forEach(id => WindowManager.close(defragElement(id)));
    WindowManager.close(win);

    const target = defragState.returnFocus;
    if (target && target.isConnected) target.focus({ preventScroll: true });
}
