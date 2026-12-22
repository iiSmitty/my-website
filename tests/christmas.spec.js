const { test, expect } = require('./fixtures');

// The Christmas season (js/christmas.js): when the desktop dresses itself up,
// what that changes on every page, and that it all goes away again. The parts
// have specs of their own: christmas-wallpaper, christmas-lights, advent and
// desktop-themes.

async function boot(page, path = '/') {
    await page.goto(path);
    await page.locator('#start-windows').click();
    await expect(page.locator('.win95-container')).toBeVisible();
}

const root = (page) => page.locator('html');
const row = (page) => page.locator('#christmasRow');
const banner = (page) => page.locator('.marquee');

// Every date below is asked of the page's own code, in one page load
test('the season runs from 1 December to 6 January, and nowhere else', async ({ page }) => {
    await page.goto('/');
    const days = await page.evaluate(() => {
        const found = {};
        for (let time = Date.UTC(2026, 6, 1); time < Date.UTC(2027, 6, 1); time += 24 * 60 * 60 * 1000) {
            const date = new Date(time);
            const day = { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
            if (Christmas.inSeason(day)) found[`${day.month}/${day.day}`] = Christmas.adventDay(day);
        }
        return found;
    });
    const dates = Object.keys(days);
    expect(dates).toHaveLength(37);
    expect(dates[0]).toBe('12/1');
    expect(dates[36]).toBe('1/6');
    // One of the calendar's windows a day, and all of them from the 24th
    expect(days['12/1']).toBe(1);
    expect(days['12/23']).toBe(23);
    expect(days['12/24']).toBe(24);
    expect(days['12/31']).toBe(24);
    expect(days['1/6']).toBe(24);
});

test.describe('in June', () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test('nothing is decorated, and no decoration is downloaded', async ({ page }) => {
        const requests = [];
        page.on('request', request => requests.push(request.url()));
        await boot(page);

        await expect(root(page)).not.toHaveClass(/christmas/);
        await expect(row(page)).toBeHidden();
        await expect(banner(page)).toContainText('Welcome to my personal website!');
        await expect(page.locator('.desktop-icon', { hasText: 'Advent Calendar' })).toHaveCount(0);
        expect(requests.filter(url => /christmas-|christmas\.min\.css|advent/.test(url))).toEqual([]);
    });
});

test.describe('by the real clock', () => {
    // No date of the suite's own, so the season comes from the clock alone
    test.use({ christmasDate: '', viewport: { width: 1280, height: 800 } });

    for (const [time, decorated] of [
        ['2031-11-30T21:59:00Z', false],
        // Midnight in Cape Town, still November in London
        ['2031-11-30T22:01:00Z', true],
        ['2032-01-06T21:59:00Z', true],
        ['2032-01-06T22:01:00Z', false]
    ]) {
        test(`at ${time} the decorations are ${decorated ? 'up' : 'down'}`, async ({ page }) => {
            await page.clock.setFixedTime(new Date(time));
            await page.goto('/privacy');
            await expect(page.locator('.win95-container')).toBeVisible();
            if (decorated) await expect(root(page)).toHaveClass(/christmas/);
            else await expect(root(page)).not.toHaveClass(/christmas/);
        });
    }

    test('a tab left open notices December arrive, and the season end', async ({ page }) => {
        await page.clock.install({ time: new Date('2031-11-30T21:58:00Z') });
        await page.goto('/privacy');
        await expect(page.locator('.win95-container')).toBeVisible();
        await expect(root(page)).not.toHaveClass(/christmas/);

        await page.clock.runFor(3 * 60 * 1000);
        await expect(root(page)).toHaveClass(/christmas/);

        await page.clock.setSystemTime(new Date('2032-01-06T22:01:00Z'));
        await page.clock.runFor(60 * 1000);
        await expect(root(page)).not.toHaveClass(/christmas/);
        await expect(page.locator('#christmasWallpaper, #christmasLights')).toHaveCount(0);
    });
});

