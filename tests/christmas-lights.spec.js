const { test, expect } = require('./fixtures');

// The string of lights along the top of the desktop (js/christmas-lights.js).
// Its root says what it's doing: data-state, data-pattern and data-levels, a
// digit per bulb from 0 (dead) to 4 (fully lit).

test.use({ christmasDate: '12-10T11:00' });

const lights = (page) => page.locator('#christmasLights');
const bulb = (page, index) => page.locator('.christmas-bulb').nth(index);
const levels = (page) => lights(page).getAttribute('data-levels');

async function clickStart(page, path = '/') {
    await page.goto(path);
    await page.locator('#start-windows').click();
    await expect(page.locator('.win95-container')).toBeVisible();
}

const expectState = (page, state) => expect(lights(page)).toHaveAttribute('data-state', state);

// The levels at every change over the next few steps of a pattern
function watchLevels(page, ms) {
    return page.evaluate(async time => {
        const root = document.getElementById('christmasLights');
        const seen = [root.dataset.levels];
        const observer = new MutationObserver(() => seen.push(root.dataset.levels));
        observer.observe(root, { attributeFilter: ['data-levels'] });
        await new Promise(resolve => setTimeout(resolve, time));
        observer.disconnect();
        return seen;
    }, ms);
}

test.describe('desktop', () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test('the string goes up after Start, and its bulbs come on one after another', async ({ page }) => {
        await page.goto('/');
        // Ready and waiting, but not behind the startup dialog
        await page.waitForFunction(() => typeof startChristmasLights === 'function');
        await expect(page.locator('#start-windows')).toBeVisible();
        await expect(lights(page)).toHaveCount(0);

        await page.locator('#start-windows').click();
        await expectState(page, 'waiting');
        expect(await levels(page)).toMatch(/^0+$/);
        await page.waitForFunction(() => /^4{5,}[0-4]*0{5,}$/.test(document.getElementById('christmasLights').dataset.levels));
        await expectState(page, 'on');
        await expect(lights(page)).toHaveAttribute('data-levels', /^4+$/);
    });

    test('it hangs above the main window, and fits any width', async ({ page }) => {
        await clickStart(page);
        for (const width of [320, 1024, 3440]) {
            await page.setViewportSize({ width, height: 800 });
            await expect.poll(() => lights(page).locator('canvas').evaluate(canvas => canvas.width)).toBe(width);
            const { lefts, height } = await page.evaluate(() => ({
                lefts: [...document.querySelectorAll('.christmas-bulb')].map(el => el.getBoundingClientRect().left + 10),
                height: document.querySelector('#christmasLights canvas').getBoundingClientRect().height
            }));
            expect(height).toBe(20);
            const gaps = lefts.slice(1).map((left, i) => left - lefts[i]);
            expect(Math.min(...gaps)).toBeGreaterThanOrEqual(24);
            expect(Math.max(...gaps)).toBeLessThanOrEqual(34);
            expect(lefts[0]).toBeGreaterThan(7);
            expect(lefts[lefts.length - 1]).toBeLessThan(width - 7);
        }
    });

    test('it comes down with the theme, and goes up again', async ({ page }) => {
        await clickStart(page);
        await expectState(page, 'on');
        await page.evaluate(() => Christmas.setTheme('standard'));
        await expect(lights(page)).toHaveCount(0);

        await page.evaluate(() => Christmas.setTheme('christmas'));
        await expect(lights(page)).toHaveCount(1);
        await expectState(page, 'on');

        // Down and up again before it has finished going up
        await page.evaluate(() => {
            stopChristmasLights();
            startChristmasLights();
            stopChristmasLights();
            startChristmasLights();
        });
        await expect(lights(page)).toHaveCount(1);
        await expectState(page, 'on');
    });

    test('one loose bulb puts the whole string out, and only that one mends it', async ({ page }) => {
        await clickStart(page);
        await expectState(page, 'on');

        await bulb(page, 7).click();
        await expectState(page, 'out');
        await expect(lights(page)).toHaveAttribute('data-levels', /^0+$/);

        // The wrong bulb gets its hopes up, on its own, and goes out again
        await bulb(page, 12).click();
        await expect(lights(page)).toHaveAttribute('data-levels', /^0{12}[1-4]0+$/);
        await expect(lights(page)).toHaveAttribute('data-levels', /^0+$/);
        await expectState(page, 'out');

        await bulb(page, 7).click();
        await expectState(page, 'switching-on');
        await expectState(page, 'on');
        await expect(lights(page)).toHaveAttribute('data-levels', /^4+$/);
    });

    test('a double-click works a bulb loose, and doesn\'t mend it again', async ({ page }) => {
        await clickStart(page);
        await expectState(page, 'on');
        await bulb(page, 3).dblclick();
        await expectState(page, 'out');
    });

    test('left alone, it mends itself after half a minute', async ({ page }) => {
        await page.clock.install();
        await clickStart(page);
        await page.clock.runFor(3000);
        await expectState(page, 'on');

        await bulb(page, 7).click();
        await page.clock.runFor(1000);
        await expectState(page, 'out');
        // A wrong guess doesn't put it off
        await page.clock.runFor(15 * 1000);
        await bulb(page, 9).click();
        await page.clock.runFor(10 * 1000);
        await expectState(page, 'out');
        await page.clock.runFor(8 * 1000);
        await expectState(page, 'on');
    });

    test('the patterns are slow, and never put the whole string out', async ({ page }) => {
        await clickStart(page);
        await expectState(page, 'on');
        const patterns = await page.evaluate(() => CHRISTMAS_LIGHTS_PATTERNS.map(({ name, stepMs, steps, level }) => ({
            name,
            stepMs,
            rows: Array.from({ length: steps }, (_, step) => Array.from({ length: 40 }, (_, i) => level(i, step)))
        })));
        expect(patterns.map(pattern => pattern.name)).toEqual(['steady', 'alternate', 'twinkle', 'chase', 'fade']);
        for (const { name, stepMs, rows } of patterns) {
            // One level per step, so a bulb changes at most twice a second
            expect(stepMs, name).toBeGreaterThanOrEqual(500);
            for (const row of rows) {
                expect(row.every(level => level >= 0 && level <= 4), name).toBe(true);
                expect(row.filter(level => level >= 3).length, name).toBeGreaterThanOrEqual(row.length * 0.4);
            }
        }
    });

    test('it runs through the patterns', async ({ page }) => {
        await page.clock.install();
        await clickStart(page);
        await page.clock.runFor(3000);
        const seen = new Set();
        for (let i = 0; i < 45; i++) {
            seen.add(await lights(page).getAttribute('data-pattern'));
            await page.clock.runFor(2000);
        }
        expect([...seen].sort()).toEqual(['alternate', 'chase', 'fade', 'steady', 'twinkle']);
    });

    test('it holds still while In Memoriam.txt is open', async ({ page }) => {
        await clickStart(page);
        await expectState(page, 'on');
        // Even with the string out: the joke is over
        await bulb(page, 7).click();
        await expectState(page, 'out');

        await page.evaluate(() => openInMemoriam());
        await expectState(page, 'memoriam');
        expect(await levels(page)).toMatch(/^4+$/);
        expect(new Set(await watchLevels(page, 2000)).size).toBe(1);
        // Not a game now
        const box = await bulb(page, 1).boundingBox();
        await page.mouse.click(box.x + 10, box.y + 10);
        await expectState(page, 'memoriam');

        await page.locator('#inMemoriamWindow .win95-close').click();
        await expectState(page, 'on');

        // Still true of a string put up again since
        await page.evaluate(() => { stopChristmasLights(); return startChristmasLights(); });
        await page.evaluate(() => openInMemoriam());
        await expectState(page, 'memoriam');
        await page.evaluate(() => { stopChristmasLights(); return startChristmasLights(); });
        await expectState(page, 'memoriam');
    });

    test('it rests behind the maximized main window', async ({ page }) => {
        await page.clock.install();
        await clickStart(page);
        await page.clock.runFor(10 * 1000);
        await expect(lights(page)).toHaveAttribute('data-pattern', 'alternate');

        await page.locator('.win95-container > .win95-title-bar .win95-maximize').click();
        const resting = await levels(page);
        await page.clock.runFor(5000);
        expect(await levels(page)).toBe(resting);

        await page.locator('.win95-container > .win95-title-bar .win95-maximize').click();
        // Straight on with the next step
        await page.clock.runFor(500);
        expect(await levels(page)).not.toBe(resting);
    });

    test('in a hidden tab it waits, and switches on when somebody\'s there to see it', async ({ page }) => {
        await page.clock.install();
        const setHidden = hidden => page.evaluate(value => {
            Object.defineProperty(document, 'hidden', { value, configurable: true });
            document.dispatchEvent(new Event('visibilitychange'));
        }, hidden);

        await clickStart(page);
        await setHidden(true);
        await page.clock.runFor(5000);
        await expectState(page, 'waiting');
        await setHidden(false);
        await page.clock.runFor(3000);
        await expectState(page, 'on');

        await setHidden(true);
        const resting = await levels(page);
        await page.clock.runFor(20 * 1000);
        expect(await levels(page)).toBe(resting);
    });

    test('it\'s out of the way: no tab stops, and only the bulbs take a click', async ({ page }) => {
        await clickStart(page);
        await expectState(page, 'on');
        await expect(lights(page)).toHaveAttribute('aria-hidden', 'true');
        expect(await lights(page).evaluate(root => [root, ...root.querySelectorAll('*')]
            .filter(el => el.tabIndex >= 0 || el.matches('a, button, input, [tabindex]')).length)).toBe(0);

        const [first, second] = [await bulb(page, 5).boundingBox(), await bulb(page, 6).boundingBox()];
        const between = { x: (first.x + first.width + second.x) / 2, y: 10 };
        expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y).tagName, between)).toMatch(/^(BODY|HTML)$/);

        // A click there is a click on the desktop: it lets go of the window
        await expect(page.locator('.win95-container')).not.toHaveClass(/is-inactive/);
        await page.mouse.click(between.x, between.y);
        await expect(page.locator('.win95-container')).toHaveClass(/is-inactive/);
        await expectState(page, 'on');
    });
});

