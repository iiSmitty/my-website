const { test, expect, expectCentered } = require('./fixtures');

// ADVENT.EXE (js/advent.js): twenty-four little windows that open one a day
// in December. christmas.js keeps the date, and remembers what was opened.

// Cape Town's year, which on New Year's Eve may not be this machine's
const YEAR = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Johannesburg', year: 'numeric' }).format());
const ALL = Array.from({ length: 24 }, (_, i) => i + 1);

const calendar = page => page.locator('#adventWindow');
const little = (page, day) => page.locator(`.advent-window[data-day="${day}"]`);
const details = page => page.locator('#adventDetails');
const messageBox = page => page.locator('.message-box');

async function startWindows(page) {
    await page.goto('/');
    await page.locator('#start-windows').click();
    await expect(page.locator('.win95-container')).toBeVisible();
}

async function openCalendar(page) {
    await startWindows(page);
    // As its icon does it. The Christmas row opens today's window as well.
    await page.evaluate(() => {
        document.getElementById('christmasRowOpen').focus();
        return openAdventCalendar();
    });
    await expect(calendar(page)).toBeVisible();
}

// What this browser remembers. Only the first time, so a reload keeps what's been opened since.
async function remember(page, stored) {
    await page.addInitScript(value => {
        if (localStorage.getItem('adventCalendar') === null) localStorage.setItem('adventCalendar', value);
    }, typeof stored === 'string' ? stored : JSON.stringify(stored));
}

test.describe('in June', () => {
    test('there is no calendar on the desktop', async ({ page }) => {
        await startWindows(page);
        await expect(page.locator('.desktop-icon', { hasText: 'Advent Calendar' })).toHaveCount(0);
        await expect(page.locator('#christmasRow')).toBeHidden();
        await expect(page.locator('#startMenu')).not.toContainText('Advent Calendar');
    });
});

