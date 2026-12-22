// Christmas: the desktop dresses itself up from 1 December to 6 January,
// every year, and puts everything away again. It's a Cape Town Christmas, so
// there's no snow: just summer, lights and the tablecloth on the mountain.
//
// This is the small part every page runs. It knows the date and the visitor's
// theme, and loads the decorations only when they're showing:
//   christmas-wallpaper.js  the mountain, at Cape Town's time of day
//   christmas-lights.js     the string of lights along the top of the screen
//   christmas.css           hats, and labels that read on a picture
//   screensaver.js          asks shows('screensaver') when it starts
// The Advent calendar (advent.js) and Desktop Themes (desktop-themes.js) load
// the first time they're opened.
//
// To see another day, add it to the URL: ?christmas=12-24, or with a time,
// ?christmas=12-24T21:30. Cape Town's clock moves to then and keeps running.

const Christmas = (() => {
    const THEME_KEY = 'desktopTheme';
    const ADVENT_KEY = 'adventCalendar';
    const ADVENT_DAYS = 24;

    // auto: Christmas in season, plain Windows the rest of the year.
    // christmas and standard: the visitor's own choice, whatever the date.
    const THEMES = ['auto', 'christmas', 'standard'];

    // What a theme is made of, each with its own checkbox in Desktop Themes
    const PARTS = ['wallpaper', 'lights', 'icons', 'screensaver'];

    // The parts with a script of their own. Globals, called once it's loaded.
    const PART_SCRIPTS = {
        wallpaper: {
            src: 'js/christmas-wallpaper.min.js',
            start: () => startChristmasWallpaper(),
            stop: () => stopChristmasWallpaper()
        },
        lights: {
            src: 'js/christmas-lights.min.js',
            start: () => startChristmasLights(),
            stop: () => stopChristmasLights(),
            // Switched on once Windows has started, not behind its dialog
            afterStartup: true
        }
    };

    const subscribers = new Set();
    const running = new Set();

    // --- The date in Cape Town -------------------------------------------------
    // Cape Town's date for everyone, like PC Health's clock, so the season and
    // the calendar's windows open at the same moment wherever you are.

    const clockFormat = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Africa/Johannesburg', hourCycle: 'h23',
        year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric'
    });

    function capeTown(date) {
        const parts = {};
        clockFormat.formatToParts(date).forEach(({ type, value }) => { parts[type] = Number(value); });
        const { year, month, day, hour, minute } = parts;
        return { year, month, day, hour, minute };
    }

    // How far a preview date is from now, in ms. The tests set
    // window.christmasDate, so they pass in December too.
    const previewOffset = (() => {
        const asked = new URLSearchParams(window.location.search).get('christmas') || window.christmasDate;
        const match = /^(?:(\d{4})-)?(\d{2}-\d{2})(?:T(\d{2}:\d{2}))?$/.exec(asked || '');
        if (!match) return 0;
        const real = new Date();
        const today = capeTown(real);
        const pad = n => String(n).padStart(2, '0');
        const time = match[3] || `${pad(today.hour)}:${pad(today.minute)}`;
        // South Africa is UTC+2 all year
        const preview = Date.parse(`${match[1] || today.year}-${match[2]}T${time}:00+02:00`);
        return Number.isFinite(preview) ? preview - real.getTime() : 0;
    })();

    /** { year, month, day, hour, minute } in Cape Town */
    function today() {
        return capeTown(new Date(Date.now() + previewOffset));
    }

    /** 1 December to 6 January, Epiphany */
    function inSeason({ month, day } = today()) {
        return month === 12 || (month === 1 && day <= 6);
    }

    /** How many of the calendar's windows can be opened: the day of December, up to 24 */
    function adventDay({ month, day } = today()) {
        if (month === 1 && day <= 6) return ADVENT_DAYS;
        return month === 12 ? Math.min(day, ADVENT_DAYS) : 0;
    }

    /** The year of the Christmas being celebrated: on 2 January, last year's */
    function seasonYear({ year, month } = today()) {
        return month === 1 ? year - 1 : year;
    }

    // --- What this browser remembers ---------------------------------------------
    // Only written when a visitor changes the theme or opens one of the
    // calendar's windows, and never sent anywhere

    function read(key) {
        try {
            const stored = JSON.parse(localStorage.getItem(key));
            return stored && typeof stored === 'object' ? stored : {};
        } catch (e) {
            return {};
        }
    }

    // Kept in memory as well, so a choice still holds for this page in
    // private browsing or with storage turned off
    const memory = { [THEME_KEY]: read(THEME_KEY), [ADVENT_KEY]: read(ADVENT_KEY) };

    // Another tab changed one of them
    window.addEventListener('storage', event => {
        const changed = Object.keys(memory).filter(key => event.key === key || event.key === null);
        changed.forEach(key => { memory[key] = read(key); });
        if (changed.length) apply();
    });

    function write(key, value) {
        memory[key] = value;
        try {
            localStorage.setItem(key, JSON.stringify(value));
        } catch (e) {
            // It just won't be remembered
        }
    }

    // --- The theme -----------------------------------------------------------------

    function theme() {
        const chosen = memory[THEME_KEY].theme;
        return THEMES.includes(chosen) ? chosen : 'auto';
    }

    /** The parts switched on in Desktop Themes, whether or not they're showing */
    function parts() {
        const off = Array.isArray(memory[THEME_KEY].off) ? memory[THEME_KEY].off : [];
        return PARTS.filter(part => !off.includes(part));
    }

    function setTheme(nextTheme, nextParts = parts()) {
        write(THEME_KEY, { theme: nextTheme, off: PARTS.filter(part => !nextParts.includes(part)) });
        apply();
    }

    /** Whether the desktop is dressed up. Never in a page framed inside another, like the Experience window. */
    function isDecorated() {
        if (window.self !== window.top) return false;
        return theme() === 'christmas' || (theme() === 'auto' && inSeason());
    }

    function shows(part) {
        return isDecorated() && parts().includes(part);
    }

    // --- The Advent calendar's memory -------------------------------------------------

    /** The windows opened this Christmas, e.g. [1, 2, 5] */
    function openedWindows({ year, opened } = memory[ADVENT_KEY]) {
        return year === seasonYear() && Array.isArray(opened) ? opened.slice() : [];
    }

    function markOpened(number) {
        const before = openedWindows();
        if (before.includes(number)) return;
        // With any that another tab has opened, in case this one slept through it
        const opened = new Set([...before, ...openedWindows(read(ADVENT_KEY)), number]);
        write(ADVENT_KEY, { year: seasonYear(), opened: [...opened].sort((a, b) => a - b) });
        notify();
    }

    // --- Putting it up and taking it down -------------------------------------------

    function notify() {
        subscribers.forEach(subscriber => subscriber());
    }

    /** Calls back when the theme, the date or the opened windows change */
    function subscribe(subscriber) {
        subscribers.add(subscriber);
    }

    // Resolves once the "Welcome to Windows 95" dialog is done, if there is one
    function windowsStarted() {
        if (!document.body.classList.contains('startup')) return Promise.resolve();
        return new Promise(resolve => {
            document.addEventListener('windows-started', resolve, { once: true });
        });
    }

    async function applyPart(name) {
        const { src, start, stop, afterStartup } = PART_SCRIPTS[name];
        if (!shows(name)) {
            if (running.delete(name)) stop();
            return;
        }
        if (running.has(name) || !await loadScript(src)) return;
        if (afterStartup) await windowsStarted();
        // The theme may have changed while it loaded
        if (running.has(name) || !shows(name)) return;
        running.add(name);
        start();
    }

    async function apply() {
        if (isDecorated()) await loadStylesheet('css/christmas.min.css');
        document.documentElement.classList.toggle('christmas', isDecorated());
        PARTS.forEach(part => document.documentElement.classList.toggle(`christmas-${part}`, shows(part)));
        Object.keys(PART_SCRIPTS).forEach(applyPart);
        notify();
    }

    // A tab left open notices the season start and end, and each new day
    function watchTheDate() {
        const date = () => `${today().month}-${today().day}`;
        let last = date();
        setInterval(() => {
            if (date() === last) return;
            last = date();
            apply();
        }, 60 * 1000);
    }

    document.addEventListener('DOMContentLoaded', () => {
        if (window.self !== window.top) return;
        apply();
        watchTheDate();
    });

    return {
        ADVENT_DAYS,
        PARTS,
        today,
        inSeason,
        adventDay,
        theme,
        parts,
        setTheme,
        isDecorated,
        shows,
        openedWindows,
        markOpened,
        subscribe,
        windowsStarted
    };
})();

