// My Garmins, drawn pixel by pixel on a small canvas that the stylesheet
// scales up (css/strava.css). Drawn for the site rather than using Garmin's
// product photos, and so that each one can show a time.

const GARMIN_WIDTH = 112;
const GARMIN_HEIGHT = 140;

// The middle of every round watch
const GARMIN_CX = 56;
const GARMIN_CY = 70;

// 3x5 letters and digits, a number per row: each is 3 bits wide
const GARMIN_SMALL_FONT = {
    A: [2, 5, 7, 5, 5], C: [3, 4, 4, 4, 3], D: [6, 5, 5, 5, 6], E: [7, 4, 6, 4, 7], F: [7, 4, 6, 4, 4],
    G: [3, 4, 5, 5, 3], H: [5, 5, 7, 5, 5], I: [7, 2, 2, 2, 7], L: [4, 4, 4, 4, 7], M: [5, 7, 7, 5, 5],
    N: [6, 5, 5, 5, 5], O: [2, 5, 5, 5, 2], P: [6, 5, 6, 4, 4], R: [6, 5, 6, 5, 5], S: [3, 4, 2, 1, 6],
    T: [7, 2, 2, 2, 2], U: [5, 5, 5, 5, 7], W: [5, 5, 7, 7, 5], X: [5, 5, 2, 5, 5], Y: [5, 5, 2, 2, 2],
    Z: [7, 1, 2, 4, 7],
    0: [7, 5, 5, 5, 7], 1: [2, 6, 2, 2, 7], 2: [7, 1, 7, 4, 7], 3: [7, 1, 3, 1, 7], 4: [5, 5, 7, 1, 1],
    5: [7, 4, 7, 1, 7], 6: [7, 4, 7, 5, 7], 7: [7, 1, 1, 2, 2], 8: [7, 5, 7, 5, 7], 9: [7, 5, 7, 1, 7],
    '/': [1, 1, 2, 4, 4], ' ': [0, 0, 0, 0, 0]
};

// 5x7 digits, for the time
const GARMIN_DIGITS = {
    0: [14, 17, 17, 17, 17, 17, 14], 1: [4, 12, 4, 4, 4, 4, 14], 2: [14, 17, 1, 2, 4, 8, 31],
    3: [14, 17, 1, 6, 1, 17, 14], 4: [2, 6, 10, 18, 31, 2, 2], 5: [31, 16, 30, 1, 1, 17, 14],
    6: [14, 16, 16, 30, 17, 17, 14], 7: [31, 1, 2, 2, 4, 4, 4], 8: [14, 17, 17, 14, 17, 17, 14],
    9: [14, 17, 17, 15, 1, 1, 14]
};

// --- Pixels ----------------------------------------------------------------

