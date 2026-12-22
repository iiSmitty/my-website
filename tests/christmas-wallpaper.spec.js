const { test, expect } = require('./fixtures');

// The Christmas wallpaper (js/christmas-wallpaper.js): Table Mountain on the
// desktop, at Cape Town's time of day.

const wallpaper = (page) => page.locator('#christmasWallpaper');

async function open(page) {
    await page.goto('/');
    await expect(wallpaper(page)).toBeAttached();
}

// Skips the rest of the "Welcome to Windows 95" dialog
async function boot(page) {
    await open(page);
    await page.locator('#start-windows').click();
    await expect(page.locator('.win95-container')).toBeVisible();
}

const picture = (page) => wallpaper(page).evaluate(canvas => canvas.toDataURL());

// Draws a still frame for each date and hands back its pixels, a number each,
// from this row down
async function drawFrames(page, dates, fromRow = 0) {
    return page.evaluate(([all, top]) => all.map(date => {
        const canvas = document.createElement('canvas');
        canvas.width = 480;
        canvas.height = 300;
        drawChristmasScene(canvas, date);
        return Array.from(new Uint32Array(canvas.getContext('2d').getImageData(0, top, 480, 300 - top).data.buffer));
    }), [dates, fromRow]);
}

// Average brightness, 0 to 255
const brightness = (pixels) =>
    pixels.reduce((sum, p) => sum + (p & 255) + ((p >> 8) & 255) + ((p >> 16) & 255), 0) / pixels.length / 3;

test('there is no wallpaper out of season, and none of its code is loaded', async ({ page }) => {
    const requests = [];
    page.on('request', request => requests.push(request.url()));
    await page.goto('/');
    await page.waitForLoadState('load');
    await expect(wallpaper(page)).toHaveCount(0);
    expect(requests.filter(url => url.includes('christmas-wallpaper'))).toEqual([]);
});

test('choosing Christmas in June puts it up', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => Christmas.setTheme('christmas'));
    await expect(wallpaper(page)).toBeAttached();
});

