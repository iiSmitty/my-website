// ADVENT.EXE: an Advent calendar is twenty-four little windows, and this is
// Windows. Each one is a tiny Win95 window behind shutters, in the same
// shuffled order every year. Opening one swings the shutters aside and shows
// a picture, and its story in the pane below.
//
// Loaded by openAdventCalendar() (christmas.js) the first time it's opened:
// from the desktop, the Start menu or the Christmas row in the identity
// block. christmas.js knows the date in Cape Town and remembers which windows
// have been opened; this file never keeps either for itself.
//
// The stories run every year, so nothing in them may go stale. The ones about
// coffee, music and television read the site's own data when they're opened.
// Window 24 has a carol, in advent-carol.js, which loads when it's played.

// Left to right, top to bottom on a desktop: six across, or four on a phone
const ADVENT_ORDER = [
    17, 4, 22, 9, 13, 1,
    8, 20, 11, 6, 24, 15,
    2, 14, 18, 3, 10, 21,
    12, 23, 5, 16, 7, 19
];

// Slightly different sizes, like windows people have resized: the width and
// height of each window's pane, in pixels of the art (which is 24 by 24)
const ADVENT_SIZES = [[28, 26], [26, 28], [30, 24], [28, 24], [30, 26], [26, 26], [28, 28]];

const ADVENT_SHUTTERS = ['green', 'blue', 'red'];

// --- The pictures --------------------------------------------------------------------
// Each is 24 by 24 pixels: its background, then its rectangles in the order
// they're painted, as a colour followed by x,y,width,height (height 1 if it's
// left out, and width 1 too). The capitals and numbers are colours from
// outside Win95's sixteen.

const ADVENT_COLOURS = {
    k: '#000000', w: '#ffffff', s: '#c0c0c0', g: '#808080', n: '#000080', b: '#0000ff',
    t: '#008080', c: '#00ffff', G: '#008000', l: '#00ff00', m: '#800000', r: '#ff0000',
    y: '#ffff00', p: '#800080',
    S: '#78b4e8', B: '#804000', O: '#ff8000', P: '#ff8cb4', R: '#d02060', d: '#f0d890',
    e: '#f4ecd4', E: '#d8d0b0', u: '#000040', a: '#e0a878', h: '#a8b8ff', H: '#4860d0',
    M: '#606878', F: '#003800', T: '#c06830', W: '#2060b0'
};