// Canvas shapes have soft edges, so these fill whole pixels instead
function garminPen(canvas) {
    canvas.width = GARMIN_WIDTH;
    canvas.height = GARMIN_HEIGHT;
    const ctx = canvas.getContext('2d');

    function rect(x, y, width, height, colour) {
        ctx.fillStyle = colour;
        ctx.fillRect(x, y, width, height);
    }

    // Fills every pixel of the box whose middle passes the test
    function fill(x, y, width, height, colour, isInside) {
        ctx.fillStyle = colour;
        for (let row = Math.floor(y); row < y + height; row++) {
            for (let column = Math.floor(x); column < x + width; column++) {
                if (isInside(column + 0.5, row + 0.5)) ctx.fillRect(column, row, 1, 1);
            }
        }
    }

    function ring(cx, cy, outer, inner, colour) {
        fill(cx - outer, cy - outer, outer * 2, outer * 2, colour, (x, y) => {
            const distance = Math.hypot(x - cx, y - cy);
            return distance <= outer && distance >= inner;
        });
    }

    function disc(cx, cy, radius, colour) {
        ring(cx, cy, radius, 0, colour);
    }

    function roundRect(x, y, width, height, radius, colour) {
        fill(x, y, width, height, colour, (px, py) => {
            const dx = Math.max(x + radius - px, 0, px - (x + width - radius));
            const dy = Math.max(y + radius - py, 0, py - (y + height - radius));
            return Math.hypot(dx, dy) <= radius;
        });
    }

    // A strap that gets wider or narrower from its top to its bottom
    function taper(y, height, fromWidth, toWidth, colour) {
        for (let row = 0; row < height; row++) {
            const half = Math.round((fromWidth + (toWidth - fromWidth) * row / (height - 1)) / 2);
            rect(GARMIN_CX - half, y + row, half * 2, 1, colour);
        }
    }

    // A line out from a point at a clock angle: 0 is 12 o'clock, 90 is 3 o'clock
    function ray(cx, cy, degrees, from, to, width, colour) {
        const angle = degrees * Math.PI / 180;
        const [dx, dy] = [Math.sin(angle), -Math.cos(angle)];
        const reach = to + width;
        fill(cx - reach, cy - reach, reach * 2, reach * 2, colour, (x, y) => {
            const along = (x - cx) * dx + (y - cy) * dy;
            const across = Math.abs((x - cx) * dy - (y - cy) * dx);
            return along >= from && along <= to && across <= width / 2;
        });
    }

    function glyph(rows, columns, x, y, scale, colour) {
        rows.forEach((bits, row) => {
            for (let column = 0; column < columns; column++) {
                if (bits & (1 << (columns - 1 - column))) {
                    rect(x + column * scale, y + row * scale, scale, scale, colour);
                }
            }
        });
    }

    // Small text, centred on cx
    function text(value, cx, y, colour) {
        const characters = [...String(value)];
        let x = Math.round(cx - (characters.length * 4 - 1) / 2);
        characters.forEach(character => {
            glyph(GARMIN_SMALL_FONT[character], 3, x, y, 1, colour);
            x += 4;
        });
    }

    // Big digits, centred on cx. A colon is narrower than a digit.
    function time(value, cx, y, scale, colour) {
        const characters = [...value];
        const widthOf = character => (character === ':' ? 2 : 6) * scale;
        const width = characters.reduce((total, character) => total + widthOf(character), 0) - scale;
        let x = Math.round(cx - width / 2);
        characters.forEach(character => {
            if (character === ':') {
                rect(x, y + 2 * scale, scale, scale, colour);
                rect(x, y + 4 * scale, scale, scale, colour);
            } else {
                glyph(GARMIN_DIGITS[character], 5, x, y, scale, colour);
            }
            x += widthOf(character);
        });
    }

    return { rect, disc, ring, roundRect, taper, ray, text, time };
}

const garminTwoDigits = number => String(number).padStart(2, '0');
const garminTime = date => `${garminTwoDigits(date.getHours())}:${garminTwoDigits(date.getMinutes())}`;
const garminWeekday = date => ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][date.getDay()];

// Zulu time, as the Tactical models show it. The times are South African, two
// hours ahead of it all year.
const garminZulu = date => garminTwoDigits((date.getHours() + 22) % 24) + garminTwoDigits(date.getMinutes());

// --- The watches -----------------------------------------------------------

function drawForerunner310XT(canvas, date) {
    const pen = garminPen(canvas);
    const ink = '#101010';

    // The strap, with its orange holes
    pen.taper(0, 32, 46, 56, '#5c5f61');
    pen.taper(108, 32, 56, 46, '#5c5f61');
    [2, 132].forEach(y => [38, 60].forEach(x => pen.roundRect(x, y, 14, 6, 3, '#f06a22')));
    [13, 126].forEach(y => pen.rect(34, y, 44, 1, '#45484a'));

    // Side buttons, then the case
    [44, 76].forEach(y => {
        pen.roundRect(4, y, 8, 18, 3, '#3c3f41');
        pen.roundRect(100, y, 8, 18, 3, '#3c3f41');
    });
    pen.roundRect(7, 19, 98, 102, 24, '#4a4d4f');
    pen.roundRect(9, 21, 94, 98, 22, '#b4b7b9');
    pen.roundRect(11, 23, 90, 94, 20, '#cfd2d3');

    // The orange frame and the screen
    pen.roundRect(16, 29, 80, 62, 8, '#f06a22');
    pen.roundRect(18, 31, 76, 58, 6, '#7d8082');
    pen.rect(22, 35, 68, 42, '#a9ada8');
    pen.text('TIME', 32, 37, ink);
    pen.time(garminTime(date), 56, 44, 2, ink);
    pen.rect(22, 60, 68, 1, ink);
    pen.rect(55, 60, 1, 17, ink);
    pen.text('DATE', 39, 63, ink);
    pen.text(`${garminTwoDigits(date.getDate())}/${garminTwoDigits(date.getMonth() + 1)}`, 39, 70, ink);
    pen.text('YEAR', 73, 63, ink);
    pen.text(date.getFullYear(), 73, 70, ink);
    pen.text('GARMIN', 56, 81, '#e8eaea');

    // Lap and start
    [['LAP', 33], ['START', 79]].forEach(([label, cx]) => {
        pen.roundRect(cx - 13, 96, 26, 13, 5, '#3c3f41');
        pen.text(label, cx, 100, '#f0f0f0');
    });
}