test.describe('in season', () => {
    test.use({ viewport: { width: 1280, height: 800 }, christmasDate: '12-12T13:00' });

    test('it goes up behind everything, and fills the screen', async ({ page }) => {
        await open(page);
        await expect(wallpaper(page)).toHaveAttribute('aria-hidden', 'true');
        expect(await page.evaluate(() => document.body.firstElementChild.id)).toBe('christmasWallpaper');
        const box = await wallpaper(page).boundingBox();
        expect(box).toMatchObject({ x: 0, y: 0 });
        expect(box.width).toBeGreaterThanOrEqual(1280);
        expect(box.height).toBeGreaterThanOrEqual(800);

        // It's never the reason a page scrolls sideways
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280);
    });

    test('it comes down with the Standard theme, and goes up again', async ({ page }) => {
        await open(page);
        await page.evaluate(() => Christmas.setTheme('standard'));
        await expect(wallpaper(page)).toHaveCount(0);
        await page.evaluate(() => Christmas.setTheme('auto'));
        await expect(wallpaper(page)).toHaveCount(1);
    });

    test('the tablecloth moves, except behind a maximized window', async ({ page }) => {
        await boot(page);
        const first = await picture(page);
        await expect.poll(() => picture(page)).not.toBe(first);

        await page.locator('.win95-container').getByRole('button', { name: 'Maximize' }).click();
        await expect(page.locator('.win95-container')).toHaveClass(/is-maximized/);
        const covered = await picture(page);
        await page.waitForTimeout(600);
        expect(await picture(page)).toBe(covered);
    });

    test('it holds still while In Memoriam.txt is open', async ({ page }) => {
        await boot(page);
        await page.evaluate(() => openInMemoriam());
        await expect(page.locator('#inMemoriamWindow')).toBeVisible();
        const still = await picture(page);
        await page.waitForTimeout(700);
        expect(await picture(page)).toBe(still);

        await page.evaluate(() => closeInMemoriam());
        await expect.poll(() => picture(page)).not.toBe(still);
    });

    test("the tablecloth leaves Devil's Peak and the gap beside it clear, day and night", async ({ page }) => {
        await open(page);
        // Whatever the cloud paints, at any hour, further left than the table
        const strays = await page.evaluate(() => [[720, 450], [197, 426], [152, 112]].map(([width, height]) => {
            let count = 0;
            for (let hour = 0; hour < 24; hour += 3) {
                const scene = ChristmasScene.buildScene(width, height, { month: 12, day: 12, hour, minute: 0 });
                const { place, px, still } = scene;
                const table = Math.floor(place.toX(960));
                for (let seconds = 0; seconds < 300; seconds += 20) {
                    ChristmasScene.paintMoving(scene, seconds);
                    for (let y = 0; y < place.horizon; y++) {
                        for (let x = 0; x < table; x++) {
                            if (px[y * width + x] !== still[y * width + x]) count++;
                        }
                    }
                    px.set(still);
                }
            }
            return count;
        }));
        expect(strays).toEqual([0, 0, 0]);
    });

    test('clicks on the desktop still reach the body', async ({ page }) => {
        await boot(page);
        await page.evaluate(() => {
            document.addEventListener('click', event => { window.clicked = event.target.tagName; }, { once: true });
        });
        // On the beach, below the window and right of the icons
        await page.mouse.click(900, 740);
        expect(await page.evaluate(() => window.clicked)).toMatch(/^(BODY|HTML)$/);
    });

    test('it follows the window when it is resized', async ({ page }) => {
        await open(page);
        await page.setViewportSize({ width: 900, height: 700 });
        await expect.poll(() => wallpaper(page).evaluate(({ width, height }) => [width, height])).toEqual([450, 350]);
    });

    test('day and night are different pictures', async ({ page }) => {
        await open(page);
        const [noon, sunset, night] = await drawFrames(page, [
            { month: 12, day: 12, hour: 13, minute: 0 },
            { month: 12, day: 12, hour: 19, minute: 57 },
            { month: 12, day: 12, hour: 23, minute: 0 }
        ]);
        expect(brightness(noon)).toBeGreaterThan(brightness(sunset) + 10);
        expect(brightness(sunset)).toBeGreaterThan(brightness(night) + 30);
    });

    test('the presents grow by one a day until Christmas Eve, then they are opened', async ({ page }) => {
        await open(page);
        const at = (month, day) => ({ month, day, hour: 13, minute: 0 });
        // Only the beach: the cloud is a little different every day
        const beaches = await drawFrames(page, [
            ...Array.from({ length: 24 }, (_, i) => at(12, i + 1)), at(12, 26), at(1, 3), at(6, 15)
        ], 240);
        const december = day => beaches[day - 1];
        const [boxingDay, january, june] = beaches.slice(24);
        const different = (a, b) => a.filter((pixel, i) => pixel !== b[i]).length;

        for (let day = 2; day <= 24; day++) {
            expect(different(december(day - 1), december(day)), `a present for the ${day}th`).toBeGreaterThan(10);
        }
        expect(different(december(1), december(24))).toBeGreaterThan(different(december(1), december(12)));
        expect(different(december(24), boxingDay)).toBeGreaterThan(200);
        // Still opened in January, and three presents for anyone who turns it on in June
        expect(different(january, boxingDay)).toBe(0);
        expect(different(june, december(3))).toBe(0);
    });

    test('the star of Bethlehem is only out on the 24th and 25th', async ({ page }) => {
        await open(page);
        const night = day => ({ month: 12, day, hour: 22, minute: 0 });
        const [before, eve, christmas, after] = await drawFrames(page, [night(23), night(24), night(25), night(26)]);
        // White pixels in the sky over Kloof Nek, right of the tablecloth
        const white = pixels => pixels.filter((p, i) => {
            const x = i % 480;
            const y = Math.floor(i / 480);
            return x > 300 && x < 345 && y > 140 && y < 195 && (p & 255) > 240;
        }).length;
        expect(white(eve)).toBeGreaterThan(white(before) + 10);
        expect(white(christmas)).toBe(white(eve));
        expect(white(after)).toBe(white(before));
    });
});

