// Desktop Themes: the window Microsoft Plus! added to Windows 95 in 1995, and
// the controls for the site's Christmas decorations (christmas.js). In the
// Start menu all year, and on phones the Advent calendar links to it.
//
//   Theme    - Automatic, Cape Christmas or Windows Default
//   Settings - which parts of the theme to use
//   Previews - the screensaver, full screen
//
// The sample desktop shows a choice as it's made. Nothing on the real one
// changes until Apply or OK.
//
// Like the Recycle Bin, nothing is built until it's first opened.

const DESKTOP_THEMES = [
    { id: 'auto', name: 'Automatic (by season)' },
    { id: 'christmas', name: 'Cape Christmas' },
    { id: 'standard', name: 'Windows Default' }
];

// Christmas.PARTS, as the Settings list names them
const DESKTOP_THEME_PARTS = [
    { part: 'wallpaper', label: 'Desktop <u>w</u>allpaper', accessKey: 'w' },
    { part: 'lights', label: '<u>L</u>ights', accessKey: 'l' },
    { part: 'icons', label: '<u>I</u>cons', accessKey: 'i' },
    { part: 'screensaver', label: 'Screen sa<u>v</u>er', accessKey: 'v' }
];

// The sample desktop's pixels are drawn twice their size, like the wallpaper's
const DESKTOP_THEMES_PREVIEW_SCALE = 2;

// How far the mouse has to move, in px, to put a previewed screensaver away
const SCREENSAVER_PREVIEW_MOVE = 24;

// What's saved, and what the window shows. They differ while there's
// something to apply. Each is { theme, parts }.
let desktopThemesSaved = null;
let desktopThemesDraft = null;
let desktopThemesReturnFocus = null;

function desktopThemesWindow() {
    return document.getElementById('desktopThemesWindow');
}

// --- Building it -----------------------------------------------------------

