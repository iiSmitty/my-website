const { test, expect, openFromRecycleBin } = require('./fixtures');

// The window manager (js/window-manager.js) and the taskbar and Start menu
// (js/taskbar.js) on the home page's desktop.

async function boot(page) {
    await page.goto('/');
    await page.locator('#start-windows').click();
    await expect(page.locator('.win95-container')).toBeVisible();
}

const taskbar = (page) => page.getByRole('region', { name: 'Taskbar' });
const taskbarButton = (page, name) => taskbar(page).getByRole('button', { name, exact: true });
const startButton = (page) => page.locator('#taskbarStart');
const startMenu = (page) => page.getByRole('menu', { name: 'Start' });
const mainWindow = (page) => page.locator('.win95-container');

async function openFromStartMenu(page, program) {
    await startButton(page).click();
    await startMenu(page).getByRole('menuitem', { name: 'Programs' }).click();
    await page.getByRole('menu', { name: 'Programs' }).getByRole('menuitem', { name: program }).click();
}

test.describe('desktop', () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test('the taskbar appears once Windows has started', async ({ page }) => {
        await page.goto('/');
        await expect(taskbar(page)).toBeHidden();

        await page.locator('#start-windows').click();
        await expect(taskbar(page)).toBeVisible();
        await expect(taskbarButton(page, 'Windows 95')).toHaveAttribute('aria-pressed', 'true');
        await expect(taskbar(page).locator('.taskbar-clock')).toHaveText(/\d{1,2}:\d{2}/);

        // The page isn't hidden behind it
        const padding = await page.evaluate(() => parseFloat(getComputedStyle(document.body).paddingBottom));
        expect(padding).toBeGreaterThanOrEqual(28);
    });

    test('?showWatermark=true shows the Activate Windows watermark on any desktop', async ({ page }) => {
        await page.goto('/?showWatermark=true');
        const watermark = page.getByText('Activate Windows');
        await expect(watermark).toBeVisible();
        await expect(page.locator('.desktop-icon')).toHaveCount(10);

        // Above the taskbar once it shows, like the real one, rather than over the clock
        await page.locator('#start-windows').click();
        await expect(taskbar(page)).toBeVisible();
        const [mark, bar] = await Promise.all([watermark.boundingBox(), taskbar(page).boundingBox()]);
        expect(mark.y + mark.height).toBeLessThanOrEqual(bar.y);
    });

    test('the Start menu opens every program, sorted by name', async ({ page }) => {
        await boot(page);
        await startButton(page).click();
        await expect(startMenu(page)).toBeVisible();
        await expect(startButton(page)).toHaveAttribute('aria-expanded', 'true');

        await startMenu(page).getByRole('menuitem', { name: 'Programs' }).hover();
        const programs = page.getByRole('menu', { name: 'Programs' });
        await expect(programs).toBeVisible();
        // The Recycle Bin is an easter egg, so it isn't listed
        await expect(programs.getByRole('menuitem')).toHaveText([
            'Desktop Themes', 'Dev Community', 'Disk Defragmenter', 'Experience', 'My Computer', 'PC Health', 'Source Code', 'Spotify', 'Strava', 'Task Manager', 'Videos'
        ]);

        await programs.getByRole('menuitem', { name: 'Spotify' }).click();
        await expect(startMenu(page)).toBeHidden();
        await expect(page.locator('#spotifyWindow')).toBeVisible();
        await expect(taskbarButton(page, 'Spotify')).toHaveAttribute('aria-pressed', 'true');
        await expect(taskbarButton(page, 'Windows 95')).toHaveAttribute('aria-pressed', 'false');
    });

    test('a submenu too tall for the space below it moves up to stay on screen', async ({ page }) => {
        // Short enough that Programs would run past the taskbar
        await page.setViewportSize({ width: 1280, height: 600 });
        await boot(page);
        await startButton(page).click();
        await startMenu(page).getByRole('menuitem', { name: 'Programs' }).hover();

        const programs = await page.getByRole('menu', { name: 'Programs' }).boundingBox();
        const bar = await taskbar(page).boundingBox();
        expect(programs.y).toBeGreaterThanOrEqual(0);
        expect(programs.y + programs.height).toBeLessThanOrEqual(bar.y + 1);
    });

    test('Favorites are real links', async ({ page }) => {
        await boot(page);
        await startButton(page).click();
        await startMenu(page).getByRole('menuitem', { name: 'Favorites' }).click();

        const linkedIn = page.getByRole('menu', { name: 'Favorites' }).getByRole('menuitem', { name: 'LinkedIn Profile' });
        await expect(linkedIn).toHaveAttribute('href', 'https://www.linkedin.com/in/andrezsmit/');
        await expect(linkedIn).toHaveAttribute('target', '_blank');
        await expect(linkedIn).toHaveAttribute('rel', /noopener/);
    });

    test('Shut Down asks before shutting down', async ({ page }) => {
        await boot(page);
        await startButton(page).click();
        await startMenu(page).getByRole('menuitem', { name: 'Shut Down...' }).click();
        await expect(page.getByText('Are you sure you want to shut down this website?')).toBeVisible();

        // No has focus, and Escape is No
        await expect(page.getByRole('button', { name: 'No', exact: true })).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(page.getByText('Are you sure you want to shut down this website?')).toBeHidden();
        await expect(startButton(page)).toBeFocused();
    });

    test('the Start menu works from the keyboard', async ({ page }) => {
        await boot(page);
        await startButton(page).focus();
        await page.keyboard.press('Enter');
        await expect(startMenu(page).getByRole('menuitem', { name: 'Programs' })).toBeFocused();

        await page.keyboard.press('ArrowRight');
        const programs = page.getByRole('menu', { name: 'Programs' });
        await expect(programs.getByRole('menuitem', { name: 'Desktop Themes' })).toBeFocused();

        // A letter jumps to the next program starting with it
        await page.keyboard.press('m');
        await expect(programs.getByRole('menuitem', { name: 'My Computer' })).toBeFocused();

        // Left steps back out of the submenu, Escape closes the menu
        await page.keyboard.press('ArrowLeft');
        await expect(programs).toBeHidden();
        await expect(startMenu(page).getByRole('menuitem', { name: 'Programs' })).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(startMenu(page)).toBeHidden();
        await expect(startButton(page)).toBeFocused();

        // The underlined letter chooses an item: P opens Programs
        await page.keyboard.press('Enter');
        await page.keyboard.press('p');
        await expect(programs.getByRole('menuitem', { name: 'Desktop Themes' })).toBeFocused();
        await page.keyboard.press('End');
        await page.keyboard.press('Enter');
        await expect(page.getByRole('dialog', { name: 'Videos' })).toBeVisible();
    });

    test('clicking elsewhere closes the Start menu', async ({ page }) => {
        await boot(page);
        await startButton(page).click();
        await expect(startMenu(page)).toBeVisible();
        await page.mouse.click(1000, 600);
        await expect(startMenu(page)).toBeHidden();
    });

    test('minimize sends a window to the taskbar, and its button brings it back', async ({ page }) => {
        await boot(page);
        await page.locator('.desktop-icon', { hasText: 'My Computer' }).dblclick();
        const myComputer = page.locator('#myTechWindow');
        await expect(myComputer).toBeVisible();

        await myComputer.getByRole('button', { name: 'Minimize' }).click();
        await expect(myComputer).toBeHidden();
        // Focus waits on the window's button rather than getting lost
        await expect(taskbarButton(page, 'My Computer')).toBeFocused();
        await expect(taskbarButton(page, 'My Computer')).toHaveAttribute('aria-pressed', 'false');

        await taskbarButton(page, 'My Computer').click();
        await expect(myComputer).toBeVisible();
        await expect(taskbarButton(page, 'My Computer')).toHaveAttribute('aria-pressed', 'true');

        // Clicking the button of the window in front minimizes it
        await taskbarButton(page, 'My Computer').click();
        await expect(myComputer).toBeHidden();

        // Opening it again restores it
        await page.locator('.desktop-icon', { hasText: 'My Computer' }).dblclick();
        await expect(myComputer).toBeVisible();
    });

    test('closing a window removes its taskbar button', async ({ page }) => {
        await boot(page);
        await page.locator('.desktop-icon', { hasText: 'Dev Community' }).dblclick();
        await expect(taskbarButton(page, 'Join Our Dev Community')).toBeVisible();

        await page.locator('#slackWindow').getByRole('button', { name: 'Maybe Later' }).click();
        await expect(page.locator('#slackWindow')).toBeHidden();
        await expect(taskbarButton(page, 'Join Our Dev Community')).toHaveCount(0);
        await expect(taskbarButton(page, 'Windows 95')).toHaveAttribute('aria-pressed', 'true');
    });

    test('the window you click comes to the front, and only it has a blue title bar', async ({ page }) => {
        await boot(page);
        await openFromStartMenu(page, 'My Computer');
        await openFromStartMenu(page, 'Dev Community');

        const myComputer = page.locator('#myTechWindow');
        const slack = page.locator('#slackWindow');
        const zIndex = (locator) => locator.evaluate((element) => Number(getComputedStyle(element).zIndex));

        expect(await zIndex(slack)).toBeGreaterThan(await zIndex(myComputer));
        await expect(myComputer).toHaveClass(/is-inactive/);
        await expect(mainWindow(page)).toHaveClass(/is-inactive/);

        // The left end of its title bar is the bit the Slack window doesn't cover
        const box = await myComputer.boundingBox();
        await page.mouse.click(box.x + 20, box.y + 40);
        expect(await zIndex(myComputer)).toBeGreaterThan(await zIndex(slack));
        await expect(myComputer).not.toHaveClass(/is-inactive/);
        await expect(slack).toHaveClass(/is-inactive/);
        await expect(taskbarButton(page, 'My Computer')).toHaveAttribute('aria-pressed', 'true');

        // Clicking the desktop leaves no window active
        await page.mouse.click(1000, 700);
        await expect(myComputer).toHaveClass(/is-inactive/);
        await expect(taskbar(page).locator('[aria-pressed="true"]')).toHaveCount(0);
    });

    test('a window is dragged by its title bar, but never above the top of the screen', async ({ page }) => {
        await boot(page);
        await openFromStartMenu(page, 'My Computer');
        const myComputer = page.locator('#myTechWindow');
        const before = await myComputer.boundingBox();

        const title = myComputer.locator('.win95-title');
        const grip = await title.boundingBox();
        await page.mouse.move(grip.x + 40, grip.y + 5);
        await page.mouse.down();
        await page.mouse.move(grip.x + 240, grip.y + 105, { steps: 5 });
        await page.mouse.up();

        const after = await myComputer.boundingBox();
        expect(Math.round(after.x - before.x)).toBe(200);
        expect(Math.round(after.y - before.y)).toBe(100);

        await page.mouse.move(after.x + 40, after.y + 5);
        await page.mouse.down();
        await page.mouse.move(after.x + 40, -200, { steps: 5 });
        await page.mouse.up();
        expect((await myComputer.boundingBox()).y).toBe(0);
    });

    test('a fixed-size window can\'t be maximized, a resizable one can', async ({ page }) => {
        await boot(page);
        await openFromStartMenu(page, 'Spotify');
        await expect(page.locator('#spotifyWindow').getByRole('button', { name: /Maximize/ })).toBeDisabled();

        await openFromStartMenu(page, 'Experience');
        const experience = page.locator('#experienceWindow');
        await experience.locator('.win95-title').dblclick();
        await expect(experience).toHaveClass(/is-maximized/);
        const box = await experience.boundingBox();
        expect(box.x).toBe(0);
        expect(box.y).toBe(0);
        // It stops at the taskbar
        expect(Math.round(box.height)).toBe(800 - 28);

        await experience.getByRole('button', { name: 'Restore' }).click();
        await expect(experience).not.toHaveClass(/is-maximized/);
    });

    test('the main window minimizes to the taskbar', async ({ page }) => {
        await boot(page);
        await mainWindow(page).getByRole('button', { name: 'Minimize' }).click();
        await expect(mainWindow(page)).toBeHidden();
        // The desktop icons belong to the desktop, so they stay
        await expect(page.locator('.desktop-icon', { hasText: 'My Computer' })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Restore Window' })).toHaveCount(0);

        await taskbarButton(page, 'Windows 95').click();
        await expect(mainWindow(page)).toBeVisible();
    });

    test('windows built on first open join the taskbar too', async ({ page }) => {
        await boot(page);
        await openFromRecycleBin(page, 'andrez.smit');
        const skype = page.locator('#skypeWindow');
        await expect(skype).toBeVisible();
        await expect(taskbarButton(page, 'Skype™ - andrez.smit')).toHaveAttribute('aria-pressed', 'true');

        await skype.getByRole('button', { name: 'Minimize' }).click();
        await expect(skype).toBeHidden();

        // Re-opening a minimized window restores it rather than starting over
        await openFromRecycleBin(page, 'andrez.smit');
        await expect(skype).toBeVisible();
        await expect(skype.locator('.skype-message--new')).toContainText('back', { timeout: 10000 });
    });

    test('programs still open from the Start menu after the desktop icons are deleted', async ({ page }) => {
        await boot(page);
        const icon = page.locator('.desktop-icon', { hasText: 'My Computer' });
        await icon.click();
        await page.keyboard.press('Delete');
        await expect(icon).toHaveCount(0);

        await openFromStartMenu(page, 'My Computer');
        await expect(page.locator('#myTechWindow')).toBeVisible();
    });

    test('a click selects one desktop icon, and clicking the desktop deselects it', async ({ page }) => {
        await boot(page);
        const selected = page.locator('.desktop-icon.selected');

        await page.locator('.desktop-icon', { hasText: 'Spotify' }).click();
        await page.locator('.desktop-icon', { hasText: 'Videos' }).click();
        await expect(selected).toHaveCount(1);
        await expect(selected).toHaveText('Videos');

        // Somewhere with nothing on it but the desktop
        const empty = await page.evaluate(() => {
            for (let x = innerWidth - 5; x > 0; x -= 20) {
                for (let y = 40; y < innerHeight - 60; y += 20) {
                    if (document.elementFromPoint(x, y) === document.body) return { x, y };
                }
            }
            return null;
        });
        expect(empty).not.toBeNull();
        await page.mouse.click(empty.x, empty.y);
        await expect(selected).toHaveCount(0);
    });

    test('a desktop icon is dragged to wherever it\'s dropped', async ({ page }) => {
        await boot(page);
        const icon = page.locator('.desktop-icon', { hasText: 'Experience' });
        const before = await icon.boundingBox();

        await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
        await page.mouse.down();
        await page.mouse.move(before.x + before.width / 2 + 200, before.y + before.height / 2 + 120, { steps: 5 });
        await page.mouse.up();

        const after = await icon.boundingBox();
        expect(after.x).toBeCloseTo(before.x + 200, 0);
        expect(after.y).toBeCloseTo(before.y + 120, 0);
        await expect(icon).toHaveClass(/selected/);
    });

    const iconBoxes = (page) => page.locator('.desktop-icon').evaluateAll(icons =>
        icons.map(icon => { const r = icon.getBoundingClientRect(); return { x: r.x, y: r.y }; }));

    test('a click that wobbles a pixel or two doesn\'t move any desktop icon', async ({ page }) => {
        await boot(page);
        const before = await iconBoxes(page);
        const box = await page.locator('.desktop-icon', { hasText: 'Spotify' }).boundingBox();

        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width / 2 + 2, box.y + box.height / 2 + 1);
        await page.mouse.up();

        expect(await iconBoxes(page)).toEqual(before);
    });

    test('dragging a desktop icon leaves the others where they are', async ({ page }) => {
        await boot(page);
        const before = await iconBoxes(page);
        const icons = page.locator('.desktop-icon');
        const index = 3; // Spotify, with icons below it
        const box = await icons.nth(index).boundingBox();

        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width / 2 + 300, box.y + box.height / 2, { steps: 5 });
        await page.mouse.up();

        const after = await iconBoxes(page);
        after.forEach((position, i) => {
            if (i === index) return;
            expect(position.x).toBeCloseTo(before[i].x, 0);
            expect(position.y).toBeCloseTo(before[i].y, 0);
        });
    });

    test('deleting every desktop icon unlocks an achievement, and only then fetches its sound', async ({ page }) => {
        const soundRequests = [];
        page.on('request', request => {
            if (request.url().includes('dl.dropboxusercontent.com')) soundRequests.push(request.url());
        });

        await boot(page);
        expect(soundRequests, 'the sound is not downloaded with the page').toEqual([]);

        const icons = page.locator('.desktop-icon');
        const count = await icons.count();
        for (let remaining = count - 1; remaining >= 0; remaining--) {
            await icons.first().click();
            await page.keyboard.press('Delete');
            await expect(icons).toHaveCount(remaining);
        }

        const achievement = page.locator('.achievement-notification');
        await expect(achievement).toHaveClass(/achievement-show/);
        await expect(achievement).toContainText('Desktop Declutterer');
        await expect.poll(() => soundRequests.length).toBeGreaterThan(0);
    });
});

test.describe('touch device', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

    test('has no desktop icons and no Activate Windows watermark', async ({ page }) => {
        await page.goto('/?showWatermark=true');
        await page.locator('#start-windows').click();
        await expect(page.locator('.win95-container')).toBeVisible();
        await expect(page.locator('.desktop-icon')).toHaveCount(0);
        await expect(page.getByText('Activate Windows')).toHaveCount(0);
    });

    test('has no taskbar, like it has no desktop icons', async ({ page }) => {
        await boot(page);
        await expect(taskbar(page)).toBeHidden();
        const padding = await page.evaluate(() => parseFloat(getComputedStyle(document.body).paddingBottom));
        expect(padding).toBeLessThan(28);
    });
});
