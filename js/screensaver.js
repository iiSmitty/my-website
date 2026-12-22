// Inactivity tracker and screensaver launcher
let inactivityTime = 0;
const inactivityLimit = 3 * 60 * 1000; // 3 minutes in milliseconds
let timer;
let screensaverActive = false;
let p5Instance;

// p5.js is about 1 MB, and only the screensaver uses it, so it loads the
// first time the screensaver starts rather than with the page. Pinned to this
// exact file: the hash is the one cdnjs publishes for it.
const P5_URL = 'https://cdnjs.cloudflare.com/ajax/libs/p5.js/1.11.3/p5.min.js';
const P5_INTEGRITY = 'sha512-I0Pwwz3PPNQkWes+rcSoQqikKFfRmTfGQrcNzZbm8ALaUyJuFdyRinl805shE8xT6iEWsWgvRxdXb3yhQNXKoA==';
let p5Promise = null;

function loadP5() {
    if (!p5Promise) {
        p5Promise = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = P5_URL;
            script.integrity = P5_INTEGRITY;
            script.crossOrigin = 'anonymous';
            script.onload = resolve;
            script.onerror = () => {
                // Let the next start try again
                p5Promise = null;
                script.remove();
                reject(new Error('p5.js did not load'));
            };
            document.head.appendChild(script);
        });
    }
    return p5Promise;
}

// At Christmas (christmas.js) some of the flags are baubles, presents, stars
// and candy canes instead. Asked each time the screensaver starts, since the
// theme can change while the page is open and the p5 sketch is only made once.
let screensaverIsFestive = false;

// Two flags in five become an ornament
const ORNAMENT_SHARE = 0.4;

// Pixel art, 16 by 16: a letter per pixel, looked up in ORNAMENT_COLOURS
const ORNAMENT_BAUBLE = [
    '......kkk.......',
    '......k.k.......',
    '.....yyyyy......',
    '.....ynnny......',
    '....bbbbbbb.....',
    '..bbbbbbbbbdd...',
    '.bbbwwbbbbbbdd..',
    '.bbwwbbbbbbbdd..',
    'bbbwbbbbbbbbbdd.',
    'yyyyyyyyyyyyynn.',
    'ynynynynynynynn.',
    'yyyyyyyyyyyyynn.',
    '.bbbbbbbbbbbdd..',
    '.bbbbbbbbbbddd..',
    '..dbbbbbbbddd...',
    '....ddddddd.....'
];
const ORNAMENT_PRESENT = [
    '...yyy....yyy...',
    '..yy.yy..yy.yy..',
    '..yy..yyyy..yy..',
    '...yyyynnyyyy...',
    '......ynny......',
    'bbbbbbyyynbbbbbd',
    'bbbbbbyyynbbbbbd',
    'bbbbbbyyynbbbbbd',
    'dddddddnnndddddd',
    '.bbbbbyyynbbbbd.',
    '.bbbbbyyynbbbbd.',
    '.yyyyyyyyyyyyyn.',
    '.nnnnnyyynnnnnn.',
    '.bbbbbyyynbbbbd.',
    '.bbbbbyyynbbbbd.',
    '.dddddnnnnddddd.'
];
const ORNAMENT_STAR = [
    '.......yy.......',
    '.......yy.......',
    '......ywyn......',
    '......ywyn......',
    '.....ywwyyn.....',
    'yyyyyywyyyynnnnn',
    '.yywwwwyyyyyynn.',
    '..yywwyyyyyynn..',
    '...yywyyyyynn...',
    '...yyyyyyyynn...',
    '...yyyyyyyyyn...',
    '..yyyyyyyyyynn..',
    '..yyyyynnyyynn..',
    '.yyyynn..nnyynn.',
    '.yynn......nnnn.',
    '.nn..........nn.'
];
const ORNAMENT_CANDY_CANE = [
    '.....wwbbbw.....',
    '....wwwbbbwww...',
    '...bwwwbbbwwwb..',
    '...bbwws..wwbb..',
    '..bbbbs....bbbb.',
    '..dbbb.....bbbw.',
    '...........bwww.',
    '...........wwws.',
    '...........wwbb.',
    '...........bbbb.',
    '...........bbbw.',
    '...........bwww.',
    '...........wwws.',
    '...........wwbb.',
    '...........bbbd.',
    '............dd..'
];

// b and d are the ornament's own colour and its shaded side
const ORNAMENT_COLOURS = { w: '#ffffff', s: '#c0c0c0', k: '#c0c0c0', y: '#ffd83c', n: '#d08c00' };
const ORNAMENTS = [
    { art: ORNAMENT_BAUBLE, b: '#ff2828', d: '#a80808' },
    { art: ORNAMENT_BAUBLE, b: '#3c78ff', d: '#1838b0' },
    { art: ORNAMENT_PRESENT, b: '#18b840', d: '#087028' },
    { art: ORNAMENT_PRESENT, b: '#e02020', d: '#900808' },
    { art: ORNAMENT_STAR },
    { art: ORNAMENT_CANDY_CANE, b: '#ff2020', d: '#b00808' }
];

