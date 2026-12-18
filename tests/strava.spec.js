const { test, expect } = require('./fixtures');

// The Strava page (strava-pbs.html): its Personal Bests and Devices tabs, on
// its own and in the desktop window that frames it (js/framed-windows.js).

// Coming from another page of the site, so Windows has already started
const FROM_THE_SITE = { referer: 'http://localhost:3000/' };

// Two bests from when I had the Fenix, and one since
const BESTS = {
    personalBests: {
        '5k': best('DURBAC TT', '2025-03-27T16:00:37Z', '20:59'),
        '10k': best('Evening run', '2026-12-16T16:00:00Z', '46:40'),
        half_marathon: best('Road Run Party', '2025-02-22T04:33:51Z', '1:43:27')
    },
    completedCounts: { '5k': 223, '10k': 92 },
    lastUpdated: '2026-12-12T19:00:53.156Z'
};

function best(name, startDate, time) {
    return { name, start_date: startDate, formatted_time: time, formatted_pace: '4:12/km', strava_url: 'https://www.strava.com/activities/1' };
}

const device = (root, name) => root.getByRole('option', { name });
const properties = (root) => root.locator('#deviceProperties');
// What a canvas shows, to tell two drawings apart
const drawing = (locator) => locator.evaluate(canvas => canvas.toDataURL());

test.beforeEach(async ({ page }) => {
    await page.route('**/data/strava-pbs.json', route => route.fulfill({ json: BESTS }));
});

test.describe('the page', () => {
    test('opens on Personal Bests, which say which watch I wore', async ({ page }) => {
        await page.goto('/strava-pbs', FROM_THE_SITE);
        await expect(page.getByRole('tab', { name: 'Personal Bests' })).toHaveAttribute('aria-selected', 'true');
        await expect(page.locator('#panelDevices')).toBeHidden();

        const cards = page.locator('.pb-box');
        await expect(cards).toHaveCount(3);
        await expect(cards.nth(0)).toContainText('Fenix 7X Sapphire Solar');
        await expect(cards.nth(0)).toContainText('27/03/2025');
        await expect(cards.nth(1)).toContainText('Instinct 2X Solar');
    });

    test('the tabs work by mouse and keyboard, and the address keeps up', async ({ page }) => {
        await page.goto('/strava-pbs', FROM_THE_SITE);
        await page.getByRole('tab', { name: 'Devices' }).click();
        await expect(page.locator('#panelDevices')).toBeVisible();
        await expect(page.locator('#panelBests')).toBeHidden();
        await expect(page).toHaveURL(/\/strava-pbs#devices$/);

        await page.keyboard.press('ArrowLeft');
        await expect(page.getByRole('tab', { name: 'Personal Bests' })).toBeFocused();
        await expect(page.locator('#panelBests')).toBeVisible();
        await expect(page).toHaveURL(/\/strava-pbs$/);
    });

    test('Back to desktop goes to the home page', async ({ page }) => {
        await page.goto('/strava-pbs', FROM_THE_SITE);
        await page.getByRole('link', { name: 'Back to desktop' }).click();
        await expect(page).toHaveURL('http://localhost:3000/');
    });

    test('lists every Garmin, oldest first, starting on the current one', async ({ page }) => {
        await page.goto('/strava-pbs#devices', FROM_THE_SITE);
        await expect(page.getByRole('group', { name: 'Watches' }).getByRole('option')).toHaveText([
            'Garmin Forerunner 310XT', 'Garmin Instinct', 'Garmin Instinct Tactical',
            'Garmin Instinct 2X Solar Tactical', 'Garmin Fenix 7X Sapphire Solar', 'Garmin Instinct 2X Solar'
        ]);
        await expect(page.getByRole('option', { selected: true })).toHaveText('Garmin Instinct 2X Solar');
        await expect(properties(page)).toContainText('Still on my wrist');
        await expect(properties(page)).toContainText('This device is working properly.');
        await expect(properties(page)).toContainText('10K 46:40');

        await device(page, 'Fenix').click();
        await expect(properties(page).getByRole('heading')).toHaveText('Garmin Fenix 7X Sapphire Solar');
        await expect(properties(page)).toContainText('26/02/2026 14:03');
        await expect(properties(page)).toContainText('5K 20:59, half marathon 1:43:27');
        await expect(properties(page)).toContainText('not connected. (Code 45)');
        await expect(properties(page)).toContainText('wedding ring');
    });

    test('the arrow keys move through the devices, and each watch has its own drawing', async ({ page }) => {
        await page.goto('/strava-pbs#devices', FROM_THE_SITE);
        const list = page.getByRole('listbox', { name: 'Devices' });
        await list.focus();
        await page.keyboard.press('Home');

        const drawings = new Set();
        for (let i = 0; i < 6; i++) {
            drawings.add(await drawing(properties(page).getByRole('img')));
            await page.keyboard.press('ArrowDown');
        }
        expect(drawings.size).toBe(6);

        await expect(page.getByRole('option', { selected: true })).toHaveText('Memory-in-pixel (MIP)');
        await expect(list).toHaveAttribute('aria-activedescendant', 'device-mip');
        await page.keyboard.press('End');
        await page.keyboard.press('ArrowDown');
        await expect(page.getByRole('option', { selected: true })).toHaveText('AMOLED');
    });

    test('the light slider changes how the two screens look', async ({ page }) => {
        await page.goto('/strava-pbs#devices', FROM_THE_SITE);
        await device(page, 'AMOLED').click();
        await expect(properties(page)).toContainText('The user declined.');

        const slider = page.getByRole('slider', { name: 'Light:' });
        await slider.focus();
        await page.keyboard.press('Home');
        await expect(slider).toHaveAttribute('aria-valuetext', 'Night');
        await expect(page.locator('#mipSays')).toHaveText('Dark until you press the light button.');
        const atNight = [await drawing(page.locator('#mipWatch')), await drawing(page.locator('#amoledWatch'))];

        await page.keyboard.press('End');
        await expect(slider).toHaveAttribute('aria-valuetext', 'Cape Town at noon');
        await expect(page.locator('#amoledSays')).toHaveText('Is it on?');
        expect(await drawing(page.locator('#mipWatch'))).not.toBe(atNight[0]);
        expect(await drawing(page.locator('#amoledWatch'))).not.toBe(atNight[1]);

        // The light stays as it was set for the other screen
        await device(page, 'Memory-in-pixel').click();
        await expect(slider).toHaveAttribute('aria-valuetext', 'Cape Town at noon');
    });
});

test.describe('the desktop window', () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    const stravaWindow = (page) => page.locator('#stravaWindow');
    const frame = (page) => page.frameLocator('#stravaFrame');

    test.beforeEach(async ({ page }) => {
        await page.goto('/', FROM_THE_SITE);
        await expect(page.locator('.win95-container')).toBeVisible();
    });

    test('the Strava icon opens the page in a window, without its own chrome', async ({ page }) => {
        await expect(page.locator('#stravaFrame')).not.toHaveAttribute('src');
        await page.locator('.desktop-icon', { hasText: 'Strava' }).dblclick();
        await expect(stravaWindow(page)).toBeVisible();
        await expect(frame(page).locator('.pb-box')).toHaveCount(3);
        await expect(frame(page).locator('.win95-title-bar')).toBeHidden();
        await expect(frame(page).locator('.win95-menu-bar')).toBeHidden();
        await expect(frame(page).locator('.win95-status-bar')).toBeHidden();
        await expect(frame(page).getByRole('link', { name: 'Back to desktop' })).toBeHidden();

        await stravaWindow(page).locator('.win95-close').click();
        await expect(stravaWindow(page)).toBeHidden();
    });

    test('the watch in My Computer opens it on Devices, even when it\'s already open on the other tab', async ({ page }) => {
        const watch = page.locator('#myTechWindow .tech-item', { hasText: 'Garmin Instinct 2X Solar' });
        const devicesTab = frame(page).getByRole('tab', { name: 'Devices' });
        const openFromMyComputer = async () => {
            await page.locator('.desktop-icon', { hasText: 'My Computer' }).dblclick();
            await watch.dblclick();
        };

        await openFromMyComputer();
        await expect(devicesTab).toHaveAttribute('aria-selected', 'true');

        await frame(page).getByRole('tab', { name: 'Personal Bests' }).click();
        await expect(devicesTab).toHaveAttribute('aria-selected', 'false');
        await openFromMyComputer();
        await expect(devicesTab).toHaveAttribute('aria-selected', 'true');
    });
});