test.describe('reduced motion', () => {
    test.use({ contextOptions: { reducedMotion: 'reduce' } });

    test('the lights are simply on', async ({ page }) => {
        await clickStart(page);
        await expectState(page, 'on');
        const seen = await watchLevels(page, 2500);
        expect(seen).toHaveLength(1);
        expect(seen[0]).toMatch(/^4+$/);

        // The loose bulb still works, without the flickering
        await bulb(page, 4).click();
        await expectState(page, 'out');
        await bulb(page, 4).click();
        await expectState(page, 'on');
        expect(await levels(page)).toMatch(/^4+$/);
    });
});

test.describe('on a phone', () => {
    test.use({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true });

    test('the bulbs can be tapped, and nothing hangs off the side', async ({ page }) => {
        await clickStart(page);
        await expectState(page, 'on');
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

        await bulb(page, 5).tap();
        await expectState(page, 'out');
        await bulb(page, 5).tap();
        await expectState(page, 'on');
    });
});

// Without a window manager, or a startup dialog
for (const path of ['/experience', '/privacy', '/404.html']) {
    test(`it's up on ${path}, behind the window`, async ({ page }) => {
        await page.setViewportSize({ width: 1024, height: 300 });
        await page.goto(path);
        await expectState(page, 'on');
        await page.evaluate(() => window.scrollTo(0, 100));
        expect(await page.evaluate(() =>
            Boolean(document.elementFromPoint(512, 10).closest('.win95-container')))).toBe(true);
    });
}

test.describe('in June', () => {
    test.use({ christmasDate: '06-15' });

    test('there are no lights', async ({ page }) => {
        const requests = [];
        page.on('request', request => requests.push(request.url()));
        await clickStart(page);
        await expect(lights(page)).toHaveCount(0);
        expect(requests.filter(url => url.includes('christmas-lights'))).toEqual([]);
    });
});