// The puff of smoke from Signal Hill
test.describe('the noon gun', () => {
    // How many near-white pixels there are over Signal Hill and Lion's Head
    const smoke = (page) => wallpaper(page).evaluate(canvas => {
        const { width, height } = canvas;
        const { place } = ChristmasScene.buildScene(width, height, { month: 12, day: 10, hour: 12, minute: 0 });
        const left = Math.floor(place.toX(2580));
        const top = Math.floor(place.toY(200));
        const { data } = canvas.getContext('2d')
            .getImageData(left, top, Math.min(width, place.toX(2900)) - left, place.toY(60) - top);
        let count = 0;
        for (let i = 0; i < data.length; i += 4) if (Math.min(data[i], data[i + 1], data[i + 2]) > 235) count++;
        return count;
    });

    test.describe('on a weekday', () => {
        test.use({ viewport: { width: 1280, height: 800 }, christmasDate: '2026-12-10T12:00' });

        test('it goes off at twelve, and the smoke moves', async ({ page }) => {
            await open(page);
            const first = await smoke(page);
            expect(first).toBeGreaterThan(20);
            await expect.poll(() => smoke(page)).not.toBe(first);
        });
    });

    test.describe('a minute later', () => {
        test.use({ viewport: { width: 1280, height: 800 }, christmasDate: '2026-12-10T12:01' });

        test('there is nothing to see', async ({ page }) => {
            await open(page);
            expect(await smoke(page)).toBe(0);
        });
    });

    test.describe('with reduced motion', () => {
        test.use({ christmasDate: '2026-12-10T12:00', contextOptions: { reducedMotion: 'reduce' } });

        test('there is one still puff', async ({ page }) => {
            await open(page);
            expect(await smoke(page)).toBeGreaterThan(20);
            const first = await picture(page);
            await page.waitForTimeout(700);
            expect(await picture(page)).toBe(first);
        });
    });

    test.describe('its days off', () => {
        test.use({ christmasDate: '12-12T13:00' });

        test('are Sundays and public holidays', async ({ page }) => {
            await open(page);
            const fires = (days) => page.evaluate(all => all.map(day => {
                const [year, month, date] = day.split('-').map(Number);
                return ChristmasScene.firesNoonGun({ year, month, day: date, hour: 12, minute: 0 });
            }), days);
            // A Thursday, a Saturday, an ordinary Monday, and the day after New Year
            expect(await fires(['2026-12-10', '2026-12-12', '2026-12-14', '2027-01-02'])).toEqual([true, true, true, true]);
            // A Sunday, and the four holidays, all on weekdays or a Saturday
            expect(await fires(['2026-12-13', '2026-12-16', '2026-12-25', '2026-12-26', '2027-01-01']))
                .toEqual([false, false, false, false, false]);
            // Mondays after a holiday that fell on a Sunday
            expect(await fires(['2029-12-17', '2027-12-27', '2023-01-02'])).toEqual([false, false, false]);
            // A preview has no year, so there's no telling
            expect(await page.evaluate(() => ChristmasScene.firesNoonGun({ month: 12, day: 10, hour: 12, minute: 0 }))).toBe(false);
        });
    });

    for (const [name, date] of [['a Sunday', '2026-12-13T12:00'], ['16 December', '2026-12-16T12:00']]) {
        test.describe(`on ${name}`, () => {
            test.use({ viewport: { width: 1280, height: 800 }, christmasDate: date });

            test('it stays quiet', async ({ page }) => {
                await open(page);
                expect(await smoke(page)).toBe(0);
            });
        });
    }
});

test.describe('for anyone who prefers reduced motion', () => {
    test.use({ christmasDate: '12-12T13:00', contextOptions: { reducedMotion: 'reduce' } });

    test('nothing in the picture moves', async ({ page }) => {
        await open(page);
        const first = await picture(page);
        await page.waitForTimeout(700);
        expect(await picture(page)).toBe(first);
    });
});
