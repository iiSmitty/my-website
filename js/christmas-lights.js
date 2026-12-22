// The string of Christmas lights along the top of the desktop. In the 90s
// people ran little programs that did this to Windows, and this is one of
// those: C7 bulbs on a green wire, with the controller box that couldn't leave
// a pattern alone.
//
// They're wired in series, like the old ones. Click a bulb and it works loose,
// and the whole string goes out until someone finds it. It's the one hanging a
// pixel crooked, with slightly smoked glass. Nobody has to: after half a
// minute it mends itself.
//
// While In Memoriam.txt is open the lights hold still, in a dim warm white.
//
// christmas.js loads this and calls startChristmasLights() once Windows has
// started, and stopChristmasLights() to take the string down. It's all
// decoration, so it's hidden from screen readers and has no tab stops.
//
// The string is one small canvas, repainted a couple of times a second at
// most, and not at all while it's out of sight. For the tests, the root
// element says what it's doing: data-state, data-pattern and data-levels (a
// digit per bulb, from 0 for dead to 4 for fully lit).

const CHRISTMAS_LIGHTS_HEIGHT = 20;

// The wire hangs in swags of about this width, with this many bulbs on each
const CHRISTMAS_LIGHTS_SWAG_WIDTH = 112;
const CHRISTMAS_LIGHTS_PER_SWAG = 4;
const CHRISTMAS_LIGHTS_SAG = 5;

const CHRISTMAS_LIGHTS_FULL = 4;
const CHRISTMAS_LIGHTS_MEND_MS = 30 * 1000;
// Long enough for the "Welcome to Windows 95" dialog to fade first
const CHRISTMAS_LIGHTS_PLUG_IN_MS = 800;
const CHRISTMAS_LIGHTS_SWEEP_MS = 1000;
const CHRISTMAS_LIGHTS_FRAME_MS = 40;

// One bulb, pointing down: o its edge, b glass, d the shaded side, h the shine
const CHRISTMAS_BULB = [
    '..ooo..',
    '.obbbo.',
    'obhbbdo',
    'obhbbdo',
    'obbbbdo',
    'obbbbdo',
    '.obbdo.',
    '..obo..',
    '...o...'
];

// The loose one hangs a pixel crooked
const CHRISTMAS_BULB_LOOSE = [
    '..ooo...',
    '.obbbo..',
    'obhbbdo.',
    'obhbbbdo',
    '.obbbbdo',
    '.obbbbdo',
    '..obbdo.',
    '...obo..',
    '....o...'
];

// The socket it screws into
const CHRISTMAS_SOCKET = [
    'wgw',
    'wgw',
    'www'
];

// Each colour as edge, glass, shaded side, shine and glow. In order, so no
// swag of four has the same colours as the next.
const CHRISTMAS_BULB_COLOURS = [
    { o: '#a00808', b: '#ff3020', d: '#d81010', h: '#ffe0d0', glow: '#ff4030' },
    { o: '#c07000', b: '#ffc428', d: '#f09c08', h: '#fffbe0', glow: '#ffcc48' },
    { o: '#067018', b: '#30e050', d: '#10b030', h: '#e8ffe0', glow: '#48f868' },
    { o: '#0c2098', b: '#3070ff', d: '#1848e0', h: '#e0f0ff', glow: '#5898ff' },
    { o: '#a01080', b: '#ff58d0', d: '#d830a8', h: '#ffe8fa', glow: '#ff70d8' }
];

// Every bulb, while In Memoriam.txt is open
const CHRISTMAS_BULB_MEMORIAM = { o: '#786440', b: '#d8c492', d: '#b29c6a', h: '#f0e2c0', glow: '#f4dca8' };

// The patterns on the controller box. Each gives a bulb's level (0 to 4) at a
// step, and no bulb changes more than twice a second in any of them. They
// never dim the whole string at once.
const CHRISTMAS_LIGHTS_PATTERNS = [
    { name: 'steady', stepMs: 6000, steps: 1, level: () => 4 },
    // Odds and evens
    { name: 'alternate', stepMs: 1500, steps: 12, level: (i, step) => ((i + step) % 2 ? 4 : 0) },
    // Here and there, one goes out and comes back
    { name: 'twinkle', stepMs: 900, steps: 20, level: () => (Math.random() < 0.18 ? 0 : 4) },
    // A gap runs along the string
    { name: 'chase', stepMs: 550, steps: 32, level: (i, step) => ((i - step % 4 + 4) % 4 ? 4 : 0) },
    // One colour after another sinks and comes up again
    {
        name: 'fade',
        stepMs: 600,
        steps: 40,
        level: (i, step) => [4, 4, 4, 3, 2, 1, 1, 2, 3, 4][(step + (i % CHRISTMAS_BULB_COLOURS.length) * 2) % 10]
    }
];