function buildDesktopThemesWindow() {
    const win = document.createElement('div');
    win.className = 'win95-window desktop-themes';
    win.id = 'desktopThemesWindow';
    win.hidden = true;
    win.tabIndex = -1;
    win.setAttribute('role', 'dialog');
    win.setAttribute('aria-labelledby', 'desktopThemesTitle');

    win.innerHTML = `
        <div class="win95-title-bar" id="desktopThemesTitleBar">
            <div class="win95-title" id="desktopThemesTitle"><span class="DesktopThemesIcon_16x16" aria-hidden="true"></span>Desktop Themes</div>
            <div class="win95-buttons">
                <button class="win95-button win95-minimize" type="button">_</button>
                <button class="win95-button win95-maximize" type="button">&#9633;</button>
                <button class="win95-button win95-close" type="button" aria-label="Close">&times;</button>
            </div>
        </div>

        <div class="desktop-themes-body">
            <div class="desktop-themes-main">
                <div class="desktop-themes-choice">
                    <label for="desktopThemesSelect"><u>T</u>heme:</label>
                    <select id="desktopThemesSelect" data-access-key="t" aria-describedby="desktopThemesAbout">
                        ${DESKTOP_THEMES.map(({ id, name }) => `<option value="${id}">${name}</option>`).join('')}
                    </select>
                </div>
                <p class="desktop-themes-about" id="desktopThemesAbout" role="status"></p>

                <div class="desktop-themes-preview" id="desktopThemesPreview" role="img">
                    <canvas class="desktop-themes-wallpaper" hidden></canvas>
                    <div class="desktop-themes-lights"></div>
                    <div class="desktop-themes-icons">
                        <div class="desktop-themes-icon"><span class="ComputerIcon_32x32"></span><span>My Computer</span></div>
                        <div class="desktop-themes-icon"><span class="PcHealthIcon_32x32"></span><span>PC Health</span></div>
                        <div class="desktop-themes-icon"><span class="RecycleIcon_32x32"></span><span>Recycle Bin</span></div>
                    </div>
                    <div class="desktop-themes-sample desktop-themes-sample--inactive">
                        <div class="desktop-themes-sample-title">Inactive Window<i>_</i><i>&#9633;</i><i>&times;</i></div>
                    </div>
                    <div class="desktop-themes-sample desktop-themes-sample--active">
                        <div class="desktop-themes-sample-title">Active Window<i>_</i><i>&#9633;</i><i>&times;</i></div>
                        <div class="desktop-themes-sample-menu"><span>Normal</span><span>Disabled</span><span>Selected</span></div>
                        <div class="desktop-themes-sample-page">Window Text<div class="desktop-themes-sample-scroll"></div></div>
                    </div>
                    <div class="desktop-themes-sample desktop-themes-sample--message">
                        <div class="desktop-themes-sample-title">Message Box<i>&times;</i></div>
                        <p>Message Text</p>
                        <b>OK</b>
                    </div>
                </div>
            </div>

            <div class="desktop-themes-side">
                <fieldset class="desktop-themes-group desktop-themes-previews">
                    <legend>Previews</legend>
                    <button class="win95-btn" type="button" data-action="screensaver" data-access-key="s"><u>S</u>creen Saver</button>
                </fieldset>
                <fieldset class="desktop-themes-group desktop-themes-settings" aria-describedby="desktopThemesNote">
                    <legend>Settings</legend>
                    <p class="desktop-themes-note" id="desktopThemesNote"></p>
                    ${DESKTOP_THEME_PARTS.map(({ part, label, accessKey }) => `
                        <label class="desktop-themes-check" data-part="${part}">
                            <input type="checkbox" value="${part}" data-access-key="${accessKey}" aria-describedby="desktopThemesNote">
                            <span>${label}</span>
                        </label>`).join('')}
                </fieldset>
            </div>
        </div>

        <div class="desktop-themes-footer">
            <div class="desktop-themes-caption" id="desktopThemesCaption" aria-hidden="true"></div>
            <button class="win95-btn desktop-themes-default" type="button" data-action="ok">OK</button>
            <button class="win95-btn" type="button" data-action="cancel">Cancel</button>
            <button class="win95-btn" type="button" data-action="apply" data-access-key="a"><u>A</u>pply</button>
        </div>`;
    document.body.appendChild(win);

    win.querySelector('.win95-close').addEventListener('click', closeDesktopThemes);
    win.querySelector('[data-action="cancel"]').addEventListener('click', closeDesktopThemes);
    win.querySelector('[data-action="ok"]').addEventListener('click', () => {
        applyDesktopThemes();
        closeDesktopThemes();
    });
    win.querySelector('[data-action="apply"]').addEventListener('click', () => {
        applyDesktopThemes();
        // Apply is greyed out now, and a greyed-out button can't keep focus
        win.querySelector('[data-action="ok"]').focus({ preventScroll: true });
    });
    win.querySelector('[data-action="screensaver"]').addEventListener('click', previewScreensaver);
    win.addEventListener('change', onDesktopThemesChange);
    win.addEventListener('keydown', onDesktopThemesKeydown);

    // Drag, stack and minimize like the other desktop windows
    WindowManager.register(win);
    Christmas.subscribe(syncDesktopThemes);
    // Restored after being minimized, or a phone turned on its side
    new ResizeObserver(() => {
        if (!win.hidden) renderDesktopThemesWallpaper(draftShows('wallpaper'));
    }).observe(win.querySelector('#desktopThemesPreview'));
    return win;
}

// --- Opening and closing ---------------------------------------------------

/** Called by openDesktopThemes (christmas.js), which loads this file */
function showDesktopThemes(opener) {
    const win = desktopThemesWindow() || buildDesktopThemesWindow();

    if (!WindowManager.isOpen(win)) {
        desktopThemesReturnFocus = opener;
        // Every open starts from what's saved
        desktopThemesSaved = savedDesktopTheme();
        desktopThemesDraft = savedDesktopTheme();
        WindowManager.open(win);
        renderDesktopThemes();
        centerInViewport(win);
    } else {
        // Only brought forward, so a choice in progress stays
        WindowManager.open(win);
    }
    win.querySelector('#desktopThemesSelect').focus({ preventScroll: true });
}

// Cancel, Escape and the close button: whatever wasn't applied is forgotten
function closeDesktopThemes() {
    const win = desktopThemesWindow();
    if (!win || win.hidden) return;

    WindowManager.close(win);
    giveFocusBack(desktopThemesReturnFocus);
}

