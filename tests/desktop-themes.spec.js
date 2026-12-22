const { test, expect, expectCentered } = require('./fixtures');

// Desktop Themes (js/desktop-themes.js): the window from Microsoft Plus! that
// chooses between the Christmas decorations and plain Windows. What the
// themes do to the page is tested in christmas.spec.js.

async function boot(page) {
    await page.goto('/');
    await page.locator('#start-windows').click();
    await expect(page.locator('.win95-container')).toBeVisible();
}

// The way in from the desktop: Start, Programs, Desktop Themes
async function openFromStartMenu(page) {
    await page.locator('#taskbarStart').click();
    await page.getByRole('menu', { name: 'Start' }).getByRole('menuitem', { name: 'Programs' }).click();
    await page.getByRole('menuitem', { name: 'Desktop Themes' }).click();
    await expect(themes(page)).toBeVisible();
}

const root = (page) => page.locator('html');
const themes = (page) => page.getByRole('dialog', { name: 'Desktop Themes' });
const themeList = (page) => themes(page).getByLabel('Theme:');
const part = (page, name) => themes(page).getByRole('checkbox', { name });
const button = (page, name) => themes(page).getByRole('button', { name, exact: true });
const preview = (page) => themes(page).getByRole('img');
const wallpaper = (page) => preview(page).locator('canvas');
const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('desktopTheme')));

const PART_NAMES = {
    wallpaper: 'Desktop wallpaper',
    lights: 'Lights',
    icons: 'Icons',
    screensaver: 'Screen saver'
};