// The parts every Instinct shares. Its screen has two colours, and a small
// round window cut into it that shows its own thing.
function drawInstinct(canvas, { colours, screen, isBig, marks, subWindow, above, labels, time }) {
    const pen = garminPen(canvas);
    const radius = isBig ? 50 : 47;

    // The strap, with its slots
    pen.taper(0, 34, 44, 58, colours.strap);
    pen.taper(106, 34, 58, 44, colours.strap);
    [5, 11].forEach(y => {
        pen.roundRect(45, y, 22, 3, 1, colours.shadow);
        pen.roundRect(45, GARMIN_HEIGHT - y - 3, 22, 3, 1, colours.shadow);
    });

    // Three buttons on the left and two on the right
    [-118, -90, -62, 62, 118].forEach(degrees =>
        pen.ray(GARMIN_CX, GARMIN_CY, degrees, radius - 4, radius + 4, 13, colours.button));

    // The case and its bezel
    pen.disc(GARMIN_CX, GARMIN_CY, radius, colours.shadow);
    pen.disc(GARMIN_CX, GARMIN_CY, radius - 1, colours.bezel);
    pen.ring(GARMIN_CX, GARMIN_CY, 39, 38, colours.shadow);
    if (isBig) {
        // A knurled ring, and a screw in each corner
        for (let degrees = 0; degrees < 360; degrees += 6) {
            pen.ray(GARMIN_CX, GARMIN_CY, degrees, 41, 43, 1, colours.shadow);
        }
        [45, 135, 225, 315].forEach(degrees => {
            const angle = degrees * Math.PI / 180;
            const x = Math.round(GARMIN_CX + 46 * Math.sin(angle));
            const y = Math.round(GARMIN_CY - 46 * Math.cos(angle));
            pen.disc(x, y, 5, colours.shadow);
            pen.disc(x, y, 4, '#4c4c4c');
            pen.rect(x - 1, y - 1, 2, 2, '#101010');
        });
    } else {
        for (let degrees = 30; degrees < 360; degrees += 30) {
            pen.ray(GARMIN_CX, GARMIN_CY, degrees, 41, 43, 2, colours.mark);
        }
        pen.rect(55, 26, 2, 1, colours.mark);
        pen.rect(54, 27, 4, 1, colours.mark);
        pen.rect(53, 28, 6, 1, colours.mark);
    }

    // The glass
    pen.disc(GARMIN_CX, GARMIN_CY, 38, '#0c0c0c');
    pen.disc(GARMIN_CX, GARMIN_CY, 35, screen.background);
    if (marks) {
        [45, 135, 225, 315].forEach(degrees => pen.ray(GARMIN_CX, GARMIN_CY, degrees, 33, 37, 2, marks));
    }

    // The small round window
    pen.disc(75, 54, 13, '#0c0c0c');
    pen.disc(75, 54, 11, screen.ink);
    pen.disc(75, 54, 10, subWindow.isDark ? screen.background : screen.ink);
    const subInk = subWindow.isDark ? screen.ink : screen.background;
    pen.text(subWindow.lines[0], 75, 48, subInk);
    pen.text(subWindow.lines[1], 75, 55, subInk);

    above(pen, screen.ink);
    pen.time(time, GARMIN_CX, 70, 2, screen.ink);
    labels.forEach(([label, y, colour]) => pen.text(label, GARMIN_CX, y, colour || screen.ink));
}

// The little bar graph on their watch faces
function drawGarminGraph(pen, ink) {
    [3, 5, 4, 7, 6, 8, 5, 4, 6, 9, 7, 5].forEach((height, i) => pen.rect(33 + i * 2, 63 - height, 1, height, ink));
    pen.rect(33, 64, 23, 1, ink);
}

const GARMIN_SCREEN = { background: '#0c0c0c', ink: '#d8dcd2' };

function drawInstinctSeafoam(canvas, date) {
    drawInstinct(canvas, {
        colours: { strap: '#a3b8c2', shadow: '#54707f', button: '#8ea6b2', bezel: '#b4c7cf', mark: '#1c3644' },
        screen: GARMIN_SCREEN,
        subWindow: { lines: [garminWeekday(date), garminTwoDigits(date.getDate())] },
        above: drawGarminGraph,
        time: garminTime(date),
        labels: [['GARMIN', 92]]
    });
}

function drawInstinctTactical(canvas, date) {
    drawInstinct(canvas, {
        colours: { strap: '#262626', shadow: '#0a0a0a', button: '#1c1c1c', bezel: '#303030', mark: '#707070' },
        screen: GARMIN_SCREEN,
        subWindow: { lines: [garminWeekday(date), garminTwoDigits(date.getDate())], isDark: true },
        above: (pen, ink) => {
            pen.text('ZULU', 44, 52, ink);
            pen.text(garminZulu(date), 44, 59, ink);
        },
        time: garminTime(date),
        labels: [['TACTICAL', 35, '#909090'], ['GARMIN', 92]]
    });
}