test.describe('on 9 December', () => {
    test.use({ christmasDate: '12-09T10:00' });

    test('it opens from the desktop, the Start menu and the Christmas row', async ({ page }) => {
        await startWindows(page);
        const close = calendar(page).getByRole('button', { name: 'Close', exact: true });

        await page.locator('.desktop-icon', { hasText: 'Advent Calendar' }).dblclick();
        await expect(calendar(page)).toBeVisible();
        await expect(page.getByRole('dialog', { name: 'Advent Calendar' })).toBeVisible();
        await expectCentered(calendar(page));
        await close.click();
        await expect(calendar(page)).toBeHidden();

        await page.locator('#taskbarStart').click();
        await page.locator('.start-menu-item', { hasText: 'Programs' }).click();
        await page.locator('.start-submenu .start-menu-item', { hasText: 'Advent Calendar' }).click();
        await expect(calendar(page)).toBeVisible();
        await close.click();

        await page.locator('#christmasRowOpen').click();
        await expect(calendar(page)).toBeVisible();
    });

    test('focus lands on today\'s window, and goes back when it closes', async ({ page }) => {
        await openCalendar(page);
        await expect(little(page, 9)).toBeFocused();
        await expect(little(page, 9)).toHaveAccessibleName('Window 9, today, closed');
        await expect(details(page)).toContainText('Window 9 is ready');

        await page.keyboard.press('Escape');
        await expect(calendar(page)).toBeHidden();
        await expect(page.locator('#christmasRowOpen')).toBeFocused();
    });

    test('the Christmas row opens today\'s window, as it says', async ({ page }) => {
        await startWindows(page);
        await expect(page.locator('#christmasRowOpen')).toHaveText('open window 9');
        await page.locator('#christmasRowOpen').click();
        await expect(details(page)).toContainText('Grace Hopper');
        await expect(page.locator('#adventCount')).toHaveText('1 of 24 opened');
        await expect(page.locator('#christmasRowOpen')).toHaveText('Advent calendar');
    });

    test('opened from the Start menu, it gives focus back to the Start button', async ({ page }) => {
        await startWindows(page);
        await page.locator('#taskbarStart').click();
        await page.getByRole('menuitem', { name: 'Programs' }).click();
        await page.getByRole('menuitem', { name: 'Advent Calendar' }).click();
        await expect(calendar(page)).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.locator('#taskbarStart')).toBeFocused();
    });

    test('opening a window shows its picture and story, and says it once', async ({ page }) => {
        await openCalendar(page);
        await expect(page.locator('#adventCount')).toHaveText('0 of 24 opened');
        await expect(page.locator('#adventCountdown')).toHaveText('16 sleeps to go');

        await little(page, 4).click();
        await expect(little(page, 4)).toHaveAccessibleName('Window 4, open: Hello, world');
        await expect(details(page).getByRole('heading')).toHaveText('Hello, world');
        await expect(details(page)).toContainText('4 December 1995');
        await expect(details(page).locator('svg').first()).toBeVisible();
        await expect(page.locator('#adventLive')).toContainText('Hello, world. JavaScript was announced');
        await expect(page.locator('#adventCount')).toHaveText('1 of 24 opened');
        // The outline on its way to the pane doesn't stay behind
        await expect(page.locator('.advent-zoom')).toHaveCount(0);
        await expect(page.locator('.advent-window.is-opening')).toHaveCount(0);
    });

    test('only the days so far can be opened', async ({ page }) => {
        await openCalendar(page);
        await expect(page.locator('.advent-window.is-locked')).toHaveCount(15);
        await expect(little(page, 9)).not.toHaveClass(/is-locked/);
        await expect(little(page, 10)).toHaveAccessibleName('Window 10, locked, opens on 10 December');

        await little(page, 12).click();
        await expect(messageBox(page)).toContainText('ADVENT.EXE');
        await expect(messageBox(page)).toContainText('Windows cannot find 12 December.');
        await expect(messageBox(page)).toContainText('This window opens on 12 December.');
        await messageBox(page).getByRole('button', { name: 'OK' }).click();
        await expect(little(page, 12)).toBeFocused();
        await expect(little(page, 12)).not.toHaveClass(/is-open/);
        await expect(page.locator('#adventCount')).toHaveText('0 of 24 opened');
    });

    test('trying a locked window again gets a different answer, until one opens', async ({ page }) => {
        await openCalendar(page);
        const attempt = async (day, answer) => {
            await little(page, day).click();
            await expect(messageBox(page)).toContainText(answer);
            await expect(messageBox(page)).toContainText(`opens on ${day} December`);
            await page.keyboard.press('Escape');
            await expect(messageBox(page)).toHaveCount(0);
        };
        await attempt(10, 'which is tomorrow');
        await attempt(24, 'It\'s still locked.');
        await attempt(24, 'This incident will be reported.');
        // Escape closed the message box, not the calendar behind it
        await expect(calendar(page)).toBeVisible();

        await little(page, 1).click();
        await attempt(24, 'Windows cannot find 24 December.');
    });

    test('opened windows are still open after a reload', async ({ page }) => {
        await openCalendar(page);
        await little(page, 2).click();
        await little(page, 9).click();
        await expect(details(page)).toContainText('Grace Hopper');

        await page.reload();
        const start = page.locator('#start-windows');
        if (await start.count()) await start.click();
        await page.locator('#christmasRowOpen').click();
        await expect(page.locator('#adventCount')).toHaveText('2 of 24 opened');
        await expect(little(page, 2)).toHaveClass(/is-open/);
        await expect(little(page, 1)).not.toHaveClass(/is-open/);
        // Today's is open already, so its story is waiting
        await expect(details(page)).toContainText('Grace Hopper');
    });

    test('a new year starts with every window closed', async ({ page }) => {
        await remember(page, { year: YEAR - 1, opened: ALL });
        await openCalendar(page);
        await expect(page.locator('.advent-window.is-open')).toHaveCount(0);
        await expect(page.locator('#adventCount')).toHaveText('0 of 24 opened');
    });

    for (const [name, stored] of [
        ['not JSON', '{"year":'],
        ['the wrong shape', { year: YEAR, opened: 'all of them' }],
        ['days that don\'t exist or haven\'t come', { year: YEAR, opened: [1, 24, 99, -1, 'nine', null] }]
    ]) {
        test(`stored data that's ${name} doesn't break it`, async ({ page }) => {
            const errors = [];
            page.on('pageerror', error => { if (/advent/i.test(error.stack || '')) errors.push(error.message); });
            await remember(page, stored);
            await openCalendar(page);
            await expect(page.locator('.advent-window')).toHaveCount(24);
            await expect(little(page, 24)).toHaveClass(/is-locked/);
            await little(page, 9).click();
            await expect(details(page)).toContainText('Grace Hopper');
            expect(errors).toEqual([]);
        });
    }

    test('the arrow keys move as it looks on screen, and Enter and Space open', async ({ page }) => {
        await openCalendar(page);
        const day = () => page.evaluate(() => document.activeElement.dataset.day);
        // The first two rows are 17 4 22 9 13 1 and 8 20 11 6 24 15
        const moves = [['ArrowLeft', '22'], ['ArrowDown', '11'], ['ArrowRight', '6'], ['ArrowUp', '9'],
            ['ArrowUp', '9'], ['Home', '17'], ['ArrowLeft', '17'], ['End', '19'], ['ArrowDown', '19']];
        for (const [key, expected] of moves) {
            await page.keyboard.press(key);
            expect(await day(), key).toBe(expected);
        }
        await expect(page.locator('.advent-window[tabindex="0"]')).toHaveCount(1);

        await little(page, 6).focus();
        await page.keyboard.press('Enter');
        await expect(details(page)).toContainText('Brian Eno');
        await expect(little(page, 6)).toBeFocused();
        await little(page, 5).focus();
        await page.keyboard.press('Space');
        await expect(details(page)).toContainText('Recycle Bin');
    });

    test('it minimizes and comes back', async ({ page }) => {
        await openCalendar(page);
        await calendar(page).getByRole('button', { name: 'Minimize' }).click();
        await expect(calendar(page)).toBeHidden();
        await page.locator('.taskbar-button', { hasText: 'Advent Calendar' }).click();
        await expect(calendar(page)).toBeVisible();
        await expect(little(page, 9)).toBeVisible();
    });

    test('a story\'s button opens the real thing, and focus comes back', async ({ page }) => {
        await openCalendar(page);
        await little(page, 5).click();
        const button = details(page).getByRole('button', { name: 'Open the Recycle Bin' });
        await button.click();
        await expect(page.locator('#recycleBinWindow')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.locator('#recycleBinWindow')).toBeHidden();
        await expect(calendar(page)).toBeVisible();
        await expect(button).toBeFocused();
    });

    test('the coffee story lands on Coffee Analytics', async ({ page }) => {
        await openCalendar(page);
        await little(page, 7).click();
        await details(page).getByRole('button', { name: 'Coffee Analytics' }).click();
        await expect(calendar(page)).toBeHidden();
        await expect(page.locator('.coffee-program-manager')).toBeInViewport();
    });

    test('Desktop Themes is a click away', async ({ page }) => {
        await openCalendar(page);
        await page.evaluate(() => { window.openDesktopThemes = () => { window.themesOpened = true; }; });
        await calendar(page).getByRole('button', { name: 'Desktop Themes...' }).click();
        expect(await page.evaluate(() => window.themesOpened)).toBe(true);
    });

    test('with reduced motion a window is simply open', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await openCalendar(page);
        await little(page, 9).evaluate(button => button.click());
        await expect(page.locator('.advent-zoom')).toHaveCount(0);
        expect(await little(page, 9).locator('.advent-shutter').first().evaluate(shutter => getComputedStyle(shutter).display)).toBe('none');
        await expect(details(page)).toContainText('Grace Hopper');
    });

    test('at midnight in Cape Town the next window unlocks', async ({ page }) => {
        await openCalendar(page);
        await expect(little(page, 10)).toHaveClass(/is-locked/);
        await page.evaluate(() => {
            // The date moves on, and christmas.js tells its subscribers
            const { adventDay, today } = Christmas;
            Christmas.adventDay = () => adventDay() + 1;
            Christmas.today = () => ({ ...today(), day: today().day + 1 });
            Christmas.markOpened(1);
        });
        await expect(little(page, 10)).toHaveAccessibleName('Window 10, today, closed');
        await expect(page.locator('#adventCountdown')).toHaveText('15 sleeps to go');
        await expect(details(page)).toContainText('Window 10 is ready');
    });
});