test.describe('in June', () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test('opens from the Start menu, and is only downloaded then', async ({ page }) => {
        const requested = [];
        page.on('request', (request) => requested.push(request.url()));
        await boot(page);
        expect(requested.filter((url) => /desktop-themes\.min/.test(url))).toEqual([]);

        await openFromStartMenu(page);
        await expectCentered(themes(page));
        await expect(themeList(page)).toBeFocused();
        await expect(themeList(page).getByRole('option')).toHaveText([
            'Automatic (by season)', 'Cape Christmas', 'Windows Default'
        ]);
        await expect(themeList(page)).toHaveValue('auto');
        await expect(themeList(page)).toHaveAccessibleDescription(/every 1.December to 6.January/);

        // It's a window like any other: on the taskbar, and not resizable
        await expect(page.locator('.taskbar-button', { hasText: 'Desktop Themes' })).toBeVisible();
        await expect(themes(page).locator('.win95-maximize')).toBeDisabled();
    });

    test('Cape Christmas and Apply decorates the page, and a reload keeps it', async ({ page }) => {
        await boot(page);
        await openFromStartMenu(page);
        await themeList(page).selectOption('Cape Christmas');
        await expect(root(page)).not.toHaveClass(/christmas/);

        await button(page, 'Apply').click();
        await expect(root(page)).toHaveClass(/\bchristmas\b/);
        await expect(themes(page)).toBeVisible();

        await page.reload();
        await expect(root(page)).toHaveClass(/\bchristmas\b/);
        await page.locator('#start-windows').click();
        await openFromStartMenu(page);
        await expect(themeList(page)).toHaveValue('christmas');
        await expect(button(page, 'Apply')).toBeDisabled();
    });

    test('OK applies and closes', async ({ page }) => {
        await boot(page);
        await openFromStartMenu(page);
        await themeList(page).selectOption('Cape Christmas');
        await button(page, 'OK').click();
        await expect(themes(page)).toBeHidden();
        await expect(root(page)).toHaveClass(/\bchristmas\b/);
    });

    test('Cancel, Escape and the close button change nothing', async ({ page }) => {
        await boot(page);
        const waysOut = [
            () => button(page, 'Cancel').click(),
            () => page.keyboard.press('Escape'),
            () => button(page, 'Close').click()
        ];
        for (const leave of waysOut) {
            await openFromStartMenu(page);
            await expect(themeList(page)).toHaveValue('auto');
            await themeList(page).selectOption('Cape Christmas');
            await part(page, 'Lights').uncheck();
            await leave();
            await expect(themes(page)).toBeHidden();
        }
        await expect(root(page)).not.toHaveClass(/christmas/);
        expect(await stored(page)).toBeNull();
    });

    test('OK with nothing changed stores nothing', async ({ page }) => {
        await boot(page);
        await openFromStartMenu(page);
        await button(page, 'OK').click();
        await expect(themes(page)).toBeHidden();
        expect(await stored(page)).toBeNull();
    });

    test('the settings are greyed out, and say why, when there is nothing to choose from', async ({ page }) => {
        await boot(page);
        await openFromStartMenu(page);
        for (const name of Object.values(PART_NAMES)) {
            await expect(part(page, name)).toBeDisabled();
            await expect(part(page, name)).toHaveAccessibleDescription(/no decorations to choose from until 1.December/);
        }

        await themeList(page).selectOption('Windows Default');
        await expect(part(page, 'Lights')).toBeDisabled();
        await expect(part(page, 'Lights')).toHaveAccessibleDescription('Windows Default has no decorations to choose from.');

        await themeList(page).selectOption('Cape Christmas');
        await expect(part(page, 'Lights')).toBeEnabled();
        await expect(part(page, 'Lights')).toBeChecked();
    });

    test('the preview shows the choice before it is applied', async ({ page }) => {
        await boot(page);
        await openFromStartMenu(page);
        await expect(preview(page)).toHaveAccessibleName("Preview of 'Automatic (by season)': a plain teal desktop");
        await expect(wallpaper(page)).toBeHidden();

        await themeList(page).selectOption('Cape Christmas');
        await expect(preview(page)).toHaveAccessibleName(
            "Preview of 'Cape Christmas': Table Mountain as wallpaper, a string of lights along the top, a red hat on My Computer");
        await expect(wallpaper(page)).toBeVisible();
        // The scene is there, not an empty canvas
        expect(await wallpaper(page).evaluate((canvas) => {
            const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
            const colours = new Set();
            for (let i = 0; i < data.length; i += 4) colours.add(data.slice(i, i + 4).join());
            return colours.size;
        })).toBeGreaterThan(8);

        await part(page, 'Desktop wallpaper').uncheck();
        await expect(wallpaper(page)).toBeHidden();
        await part(page, 'Lights').uncheck();
        await expect(preview(page).locator('.desktop-themes-lights')).toBeHidden();
        await part(page, 'Icons').uncheck();
        await expect(preview(page)).toHaveAccessibleName("Preview of 'Cape Christmas': a plain teal desktop");
        await expect(root(page)).not.toHaveClass(/christmas/);
    });

    test('Apply is only there to press when something differs from what is saved', async ({ page }) => {
        await boot(page);
        await openFromStartMenu(page);
        await expect(button(page, 'Apply')).toBeDisabled();

        await themeList(page).selectOption('Cape Christmas');
        await expect(button(page, 'Apply')).toBeEnabled();
        await themeList(page).selectOption('Automatic (by season)');
        await expect(button(page, 'Apply')).toBeDisabled();

        await themeList(page).selectOption('Cape Christmas');
        await button(page, 'Apply').click();
        await expect(button(page, 'Apply')).toBeDisabled();
        // A greyed-out button can't keep the focus
        await expect(button(page, 'OK')).toBeFocused();

        await part(page, 'Icons').uncheck();
        await expect(button(page, 'Apply')).toBeEnabled();
        await part(page, 'Icons').check();
        await expect(button(page, 'Apply')).toBeDisabled();
    });

    for (const [name, label] of Object.entries(PART_NAMES)) {
        test(`the ${label} checkbox is the ${name} part`, async ({ page }) => {
            await boot(page);
            await openFromStartMenu(page);
            await themeList(page).selectOption('Cape Christmas');
            await part(page, label).uncheck();
            await button(page, 'Apply').click();

            await expect(root(page)).toHaveClass(/\bchristmas\b/);
            for (const other of Object.keys(PART_NAMES)) {
                const isOn = await page.evaluate((id) => Christmas.shows(id), other);
                expect(isOn).toBe(other !== name);
            }
            expect(await stored(page)).toEqual({ theme: 'christmas', off: [name] });
        });
    }

    test('follows a change made elsewhere, and keeps the one being made here', async ({ page }) => {
        await boot(page);
        await openFromStartMenu(page);

        // Nothing touched here yet, so it simply follows
        await page.evaluate(() => Christmas.setTheme('christmas', ['wallpaper', 'icons', 'screensaver']));
        await expect(themeList(page)).toHaveValue('christmas');
        await expect(part(page, 'Lights')).not.toBeChecked();
        await expect(button(page, 'Apply')).toBeDisabled();

        // Icons is changed here and Lights elsewhere: both hold
        await part(page, 'Icons').uncheck();
        await page.evaluate(() => Christmas.setTheme('christmas', Christmas.PARTS));
        await expect(part(page, 'Lights')).toBeChecked();
        await expect(part(page, 'Icons')).not.toBeChecked();
        await expect(button(page, 'Apply')).toBeEnabled();
    });

    test('works from the keyboard, and gives the focus back', async ({ page }) => {
        await boot(page);
        await openFromStartMenu(page);

        // Alt and the underlined letters
        await page.keyboard.press('Alt+s');
        await expect(page.locator('#screensaver-container')).toBeVisible();
        await page.keyboard.press('Shift');
        await expect(page.locator('#screensaver-container')).toBeHidden();

        await themeList(page).selectOption('Cape Christmas');
        await page.keyboard.press('Alt+l');
        await expect(part(page, 'Lights')).toBeFocused();
        await expect(part(page, 'Lights')).not.toBeChecked();
        await page.keyboard.press('Alt+t');
        await expect(themeList(page)).toBeFocused();

        // Enter on a checkbox presses OK
        await part(page, 'Icons').focus();
        await page.keyboard.press('Enter');
        await expect(themes(page)).toBeHidden();
        expect(await stored(page)).toEqual({ theme: 'christmas', off: ['lights'] });
        await expect(page.locator('#taskbarStart')).toBeFocused();
    });

    test('Escape goes back to the button that opened it', async ({ page }) => {
        await boot(page);
        await page.locator('#pcHealthCheck').evaluate((element) => {
            element.closest('[hidden]')?.removeAttribute('hidden');
            element.focus();
            openDesktopThemes();
        });
        await expect(themeList(page)).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(themes(page)).toBeHidden();
        await expect(page.locator('#pcHealthCheck')).toBeFocused();
    });

    test('Screen Saver previews it, and a nudge of the mouse does not stop it', async ({ page }) => {
        await boot(page);
        await openFromStartMenu(page);
        await themeList(page).selectOption('Cape Christmas');

        await button(page, 'Screen Saver').click();
        const screensaver = page.locator('#screensaver-container');
        await expect(screensaver).toBeVisible();
        // With the theme on show, though it isn't applied
        expect(await page.evaluate(() => screensaverIsFestive)).toBe(true);

        const box = await button(page, 'Screen Saver').boundingBox();
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        await page.mouse.move(x + 3, y + 2);
        await page.mouse.move(x + 6, y + 4);
        await expect(screensaver).toBeVisible();

        await page.mouse.move(x + 80, y + 60);
        await expect(screensaver).toBeHidden();
        await expect(themes(page)).toBeVisible();

        // Afterwards it's as touchy as ever
        await page.mouse.move(x, y);
        await page.evaluate(() => startScreensaver());
        await expect(screensaver).toBeVisible();
        expect(await page.evaluate(() => screensaverIsFestive)).toBe(false);
        await page.mouse.move(x + 1, y);
        await expect(screensaver).toBeHidden();
    });

    for (const key of ['Enter', 'Space', 'Escape']) {
        test(`${key} puts the previewed screensaver away, and does nothing else`, async ({ page }) => {
            await boot(page);
            await openFromStartMenu(page);
            await themeList(page).selectOption('Cape Christmas');
            const screensaver = page.locator('#screensaver-container');

            await button(page, 'Screen Saver').focus();
            await page.keyboard.press('Enter');
            await expect(screensaver).toBeVisible();
            await page.keyboard.press(key);
            await expect(screensaver).toBeHidden();
            // The choice in progress is still there, and so are the keys
            await expect(themeList(page)).toHaveValue('christmas');
            await page.keyboard.press('Escape');
            await expect(themes(page)).toBeHidden();
        });
    }

    test('minimized while the theme changes, it draws its preview again when it comes back', async ({ page }) => {
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await boot(page);
        await openFromStartMenu(page);
        await themeList(page).selectOption('Cape Christmas');
        await expect(wallpaper(page)).toBeVisible();

        await page.locator('#desktopThemesWindow .win95-minimize').click();
        await page.evaluate(() => Christmas.setTheme('auto'));
        await page.locator('.taskbar-button', { hasText: 'Desktop Themes' }).click();
        await expect(wallpaper(page)).toBeVisible();
        expect(await wallpaper(page).evaluate(canvas => canvas.width)).toBeGreaterThan(50);
        expect(errors).toEqual([]);
    });

    test('without the wallpaper script, the preview stays teal and the rest works', async ({ page }) => {
        await page.route('**/js/christmas-wallpaper.min.js', (route) => route.abort());
        await boot(page);
        await openFromStartMenu(page);
        await themeList(page).selectOption('Cape Christmas');
        await expect(wallpaper(page)).toBeHidden();
        await button(page, 'Apply').click();
        await expect(root(page)).toHaveClass(/\bchristmas\b/);
    });
});