// The string that's up, if one is
let christmasLights = null;
let christmasLightsWatchingWindows = false;

// --- Drawing -------------------------------------------------------------------

function mixChristmasColours(from, to, amount) {
    const channels = colour => [1, 3, 5].map(at => parseInt(colour.slice(at, at + 2), 16));
    const target = channels(to);
    const mixed = channels(from).map((value, i) => Math.round(value + (target[i] - value) * amount));
    return `rgb(${mixed.join(', ')})`;
}

const christmasBulbSprites = new Map();

/** A bulb with its halo, drawn the first time it's needed. look: 0 to 4, 'loose' or 'memoriam' */
function christmasBulbSprite(colour, look) {
    const key = look === 'memoriam' ? look : `${colour}-${look}`;
    if (christmasBulbSprites.has(key)) return christmasBulbSprites.get(key);

    const HALO = 2;
    const sprite = document.createElement('canvas');
    sprite.width = CHRISTMAS_BULB_LOOSE[0].length + HALO * 2;
    sprite.height = CHRISTMAS_BULB.length + HALO * 2;
    const context = sprite.getContext('2d');

    const lit = look === 'memoriam' ? CHRISTMAS_BULB_MEMORIAM : CHRISTMAS_BULB_COLOURS[colour];
    const isGlass = (x, y) => CHRISTMAS_BULB[y] !== undefined && /[^.]/.test(CHRISTMAS_BULB[y][x] || '.');
    const glow = { loose: 0, memoriam: 0.45 }[look] ?? look / CHRISTMAS_LIGHTS_FULL;

    // With no current the glass still has its colour, but no light behind it
    const smoke = look === 'loose' ? 0.8 : 0.62;
    const dead = {
        o: mixChristmasColours(lit.o, '#101418', 0.7),
        b: mixChristmasColours(lit.d, '#30363a', smoke),
        d: mixChristmasColours(lit.d, '#181c20', smoke + 0.08),
        h: look === 'loose' ? '#787c7c' : '#b0bcc0'
    };

    if (glow) {
        for (let y = -HALO; y < CHRISTMAS_BULB.length + HALO; y++) {
            for (let x = -HALO; x < CHRISTMAS_BULB[0].length + HALO; x++) {
                if (isGlass(x, y)) continue;
                const touches = reach => [-reach, 0, reach].some(dx => [-reach, 0, reach].some(dy =>
                    (dx === 0 || dy === 0 || reach === 1) && isGlass(x + dx, y + dy)));
                const strength = touches(1) ? 0.5 : touches(2) ? 0.22 : 0;
                context.globalAlpha = strength * glow;
                context.fillStyle = lit.glow;
                context.fillRect(x + HALO, y + HALO, 1, 1);
            }
        }
        context.globalAlpha = 1;
    }

    (look === 'loose' ? CHRISTMAS_BULB_LOOSE : CHRISTMAS_BULB).forEach((row, y) => {
        [...row].forEach((part, x) => {
            if (part === '.') return;
            context.fillStyle = dead[part];
            context.fillRect(x + HALO, y + HALO, 1, 1);
            if (!glow) return;
            context.globalAlpha = look === 'memoriam' ? 1 : glow;
            context.fillStyle = lit[part];
            context.fillRect(x + HALO, y + HALO, 1, 1);
            context.globalAlpha = 1;
        });
    });

    christmasBulbSprites.set(key, sprite);
    return sprite;
}