test.describe('the site\'s own data', () => {
    test.use({ christmasDate: '12-20' });

    const stories = [
        {
            day: 7, url: '**/data/coffee-stats.json', missing: 'isn\'t answering',
            data: { totalSiteVisits: 1234, freeBeveragesRedeemed: 1, freeBeveragesAvailable: 2, lastVisitAt: '2019-03-04T10:00:00Z', success: true },
            text: ['visits', '1 free coffee, and 2 more are waiting', '4 March 2019']
        },
        {
            day: 11, url: '**/data/spotify-data.json', missing: 'fetch a pencil',
            data: { topTracks: [{ name: 'Kersfees <b>in</b> die Kaap', artist: 'Iemand' }, null, {}], topArtists: [{ name: 'Iemand' }] },
            text: ['"Kersfees <b>in</b> die Kaap" by Iemand', 'also Iemand', 'in the title: 1.']
        },
        {
            day: 18, url: '**/data/watching.json', missing: 'still rewinding',
            data: { inProgress: [{ title: 'A Show', watched: 1, aired: 10 }], movies: [{ title: 'A Film', year: 1995, watchedAt: 'yesterday' }] },
            text: ['A Show, 1 episode in and 9 to go.', 'The last film was A Film (1995).']
        }
    ];

    for (const { day, url, missing, data, text } of stories) {
        test(`window ${day} reads it`, async ({ page }) => {
            await page.route(url, route => route.fulfill({ json: data }));
            await openCalendar(page);
            await little(page, day).click();
            for (const part of text) await expect(details(page)).toContainText(part);
        });

        for (const [name, response] of [
            ['missing', { status: 404, body: 'Not found' }],
            ['broken', { body: '{"topTracks": [' }],
            ['empty', { json: {} }],
            ['the wrong shape', { json: { totalSiteVisits: 'lots', topTracks: 'none', inProgress: {}, movies: [null, { title: 7 }] } }]
        ]) {
            test(`window ${day} copes when it's ${name}`, async ({ page }) => {
                await page.route(url, route => route.fulfill(response));
                await openCalendar(page);
                await little(page, day).click();
                await expect(details(page)).toContainText(missing);
            });
        }
    }
});