// Four times its size, so p5 shrinks it to fit like it does the flags'
// pictures, and the pixels stay square up close
function drawOrnament(p, { art, ...own }) {
    const SCALE = 4;
    const picture = p.createGraphics(art[0].length * SCALE, art.length * SCALE);
    const colours = { ...ORNAMENT_COLOURS, ...own };
    picture.noStroke();
    art.forEach((row, y) => [...row].forEach((letter, x) => {
        if (letter === '.') return;
        picture.fill(colours[letter]);
        picture.rect(x * SCALE, y * SCALE, SCALE, SCALE);
    }));
    // A plain image, so no second canvas is left in the page
    const image = picture.get();
    picture.remove();
    return image;
}

// P5.js screensaver code
// Based on https://github.com/miresk/flying-windows by miresk
const screensaver = (p) => {
    let speed = 4;
    let windows = [];
    let windowsNum = 500;
    let imgs = [];
    // Drawn the first time they're needed
    let ornaments = null;

    p.preload = function() {
        for (let i = 1; i <= 5; i++) {
            imgs[i-1] = p.loadImage('images/microsoft-windows-' + i + '.png');
        }
    }

    class Window {
        constructor() {
            this.x = p.random(-p.width, p.width);
            this.y = p.random(-p.height, p.height);
            this.z = p.random(p.width);
            this.pz = this.z;
            this.img = p.random(imgs);
            // What it is at Christmas. Settled once, so it doesn't change
            // partway through its flight.
            this.ornament = p.random() < ORNAMENT_SHARE ? p.floor(p.random(ORNAMENTS.length)) : null;
        }

        picture() {
            const isOrnament = screensaverIsFestive && this.ornament !== null;
            return isOrnament ? ornaments[this.ornament] : this.img;
        }

        update() {
            this.z = this.z - speed;

            if (this.z < 1) {
                this.z = p.width/2;
                this.x = p.random(-p.width, p.width);
                this.y = p.random(-p.height, p.height);
                this.pz = this.z;
            }
        }

        show() {
            let sx = p.map(this.x/this.z, 0, 1, 0, p.width/2);
            let sy = p.map(this.y/this.z, 0, 1, 0, p.height/2);

            let r = p.map(this.z, 0, p.width/2, 26, 4);
            p.image(this.picture(), sx, sy, r, r);

            this.pz = this.z;
        }
    }

    p.setup = function() {
        const screensaverContainer = document.getElementById('screensaver-container');
        const canvas = p.createCanvas(window.innerWidth, window.innerHeight);
        canvas.parent(screensaverContainer);

        for(let i = 0; i < windowsNum; i++) {
            windows[i] = new Window();
        }
    }

    p.draw = function() {
        if (screensaverIsFestive && !ornaments) {
            ornaments = ORNAMENTS.map(ornament => drawOrnament(p, ornament));
        }
        p.background(0);
        p.translate(p.width/2, p.height/2);
        for(let i = 0; i < windows.length; i++) {
            windows[i].update();
            windows[i].show();
        }
    }

    p.windowResized = function() {
        p.resizeCanvas(window.innerWidth, window.innerHeight);
    }
};

// Create the screensaver container element
function createScreensaverContainer() {
    const container = document.createElement('div');
    container.id = 'screensaver-container';
    container.style.display = 'none';
    document.body.appendChild(container);
    return container;
}

// Start the screensaver. Resolves once it's running, or once it has given up
// because p5.js wouldn't load. Desktop Themes says whether it's festive, to
// preview a theme that hasn't been applied yet.
async function startScreensaver({ festive = Boolean(window.Christmas && window.Christmas.shows('screensaver')) } = {}) {
    if (screensaverActive) return;
    screensaverActive = true;
    screensaverIsFestive = festive;

    const container = document.getElementById('screensaver-container') || createScreensaverContainer();

    if (!p5Instance) {
        try {
            await loadP5();
        } catch {
            // No screensaver, rather than an empty layer over the page
            screensaverActive = false;
            resetTimer();
            return;
        }
        // Back before p5.js arrived: it starts next time instead
        if (!screensaverActive) return;
        // A start made while this one waited may have got there first
        if (!p5Instance) p5Instance = new p5(screensaver, container);
    }

    container.style.display = 'block';
}

// Stop the screensaver
function stopScreensaver() {
    if (!screensaverActive) return;

    const container = document.getElementById('screensaver-container');
    if (container) {
        container.style.display = 'none';
    }

    screensaverActive = false;
    resetTimer();
}

// Reset the inactivity timer
function resetTimer() {
    clearTimeout(timer);
    inactivityTime = 0;
    timer = setTimeout(checkInactivity, 1000); // Check every second
}

// Check if the user has been inactive for the set limit
function checkInactivity() {
    inactivityTime += 1000;

    if (inactivityTime >= inactivityLimit) {
        startScreensaver();
    } else {
        timer = setTimeout(checkInactivity, 1000);
    }
}

// Track user activity and reset timer
function trackActivity() {
    if (screensaverActive) {
        stopScreensaver();
    } else {
        resetTimer();
    }
}

// Initialize the inactivity tracker
function initInactivityTracker() {
    // Desktop only (mobile-detection.js sets the class, and runs first)
    if (document.body.classList.contains('is-touch-device')) {
        return;
    }

    // Create the screensaver container
    createScreensaverContainer();

    // Set up event listeners for user activity
    const activityEvents = [
        'mousedown', 'mousemove', 'keypress',
        'scroll', 'touchstart', 'click', 'keydown'
    ];

    activityEvents.forEach(event => {
        document.addEventListener(event, trackActivity, true);
    });

    // Start the inactivity timer
    resetTimer();
}

// Initialize when the DOM is ready
document.addEventListener('DOMContentLoaded', initInactivityTracker);