test.describe('phone', () => {
    test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

    test('File > Strava PBs goes to the page, and Devices fits the screen', async ({ page }) => {
        await page.goto('/', FROM_THE_SITE);
        const menuBar = page.locator('.win95-container .win95-menu-bar').first();
        await menuBar.locator('.win95-menu-item', { hasText: 'File' }).click();
        await menuBar.locator('.win95-dropdown-item', { hasText: 'Strava PBs' }).click();
        await expect(page).toHaveURL(/\/strava-pbs$/);

        await page.getByRole('tab', { name: 'Devices' }).click();
        for (const name of ['Garmin Forerunner 310XT', 'AMOLED']) {
            await device(page, name).click();
            const content = page.locator('.win95-content');
            expect(await content.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
        }
    });

    test('Back to desktop is a third tab, the three fill the row, and it works by touch', async ({ page }) => {
        await page.setViewportSize({ width: 360, height: 720 });
        await page.goto('/strava-pbs', FROM_THE_SITE);
        const back = page.getByRole('link', { name: 'Back to desktop' });
        const lines = (locator) => locator.evaluate(element => {
            const text = document.createRange();
            text.selectNodeContents(element);
            return text.getClientRects().length;
        });
        for (const label of [back, ...await page.getByRole('tab').all()]) {
            expect(await lines(label)).toBe(1);
        }
        // They stand on the sheet, and reach its right edge
        const sheet = await page.locator('#panelBests').boundingBox();
        const tabs = await page.getByRole('tablist').boundingBox();
        const button = await back.boundingBox();
        expect(Math.abs(button.y + button.height - sheet.y)).toBeLessThanOrEqual(1);
        expect(Math.abs(tabs.y + tabs.height - sheet.y)).toBeLessThanOrEqual(1);
        expect(Math.abs(button.x + button.width - (sheet.x + sheet.width))).toBeLessThanOrEqual(1);

        await back.tap();
        await expect(page).toHaveURL('http://localhost:3000/');
    });
});