test.describe('in December', () => {
    test.use({ viewport: { width: 1280, height: 800 }, christmasDate: '12-10T19:30' });

    test('Windows Default takes the decorations down, and they stay down', async ({ page }) => {
        await boot(page);
        await expect(root(page)).toHaveClass(/\bchristmas\b/);
        await openFromStartMenu(page);
        await expect(themeList(page)).toHaveValue('auto');
        await expect(themeList(page)).toHaveAccessibleDescription(/stay up until 6.January/);
        await expect(part(page, 'Lights')).toBeEnabled();

        await themeList(page).selectOption('Windows Default');
        await button(page, 'OK').click();
        await expect(root(page)).not.toHaveClass(/christmas/);

        await page.reload();
        await expect(page.locator('.win95-dialog')).toBeVisible();
        await expect(root(page)).not.toHaveClass(/christmas/);
    });
});

test.describe('a narrow desktop window', () => {
    test.use({ viewport: { width: 320, height: 568 } });

    test('everything fits above the taskbar', async ({ page }) => {
        await boot(page);
        await page.evaluate(() => openDesktopThemes());
        await expect(themes(page)).toBeVisible();

        const box = await themes(page).boundingBox();
        expect(box.x + box.width).toBeLessThanOrEqual(320);
        expect(box.y + box.height).toBeLessThanOrEqual((await page.locator('.taskbar').boundingBox()).y);
        expect(await themes(page).locator('.desktop-themes-body').evaluate((body) => body.scrollHeight - body.clientHeight)).toBeLessThanOrEqual(0);
        await expect(part(page, 'Screen saver')).toBeVisible();
    });
});