window.Christmas = Christmas;

// --- Its windows ---------------------------------------------------------------------

// Microsoft Plus!'s Desktop Themes (desktop-themes.js): in the Start menu all
// year, so the decorations can be put up in June
async function openDesktopThemes() {
    const opener = document.activeElement;
    const [, loaded] = await Promise.all([
        loadStylesheet('css/desktop-themes.min.css'),
        loadScript('js/desktop-themes.min.js')
    ]);
    if (loaded) showDesktopThemes(opener);
}

// ADVENT.EXE (advent.js), opening one of its windows if it's given a day
async function openAdventCalendar(day) {
    const opener = document.activeElement;
    const [, loaded] = await Promise.all([
        loadStylesheet('css/advent.min.css'),
        loadScript('js/advent.min.js')
    ]);
    if (loaded) showAdventCalendar(opener, day);
}

// The calendar is only on the desktop in season. This runs before desktop.js
// and taskbar.js set up their icons and menus, which then treat it like any
// other program.
function installAdventCalendar() {
    if (typeof DESKTOP_PROGRAMS === 'undefined' || !Christmas.inSeason()) return;

    DESKTOP_PROGRAMS.push({
        name: 'Advent Calendar',
        desktopIcon: 'AdventIcon_32x32',
        icon: 'AdventIcon_16x16',
        open: () => openAdventCalendar()
    });

    // Last, so no other icon moves from its usual place
    const icons = document.querySelector('.desktop-icons');
    if (icons) {
        const icon = makeElement('div', 'desktop-icon');
        icon.append(makeElement('span', 'AdventIcon_32x32'), makeElement('span', null, 'Advent Calendar'));
        icons.append(icon);
    }

    // A tab left open past 6 January
    Christmas.subscribe(() => {
        if (Christmas.inSeason()) return;
        document.querySelectorAll('.desktop-icon, .start-submenu .start-menu-item').forEach(item => {
            if (item.textContent.trim() === 'Advent Calendar') item.remove();
        });
    });
}