const ADVENT_PICTURES = {
    // Three floppy disks
    1: ['t', `k 7,1,16,16 m 8,2,14,14 s 11,2,8,4 k 4,4,16,16 G 5,5,14,14 s 8,5,8,4
        k 1,7,16,16 W 2,8,14,14 s 5,8,8,5 k 10,9,2,3 w 4,15,10,7 r 8,16,2,5 7,17 7,20,4 k 15,9`],
    // A palm in the south-easter
    2: ['S', `d 0,21,24,3 B 15,18,2,3 14,15,2,3 13,12,2,3 12,10,2,2 11,8,2,2
        G 8,5,5 3,6,10 1,7,6 4,8,8 1,9,6 5,10,6 2,11,5 1,12,2 12,7,3 13,8,2 F 3,7,9 7,9,4 4,11,3
        w 14,3,9 13,4 17,9,7 16,10 19,14,5 18,15 1,2,7 2,16,7 1,17`],
    // A heart, and its beat
    3: ['k', `F 4,0,1,24 9,0,1,24 14,0,1,24 19,0,1,24 0,4,24 0,9,24 0,14,24 0,19,24
        r 5,4,5 14,4,5 4,5,7 13,5,7 3,6,18,5 4,11,16 5,12,14 6,13,12 7,14,10 8,15,8 9,16,6 10,17,4 11,18,2
        P 5,6,3 5,7,2 l 0,10,3 21,10,3 w 3,10,5 8,8,1,3 9,6,1,3 10,6,1,7 11,10,1,5 12,12,1,3 13,9,1,4 14,10,7`],
    // JS
    4: ['y', `k 9,10,3,10 5,19,6,3 5,16,2,4 14,10,7,3 14,10,3,6 14,14,7,3 18,14,3,7 14,19,7,3`],
    // The Recycle Bin
    5: ['t', `k 7,1,7,8 w 8,2,5,7 g 9,4,3 9,6,3 k 12,3,7,6 w 13,4,5,5 g 14,6,3
        k 3,8,18,2 s 4,8,16 k 4,10,16,5 5,15,14,5 6,20,12,3 s 5,10,14,5 6,15,12,5 7,20,10,2 w 5,10,1,5 6,15,1,5
        g 18,10,1,5 17,15,1,5 G 10,11,4 9,12,2 13,12,2 8,13,2,2 14,13,2,2 8,17,8 9,18,6 10,10 15,15,1,2 7,15,2`],
    // A loudspeaker
    6: ['n', `k 2,8,6,8 8,6,2,12 10,4,2,16 s 3,9,5,6 8,7,1,10 9,6,1,12 10,5,1,14 w 3,9,5 g 3,14,5 10,18 9,17
        y 14,9 15,10,1,4 14,14 16,6 17,7 18,8,1,8 17,16 16,17 19,3 20,4 21,5 22,6,1,12 21,18 20,19 19,20`],
    // A takeaway coffee, with wings
    7: ['W', `w 0,5,3 0,6,5 0,7,7 1,8,6 1,9,6 2,10,5 3,11,5 4,12,4 5,13,3 21,5,3 19,6,5 17,7,7 17,8,6 17,9,6 17,10,5 16,11,5 16,12,4 16,13,3
        s 2,8,5 3,10,4 5,12,3 17,8,5 17,10,4 16,12,3
        k 7,4,10,4 8,8,8,8 9,16,6,6 E 8,5,8,2 w 9,8,6,13 s 14,8,1,13 B 9,11,6,5 T 9,11,5,1 d 11,12,2,3 w 10,1,1,2 11,0 13,1,1,2 14,0`],
    // Table Mountain, the tablecloth and a pipe
    8: ['S', `M 0,13,24,4 1,11,22,2 2,9,20,2 3,8,18 g 5,11,1,5 9,12,1,4 13,11,1,5 17,12,1,4 G 0,16,24,3 W 0,19,24,5
        w 5,4,11 3,5,16 2,6,20 1,7,22 2,8,20 2,9,3 7,9,6 8,10,3 15,9,3 19,9,3 20,10,2 s 6,6,8 16,7,4
        k 14,15,8,8 4,19,11,4 B 15,16,6,6 5,20,10,2 T 15,16,2,6 5,20,10 r 15,15,6 w 18,12,2,2 17,10,2`],
    // The moth in the logbook
    9: ['B', `e 2,1,20,22 h 2,3,20 2,6,20 2,18,20 2,21,20 P 4,1,1,22 g 7,2,9 7,5,3 17,5,3 7,19,11 7,22,7
        B 8,8,3 13,8,3 6,9,5 13,9,5 5,10,6,3 13,10,6,3 6,13,5 13,13,5 7,14,4,2 13,14,4,2 T 6,10,4 14,10,4 7,12,3 14,12,3 8,14,2 14,14,2 d 5,11,2 17,11,2 8,11 15,11
        k 11,7,2,9 10,6 13,6 9,5 14,5 8,4 15,4 B 11,10,2 11,12,2 11,14,2 w 5,15,14,2 s 5,17,14`],
    // Braaibroodjies over the fire
    10: ['u', `B 4,6,7 13,6,7 T 4,7,7 13,7,7 y 4,8,7 13,8,7 r 5,9,5 14,9,5 T 4,10,7 13,10,7 k 6,6 8,6 15,6 17,6
        s 1,11,22 g 1,12,22 g 3,13,1,10 20,13,1,10
        r 7,16,10,6 8,14,2,3 12,13,2,4 15,15,1,2 6,18,12,4 O 8,17,8,5 12,15,1,3 9,16 y 9,19,6,3 11,17,2,3 w 11,20,2,2
        B 4,21,16,2 T 5,21,5 13,21,5 w 2,2 21,3 11,1`],
    // A cassette
    11: ['p', `k 1,4,22,16 M 2,5,20,14 w 4,6,16,10 r 4,6,16,2 O 4,8,16 y 4,9,16 k 6,11,12,4 s 7,12,3,2 14,12,3,2 k 8,12 15,13 B 10,12,3,2
        s 6,17,12,2 k 8,18 15,18 s 2,5 21,5 2,18 21,18`],
    // The noon gun
    12: ['S', `G 0,18,24,6 F 0,18,24 w 17,6,6,7 16,8,8,4 19,4,4,3 18,13,5 s 18,11,5 20,5,2 O 16,9,3,3 y 16,10,2
        k 4,8,12,5 3,9,14,3 2,10,2 g 5,9,10 B 1,14,9,3 1,17,3,2 k 6,12,6,1 5,13,8,6 6,19,6 T 7,13,4,6 6,14,6,4 k 8,13,2,6 6,15,6,2 s 8,15,2,2`],
    // Clifton
    13: ['S', `W 0,10,24,7 h 2,12,4 18,13,4 11,15,4 w 0,16,24 d 0,17,24,7 w 14,4,3 13,5,6 13,6,8 12,7,10 11,8,12,2 h 18,5 18,6,3 17,7,5 17,8,6 15,9,8
        k 5,2,2 r 3,3,6 1,4,10 0,5,12 0,6,12,2 w 4,4 3,5,2 3,6,2,2 7,4 7,5,2 7,6,2,2 y 5,3,2 B 5,8,1,12 g 6,20,6 b 13,20,8,2 y 14,20,1,2 17,20,1,2 20,20,1,2`],
    // My Computer, asleep
    14: ['u', `y 2,1,3 1,2,2 1,3,2 1,4,2 2,5,3 w 18,1,4 20,2 19,3 18,4,4 15,4,3 16,5 15,6,3
        k 3,8,18,12 E 4,9,16,10 t 5,10,14,7 w 7,13,4 14,13,3 6,12 11,12 13,12 17,12 11,15,3 l 17,18 k 5,20,14,4 E 6,20,12,3 k 13,21,4`],
    // The car, packed
    15: ['S', `g 0,20,24,4 w 1,22,4 9,22,4 17,22,4 k 6,8,11 w 4,1,16 3,2,18 5,3,14 r 3,2,18 B 7,4,5,4 T 8,5,3 y 13,4,4,4 O 14,5,2
        r 6,9,11,4 1,13,22,5 5,10,13,3 c 7,10,4,3 12,10,4,3 w 7,10 12,10 m 1,17,22 y 22,14,1,2 k 4,16,5,4 16,16,5,4 s 5,17,3,2 17,17,3,2`],
    // A king protea
    16: ['F', `R 10,3,4,14 7,5,3,12 14,5,3,12 4,8,3,9 17,8,3,9 2,11,3,5 19,11,3,5
        P 11,1,2,14 8,3,1,12 15,3,1,12 5,6,1,10 18,6,1,10 3,9,1,6 20,9,1,6 7,6,1,9 16,6,1,9 13,4,1,9 10,4,1,9
        e 8,10,8,7 9,9,6 7,12,10,4 d 9,11 11,10 13,11 8,13 10,13 12,12 14,13 15,14 9,15 11,14 13,15 R 6,16,12,2 8,18,8 G 11,19,2,5 4,19,6 5,20,6 14,19,6 13,20,6`],
    // An old cellphone, and a message
    17: ['t', `k 17,0,3,6 9,4,12,20 M 10,5,10,18 g 10,5,1,18 k 11,6,8,6 l 12,7,6,4 G 13,8,4 13,9,3 w 11,14,2 14,14,2 17,14,2 11,16,2 14,16,2 17,16,2 11,18,2 14,18,2 17,18,2 r 11,20,2 G 17,20,2
        k 0,1,9,10 6,11,2 w 1,2,7,8 6,10 G 4,3 3,4,3 4,5 3,6,3 2,7,5 B 4,8 y 4,2`],
    // A television
    18: ['e', `k 7,0 8,1 9,2 10,3 16,0 15,1 14,2 13,3 11,4,2 k 1,5,22,16 B 2,6,20,14 T 2,6,20 k 3,8,14,11
        w 4,9,2,9 y 6,9,2,9 c 8,9,2,9 l 10,9,2,9 r 12,9,2,9 b 14,9,2,9 s 18,9,3,2 18,12,3,2 k 18,15,3 18,17,3 19,9 20,12 4,21,2,2 18,21,2,2`],
    // A coffee bean, and a slider
    19: ['E', `k 8,0,8 6,1,12 5,2,14 4,3,16,9 5,12,14 6,13,12 8,14,8 B 8,1,8 6,2,12 5,3,14,9 6,12,12 8,13,8 T 8,2,3 6,3,3 6,4,2,3
        k 13,1,1,2 12,3,1,2 11,5,1,3 12,8,1,2 13,10,1,2 12,12,1,2
        g 2,18,20 w 2,19,20 k 15,15,5,7 s 16,15,3,6 w 16,15,1,5 k 3,22 11,22 19,23`],
    // Hydrangeas
    20: ['e', `G 1,13,8,3 2,12,5 15,13,8,3 17,12,5 F 3,14,5 16,14,5
        H 8,1,8 6,2,12 5,3,14 4,4,16,9 5,13,14 7,14,10
        h 7,2,1,3 6,3,3 12,1,1,3 11,2,3 16,3,1,3 15,4,3 5,6,1,3 4,7,3 10,5,1,3 9,6,3 14,7,1,3 13,8,3 18,7,1,3 17,8,3 8,9,1,3 7,10,3 12,11,1,3 11,12,3 17,11,1,3 16,12,3
        w 7,3 12,2 16,4 5,7 10,6 14,8 18,8 8,10 12,12 17,12 k 7,16,10,2 8,18,8,6 T 8,16,8 9,18,6,5 O 9,18,2,5`],
    // The sun, going down late
    21: ['O', `p 0,0,24,2 R 0,2,24,3 r 0,5,24,3 y 9,5,6 7,6,10 6,7,12,2 5,9,14,5 w 9,7,3 8,8,2 u 0,14,24,10 n 0,16,24 0,19,24
        y 5,14,14 7,16,10 8,18,8 6,20,12 9,22,6 O 4,15,3 17,15,3 5,18,2 17,20,3 k 20,11,1,3 18,14,5 w 19,12 21,10,1,3`],
    // It's now safe to turn off your computer
    22: ['t', `k 1,1,22,18 E 2,2,20,16 w 2,2,20 k 4,4,16,11 O 6,6,3 10,6,3 14,6,4 7,8,4 12,8,2 15,8,2 8,10,3 12,10,4 7,12,10
        k 17,16,3 l 4,16 k 7,19,10 5,20,14,4 E 6,20,12,3`],
    // A trumpet, by starlight
    23: ['u', `y 1,9,1,4 2,10,17,2 5,12,2,5 6,16,11,2 16,12,2,5 19,9,1,4 20,8,1,6 21,6,1,10 22,5,1,12
        O 2,11,17 7,17,9 21,14,1,2 22,15,1,2 y 8,7,2,9 11,7,2,9 14,7,2,9 O 9,8,1,8 12,8,1,8 15,8,1,8 w 8,5,2 11,5,2 14,5,2 8,6,2 11,6,2 14,6,2
        w 3,3 2,4,3 3,5 18,2 6,21 20,20 12,1 10,20`],
    // The stable
    24: ['u', `w 2,3 5,6 20,2 22,7 18,5 1,9 y 12,0,1,7 9,3,7 11,2,3,3 w 12,3 d 12,7
        B 11,8,3 9,9,7 7,10,11 5,11,15 3,12,19 1,13,3 21,13,3 T 11,8,3 9,9,2 14,9,2 7,10,2 16,10,2 5,11,2 18,11,2 3,12,2 20,12,2
        k 4,13,17,9 T 3,13,1,9 21,13,1,9 d 0,22,24,2
        W 6,14,3,2 5,16,4,3 5,19,5,3 a 8,15,2,2 B 16,12,3,2 a 15,13,3,2 B 15,15,3 G 15,16,4,6 g 20,12,1,10
        d 10,17,4 y 9,18,6 w 11,17,3 a 10,17 T 9,19,6,2 9,21 14,21`]
};