function drawInstinct2XTactical(canvas, date) {
    drawInstinct(canvas, {
        isBig: true,
        colours: { strap: '#202020', shadow: '#080808', button: '#181818', bezel: '#2c2c2c' },
        screen: GARMIN_SCREEN,
        marks: '#e02020',
        subWindow: { lines: ['ZULU', garminZulu(date)], isDark: true },
        above: drawGarminGraph,
        time: garminTime(date),
        labels: [
            ['SOLAR', 35, '#e02020'],
            [`${garminWeekday(date)} ${garminTwoDigits(date.getDate())}`, 88],
            ['TACTICAL', 96, '#b0b0b0']
        ]
    });
}

// The current one. It's also the watch the two screens are compared on, so its
// screen can be lit differently.
function drawInstinct2XSolar(canvas, date, screen = GARMIN_SCREEN) {
    drawInstinct(canvas, {
        isBig: true,
        colours: { strap: '#4e4c48', shadow: '#1e1d1b', button: '#34322f', bezel: '#565450' },
        screen,
        marks: '#e8e8e8',
        subWindow: { lines: [garminWeekday(date), garminTwoDigits(date.getDate())] },
        above: drawGarminGraph,
        time: garminTime(date),
        labels: [['SOLAR', 92]]
    });
}

function drawFenix7X(canvas, date) {
    const pen = garminPen(canvas);
    const steel = '#4a4845';

    // The metal bracelet, link by link
    pen.taper(0, 34, 46, 58, steel);
    pen.taper(106, 34, 58, 46, steel);
    [6, 14, 125, 133].forEach(y => pen.rect(32, y, 48, 1, '#1c1b1a'));
    [0, 15, 120, 134].forEach(y => pen.rect(48, y, 16, 5, '#5e5c58'));

    // Buttons, lugs, case and bezel
    [-118, -90, -62, 62, 118].forEach(degrees => pen.ray(GARMIN_CX, GARMIN_CY, degrees, 44, 52, 8, '#2c2a28'));
    pen.disc(GARMIN_CX, GARMIN_CY, 49, '#1c1b1a');
    pen.disc(GARMIN_CX, GARMIN_CY, 48, '#3c3a38');
    pen.ring(GARMIN_CX, GARMIN_CY, 48, 47, '#6a6864');
    [35, 145, 215, 325].forEach(degrees => {
        const angle = degrees * Math.PI / 180;
        const x = Math.round(GARMIN_CX + 49 * Math.sin(angle));
        const y = Math.round(GARMIN_CY - 49 * Math.cos(angle));
        pen.disc(x, y, 5, '#2c2a28');
        pen.disc(x, y, 3, '#8a8884');
    });
    for (let degrees = 0; degrees < 360; degrees += 30) {
        pen.ray(GARMIN_CX, GARMIN_CY, degrees, 42, 45, 1, '#a8a6a2');
    }
    pen.disc(GARMIN_CX, GARMIN_CY, 40, '#3a1c22');
    pen.disc(GARMIN_CX, GARMIN_CY, 37, '#0c0c0c');

    // Hour marks, the name and the date
    for (let degrees = 0; degrees < 360; degrees += 30) {
        pen.ray(GARMIN_CX, GARMIN_CY, degrees, 33, 36, 2, '#8c8c8c');
    }
    pen.text('FENIX', GARMIN_CX, 43, '#d8dcd2');
    pen.text(`${garminWeekday(date)} ${garminTwoDigits(date.getDate())}`, GARMIN_CX, 51, '#a0a0a0');

    // Its three small dials
    [[36, 72, '7X'], [76, 72, '37D'], [56, 90, '28D']].forEach(([x, y, label]) => {
        pen.ring(x, y, 10, 8.5, '#e85c10');
        pen.text(label, x, y - 2, '#d8dcd2');
    });

    const minutes = date.getMinutes();
    pen.ray(GARMIN_CX, GARMIN_CY, (date.getHours() % 12) * 30 + minutes / 2, 0, 19, 3, '#e8ece2');
    pen.ray(GARMIN_CX, GARMIN_CY, minutes * 6, 0, 30, 2, '#e8ece2');
    pen.ray(GARMIN_CX, GARMIN_CY, 210, -6, 30, 1, '#ff6a10');
    pen.disc(GARMIN_CX, GARMIN_CY, 2, '#ff6a10');
}
