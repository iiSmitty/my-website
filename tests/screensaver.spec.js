const { test, expect } = require('./fixtures');

// The flying windows screensaver (js/screensaver.js). p5.js is only fetched
// the first time the screensaver starts, not with the page.

const P5 = '**/p5.js/**/p5.min.js';

async function boot(page) {
    await page.goto('/');
    await page.locator('#start-windows').click();
    await expect(page.locator('.win95-container')).toBeVisible();
}

const screensaver = (page) => page.locator('#screensaver-container');

test.describe('desktop', () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test('p5.js loads when the screensaver starts, not with the page', async ({ page }) => {
        const p5Requests = [];
        page.on('request', request => {
            if (request.url().includes('/p5.min.js')) p5Requests.push(request.url());
        });

        await boot(page);
        expect(p5Requests).toEqual([]);
        expect(await page.evaluate(() => typeof p5)).toBe('undefined');

        await page.evaluate(() => startScreensaver());
        await expect(screensaver(page)).toBeVisible();
        await expect(screensaver(page).locator('canvas')).toHaveCount(1);
        expect(p5Requests).toHaveLength(1);

        // Any activity puts it away, and the next start reuses what's loaded
        await page.mouse.move(300, 300);
        await expect(screensaver(page)).toBeHidden();
        await page.evaluate(() => startScreensaver());
        await expect(screensaver(page)).toBeVisible();
        await expect(screensaver(page).locator('canvas')).toHaveCount(1);
        expect(p5Requests).toHaveLength(1);
    });

    test('activity while p5.js is still loading means no screensaver', async ({ page }) => {
        let release;
        const held = new Promise(resolve => { release = resolve; });
        await page.route(P5, async route => {
            await held;
            await route.continue();
        });

        await boot(page);
        const requested = page.waitForRequest(request => request.url().includes('/p5.min.js'));
        const started = page.evaluate(() => startScreensaver());
        // Only once it's waiting on p5.js does the activity count as "during"
        await requested;
        await page.mouse.move(300, 300);
        release();
        await started;

        await expect(screensaver(page)).toBeHidden();
        await expect(screensaver(page).locator('canvas')).toHaveCount(0);
    });

    test('if p5.js won\'t load, nothing is left over the page, and a later start tries again', async ({ page }) => {
        await page.route(P5, route => route.abort());
        await boot(page);

        await page.evaluate(() => startScreensaver());
        await expect(screensaver(page)).toBeHidden();
        // Still usable
        await page.locator('#floppyLoader').click();
        await expect(page.locator('#mainProfileContent')).toBeVisible();

        await page.unroute(P5);
        await page.evaluate(() => startScreensaver());
        await expect(screensaver(page).locator('canvas')).toHaveCount(1);
    });
});

// Gold is on the ornaments, and on none of the flags
const goldPixels = (page) => screensaver(page).locator('canvas').evaluate(canvas => {
    const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
        if (data[i] > 220 && data[i + 1] > 180 && data[i + 1] < 235 && data[i + 2] < 100) count++;
    }
    return count;
});

test.describe('at Christmas', () => {
    test.use({ viewport: { width: 1280, height: 800 }, christmasDate: '12-10T11:00' });

    test('ornaments fly with the flags, for as long as the theme has them', async ({ page }) => {
        await boot(page);
        const start = async () => {
            await page.evaluate(() => startScreensaver());
            await expect(screensaver(page)).toBeVisible();
            // One canvas however many times it starts, and none left behind
            // from drawing the ornaments
            await expect(screensaver(page).locator('canvas')).toHaveCount(1);
            await expect(page.locator(':is(body, main) > canvas:not(#christmasWallpaper)')).toHaveCount(0);
        };
        const stop = async () => {
            await page.mouse.move(300 + Math.random() * 100, 300);
            await expect(screensaver(page)).toBeHidden();
        };

        await start();
        await expect.poll(() => goldPixels(page)).toBeGreaterThan(20);
        await stop();

        // Just the screensaver switched off, in Desktop Themes
        await page.evaluate(() => Christmas.setTheme('christmas', ['wallpaper', 'lights', 'icons']));
        await start();
        await expect.poll(() => goldPixels(page)).toBe(0);
        await stop();

        await page.evaluate(() => Christmas.setTheme('christmas', Christmas.PARTS));
        await start();
        await expect.poll(() => goldPixels(page)).toBeGreaterThan(20);
    });
});

test('a preview can ask for either version, whatever the theme', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    // June, so there are no ornaments unless they're asked for
    await boot(page);
    for (const [options, festive] of [[{ festive: true }, true], [undefined, false], [{ festive: true }, true], [{ festive: false }, false]]) {
        await page.evaluate(given => startScreensaver(given), options);
        await expect(screensaver(page)).toBeVisible();
        if (festive) await expect.poll(() => goldPixels(page)).toBeGreaterThan(20);
        else await expect.poll(() => goldPixels(page)).toBe(0);
        await page.mouse.move(300 + Math.random() * 100, 300);
        await expect(screensaver(page)).toBeHidden();
    }
    // Asking changed nothing about the theme
    expect(await page.evaluate(() => Christmas.isDecorated())).toBe(false);
});

test('the ornaments are all 16 by 16, in colours that exist', async ({ page }) => {
    await page.goto('/');
    const problems = await page.evaluate(() => ORNAMENTS.flatMap(({ art, ...own }, i) => {
        const colours = { ...ORNAMENT_COLOURS, ...own };
        const rows = art.filter(row => row.length !== 16 || [...row].some(letter => letter !== '.' && !colours[letter]));
        return art.length === 16 && !rows.length ? [] : [`${i}: ${rows.join(' ')}`];
    }));
    expect(problems).toEqual([]);
});