function adventPictureSvg(day) {
    const [background, strokes] = ADVENT_PICTURES[day];
    let colour = '';
    const rects = strokes.trim().split(/\s+/).map(token => {
        if (token in ADVENT_COLOURS) {
            colour = ADVENT_COLOURS[token];
            return '';
        }
        const [x, y, width = 1, height = 1] = token.split(',');
        return `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${colour}"/>`;
    }).join('');
    return `<svg viewBox="0 0 24 24" shape-rendering="crispEdges" aria-hidden="true" focusable="false">` +
        `<rect width="24" height="24" fill="${ADVENT_COLOURS[background]}"/>${rects}</svg>`;
}

const ADVENT_PADLOCK_SVG = `
    <svg class="advent-padlock" viewBox="0 0 9 10" shape-rendering="crispEdges" aria-hidden="true" focusable="false">
        <path fill="#000000" d="M2 0h5v1h1v3h1v6H0V4h1V1h1z"/>
        <path fill="#c0c0c0" d="M2 1h5v3H6V2H3v2H2z"/>
        <path fill="#ffff00" d="M1 5h7v4H1z"/>
        <path fill="#808000" d="M1 8h7v1H1zM7 5h1v4H7z"/>
        <path fill="#000000" d="M4 6h1v2H4z"/>
    </svg>`;