test.describe('on Christmas Eve', () => {
    test.use({ christmasDate: '12-24T21:30' });

    test.beforeEach(async ({ page }) => {
        // Counts the audio contexts that are making a sound
        await page.addInitScript(() => {
            const Real = window.AudioContext;
            window.audioContexts = [];
            window.AudioContext = class extends Real {
                constructor(...args) {
                    super(...args);
                    window.audioContexts.push(this);
                }
            };
        });
    });

    const states = page => page.evaluate(() => window.audioContexts.map(ctx => ctx.state));

    test('Escape says no to window 22\'s Shut Down, and leaves the calendar open', async ({ page }) => {
        await openCalendar(page);
        await little(page, 22).click();
        const shutDown = details(page).getByRole('button', { name: 'Shut Down...' });
        await shutDown.click();
        await expect(page.getByText('Are you sure you want to shut down this website?')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.getByText('Are you sure you want to shut down this website?')).toBeHidden();
        await expect(calendar(page)).toBeVisible();
        await expect(shutDown).toBeFocused();
    });

    test('every window can be opened, and the last has the story', async ({ page }) => {
        await openCalendar(page);
        await expect(page.locator('.advent-window.is-locked')).toHaveCount(0);
        await little(page, 24).click();
        await expect(details(page)).toContainText('a Saviour, which is Christ the Lord');
        await expect(details(page)).toContainText('Luke 2:11, King James Version');
    });

    test('the carol waits for a click, and stops when it\'s told to', async ({ page }) => {
        await openCalendar(page);
        await little(page, 24).click();
        const play = page.locator('#adventPlay');
        await expect(play).toHaveText('Play');
        expect(await states(page)).toEqual([]);
        expect(await page.locator('script[src*="advent-carol"]').count()).toBe(0);

        await play.click();
        await expect(play).toHaveText('Stop');
        await expect(page.locator('#adventTime')).toHaveText(/^0:0[1-9] \/ 0:40$/);
        // Choosing its window again leaves it playing
        await little(page, 24).click();
        await expect(play).toHaveText('Stop');

        await play.click();
        await expect(play).toHaveText('Play');
        await expect(page.locator('#adventTime')).toHaveText('0:00 / 0:40');
        await expect.poll(() => states(page)).toEqual(['closed']);
    });

    test('closing the calendar stops the carol, and so does another window', async ({ page }) => {
        await openCalendar(page);
        await little(page, 24).click();
        await page.locator('#adventPlay').click();
        await expect.poll(() => states(page)).toEqual(['running']);
        await calendar(page).getByRole('button', { name: 'Close', exact: true }).click();
        await expect.poll(() => states(page)).toEqual(['closed']);

        await page.locator('#christmasRowOpen').click();
        await page.locator('#adventPlay').click();
        await expect.poll(() => states(page)).toEqual(['closed', 'running']);
        await little(page, 3).click();
        await expect.poll(() => states(page)).toEqual(['closed', 'closed']);
    });

    test('the carol is in tune, in time and never too loud', async ({ page }) => {
        await openCalendar(page);
        await page.addScriptTag({ url: '/js/advent-carol.min.js' });
        const carol = await page.evaluate(async () => {
            const quavers = line => line.split(' ').filter((_, i) => i % 2).reduce((sum, length) => sum + Number(length), 0);
            const score = adventCarolScore();
            const ctx = new OfflineAudioContext(1, Math.ceil(score.duration * 22050), 22050);
            scheduleAdventCarol(ctx, ctx.destination, 0);
            const samples = (await ctx.startRendering()).getChannelData(0);
            return {
                bars: ADVENT_CAROL_BARS.map(bar => [quavers(bar.melody), quavers(bar.second), bar.harmony.split(' ').length]),
                opening: score.notes.filter(note => note.part === 'melody').slice(0, 14).map(note => note.name).join(' '),
                a: adventCarolFrequency('A4', 0),
                seconds: Math.round(score.duration),
                shown: ADVENT_CAROL_LENGTH,
                peak: samples.reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0)
            };
        });
        expect(carol.bars).toEqual(Array(12).fill([6, 6, 6]));
        expect(carol.opening).toBe('G4 A4 G4 E4 G4 A4 G4 E4 D5 D5 B4 C5 C5 G4');
        expect(carol.a).toBe(440);
        expect(carol.seconds).toBe(carol.shown);
        expect(carol.peak).toBeGreaterThan(0.1);
        expect(carol.peak).toBeLessThan(0.5);
    });
});