// The wire doesn't change until the screen does, so it's painted once per width
function drawChristmasWire(width, swagWidth, bulbs) {
    const wire = document.createElement('canvas');
    wire.width = width;
    wire.height = CHRISTMAS_LIGHTS_HEIGHT;
    const context = wire.getContext('2d');

    // Two strands, twisted together
    for (let x = 0; x < width; x++) {
        const y = christmasWireY(x, swagWidth);
        const twist = x % 6 < 3;
        context.fillStyle = twist ? '#3c7a40' : '#0c3814';
        context.fillRect(x, y, 1, 1);
        context.fillStyle = twist ? '#0c3814' : '#1c5426';
        context.fillRect(x, y + 1, 1, 1);
    }

    bulbs.forEach(({ x, y }) => {
        CHRISTMAS_SOCKET.forEach((row, dy) => [...row].forEach((part, dx) => {
            context.fillStyle = part === 'g' ? '#3c7a40' : '#0c3814';
            context.fillRect(x - 1 + dx, y - CHRISTMAS_SOCKET.length + dy, 1, 1);
        }));
    });
    return wire;
}

function christmasWireY(x, swagWidth) {
    const along = (x % swagWidth) / swagWidth;
    return Math.round(CHRISTMAS_LIGHTS_SAG * 4 * along * (1 - along));
}

function paintChristmasLights(string) {
    const { canvas, bulbs, levels, wire } = string;
    const context = canvas.getContext('2d');
    context.clearRect(0, 0, canvas.width, canvas.height);

    bulbs.forEach(({ x, y }, i) => {
        let look = levels[i];
        if (string.state === 'memoriam') look = 'memoriam';
        else if (i === string.loose && !look) look = 'loose';
        // The sprite's middle column is the bulb's, two pixels of halo in
        context.drawImage(christmasBulbSprite(i % CHRISTMAS_BULB_COLOURS.length, look), x - 5, y - 2);
    });
    context.drawImage(wire, 0, 0);
    string.root.dataset.levels = levels.join('');
}

// Hangs the string across the screen, again whenever the screen's width changes
function hangChristmasLights(string) {
    const width = Math.ceil(string.root.getBoundingClientRect().width);
    if (!width || width === string.width) return;
    string.width = width;

    const swags = Math.max(1, Math.round(width / CHRISTMAS_LIGHTS_SWAG_WIDTH));
    const swagWidth = width / swags;
    string.bulbs = Array.from({ length: swags * CHRISTMAS_LIGHTS_PER_SWAG }, (_, i) => {
        const x = Math.floor((i + 0.5) * swagWidth / CHRISTMAS_LIGHTS_PER_SWAG);
        // Where the glass starts: under the wire and the socket
        return { x, y: christmasWireY(x, swagWidth) + 1 + CHRISTMAS_SOCKET.length };
    });
    string.canvas.width = width;
    string.canvas.height = CHRISTMAS_LIGHTS_HEIGHT;
    string.wire = drawChristmasWire(width, swagWidth, string.bulbs);

    // Bulbs already up keep their light, and new ones match the string
    const level = ['on', 'memoriam'].includes(string.state) ? CHRISTMAS_LIGHTS_FULL : 0;
    const keep = values => string.bulbs.map((_, i) => values[i] ?? level);
    string.levels = keep(string.levels);
    string.targets = keep(string.targets);
    if (string.loose !== null) string.loose = Math.min(string.loose, string.bulbs.length - 1);

    string.root.replaceChildren(string.canvas, ...string.bulbs.map(({ x }, i) => {
        const bulb = makeElement('span', 'christmas-bulb');
        bulb.dataset.bulb = i;
        bulb.style.left = `${x}px`;
        return bulb;
    }));
    paintChristmasLights(string);
}

// --- The controller box ------------------------------------------------------------

function setChristmasLightsState(string, state) {
    string.state = state;
    string.root.dataset.state = state;
}

function christmasLightsAreStill() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// Nobody can see the string in a hidden tab, or behind the maximized main window
function christmasLightsAreCovered() {
    return document.hidden || Boolean(document.querySelector('.win95-container.is-maximized:not(.is-minimized)'));
}

function inMemoriamIsOpen() {
    const win = document.getElementById('inMemoriamWindow');
    return Boolean(win) && !win.hidden;
}

// One timer moves the string along, the other lets a filament warm up or cool
// down. Whatever happens next replaces both.
function haltChristmasLights(string) {
    clearTimeout(string.stepTimer);
    clearTimeout(string.glowTimer);
}

function setChristmasLevels(string, level) {
    string.targets = string.bulbs.map(() => level);
    string.levels = string.targets.slice();
    paintChristmasLights(string);
}