// --- The home page's Christmas row and greeting ------------------------------------------

/** "3 sleeps to go", for the identity block's Christmas row */
function christmasCountdown({ month, day }) {
    if (month === 12 && day < 24) return `${25 - day} sleeps to go`;
    if (month === 12 && day === 24) return 'One sleep to go';
    if (month === 12 && day === 25) return 'Merry Christmas!';
    if (month === 12) return 'Every window can be opened';
    return 'Happy New Year!';
}

/** In Afrikaans and in English, or null between Christmas and New Year */
function christmasGreeting({ month, day }) {
    if (month === 12 && day <= 26) return ['Geseënde Kersfees!', 'Merry Christmas from Cape Town!'];
    if (month === 1 || day === 31) return ['Gelukkige Nuwejaar!', 'Happy New Year from Cape Town!'];
    return null;
}

/** Today's window on the calendar if it's still to be opened, or null */
function christmasWindowWaiting(date = Christmas.today()) {
    const number = Christmas.adventDay(date);
    return date.month === 12 && date.day <= 24 && !Christmas.openedWindows().includes(number) ? number : null;
}

// In season it opens the calendar. Out of season it's only there if the
// visitor put the decorations up, and is how a phone takes them down again.
function renderChristmasRow() {
    const row = document.getElementById('christmasRow');
    if (!row) return;
    const text = document.getElementById('christmasRowText');
    const open = document.getElementById('christmasRowOpen');
    const themes = document.getElementById('christmasRowThemes');
    const date = Christmas.today();

    themes.hidden = !Christmas.inSeason(date);
    if (!Christmas.inSeason(date)) {
        row.hidden = !Christmas.isDecorated();
        text.textContent = 'The decorations are up';
        open.textContent = 'Desktop Themes';
        return;
    }
    const waiting = christmasWindowWaiting(date);
    row.hidden = false;
    text.textContent = christmasCountdown(date);
    open.textContent = waiting ? `open window ${waiting}` : 'Advent calendar';
}

// The yellow banner's own words come back when the decorations go
function renderChristmasGreeting() {
    const text = document.querySelector('.marquee-text');
    if (!text) return;
    if (!text.dataset.usual) text.dataset.usual = text.textContent;
    const date = Christmas.today();
    const greeting = Christmas.isDecorated() && Christmas.inSeason(date) ? christmasGreeting(date) : null;
    if (!greeting) {
        text.textContent = text.dataset.usual;
        return;
    }
    const [afrikaans, english] = greeting.map(line => makeElement('span', 'christmas-greeting', line));
    // So a screen reader says it properly
    afrikaans.lang = 'af';
    text.replaceChildren(afrikaans, ' ', english);
}

document.addEventListener('DOMContentLoaded', () => {
    if (window.self !== window.top) return;
    installAdventCalendar();

    const render = () => {
        renderChristmasRow();
        renderChristmasGreeting();
    };
    Christmas.subscribe(render);
    render();

    const open = document.getElementById('christmasRowOpen');
    if (open) {
        open.addEventListener('click', () =>
            (Christmas.inSeason() ? openAdventCalendar(christmasWindowWaiting()) : openDesktopThemes()));
        document.querySelector('#christmasRowThemes button').addEventListener('click', openDesktopThemes);
    }
});
