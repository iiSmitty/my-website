// In Memoriam.txt: a note on the desktop for Sir Michael Caine, who played
// Alfred. The butler who commits to this repo (waynemanor-butler) is named
// after his Alfred.
//
// The first time it's opened, the bat-signal comes on a line at a time and
// the note types itself, then the caret blinks after the last line. A click
// or a key finishes it at once, and with reduced motion it's simply there.
// Opened again, it's already written.
//
// Opened by double-clicking it on the desktop (desktop.js). Like the Recycle
// Bin, nothing is built until it's first opened.

// Drawn for this note: a bat in a searchlight's oval, not any film's logo
const IN_MEMORIAM_SIGNAL = String.raw`
                      _.-''''''''''''''''-._
              _.-'''''                      '''''-._
          _.-'                                      '-._
      _.-'                                              '-._
    .'  #.                                              .#  '.
  .'    ###.                   #  #                   .###    '.
 /      #####..               ##..##               ..#####      \
/       #########..           ######           ..#########       \
|       ###""##############...######...##############""###       |
\       #"   "######################################"   "#       /
 \      "     "##"   "######################"   "##"     "      /
  '.           ""     ####" "########" "####     ""           .'
    '.                 ##     ######     ##                 .'
      '-._                    ######                    _.-'
          '-._                ""##""                _.-'
              '-._____                      _____.-'
                      '-.________________.-'
`.slice(1, -1);

// The note, in the order it's written. Each part is either shown a line at a
// time (lineMs) or typed a character at a time (charMs), after a pause. When
// it's typed, the indent and the speaker's name appear at once and only the
// words are typed. About ten seconds in all.
// `art` parts are hidden from screen readers, which get a description instead.
const IN_MEMORIAM_PARTS = [
    { art: true, text: IN_MEMORIAM_SIGNAL + '\n', lineMs: 35 },
    { text: '\n                        Sir Michael Caine\n', pauseMs: 400, lineMs: 250 },
    { text: '                 14 March 1933 - 1 December 2026\n\n\n', lineMs: 250 },
    { text: '       ALFRED   Why do we fall, sir?\n', pauseMs: 600, charMs: 26 },
    { text: '                So that we can learn to pick ourselves up.\n\n', pauseMs: 350, charMs: 26 },
    { text: '       BRUCE    You still haven\'t given up on me?\n\n', pauseMs: 500, charMs: 26 },
    { text: '       ALFRED   Never.\n\n', pauseMs: 800, charMs: 110 },
    { text: '                                     Batman Begins (2005)\n\n\n', pauseMs: 400, lineMs: 150 },
    { text: '       The butler who keeps this site\'s ledger is named\n', pauseMs: 350, lineMs: 300 },
    { text: '       after his Alfred. Rest well, sir.', lineMs: 300 }
];

const IN_MEMORIAM_SIGNAL_LABEL = 'A bat-signal, drawn in text';

let inMemoriamReturnFocus = null;
// The typing in progress, if any: { timer, finish }
let inMemoriamTyping = null;
let inMemoriamWritten = false;

function inMemoriamWindow() {
    return document.getElementById('inMemoriamWindow');
}

// Each part's text, split into the steps it's written in: whole lines or
// single characters, each with the delay before it
function inMemoriamSteps() {
    const steps = [];
    IN_MEMORIAM_PARTS.forEach((part, index) => {
        let pieces;
        if (part.charMs) {
            const [lead] = part.text.match(/^ *(?:[A-Z]+ +)?/);
            pieces = [lead, ...part.text.slice(lead.length)].filter(Boolean);
        } else {
            pieces = part.text.match(/[^\n]*\n|[^\n]+/g);
        }
        pieces.forEach((piece, i) => {
            const delay = part.charMs || part.lineMs;
            steps.push({ part: index, piece, delay: i === 0 ? delay + (part.pauseMs || 0) : delay });
        });
    });
    return steps;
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
        <div class="in-memoriam-page" id="inMemoriamPage" role="document" aria-label="In Memoriam.txt" tabindex="0"></div>`;

    // One span per part, so the art can be hidden from screen readers
    const page = win.querySelector('#inMemoriamPage');
    IN_MEMORIAM_PARTS.forEach(part => {
        const span = makeElement('span');
        if (part.art) {
            span.setAttribute('role', 'img');
            span.setAttribute('aria-label', IN_MEMORIAM_SIGNAL_LABEL);
        }
        page.append(span);
    });
    const caret = makeElement('span', 'in-memoriam-caret');
    caret.setAttribute('aria-hidden', 'true');
    page.append(caret);

    document.body.appendChild(win);

    win.querySelector('.win95-close').addEventListener('click', closeInMemoriam);
    win.addEventListener('keydown', event => {
        // Esc closes the window, when it has focus (not every window on the desktop)
        if (event.key === 'Escape') closeInMemoriam();
        else finishInMemoriamTyping();
    });
    page.addEventListener('pointerdown', finishInMemoriamTyping);

    // Drag, stack and minimize like the other desktop windows
    WindowManager.register(win);
    return win;
}

function inMemoriamSpans() {
    return [...document.querySelectorAll('#inMemoriamPage > span:not(.in-memoriam-caret)')];
}

function writeInMemoriamInFull() {
    inMemoriamSpans().forEach((span, i) => { span.textContent = IN_MEMORIAM_PARTS[i].text; });
    inMemoriamWritten = true;
}

function typeInMemoriam() {
    const page = document.getElementById('inMemoriamPage');
    const spans = inMemoriamSpans();
    const steps = inMemoriamSteps();
    let next = 0;

    spans.forEach(span => { span.textContent = ''; });
    page.setAttribute('aria-busy', 'true');

    function finish() {
        clearTimeout(inMemoriamTyping && inMemoriamTyping.timer);
        inMemoriamTyping = null;
        writeInMemoriamInFull();
        page.removeAttribute('aria-busy');
    }

    function step() {
        const { part, piece } = steps[next++];
        spans[part].textContent += piece;
        // Keep the caret in view, as Notepad would
        page.scrollTop = page.scrollHeight;
        if (next < steps.length) {
            inMemoriamTyping.timer = setTimeout(step, steps[next].delay);
        } else {
            finish();
        }
    }

    inMemoriamTyping = { timer: setTimeout(step, steps[0].delay), finish };
}

// A click or key while it's being written shows the rest at once
function finishInMemoriamTyping() {
    if (inMemoriamTyping) inMemoriamTyping.finish();
}

async function openInMemoriam() {
    const opener = document.activeElement;
    await loadStylesheet('css/in-memoriam.min.css');

    const win = inMemoriamWindow() || buildInMemoriamWindow();
    const wasOpen = WindowManager.open(win);

    if (!wasOpen) {
        inMemoriamReturnFocus = opener && opener !== document.body ? opener : null;
        centerInViewport(win);
        if (!inMemoriamWritten && !inMemoriamTyping) {
            if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
                writeInMemoriamInFull();
            } else {
                typeInMemoriam();
            }
        }
    }
    win.querySelector('#inMemoriamPage').focus({ preventScroll: true });
}

function closeInMemoriam() {
    const win = inMemoriamWindow();
    if (!win || win.hidden) return;

    // Closed halfway, it's written in full for next time
    finishInMemoriamTyping();
    WindowManager.close(win);
    if (inMemoriamReturnFocus && inMemoriamReturnFocus.isConnected) {
        inMemoriamReturnFocus.focus({ preventScroll: true });
    }
}