/** Moves every bulb towards its level. Returns whether they're all there. */
function warmChristmasBulbs(string) {
    string.levels = string.levels.map((level, i) =>
        level + Math.max(-2, Math.min(2, string.targets[i] - level)));
    paintChristmasLights(string);
    return string.levels.every((level, i) => level === string.targets[i]);
}

function glowChristmasLights(string) {
    clearTimeout(string.glowTimer);
    if (!warmChristmasBulbs(string)) {
        string.glowTimer = setTimeout(() => glowChristmasLights(string), CHRISTMAS_LIGHTS_FRAME_MS * 2);
    }
}

// Lit, and running through the patterns
function playChristmasLights(string) {
    haltChristmasLights(string);
    setChristmasLightsState(string, 'on');

    if (christmasLightsAreStill()) {
        string.root.dataset.pattern = 'steady';
        setChristmasLevels(string, CHRISTMAS_LIGHTS_FULL);
        return;
    }
    if (christmasLightsAreCovered()) return;

    const pattern = CHRISTMAS_LIGHTS_PATTERNS[string.pattern];
    string.root.dataset.pattern = pattern.name;
    string.targets = string.bulbs.map((_, i) => pattern.level(i, string.step));
    glowChristmasLights(string);

    string.step++;
    if (string.step === pattern.steps) {
        string.step = 0;
        string.pattern = (string.pattern + 1) % CHRISTMAS_LIGHTS_PATTERNS.length;
    }
    string.stepTimer = setTimeout(() => playChristmasLights(string), pattern.stepMs);
}

// Dark, for a moment, before they come on
function plugInChristmasLights(string) {
    haltChristmasLights(string);
    setChristmasLightsState(string, 'waiting');
    setChristmasLevels(string, 0);
    string.stepTimer = setTimeout(() => switchOnChristmasLights(string), CHRISTMAS_LIGHTS_PLUG_IN_MS);
}

// The bulbs come on one after another along the string, in about a second
function switchOnChristmasLights(string) {
    haltChristmasLights(string);
    string.pattern = 0;
    string.step = 0;
    if (christmasLightsAreStill()) {
        playChristmasLights(string);
        return;
    }
    // Saved for when somebody can see it
    if (christmasLightsAreCovered()) {
        setChristmasLightsState(string, 'waiting');
        return;
    }

    setChristmasLightsState(string, 'switching-on');
    setChristmasLevels(string, 0);
    let frame = 0;
    const next = () => {
        frame++;
        const reached = string.bulbs.length * frame * CHRISTMAS_LIGHTS_FRAME_MS / CHRISTMAS_LIGHTS_SWEEP_MS;
        string.targets = string.bulbs.map((_, i) => (i < reached ? CHRISTMAS_LIGHTS_FULL : 0));
        const settled = warmChristmasBulbs(string);
        if (settled && reached >= string.bulbs.length) {
            playChristmasLights(string);
        } else {
            string.stepTimer = setTimeout(next, CHRISTMAS_LIGHTS_FRAME_MS);
        }
    };
    next();
}

// Whatever the string should be doing now: after the tab comes back, a window
// opens or closes, or the visitor's motion setting changes
function resumeChristmasLights(string) {
    if (inMemoriamIsOpen()) {
        if (string.state === 'memoriam') return;
        // The joke is over too, if there was one
        clearTimeout(string.mendTimer);
        haltChristmasLights(string);
        string.loose = null;
        setChristmasLightsState(string, 'memoriam');
        string.root.dataset.pattern = 'steady';
        setChristmasLevels(string, CHRISTMAS_LIGHTS_FULL);
        return;
    }
    if (string.loose !== null) {
        haltChristmasLights(string);
        setChristmasLightsState(string, 'out');
        setChristmasLevels(string, 0);
    } else if (string.state === 'waiting' || string.state === 'switching-on') {
        plugInChristmasLights(string);
    } else {
        playChristmasLights(string);
    }
}

// --- Wired in series ---------------------------------------------------------------