test.describe('in December', () => {
    test.use({ christmasDate: '12-22', viewport: { width: 1280, height: 800 } });

    test('the desktop dresses itself up', async ({ page }) => {
        await page.goto('/');
        await expect(page.locator('.dialog-title-text')).toHaveText('Where do you want to go this summer?');
        await page.locator('#start-windows').click();

        await expect(root(page)).toHaveClass(/christmas-wallpaper/);
        await expect(page.locator('#christmasWallpaper')).toBeAttached();
        await expect(page.locator('#christmasLights')).toBeAttached();
        await expect(banner(page)).toContainText('Geseënde Kersfees! Merry Christmas from Cape Town!');
        await expect(row(page)).toContainText('3 sleeps to go');
        await expect(page.locator('#christmasRowOpen')).toHaveText('open window 22');
        // The calendar is last, so every other icon is where it always is
        await expect(page.locator('.desktop-icon').last()).toHaveText('Advent Calendar');
    });

    test('In Memoriam.txt is left as it is', async ({ page }) => {
        await boot(page);
        await expect(root(page)).toHaveClass(/christmas-icons/);
        const hats = await page.locator('.desktop-icon').evaluateAll(icons => icons
            .filter(icon => getComputedStyle(icon.firstElementChild, '::after').content !== 'none')
            .map(icon => icon.textContent.trim()));
        expect(hats).toEqual(['My Computer']);
    });

    test('putting plain Windows back restores everything it changed', async ({ page }) => {
        await boot(page);
        await expect(page.locator('#christmasLights')).toBeAttached();
        await page.evaluate(() => Christmas.setTheme('standard'));

        await expect(root(page)).not.toHaveClass(/christmas/);
        await expect(page.locator('#christmasWallpaper, #christmasLights')).toHaveCount(0);
        await expect(banner(page)).toContainText('Welcome to my personal website!');
        // Still December, so the calendar stays
        await expect(row(page)).toBeVisible();
    });

    test('nothing is stored until the visitor chooses something', async ({ page }) => {
        await boot(page);
        await expect(page.locator('#christmasLights')).toBeAttached();
        expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
    });

    for (const path of ['/experience', '/privacy', '/404.html', '/strava-pbs']) {
        test(`${path} is decorated too`, async ({ page }) => {
            await page.goto(path);
            const start = page.locator('#start-windows');
            if (await start.isVisible()) await start.click();
            await expect(page.locator('#christmasWallpaper')).toBeAttached();
            await expect(page.locator('#christmasLights')).toBeAttached();
        });
    }

    test('a page inside a window is not', async ({ page }) => {
        await boot(page);
        await page.locator('.desktop-icon', { hasText: 'Experience' }).dblclick();
        const framed = page.frameLocator('#experienceFrame');
        await expect(framed.locator('.win95-container')).toBeVisible();
        await expect(framed.locator('html')).not.toHaveClass(/christmas/);
    });

    test('prints without the decorations', async ({ page }) => {
        await page.goto('/experience');
        await expect(page.locator('#christmasLights')).toBeAttached();
        await page.emulateMedia({ media: 'print' });
        await expect(page.locator('#christmasWallpaper')).toBeHidden();
        await expect(page.locator('#christmasLights')).toBeHidden();
    });
});

test('?christmas= shows another day', async ({ page }) => {
    await page.goto('/?christmas=12-24T21:30');
    expect(await page.evaluate(() => Christmas.today())).toMatchObject({ month: 12, day: 24, hour: 21, minute: 30 });
    await expect(root(page)).toHaveClass(/christmas/);
});

for (const [date, text] of [
    ['12-01', '24 sleeps to go'], ['12-24', 'One sleep to go'], ['12-25', 'Merry Christmas!'],
    ['12-28', 'Every window can be opened'], ['01-02', 'Happy New Year!']
]) {
    test.describe(`on ${date}`, () => {
        test.use({ christmasDate: date });
        test(`the countdown says "${text}"`, async ({ page }) => {
            await page.goto('/');
            await expect(page.locator('#christmasRowText')).toHaveText(text);
        });
    });
}

test.describe('damaged storage', () => {
    test.use({ christmasDate: '12-10' });

    test('reads as no choice at all', async ({ page }) => {
        await page.addInitScript(() => {
            localStorage.setItem('desktopTheme', '{"theme":"snow","off":"lights"}');
            localStorage.setItem('adventCalendar', 'not json');
        });
        await page.goto('/');
        expect(await page.evaluate(() => [Christmas.theme(), Christmas.parts().length, Christmas.openedWindows()]))
            .toEqual(['auto', 4, []]);
        await expect(root(page)).toHaveClass(/christmas/);
    });
});