test.describe('after Christmas', () => {
    test.use({ christmasDate: '01-05' });

    for (const [day, opens] of [[11, '#spotifyWindow'], [14, '#pcHealthWindow'], [18, '#videosWindow'],
        [19, '#coffeePropertiesWindow'], [22, '.win95-overlay']]) {
        test(`window ${day}'s button opens something`, async ({ page }) => {
            await openCalendar(page);
            await little(page, day).click();
            await details(page).locator('.advent-story-button').click();
            await expect(page.locator(opens)).toBeVisible();
        });
    }

    test('window 6 plays the start-up sound, once it\'s asked', async ({ page }) => {
        await openCalendar(page);
        await page.evaluate(() => {
            window.played = [];
            window.playWin95Sound = sound => window.played.push(sound);
        });
        await little(page, 6).click();
        const play = details(page).getByRole('button', { name: 'Play it' });
        await expect(play).toBeVisible();
        expect(await page.evaluate(() => window.played)).toEqual([]);
        await play.click();
        expect(await page.evaluate(() => window.played)).toEqual(['complete']);
    });

    test('every window can still be opened, and last month\'s are still open', async ({ page }) => {
        await remember(page, { year: YEAR - 1, opened: [1, 2, 3] });
        await openCalendar(page);
        await expect(page.locator('#adventCount')).toHaveText('3 of 24 opened');
        await expect(page.locator('.advent-window.is-locked')).toHaveCount(0);
        await expect(page.locator('.advent-window.is-today')).toHaveCount(0);
        await expect(little(page, 24)).toBeFocused();
    });

    test('all 24 have a picture, a title and something to say', async ({ page }) => {
        await openCalendar(page);
        const stories = await page.evaluate(() => Object.entries(ADVENT_STORIES).map(([day, story]) => ({
            day: Number(day), title: story.title, text: story.text, label: story.button ? story.button.label : '',
            svg: adventPictureSvg(day),
            // A stray coordinate would draw outside the picture, or not at all
            tidy: ADVENT_PICTURES[day][1].trim().split(/\s+/).filter(token => !(token in ADVENT_COLOURS)).every(token => {
                const [x, y, width = 1, height = 1] = token.split(',').map(Number);
                return x >= 0 && y >= 0 && width > 0 && height > 0 && x + width <= 24 && y + height <= 24;
            })
        })));
        const order = await page.evaluate(() => ADVENT_ORDER.slice().sort((a, b) => a - b));

        expect(stories.map(story => story.day)).toEqual(ALL);
        expect(order).toEqual(ALL);
        expect(new Set(stories.map(story => story.svg)).size).toBe(24);
        for (const { day, title, text, label, svg, tidy } of stories) {
            expect(title.length, `window ${day}'s title`).toBeGreaterThan(3);
            expect(text.length, `window ${day}'s text`).toBeGreaterThan(40);
            expect(`${title} ${text} ${label}`, `window ${day}'s dashes`).not.toMatch(/[\u2013\u2014]/);
            expect(svg.match(/<rect/g).length, `window ${day}'s picture`).toBeGreaterThan(8);
            expect(tidy, `window ${day}'s picture stays inside its frame`).toBe(true);
        }
    });
});