// Runs through some brightnesses for the bulbs that `isAffected` picks
function flickerChristmasLights(string, isAffected, flicker, done) {
    haltChristmasLights(string);
    const [now, ...rest] = flicker;
    string.levels = string.bulbs.map((_, i) => (isAffected(i) ? now : 0));
    string.targets = string.levels.slice();
    paintChristmasLights(string);
    string.stepTimer = setTimeout(() => {
        if (rest.length) flickerChristmasLights(string, isAffected, rest, done);
        else done();
    }, 110);
}

function loosenChristmasBulb(string, index) {
    string.loose = index;
    string.root.dataset.pattern = 'none';
    clearTimeout(string.mendTimer);
    string.mendTimer = setTimeout(() => mendChristmasLights(string), CHRISTMAS_LIGHTS_MEND_MS);

    if (christmasLightsAreStill()) {
        resumeChristmasLights(string);
        return;
    }
    // Its own bulb is dead at once, and the rest take a moment to give up
    setChristmasLightsState(string, 'going-out');
    flickerChristmasLights(string, i => i !== index, [1, 3, 1], () => resumeChristmasLights(string));
}

function mendChristmasLights(string) {
    clearTimeout(string.mendTimer);
    string.loose = null;
    switchOnChristmasLights(string);
}

function clickChristmasBulb(string, index) {
    if (string.state === 'on' || string.state === 'switching-on') {
        loosenChristmasBulb(string, index);
    } else if (string.state === 'out' && index === string.loose) {
        mendChristmasLights(string);
    } else if (string.state === 'out' && !string.levels[index]) {
        // For half a second it looks like this was the one
        const hope = christmasLightsAreStill() ? [2, 2, 2, 2, 2] : [2, 3, 1, 3, 1];
        flickerChristmasLights(string, i => i === index, hope, () => resumeChristmasLights(string));
    }
    // Going out, it ignores the second half of a double-click
}

// --- Putting it up and taking it down --------------------------------------------------

async function startChristmasLights() {
    if (christmasLights) return;
    const watching = new AbortController();
    const string = {
        root: makeElement('div'),
        canvas: document.createElement('canvas'),
        watching,
        bulbs: [],
        levels: [],
        targets: [],
        loose: null,
        pattern: 0,
        step: 0
    };
    christmasLights = string;
    await loadStylesheet('css/christmas-lights.min.css');
    // Taken down again while that loaded
    if (christmasLights !== string) return;

    string.root.id = 'christmasLights';
    string.root.setAttribute('aria-hidden', 'true');
    document.body.prepend(string.root);
    hangChristmasLights(string);

    string.root.addEventListener('click', event => {
        const bulb = event.target.closest('.christmas-bulb');
        if (bulb) clickChristmasBulb(string, Number(bulb.dataset.bulb));
    });

    const { signal } = watching;
    const resume = () => resumeChristmasLights(string);
    document.addEventListener('visibilitychange', resume, { signal });
    window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', resume, { signal });

    string.resizing = new ResizeObserver(() => hangChristmasLights(string));
    string.resizing.observe(string.root);

    // Maximizing is a class on the main window, with or without a window
    // manager. Its other classes come and go too, and don't matter here.
    let wasCovered = christmasLightsAreCovered();
    string.maximizing = new MutationObserver(() => {
        if (christmasLightsAreCovered() === wasCovered) return;
        wasCovered = !wasCovered;
        resume();
    });
    const mainWindow = document.querySelector('.win95-container');
    if (mainWindow) string.maximizing.observe(mainWindow, { attributeFilter: ['class'] });

    // Only the home page has a window manager. It has no unsubscribe, so this
    // is done once and asks for whichever string is up at the time.
    if (window.WindowManager && !christmasLightsWatchingWindows) {
        christmasLightsWatchingWindows = true;
        WindowManager.subscribe(() => {
            if (!christmasLights || !christmasLights.root.isConnected) return;
            const wasMemoriam = christmasLights.state === 'memoriam';
            if (inMemoriamIsOpen() !== wasMemoriam) resumeChristmasLights(christmasLights);
        });
    }

    setChristmasLightsState(string, 'waiting');
    resume();
}

function stopChristmasLights() {
    const string = christmasLights;
    if (!string) return;
    christmasLights = null;

    haltChristmasLights(string);
    clearTimeout(string.mendTimer);
    string.watching.abort();
    if (string.resizing) string.resizing.disconnect();
    if (string.maximizing) string.maximizing.disconnect();
    string.root.remove();
}