test.describe('the greeting on a phone', () => {
    test.use({ christmasDate: '12-22', viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });

    test('has a line for each language', async ({ page }) => {
        await boot(page);
        const lines = page.locator('.christmas-greeting');
        await expect(lines).toHaveText(['Geseënde Kersfees!', 'Merry Christmas from Cape Town!']);
        const [afrikaans, english] = await lines.evaluateAll(all => all.map(line => line.getBoundingClientRect().toJSON()));
        expect(english.top).toBeGreaterThanOrEqual(afrikaans.bottom);
        // One line each
        expect(english.height).toBe(afrikaans.height);
    });
});

// Whatever goes wrong with Christmas, the site itself has to work
test.describe('when a file doesn\'t load', () => {
    test.use({ christmasDate: '12-22', viewport: { width: 1280, height: 800 } });

    for (const path of ['/', '/strava-pbs']) {
        test(`${path} starts without christmas.js`, async ({ page }) => {
            await page.route('**/christmas.min.js', route => route.abort());
            await boot(page, path);
            await expect(page.locator('.win95-title').first()).toBeVisible();
        });
    }

    test('without christmas.css, the wallpaper still stays behind the page', async ({ page }) => {
        await page.route('**/christmas.min.css', route => route.abort());
        await boot(page);
        await expect(page.locator('#christmasWallpaper')).toBeAttached();
        expect((await page.locator('.win95-container').boundingBox()).y).toBeLessThan(60);
    });
});

test.describe('out of season, with the decorations put up by hand', () => {
    test.use({ christmasDate: '06-15', viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });

    test('a phone can take them down again', async ({ page }) => {
        await boot(page);
        await expect(row(page)).toBeHidden();
        await page.evaluate(() => Christmas.setTheme('christmas'));
        await expect(row(page)).toContainText('The decorations are up');
        await expect(page.locator('.dialog-title-text')).toHaveText('Where do you want to go today?');

        await page.locator('#christmasRowOpen').tap();
        await page.getByRole('combobox', { name: 'Theme' }).selectOption('standard');
        await page.getByRole('button', { name: 'OK', exact: true }).tap();
        await expect(root(page)).not.toHaveClass(/christmas/);
        await expect(row(page)).toBeHidden();
    });

    test('and can find Desktop Themes from the help', async ({ page }) => {
        await boot(page);
        await page.locator('.identity').getByRole('link', { name: 'how it works' }).tap();
        await page.locator('summary', { hasText: 'A Christmas that puts itself up' }).tap();
        await page.getByRole('button', { name: 'Open Desktop Themes' }).tap();
        await expect(page.getByRole('dialog', { name: 'Desktop Themes' })).toBeVisible();
    });

    // June is winter in Cape Town
    test('the welcome doesn\'t mention summer', async ({ page }) => {
        await page.addInitScript(() => localStorage.setItem('desktopTheme', '{"theme":"christmas"}'));
        await page.goto('/');
        await expect(root(page)).toHaveClass(/christmas/);
        await expect(page.locator('.dialog-title-text')).toHaveText('Where do you want to go today?');
    });
});

test.describe('two tabs', () => {
    test.use({ christmasDate: '12-22' });

    test('share the theme and the calendar', async ({ page, context }) => {
        const other = await context.newPage();
        await Promise.all([page.goto('/privacy'), other.goto('/privacy')]);
        await expect(root(other)).toHaveClass(/christmas/);

        await page.evaluate(() => Christmas.markOpened(1));
        await other.evaluate(() => Christmas.markOpened(2));
        await expect.poll(() => page.evaluate(() => Christmas.openedWindows())).toEqual([1, 2]);

        await page.evaluate(() => Christmas.setTheme('standard'));
        await expect(root(other)).not.toHaveClass(/christmas/);
    });
});

test.describe('a home page left open', () => {
    test.use({ christmasDate: '', viewport: { width: 1280, height: 800 } });

    // The same day of the month, so only the month says it's over
    test('puts the calendar away, even after sleeping for a month', async ({ page }) => {
        await page.clock.install({ time: new Date('2032-01-03T10:00:00Z') });
        await page.goto('/');
        await page.locator('#start-windows').click();
        await page.clock.runFor(1000);
        await expect(page.locator('.desktop-icon', { hasText: 'Advent Calendar' })).toHaveCount(1);

        await page.clock.setSystemTime(new Date('2032-02-03T10:00:00Z'));
        await page.clock.runFor(60 * 1000);
        await expect(root(page)).not.toHaveClass(/christmas/);
        await expect(page.locator('.desktop-icon', { hasText: 'Advent Calendar' })).toHaveCount(0);
        await expect(page.locator('.start-submenu', { hasText: 'Advent Calendar' })).toHaveCount(0);
    });
});