test.describe('on a small phone', () => {
    test.use({ christmasDate: '12-22', viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });

    test('it fits, four across, without the page scrolling', async ({ page }) => {
        await openCalendar(page);
        const box = await calendar(page).boundingBox();
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(320);
        expect(box.y + box.height).toBeLessThanOrEqual(568);
        expect(await page.evaluate(() => [document.documentElement.scrollWidth, window.scrollY])).toEqual([320, 0]);
        expect(await page.evaluate(() => adventColumns())).toBe(4);
        // Sideways, the wall fits exactly
        expect(await page.locator('.advent-wall').evaluate(wall => wall.scrollWidth <= wall.clientWidth)).toBe(true);

        // Today's window is in view, and so is its story once it's open
        await expect(little(page, 22)).toBeInViewport({ ratio: 1 });
        await little(page, 22).click();
        await expect(details(page)).toContainText('It\'s now safe to turn off your computer');
        await expect(details(page).getByRole('button', { name: 'Shut Down...' })).toBeInViewport({ ratio: 1 });
        // No taskbar to come back from, so it can't be minimized
        await expect(calendar(page).locator('.win95-minimize')).toBeHidden();
        await expect(calendar(page).getByRole('button', { name: 'Desktop Themes...' })).toBeInViewport({ ratio: 1 });
    });

    test('a long story keeps to its own column, beside the picture', async ({ page }) => {
        await openCalendar(page);
        await little(page, 2).click();
        await expect(details(page)).toContainText('Hold on to your gazebo');
        const picture = await details(page).locator('.advent-story-picture').boundingBox();
        const text = await details(page).locator('.advent-story-text').boundingBox();
        expect(text.y + text.height).toBeGreaterThan(picture.y + picture.height);
        expect(text.x).toBeGreaterThan(picture.x + picture.width);
    });

    test('it doesn\'t offer windows a phone can\'t open', async ({ page }) => {
        await openCalendar(page);
        await little(page, 11).click();
        await expect(details(page)).toContainText('Spotify');
        await expect(details(page).locator('.advent-story-button')).toHaveCount(0);
    });
});

test.describe('at 1280 by 720', () => {
    test.use({ christmasDate: '12-24', viewport: { width: 1280, height: 720 } });

    test('it fits above the taskbar, and no story needs to scroll', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await openCalendar(page);
        const box = await calendar(page).boundingBox();
        const taskbar = await page.locator('#taskbar').boundingBox();
        expect(box.y + box.height).toBeLessThanOrEqual(taskbar.y);
        for (const day of ALL) {
            await little(page, day).click();
            await expect(details(page).getByRole('heading')).toHaveText(await page.evaluate(d => ADVENT_STORIES[d].title, day));
            expect(await details(page).evaluate(pane => pane.scrollHeight <= pane.clientHeight), `window ${day}`).toBe(true);
        }
        await expect(page.locator('#adventCount')).toHaveText('24 of 24 opened');
    });
});