// --- Choosing ----------------------------------------------------------------

function savedDesktopTheme() {
    return { theme: Christmas.theme(), parts: Christmas.parts() };
}

function sameDesktopTheme(a, b) {
    return a.theme === b.theme && Christmas.PARTS.every(part => a.parts.includes(part) === b.parts.includes(part));
}

// Whether the theme on show, once applied, would dress up the desktop today
function draftIsDecorated() {
    const { theme } = desktopThemesDraft;
    return theme === 'christmas' || (theme === 'auto' && Christmas.inSeason());
}

function draftShows(part) {
    return draftIsDecorated() && desktopThemesDraft.parts.includes(part);
}

function onDesktopThemesChange(event) {
    if (event.target.type === 'checkbox') {
        const { value, checked } = event.target;
        desktopThemesDraft.parts = Christmas.PARTS.filter(part =>
            part === value ? checked : desktopThemesDraft.parts.includes(part));
    } else {
        desktopThemesDraft.theme = event.target.value;
    }
    renderDesktopThemes();
}

function applyDesktopThemes() {
    if (sameDesktopTheme(desktopThemesDraft, desktopThemesSaved)) return;
    Christmas.setTheme(desktopThemesDraft.theme, desktopThemesDraft.parts);
    syncDesktopThemes();
}

// The theme was changed, here or elsewhere, or the date was. Anything changed
// in this window but not applied yet stays as it is; the rest follows.
function syncDesktopThemes() {
    if (desktopThemesWindow().hidden) return;
    const before = desktopThemesSaved;
    const draft = desktopThemesDraft;
    const now = savedDesktopTheme();

    desktopThemesDraft = {
        theme: draft.theme === before.theme ? now.theme : draft.theme,
        parts: Christmas.PARTS.filter(part => {
            const edited = draft.parts.includes(part) !== before.parts.includes(part);
            return (edited ? draft : now).parts.includes(part);
        })
    };
    desktopThemesSaved = now;
    renderDesktopThemes();
}

// --- Showing the choice --------------------------------------------------------

// What the theme does, as of today
function aboutDesktopTheme(theme) {
    if (theme === 'christmas') return 'The decorations stay up, whatever the date, until you change the theme.';
    if (theme === 'standard') return 'No decorations, not even in December.';
    // No-break spaces, so a date stays on one line
    return Christmas.inSeason()
        ? 'The decorations stay up until 6\u00a0January, then go back up every 1\u00a0December, by\u00a0themselves.'
        : 'Plain Windows for now. The decorations go up by themselves, every 1\u00a0December to 6\u00a0January.';
}

function aboutDesktopThemeParts(theme, decorated) {
    if (decorated) return 'Click OK or Apply to apply the selected settings to Windows 95.';
    return theme === 'standard' ? 'Windows Default has no decorations to choose from.' : 'There are no decorations to choose from until 1\u00a0December.';
}

function renderDesktopThemes() {
    const win = desktopThemesWindow();
    const { theme, parts } = desktopThemesDraft;
    const decorated = draftIsDecorated();

    win.querySelector('#desktopThemesSelect').value = theme;
    setDesktopThemesText('desktopThemesAbout', aboutDesktopTheme(theme));
    setDesktopThemesText('desktopThemesNote', aboutDesktopThemeParts(theme, decorated));

    win.querySelectorAll('.desktop-themes-check input').forEach(input => {
        input.checked = parts.includes(input.value);
        input.disabled = !decorated;
    });
    win.querySelector('[data-action="apply"]').disabled = sameDesktopTheme(desktopThemesDraft, desktopThemesSaved);

    const preview = win.querySelector('#desktopThemesPreview');
    preview.classList.toggle('has-lights', draftShows('lights'));
    preview.classList.toggle('has-hat', draftShows('icons'));
    renderDesktopThemesWallpaper(draftShows('wallpaper'));

    const { name } = DESKTOP_THEMES.find(({ id }) => id === theme);
    const caption = `Preview of '${name}'`;
    const details = [
        draftShows('wallpaper') ? 'Table Mountain as wallpaper' : 'a plain teal desktop',
        draftShows('lights') && 'a string of lights along the top',
        draftShows('icons') && 'a red hat on My Computer'
    ].filter(Boolean);
    setDesktopThemesText('desktopThemesCaption', caption);
    preview.setAttribute('aria-label', `${caption}: ${details.join(', ')}`);
}