// --- The site's own data -----------------------------------------------------------------
// Files that are missing, half-written or from long ago still get a sentence

const adventDateFormats = {
    short: new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Johannesburg', day: 'numeric', month: 'long' }),
    long: new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Johannesburg', day: 'numeric', month: 'long', year: 'numeric' })
};

/** "14 November", with the year if it wasn't this one, or null if it isn't a date */
function adventDate(isoTime) {
    const time = typeof isoTime === 'string' ? Date.parse(isoTime) : NaN;
    if (!Number.isFinite(time)) return null;
    const long = adventDateFormats.long.format(time);
    return long.endsWith(String(Christmas.today().year)) ? adventDateFormats.short.format(time) : long;
}

function adventText(value) {
    return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function adventCount(value) {
    return Number.isInteger(value) && value > 0 ? value : null;
}

/** The first item of a list with a usable title or name, or null */
function adventFirst(list, key) {
    return (Array.isArray(list) ? list : []).find(item => item && adventText(item[key])) || null;
}

async function adventJson(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    return response.json();
}

async function adventCoffeeStory() {
    const card = await getCoffeeStats();
    const visits = adventCount(card.totalSiteVisits);
    if (!visits) return null;
    const lines = [`André's coffee loyalty card has counted ${visits.toLocaleString('en-ZA')} ${visits === 1 ? 'visit' : 'visits'}.`];
    const free = adventCount(card.freeBeveragesRedeemed);
    if (free) {
        const unclaimed = adventCount(card.freeBeveragesAvailable);
        const waiting = !unclaimed ? '' : unclaimed === 1 ? ', and there is another one waiting' : `, and ${unclaimed} more are waiting`;
        lines.push(`It has paid out ${free.toLocaleString('en-ZA')} free ${free === 1 ? 'coffee' : 'coffees'}${waiting}.`);
    }
    const last = adventDate(card.lastVisitAt);
    if (last) lines.push(`It was last seen at a counter on ${last}.`);
    return lines.join(' ');
}

async function adventMusicStory() {
    const charts = await adventJson('data/spotify-data.json');
    const track = adventFirst(charts.topTracks, 'name');
    if (!track) return null;
    const by = adventText(track.artist);
    const updated = adventDate(charts.lastUpdated);
    const lines = [`Top of André's Spotify this month${updated ? `, as of ${updated},` : ''} is "${track.name.trim()}"${by ? ` by ${by}` : ''}.`];
    const artist = adventFirst(charts.topArtists, 'name');
    if (artist) lines.push(`The top artist is ${artist.name.trim() === by ? 'also ' : ''}${artist.name.trim()}.`);
    const festive = charts.topTracks.filter(item => item && /christmas|xmas|kersfees|krismis/i.test(item.name)).length;
    lines.push(festive
        ? `Songs on the list with Christmas in the title: ${festive}. It has begun.`
        : 'Songs on the list with Christmas in the title: none. There is still time.');
    return lines.join(' ');
}

async function adventVideosStory() {
    const videos = await adventJson('data/watching.json');
    const lines = [];
    const show = adventFirst(videos.inProgress, 'title');
    if (show) {
        const watched = adventCount(show.watched);
        const aired = adventCount(show.aired);
        const left = watched && aired ? aired - watched : 0;
        lines.push(`Now showing in the Videos folder: ${show.title.trim()}${left > 0 ? `, ${watched} ${watched === 1 ? 'episode' : 'episodes'} in and ${left} to go` : ''}.`);
    }
    const film = adventFirst(videos.movies, 'title');
    if (film) {
        const watched = adventDate(film.watchedAt);
        const year = adventCount(film.year);
        lines.push(`The last film was ${film.title.trim()}${year ? ` (${year})` : ''}${watched ? `, on ${watched}` : ''}.`);
    }
    return lines.length ? lines.join(' ') : null;
}

// --- The stories -----------------------------------------------------------------------------
// text is what's written, or for the ones with data, a function that reads it
// and a line for when there's nothing to read. A button does something on
// this site; desktopOnly ones open windows that phones don't get.

const ADVENT_STORIES = {
    1: {
        title: 'Please insert disk 1',
        text: 'Windows 95 came on a CD, or on thirteen floppy disks that you fed in one at a time. ' +
            'This calendar has twenty-four windows, and they go one at a time too. Setup will finish on Christmas Eve.'
    },
    2: {
        title: 'The doctor is in',
        text: 'The south-easter blows through Cape Town all summer. It\'s called the Cape Doctor, because people ' +
            'believed it blew the bad air and the sickness away. It still makes house calls. Hold on to your gazebo.'
    },
    3: {
        title: 'Groote Schuur, 1967',
        text: 'On 3 December 1967, on the slopes below Devil\'s Peak, Christiaan Barnard\'s team did the first ' +
            'human-to-human heart transplant. It gave Louis Washkansky 18 more days. The heart was Denise Darvall\'s, ' +
            'and it was her father who said yes.'
    },
    4: {
        title: 'Hello, world',
        text: 'JavaScript was announced on 4 December 1995. This calendar is written in it, and so is the Start menu. ' +
            'Windows 95 had come out that August, so strictly speaking this desktop is three months too early to work.'
    },
    5: {
        title: 'Not quite deleted',
        text: 'Things in the Recycle Bin aren\'t gone, they\'re only resting. One of them has been resting since 2014, ' +
            'and it still thinks it\'s online.',
        button: { label: 'Open the Recycle Bin', open: () => openRecycleBin() }
    },
    6: {
        title: 'The Microsoft Sound',
        text: 'Brian Eno was asked for a start-up sound that was inspiring, optimistic, sentimental and three and a ' +
            'quarter seconds long. He says he made 84. They kept one, it runs for about six seconds, and he made it on a Mac.',
        button: { label: 'Play it', open: () => playWin95Sound('complete') }
    },
    7: {
        title: 'With wings',
        read: adventCoffeeStory,
        text: 'André\'s coffee loyalty card isn\'t answering. It\'s probably at the counter.',
        button: { label: 'Coffee Analytics', open: () => showAdventCoffee() }
    },
    8: {
        title: 'Van Hunks is at it again',
        text: 'Any Capetonian will tell you the cloud on Table Mountain is pipe smoke. Jan van Hunks, a retired pirate, ' +
            'got into a smoking contest on Devil\'s Peak with a stranger, who turned out to be the Devil. ' +
            'Van Hunks won. When the south-easter blows, that\'s the rematch.'
    },
    9: {
        title: 'The first bug',
        text: 'Grace Hopper was born on 9 December 1906. In 1947 the team she worked with at Harvard found a moth in ' +
            'their computer, taped it into the logbook and wrote "First actual case of bug being found." Closed, cannot reproduce.'
    },
    10: {
        title: 'Not a barbecue',
        text: 'It\'s a braai. It takes a fire, patience, and at least three people with advice about both. ' +
            'The braaibroodjies, with cheese, tomato and onion, go on last and are gone first.'
    },
    11: {
        title: 'Side A',
        read: adventMusicStory,
        text: 'The tape has come out of the cassette. Somebody fetch a pencil.',
        button: { label: 'Open Spotify', open: () => openSpotifyWindow(), desktopOnly: true }
    },
    12: {
        title: 'The noon gun',
        text: 'At twelve every day but Sundays and public holidays, a gun goes off on Signal Hill. ' +
            'The Observatory has set it off from a distance since 1864, when the gun still stood at the Castle. ' +
            'One morning in June 1895 it went off at 10:30, ' +
            'because there was a spider in the relay.'
    },
    13: {
        title: 'Come in, the water\'s fine',
        text: 'It isn\'t. The harder the south-easter blows, the colder the sea at Clifton gets, because the warm water ' +
            'is pushed offshore and cold water comes up in its place. In the middle of summer it can drop below 10 degrees.'
    },
    14: {
        title: 'Do not disturb',
        text: 'My Computer keeps Cape Town hours. Look in on PC Health between eleven at night and six in the morning ' +
            'here, and you\'ll find it fast asleep. It doesn\'t mind being woken. Much.',
        button: { label: 'Open PC Health', open: () => openPcHealthWindow() }
    },
    15: {
        title: 'Ke Dezemba',
        text: 'It\'s December, and in South Africa that\'s a complete sentence. The out-of-office is on, the car is packed, ' +
            'and nothing will be decided before January. If you\'re waiting for an answer to an email, so is everyone else.'
    },
    16: {
        title: 'Day of Reconciliation',
        text: '16 December already meant something on both sides of South Africa\'s history. ' +
            'The new democracy kept the date, and gave it a new name and a new purpose. ' +
            'It was first celebrated as the Day of Reconciliation in 1995.'
    },
    17: {
        title: '1 message received',
        text: 'The first text message was sent on 3 December 1992, from a computer to a cellphone. It said ' +
            '"Merry Christmas". The man who got it was at a Christmas party, and his phone had no way of texting back.'
    },
    18: {
        title: 'Be kind, rewind',
        read: adventVideosStory,
        text: 'The tape is still rewinding. Please try again after the interval.',
        button: { label: 'Open Videos', open: () => openVideosWindow(), desktopOnly: true }
    },
    19: {
        title: 'A matter of taste',
        text: 'Coffee Properties has a slider for the roast. It goes from Light to Dark. In theory.',
        button: { label: 'Coffee Properties...', open: () => openCoffeeProperties() }
    },
    20: {
        title: 'Krismisrose',
        text: 'Cape Town doesn\'t do holly. It does hydrangeas, which are in full flower by Christmas, ' +
            'and in Afrikaans they\'re called krismisrose: Christmas roses. Whether they\'re blue or pink is up to the soil.'
    },
    21: {
        title: 'The longest day',
        text: 'The summer solstice falls on the 21st or the 22nd. In Cape Town that\'s 14 hours and 25 minutes of ' +
            'daylight, and the sun only sets a few minutes before eight. Nobody has to go inside yet.'
    },
    22: {
        title: 'It\'s now safe',
        text: 'If your PC couldn\'t switch itself off, Windows 95 ended the day with one sentence on a black screen: ' +
            'It\'s now safe to turn off your computer. In the last days of a long year, that\'s less a message than advice.',
        button: { label: 'Shut Down...', open: () => showClosingDialog() }
    },
    23: {
        title: 'Listen for the band',
        text: 'Late on Christmas Eve, Cape Town\'s Christmas bands put on their uniforms and go out into the streets ' +
            'to play carols and hymns on wind and string instruments. People come to their windows to wave.'
    },
    24: {
        title: 'Christmas Eve',
        text: 'For unto you is born this day in the city of David a Saviour, which is Christ the Lord.',
        source: 'Luke 2:11, King James Version',
        carol: true
    }
};

/** Resolves to what a window says, whatever has become of the data */
async function adventStoryText(day) {
    const story = ADVENT_STORIES[day];
    if (!story.read) return story.text;
    try {
        return await story.read() || story.text;
    } catch (e) {
        return story.text;
    }
}

// --- The window ------------------------------------------------------------------------------

let adventReturnFocus = null;
// The window whose story is in the pane, or on its way there, or null before
// one has been opened
let adventShowing = null;
// What the pane says, once it does
let adventShownText = null;
// Counts stories asked for, so a slow one never replaces a later one
let adventRequest = 0;
// How often a locked window has been tried since one last opened
let adventLockedTries = 0;

function adventReducedMotion() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function adventCalendarWindow() {
    return document.getElementById('adventWindow');
}

function adventButtons() {
    return [...document.querySelectorAll('#adventGrid .advent-window')];
}

function adventButton(day) {
    return document.querySelector(`#adventGrid .advent-window[data-day="${day}"]`);
}

function buildAdventButton(day, index) {
    const [width, height] = ADVENT_SIZES[index % ADVENT_SIZES.length];
    const button = makeElement('button', 'advent-window');
    button.type = 'button';
    button.dataset.day = day;
    button.dataset.shutters = ADVENT_SHUTTERS[(index + Math.floor(index / 6)) % ADVENT_SHUTTERS.length];
    button.tabIndex = -1;
    button.style.setProperty('--advent-pane-width', width);
    button.style.setProperty('--advent-pane-height', height);

    const title = makeElement('span', 'advent-window-title');
    title.append(makeElement('span', 'advent-window-number', day), makeElement('span', 'advent-window-control'));
    const pane = makeElement('span', 'advent-window-pane');
    pane.append(
        makeElement('span', 'advent-window-picture'),
        makeElement('span', 'advent-shutter'),
        makeElement('span', 'advent-shutter')
    );
    pane.insertAdjacentHTML('beforeend', ADVENT_PADLOCK_SVG);
    // Its state is in the label, so none of this is read out
    [title, pane].forEach(part => part.setAttribute('aria-hidden', 'true'));
    button.append(title, pane);

    button.addEventListener('click', () => chooseAdventWindow(day));
    return button;
}

function buildAdventCalendar() {
    const win = makeElement('div', 'win95-window advent-calendar');
    win.id = 'adventWindow';
    win.hidden = true;
    win.tabIndex = -1;
    win.setAttribute('role', 'dialog');
    win.setAttribute('aria-labelledby', 'adventTitle');

    win.innerHTML = `
        <div class="win95-title-bar" id="adventTitleBar">
            <div class="win95-title" id="adventTitle"><span class="AdventIcon_16x16" aria-hidden="true"></span>Advent Calendar</div>
            <div class="win95-buttons">
                <button class="win95-button win95-minimize" type="button">_</button>
                <button class="win95-button win95-maximize" type="button">&#9633;</button>
                <button class="win95-button win95-close" type="button" aria-label="Close">&times;</button>
            </div>
        </div>
        <div class="advent-body">
            <div class="advent-wall">
                <div class="advent-grid" id="adventGrid" role="group" aria-label="The 24 windows. Use the arrow keys to move between them."></div>
            </div>
            <div class="advent-details" id="adventDetails" role="region" aria-labelledby="adventStoryTitle" tabindex="0"></div>
        </div>
        <div class="advent-statusbar">
            <span id="adventCount"></span>
            <span id="adventCountdown"></span>
            <button class="win95-btn" type="button" id="adventThemes">Desktop Themes...</button>
        </div>
        <div class="advent-live" id="adventLive" role="status"></div>`;

    const grid = win.querySelector('#adventGrid');
    grid.append(...ADVENT_ORDER.map(buildAdventButton));
    document.body.appendChild(win);

    win.querySelector('.win95-close').addEventListener('click', closeAdventCalendar);
    win.querySelector('#adventThemes').addEventListener('click', () => openDesktopThemes());
    grid.addEventListener('keydown', onAdventGridKeydown);
    grid.addEventListener('focusin', event => {
        const button = event.target.closest('.advent-window');
        if (button) setAdventTabStop(button);
    });
    // Esc closes the window, when it has focus (not every window on the desktop)
    win.addEventListener('keydown', event => {
        if (event.key === 'Escape') closeAdventCalendar();
    });

    // Drag, stack and minimize like the other desktop windows
    WindowManager.register(win);
    // A new day, or a window opened
    Christmas.subscribe(renderAdventCalendar);
    return win;
}

/** Called by openAdventCalendar (christmas.js), which loads this file. Given a day, opens that window too. */
function showAdventCalendar(opener, day) {
    const win = adventCalendarWindow() || buildAdventCalendar();
    const wasOpen = WindowManager.open(win);
    // Today's window, or the last one once they can all be opened
    const today = Math.max(1, Christmas.adventDay());

    if (!wasOpen) {
        adventReturnFocus = opener && opener !== document.body && !win.contains(opener) ? opener : null;
        adventLockedTries = 0;
        adventShowing = null;
        adventButtons().forEach(button => button.removeAttribute('aria-current'));
        document.getElementById('adventLive').textContent = '';
        renderAdventCalendar();
        if (Christmas.openedWindows().includes(today)) {
            showAdventStory(today);
        } else {
            renderAdventWelcome();
        }
        centerInViewport(win);
    }
    focusAdventButton(adventButton(today));
    if (day) chooseAdventWindow(day);
}

function closeAdventCalendar() {
    const win = adventCalendarWindow();
    if (!win || win.hidden) return;

    silenceAdventCarol();
    // A story still on its way isn't wanted any more
    adventRequest++;
    WindowManager.close(win);
    giveFocusBack(adventReturnFocus);
}

// --- Drawing it --------------------------------------------------------------------------------

function adventLabel(day, { open, locked, today }) {
    const name = `Window ${day}${today ? ', today' : ''}`;
    if (open) return `${name}, open: ${ADVENT_STORIES[day].title}`;
    return locked ? `${name}, locked, opens on ${day} December` : `${name}, closed`;
}

function renderAdventCalendar() {
    const win = adventCalendarWindow();
    if (!win) return;

    const date = Christmas.today();
    const available = Christmas.adventDay();
    const opened = Christmas.openedWindows().filter(day => day in ADVENT_STORIES && day <= available);

    adventButtons().forEach(button => {
        const day = Number(button.dataset.day);
        const state = {
            open: opened.includes(day),
            locked: day > available,
            today: date.month === 12 && date.day === day
        };
        button.classList.toggle('is-open', state.open);
        button.classList.toggle('is-locked', state.locked);
        button.classList.toggle('is-today', state.today);
        button.setAttribute('aria-label', adventLabel(day, state));

        // Only an open window has its picture in the page
        const picture = button.querySelector('.advent-window-picture');
        if (state.open && !picture.firstChild) picture.innerHTML = adventPictureSvg(day);
        if (!state.open) picture.replaceChildren();
        if (state.open) button.style.setProperty('--advent-backdrop', ADVENT_COLOURS[ADVENT_PICTURES[day][0]]);
        else button.style.removeProperty('--advent-backdrop');
    });

    document.getElementById('adventCount').textContent = `${opened.length} of ${Christmas.ADVENT_DAYS} opened`;
    const countdown = document.getElementById('adventCountdown');
    countdown.hidden = !Christmas.inSeason(date);
    countdown.textContent = countdown.hidden ? '' : christmasCountdown(date);

    if (adventShowing === null && document.getElementById('adventDetails').firstChild) renderAdventWelcome();
}

// What the pane says until a window is opened
function renderAdventWelcome() {
    const available = Christmas.adventDay();
    const opened = Christmas.openedWindows();
    let title = 'Twenty-four little windows';
    let text = 'The first one opens on 1 December.';
    if (available > 0) {
        title = opened.includes(available) ? 'Welcome back' : `Window ${available} is ready`;
        const waiting = Array.from({ length: available - 1 }, (_, i) => i + 1).filter(day => !opened.includes(day)).length;
        text = 'There is something behind every window, one for each day until Christmas Eve.';
        if (waiting === 1) text += ' One of the earlier ones is still closed. It isn\'t too late.';
        if (waiting > 1) text += ` Of the earlier ones, ${waiting} are still closed. It isn't too late.`;
    }

    const details = document.getElementById('adventDetails');
    const heading = makeElement('h3', 'advent-story-title', title);
    heading.id = 'adventStoryTitle';
    details.replaceChildren(heading, makeElement('p', 'advent-story-text', text));
}

// --- Opening a window ----------------------------------------------------------------------------

function chooseAdventWindow(day) {
    if (day > Christmas.adventDay()) {
        explainAdventLock(day);
        return;
    }
    adventLockedTries = 0;
    const isNew = !Christmas.openedWindows().includes(day);
    // Already in the pane: say it again, but leave the carol alone
    if (day === adventShowing && !isNew) {
        if (adventShownText !== null) announceAdventStory(day);
        return;
    }
    silenceAdventCarol();
    adventShowing = day;
    if (isNew) Christmas.markOpened(day);
    showAdventStory(day, { announce: true, opening: isNew });
}

function explainAdventLock(day) {
    adventLockedTries++;
    const { day: today, month } = Christmas.today();
    const date = `${day} December`;
    let heading = `Windows cannot find ${date}.`;
    let message = [`It hasn't happened yet. This window opens on ${date}${month === 12 && day === today + 1 ? ', which is tomorrow' : ''}.`];

    if (adventLockedTries === 2) {
        heading = 'It\'s still locked.';
        message = [`The date has been checked again, in case it had moved. It hadn't. This window opens on ${date}.`];
    } else if (adventLockedTries > 2) {
        heading = 'This incident will be reported.';
        message = ['Father Christmas already has a list, so it will go on that.', `This window opens on ${date}.`];
    }
    showMessageBox({ title: 'ADVENT.EXE', icon: adventLockedTries > 2 ? 'error' : 'warning', heading, message });
}

// Swings the shutters aside, then sends the window's outline down to the
// pane, the way Win95 zoomed a title bar from an icon to its window
async function playAdventOpening(button) {
    if (adventReducedMotion() || !button.animate) return;
    button.classList.add('is-opening');
    const shutters = [...button.querySelectorAll('.advent-shutter')];
    await Promise.all(shutters.flatMap(shutter => shutter.getAnimations()).map(animation => animation.finished.catch(() => {})));
    button.classList.remove('is-opening');

    const from = button.getBoundingClientRect();
    const to = document.getElementById('adventDetails').getBoundingClientRect();
    if (!from.width || !to.width) return;
    const outline = makeElement('div', 'advent-zoom');
    outline.setAttribute('aria-hidden', 'true');
    document.body.append(outline);
    const place = rect => ({ left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px` });
    await outline.animate([place(from), place(to)], { duration: 180, easing: 'steps(8)' }).finished.catch(() => {});
    outline.remove();
}

async function showAdventStory(day, { announce = false, opening = false } = {}) {
    const request = ++adventRequest;
    const button = adventButton(day);
    adventShowing = day;
    adventShownText = null;
    adventButtons().forEach(other => {
        if (other === button) other.setAttribute('aria-current', 'true');
        else other.removeAttribute('aria-current');
    });

    const [text] = await Promise.all([adventStoryText(day), opening ? playAdventOpening(button) : null]);
    if (request !== adventRequest) return;

    adventShownText = text;
    renderAdventStory(day, text);
    if (announce) announceAdventStory(day);
}

function announceAdventStory(day) {
    const { title, source } = ADVENT_STORIES[day];
    document.getElementById('adventLive').textContent = [`${title}.`, adventShownText, source].filter(Boolean).join(' ');
}

function renderAdventStory(day, text) {
    const { title, source, button, carol } = ADVENT_STORIES[day];
    const details = document.getElementById('adventDetails');
    const words = makeElement('div', 'advent-story-words');

    const picture = makeElement('div', 'advent-story-picture');
    picture.innerHTML = adventPictureSvg(day);

    const heading = makeElement('h3', 'advent-story-title', title);
    heading.id = 'adventStoryTitle';
    words.append(heading, makeElement('p', 'advent-story-text', text));
    if (source) words.append(makeElement('p', 'advent-story-source', source));

    if (button && !(button.desktopOnly && document.body.classList.contains('is-touch-device'))) {
        const action = makeElement('button', 'win95-btn advent-story-button', button.label);
        action.type = 'button';
        action.addEventListener('click', button.open);
        words.append(action);
    }
    if (carol) words.append(buildAdventPlayer());

    details.replaceChildren(picture, words);
    details.scrollTop = 0;
}

// Coffee Analytics is on the page itself, so the calendar gets out of the way
async function showAdventCoffee() {
    const visits = document.getElementById('coffee-total-visits');
    const section = visits && visits.closest('.section-content');
    if (!section) return;
    closeAdventCalendar();
    section.tabIndex = -1;
    await goToProfileSection(section);
}

// --- Moving around -----------------------------------------------------------------------------------

function setAdventTabStop(button) {
    adventButtons().forEach(other => { other.tabIndex = other === button ? 0 : -1; });
}

function focusAdventButton(button) {
    setAdventTabStop(button);
    button.focus({ preventScroll: true });
    // On a phone the wall scrolls inside the window
    button.scrollIntoView({ block: 'nearest' });
}

// How many windows fit across, as it looks on this screen
function adventColumns() {
    return getComputedStyle(document.getElementById('adventGrid')).gridTemplateColumns.split(' ').length;
}

function onAdventGridKeydown(event) {
    const buttons = adventButtons();
    const index = buttons.indexOf(event.target);
    if (index === -1 || event.ctrlKey || event.altKey || event.metaKey) return;
    const columns = adventColumns();
    const column = index % columns;
    const last = buttons.length - 1;
    const moves = {
        ArrowLeft: column > 0 ? index - 1 : index,
        ArrowRight: column < columns - 1 ? Math.min(index + 1, last) : index,
        ArrowUp: index >= columns ? index - columns : index,
        ArrowDown: index + columns <= last ? index + columns : index,
        Home: 0,
        End: last
    };
    if (!(event.key in moves)) return;
    event.preventDefault();
    focusAdventButton(buttons[moves[event.key]]);
}

// --- STILLENAG.MID ----------------------------------------------------------------------------------------
// A small Media Player in window 24. The notes and the sound are in
// advent-carol.js, which only loads when Play is pressed.

// How long it plays for, in seconds, shown before the script has loaded
const ADVENT_CAROL_LENGTH = 40;

const ADVENT_PLAYER_ICONS = {
    play: '<svg viewBox="0 0 9 9" shape-rendering="crispEdges" aria-hidden="true" focusable="false"><path d="M2 0h1v1h2v1h1v1h1v1h1v1h-1v1h-1v1h-1v1h-2v1h-1z"/></svg>',
    stop: '<svg viewBox="0 0 9 9" shape-rendering="crispEdges" aria-hidden="true" focusable="false"><path d="M1 1h7v7H1z"/></svg>'
};

function adventClock(seconds) {
    const whole = Math.floor(seconds);
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

function buildAdventPlayer() {
    const player = makeElement('div', 'advent-player');
    player.id = 'adventPlayer';
    player.setAttribute('role', 'group');
    player.setAttribute('aria-label', 'Media Player: STILLENAG.MID');
    player.innerHTML = `
        <div class="advent-player-title" aria-hidden="true"><span class="advent-player-note"></span>STILLENAG.MID - Media Player</div>
        <div class="advent-player-controls">
            <button class="win95-btn" type="button" id="adventPlay"></button>
            <div class="advent-player-track" id="adventTrack" role="progressbar" aria-label="Stille Nag"
                 aria-valuemin="0" aria-valuemax="${ADVENT_CAROL_LENGTH}"><div class="advent-player-fill"></div></div>
            <span class="advent-player-time" id="adventTime" aria-hidden="true"></span>
        </div>
        <p class="advent-player-credit"><b lang="af">Stille Nag</b> (Silent Night), Franz Gruber, 1818</p>`;
    player.querySelector('#adventPlay').addEventListener('click', toggleAdventCarol);
    renderAdventPlayer(player, false, 0);
    return player;
}

function renderAdventPlayer(player, playing, seconds) {
    const button = player.querySelector('#adventPlay');
    const state = playing ? 'stop' : 'play';
    if (button.dataset.state !== state) {
        button.dataset.state = state;
        button.innerHTML = ADVENT_PLAYER_ICONS[state] + (playing ? 'Stop' : 'Play');
    }
    const track = player.querySelector('#adventTrack');
    track.setAttribute('aria-valuenow', String(Math.floor(seconds)));
    track.setAttribute('aria-valuetext', `${adventClock(seconds)} of ${adventClock(ADVENT_CAROL_LENGTH)}`);
    track.firstElementChild.style.transform = `scaleX(${Math.min(seconds / ADVENT_CAROL_LENGTH, 1)})`;
    player.querySelector('#adventTime').textContent = `${adventClock(seconds)} / ${adventClock(ADVENT_CAROL_LENGTH)}`;
}

async function toggleAdventCarol() {
    const player = document.getElementById('adventPlayer');
    if (player.querySelector('#adventPlay').dataset.state === 'stop') {
        silenceAdventCarol();
        return;
    }
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    // Made during the click, before anything loads: Safari only lets a page
    // make a sound that a click asked for. One each time, so that stopping can
    // close it and silence every note.
    const ctx = new AudioContextClass();
    if (ctx.state === 'suspended') ctx.resume();

    // Shown as playing at once, so a second press while it loads means stop
    renderAdventPlayer(player, true, 0);
    const loaded = await loadScript('js/advent-carol.min.js');
    // Stopped, closed or moved on in the meantime
    if (!player.isConnected || player.querySelector('#adventPlay').dataset.state !== 'stop') {
        ctx.close();
        return;
    }

    const started = loaded && startAdventCarol(ctx, {
        onProgress: seconds => renderAdventPlayer(player, true, seconds),
        onEnd: () => renderAdventPlayer(player, false, 0)
    });
    if (!started) {
        ctx.close();
        renderAdventPlayer(player, false, 0);
    }
}

/** Stops the carol at once, if it's playing */
function silenceAdventCarol() {
    if (typeof stopAdventCarol === 'function') stopAdventCarol();
    const player = document.getElementById('adventPlayer');
    if (player) renderAdventPlayer(player, false, 0);
}
