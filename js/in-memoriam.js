// In Memoriam.txt: a note on the desktop for Sir Michael Caine, who played
// Alfred. The butler who commits to this repo (waynemanor-butler) is named
// after his Alfred.
//
// Opened by double-clicking it on the desktop (desktop.js). Like the Recycle
// Bin, nothing is built until it's first opened.

const IN_MEMORIAM_TEXT = [
    'Sir Michael Caine',
    '14 March 1933 - 1 December 2026',
    '',
    '',
    'ALFRED   Why do we fall, sir?',
    '         So that we can learn to pick ourselves up.',
    '',
    'BRUCE    You still haven\'t given up on me?',
    '',
    'ALFRED   Never.',
    '',
    '                              Batman Begins (2005)',
    '',
    '',
    'The butler who keeps this site\'s ledger is named',
    'after his Alfred. Rest well, sir.'
].join('\n');

let inMemoriamReturnFocus = null;

function inMemoriamWindow() {
    return document.getElementById('inMemoriamWindow');
}

function buildInMemoriamWindow() {
    const win = document.createElement('div');
    win.className = 'win95-window in-memoriam-window';
    win.id = 'inMemoriamWindow';
    win.hidden = true;
    win.tabIndex = -1;
    win.setAttribute('role', 'dialog');
    win.setAttribute('aria-labelledby', 'inMemoriamTitle');

    win.innerHTML = `
        <div class="win95-title-bar" id="inMemoriamTitleBar">
            <div class="win95-title" id="inMemoriamTitle"><span class="TextFileIcon_16x16" aria-hidden="true"></span>In Memoriam.txt - Notepad</div>
            <div class="win95-buttons">
                <button class="win95-button win95-minimize" type="button">_</button>
                <button class="win95-button win95-maximize" type="button">&#9633;</button>
                <button class="win95-button win95-close" type="button" aria-label="Close">&times;</button>
            </div>
        </div>
        <div class="win95-menu-bar in-memoriam-menu-bar" aria-hidden="true">
            <div class="win95-menu-item"><u>F</u>ile</div>
            <div class="win95-menu-item"><u>E</u>dit</div>
            <div class="win95-menu-item"><u>S</u>earch</div>
            <div class="win95-menu-item"><u>H</u>elp</div>
        </div>
        <textarea class="in-memoriam-text" id="inMemoriamText" aria-label="In Memoriam.txt"
                  readonly spellcheck="false" wrap="off"></textarea>`;

    win.querySelector('#inMemoriamText').value = IN_MEMORIAM_TEXT;
    document.body.appendChild(win);

    win.querySelector('.win95-close').addEventListener('click', closeInMemoriam);
    // Esc closes the window, when it has focus (not every window on the desktop)
    win.addEventListener('keydown', event => {
        if (event.key === 'Escape') closeInMemoriam();
    });

    // Drag, stack and minimize like the other desktop windows
    WindowManager.register(win);
    return win;
}

async function openInMemoriam() {
    const opener = document.activeElement;
    await loadStylesheet('css/in-memoriam.min.css');

    const win = inMemoriamWindow() || buildInMemoriamWindow();
    const wasOpen = WindowManager.open(win);

    if (!wasOpen) {
        inMemoriamReturnFocus = opener && opener !== document.body ? opener : null;
        centerInViewport(win);
    }
    const text = win.querySelector('#inMemoriamText');
    text.focus({ preventScroll: true });
    text.setSelectionRange(0, 0);
}

function closeInMemoriam() {
    const win = inMemoriamWindow();
    if (!win || win.hidden) return;

    WindowManager.close(win);
    if (inMemoriamReturnFocus && inMemoriamReturnFocus.isConnected) {
        inMemoriamReturnFocus.focus({ preventScroll: true });
    }
}