// Only when it changes, so a screen reader isn't told the same thing twice
function setDesktopThemesText(id, text) {
    const element = document.getElementById(id);
    if (element.textContent !== text) element.textContent = text;
}

// The real wallpaper, drawn small: the mountain as it looks from Bloubergstrand
// right now. The sample desktop stays teal until it's drawn, or if it can't be.
async function renderDesktopThemesWallpaper(show) {
    const canvas = desktopThemesWindow().querySelector('.desktop-themes-wallpaper');
    canvas.dataset.show = show;
    if (!show) {
        canvas.hidden = true;
        return;
    }
    const loaded = await loadScript('js/christmas-wallpaper.min.js');
    // The choice may have changed while it loaded
    if (!loaded || canvas.dataset.show !== 'true') return;

    const preview = canvas.parentElement;
    // Minimized or closed: it's drawn when it's on show again
    if (!preview.clientWidth) return;
    const { month, day, hour, minute } = Christmas.today();
    canvas.width = Math.ceil(preview.clientWidth / DESKTOP_THEMES_PREVIEW_SCALE);
    canvas.height = Math.ceil(preview.clientHeight / DESKTOP_THEMES_PREVIEW_SCALE);
    drawChristmasScene(canvas, { month, day, hour, minute });
    canvas.hidden = false;
}

// --- The Screen Saver button -----------------------------------------------------

// The screensaver stops at any activity, which would include the hand leaving
// the mouse after this click. So, as Windows did, a preview puts up with small
// movements: this hears the mouse before screensaver.js does, and passes it on
// once it has really moved. A click or a key still stops it at once, and the
// key does nothing else: Enter or Space would press this button again, and
// Escape would close the window behind.
async function previewScreensaver() {
    const listeners = new AbortController();
    const options = { capture: true, signal: listeners.signal };
    let showing = false;
    let from = null;

    // Swallows the key that stops it, until it comes up again
    let stopping = false;
    function onKey(event) {
        if (event.type === 'keydown' && screensaverActive) {
            stopping = true;
            stopScreensaver();
        }
        if (stopping) {
            event.preventDefault();
            event.stopImmediatePropagation();
        }
        if (!screensaverActive && !(stopping && event.type === 'keydown')) listeners.abort();
    }

    function steadyMouse(event) {
        if (showing && !screensaverActive) {
            listeners.abort();
            return;
        }
        if (showing && !from) from = { x: event.clientX, y: event.clientY };
        // Until p5.js has loaded, no movement counts
        if (!from || Math.hypot(event.clientX - from.x, event.clientY - from.y) < SCREENSAVER_PREVIEW_MOVE) {
            event.stopImmediatePropagation();
        }
    }

    window.addEventListener('mousemove', steadyMouse, options);
    window.addEventListener('keydown', onKey, options);
    window.addEventListener('keyup', onKey, options);
    // As it would be with the theme on show, which may not be applied yet
    await startScreensaver({ festive: draftShows('screensaver') });
    showing = true;
}

// --- Keyboard ----------------------------------------------------------------------

function onDesktopThemesKeydown(event) {
    const win = desktopThemesWindow();

    if (event.key === 'Escape') {
        // Only this window, not one behind it
        event.stopPropagation();
        closeDesktopThemes();
    } else if (event.key === 'Enter' && event.target.type === 'checkbox') {
        // Enter presses the default button, OK, as in Windows
        event.preventDefault();
        win.querySelector('[data-action="ok"]').click();
    } else if (event.altKey) {
        // Alt and an underlined letter
        const control = win.querySelector(`[data-access-key="${CSS.escape(event.key.toLowerCase())}"]`);
        if (!control || control.disabled) return;
        event.preventDefault();
        event.stopPropagation();
        control.focus({ preventScroll: true });
        if (control.tagName !== 'SELECT') control.click();
    }
}