test.describe('touch', () => {
    test.use({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });

    test('fits a small phone, with nothing about the screensaver', async ({ page }) => {
        await boot(page);
        await page.evaluate(() => openDesktopThemes());
        await expect(themes(page)).toBeVisible();

        const box = await themes(page).boundingBox();
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(320);
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height).toBeLessThanOrEqual(568);
        // All of it, without scrolling
        expect(await themes(page).locator('.desktop-themes-body').evaluate((body) => body.scrollHeight - body.clientHeight)).toBeLessThanOrEqual(0);

        await expect(button(page, 'Screen Saver')).toBeHidden();
        await expect(part(page, 'Screen saver')).toBeHidden();

        await themeList(page).selectOption('Cape Christmas');
        const targets = [themeList(page), ...['OK', 'Cancel', 'Apply'].map((name) => button(page, name)),
            ...['wallpaper', 'lights', 'icons'].map((name) => themes(page).locator(`[data-part="${name}"]`))];
        for (const target of targets) {
            expect((await target.boundingBox()).height).toBeGreaterThanOrEqual(44);
        }

        await themes(page).getByText('Lights', { exact: true }).tap();
        await button(page, 'OK').tap();
        await expect(themes(page)).toBeHidden();
        expect(await stored(page)).toEqual({ theme: 'christmas', off: ['lights'] });
    });
});
