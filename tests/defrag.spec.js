const { test, expect } = require('./fixtures');

// The Disk Defragmenter (js/defrag.js): every cheer as a block, the check for
// a script's cheers, Dr. Watson, and Would you pass as human? Every test
// answers the stats API itself.

const NONE = { pat: 0, coffee: 0, joke: 0, defrag: 0, dust: 0 };
const day = (date, cheers, requests = 0) =>
    ({ day: date, cheers: { ...NONE, ...cheers }, firstCheers: 1, coldCheers: 0, requests });

// Newest first, like the API. 100 cheers from people, 40 of them coffees, and
// the real numbers from the night of the script.
const PEOPLE = day('2026-11-03', { pat: 30, coffee: 40, joke: 15, defrag: 5, dust: 10 }, 120);
const SCRIPT = day('2026-11-12', { pat: 3904, coffee: 3, joke: 3923, defrag: 3866, dust: 3826 }, 18704);
const REHEARSAL = day('2026-11-11', { pat: 42, joke: 25, defrag: 42, dust: 26 }, 136);
const STATS = { days: [SCRIPT, REHEARSAL, PEOPLE] };

const COLOURS = { coffee: '#f00000', dust: '#d8a800', pat: '#0000a8', bad: '#484848', free: '#ffffff' };

/** Answers the stats API with `api(call number)`, and returns the calls made */
async function setup(page, { shared = true, api = () => ({ json: STATS }) } = {}) {
    const calls = [];
    await page.route('**/data/features.json', route => route.fulfill({ json: { pcHealthShared: shared } }));
    await page.route('**/api/mood/stats', route => {
        calls.push(route.request().url());
        const answer = api(calls.length);
        return answer === 'abort' ? route.abort() : route.fulfill(answer);
    });
    return calls;
}

async function open(page) {
    await page.goto('/');
    await page.locator('#start-windows').click();
    await expect(page.locator('.win95-container')).toBeVisible();
    await page.locator('#taskbarStart').click();
    await page.getByRole('menuitem', { name: 'Programs' }).click();
    await page.getByRole('menuitem', { name: 'Disk Defragmenter' }).click();
    await expect(defrag(page)).toBeVisible();
}

const defrag = (page) => page.getByRole('dialog', { name: 'Disk Defragmenter' });
const report = (page) => page.getByRole('dialog', { name: 'Dr. Watson' });
const human = (page) => page.getByRole('dialog', { name: 'Would you pass as human?' });
const button = (page, name) => defrag(page).getByRole('button', { name });
const status = (page) => page.locator('#defragStatus');
const legend = (page) => page.locator('#defragLegend li');

// The colour of the block at a position on the map
const blockColour = (page, position) => page.evaluate(at => {
    const { cell, cols } = defragState;
    const context = document.getElementById('defragMap').getContext('2d');
    const [r, g, b] = context.getImageData((at % cols) * cell, Math.floor(at / cols) * cell, 1, 1).data;
    return `#${[r, g, b].map(value => value.toString(16).padStart(2, '0')).join('')}`;
}, position);

// Whatever order the map is in, every cheer is on it exactly once
const isComplete = (page) => page.evaluate(() =>
    new Set(defragState.order).size === defragState.blocks.length && defragState.order.length === defragState.blocks.length);

test.describe('without the animations', () => {
    test.use({ viewport: { width: 1280, height: 800 }, contextOptions: { reducedMotion: 'reduce' } });

    test('loads nothing until it is opened, then draws every cheer', async ({ page }) => {
        const calls = await setup(page);
        const requested = [];
        page.on('request', request => requested.push(request.url()));
        await page.goto('/');
        await page.locator('#start-windows').click();
        await page.waitForLoadState('networkidle');
        expect(requested.filter(url => /defrag\.min|drive-sound/.test(url))).toEqual([]);
        expect(calls).toEqual([]);

        await open(page);
        await expect(status(page)).toHaveText('15,757 cheers since 3 Nov 2026, in date order.');
        await expect(legend(page)).toHaveText(['Coffees 43', 'Dust-offs 3,862', 'Defrags 3,913', 'Jokes 3,963', 'Pats 3,976']);
        await expect(page.getByRole('img', { name: /^Map of drive C: 43 coffees, 3,862 dust-offs/ })).toBeVisible();
        expect(await blockColour(page, 15756)).not.toBe(COLOURS.free);
        expect(await blockColour(page, 15757)).toBe(COLOURS.free);
        expect(calls).toHaveLength(1);
        // It waits until there's a script to compare you with
        await expect(button(page, 'Would you pass as human?')).toBeHidden();
    });

    test('Defragment sorts the cheers by what was picked, and back', async ({ page }) => {
        await setup(page);
        await open(page);
        await button(page, 'Defragment').click();
        await expect(status(page)).toHaveText('Defragmented. Sorted by what was picked.');
        expect(await blockColour(page, 0)).toBe(COLOURS.coffee);
        expect(await blockColour(page, 42)).toBe(COLOURS.coffee);
        expect(await blockColour(page, 43)).toBe(COLOURS.dust);
        expect(await blockColour(page, 15756)).toBe(COLOURS.pat);
        expect(await isComplete(page)).toBe(true);

        await button(page, 'Back to date order').click();
        await expect(status(page)).toContainText('In date order');
        expect(await page.evaluate(() => defragState.order.every((block, position) => block === position))).toBe(true);
    });

    test('the check finds the script, and Dr. Watson explains', async ({ page }) => {
        await setup(page);
        await open(page);
        await button(page, 'Check for bad clusters').click();

        await expect(status(page)).toHaveText('15,657 bad clusters found, on 2 days.');
        await expect(legend(page)).toHaveText(['Coffees 40', 'Dust-offs 10', 'Defrags 5', 'Jokes 15', 'Pats 30', 'Bad 15,657']);
        expect(await blockColour(page, 100)).toBe(COLOURS.bad);

        await expect(report(page)).toBeFocused();
        await expect(report(page).getByRole('heading')).toHaveText('The night of 12 November 2026');
        await expect(report(page).locator('dt')).toHaveText(
            ['Cheers counted', 'Requests', 'Ran for', 'Came in through', 'Coffees', 'Also seen on']);
        await expect(report(page).locator('dd')).toHaveText(
            ['15,522', '18,704', 'about 9 and a half hours', '12+ Cloudflare locations', '3', '11 Nov 2026']);
        await expect(report(page)).toContainText('On other days, 40% of cheers are coffees.');
        await expect(report(page)).toContainText('Chi-square 1.43, 3 df, p = 0.70. As even as dice.');

        // Beside the map, not over it
        const [map, box] = [await defrag(page).boundingBox(), await report(page).boundingBox()];
        expect(box.x).toBeGreaterThanOrEqual(map.x + map.width);
        expect(box.x + box.width).toBeLessThanOrEqual(1280);

        await page.keyboard.press('Escape');
        await expect(report(page)).toBeHidden();
        await expect(button(page, 'Remove bad clusters')).toBeFocused();
    });

    test('removing the bad clusters leaves the people, drawn bigger', async ({ page }) => {
        await setup(page);
        await open(page);
        await expect(status(page)).toContainText('15,757');
        expect(await page.evaluate(() => defragState.cell)).toBe(4);
        await button(page, 'Check for bad clusters').click();
        await button(page, 'Remove bad clusters').click();

        await expect(status(page)).toHaveText('100 cheers left. These look like people.');
        expect(await page.evaluate(() => [defragState.cell, defragState.blocks.length])).toEqual([20, 100]);
        await expect(legend(page)).toHaveCount(5);

        // Pointing at a block says what it is
        await button(page, 'Defragment').click();
        await page.locator('#defragMap').hover({ position: { x: 5, y: 5 } });
        await expect(page.locator('#defragPointer')).toHaveText('3 Nov 2026: a coffee');
        await page.locator('#defragMap').hover({ position: { x: 5, y: 400 } });
        await expect(page.locator('#defragPointer')).toHaveText('Free space');

        await button(page, 'Put them back').click();
        await expect(status(page)).toHaveText('15,657 bad clusters put back.');
        expect(await isComplete(page)).toBe(true);
    });

    test('a coffee passes you as human, and never offering one does not', async ({ page }) => {
        const calls = await setup(page);
        await open(page);
        await button(page, 'Check for bad clusters').click();
        await button(page, 'Would you pass as human?').click();
        await expect(human(page)).toBeFocused();
        const pick = (name) => human(page).getByRole('button', { name }).click();
        const verdict = page.locator('#defragVerdict');

        await pick('Run Defrag');
        await expect(verdict).toHaveText('1 pick so far. Not sure yet.');
        await pick('Pat the case');
        await pick('Pour a coffee');
        await expect(verdict).toHaveText(/^Person, after 3 picks\. The odds are [\d,]+ to 1\. It was the coffee\.$/);

        // Decided, so another pick changes nothing
        await expect(human(page).getByRole('button', { name: 'Run Defrag' })).toHaveAttribute('aria-disabled', 'true');
        await human(page).getByRole('button', { name: 'Run Defrag' }).dispatchEvent('click');
        await expect(verdict).toContainText('after 3 picks');

        await pick('Start again');
        await expect(verdict).toHaveText('');
        await expect(page.locator('#defragBits')).toHaveText('0.0 bits');
        for (let i = 0; i < 6; i++) await human(page).getByRole('button', { name: 'Run Defrag' }).dispatchEvent('click');
        await expect(verdict).toHaveText(/^Script, after \d picks\. .* Try offering it a coffee\.$/);

        // Nothing was sent: only the stats were ever asked for
        expect(calls).toHaveLength(1);
        await page.keyboard.press('Escape');
        await expect(button(page, 'Would you pass as human?')).toBeFocused();
    });

    test('with nothing but people, the check says so', async ({ page }) => {
        await setup(page, { api: () => ({ json: { days: [PEOPLE] } }) });
        await open(page);
        await button(page, 'Check for bad clusters').click();
        await expect(status(page)).toHaveText('No bad clusters found. It all looks like people.');
        await expect(page.locator('#defragReport')).toBeHidden();
        await expect(button(page, 'Would you pass as human?')).toBeHidden();
    });

    test('blocks shrink to fit, then each stands for more than one cheer', async ({ page }) => {
        const flood = (count) => day('2026-11-20', { pat: count, coffee: 1 });
        await setup(page, { api: (call) => ({ json: { days: [flood(call === 1 ? 30000 : 250000), PEOPLE] } }) });
        await open(page);
        await expect(status(page)).toContainText('30,101 cheers');
        expect(await page.evaluate(() => [defragState.cell, defragState.perBlock])).toEqual([3, 1]);

        await defrag(page).getByRole('button', { name: 'Close' }).click();
        await page.evaluate(() => openDefragWindow());
        await expect(status(page)).toContainText('250,101 cheers');
        await expect(page.locator('#defragScale')).toHaveText('one block for every 8');
        const { blocks, room } = await page.evaluate(() => ({
            blocks: defragState.blocks.length, room: defragState.cols * Math.floor(DEFRAG_HEIGHT / defragState.cell)
        }));
        expect(blocks).toBeLessThanOrEqual(room);
    });

    test('when the API is down it says so, and Retry works', async ({ page }) => {
        await setup(page, { api: (call) => (call === 1 ? 'abort' : { json: STATS }) });
        await open(page);
        await expect(page.locator('#defragMessageText')).toHaveText('Drive C isn\'t answering. The network may be down.');
        await expect(button(page, 'Defragment')).toHaveAttribute('aria-disabled', 'true');
        await button(page, 'Retry').click();
        await expect(status(page)).toContainText('15,757 cheers');
        await expect(button(page, 'Defragment')).toHaveAttribute('aria-disabled', 'false');
    });

    for (const [name, options, message] of [
        ['resting', { api: () => ({ status: 429, json: { resting: true, until: 0 } }) }, /resting until midnight UTC/],
        ['switched off at the Worker', { api: () => ({ status: 503, json: { error: 'disabled' } }) }, /switched off for now/],
        ['empty', { api: () => ({ json: { days: [] } }) }, /Drive C is empty/],
        ['a page that is not JSON', { api: () => ({ status: 404, body: '<h1>404</h1>' }) }, /isn't answering/]
    ]) {
        test(`says why there is no map: ${name}`, async ({ page }) => {
            await setup(page, options);
            await open(page);
            await expect(page.locator('#defragMessageText')).toHaveText(message);
        });
    }

    test('with shared cheers off, it never calls the API', async ({ page }) => {
        const calls = await setup(page, { shared: false });
        await open(page);
        await expect(page.locator('#defragMessageText')).toHaveText(/switched off for now/);
        expect(calls).toEqual([]);
    });

    test('closing it closes the windows it opened, and it starts afresh', async ({ page }) => {
        await setup(page);
        await open(page);
        await button(page, 'Check for bad clusters').click();
        await button(page, 'Would you pass as human?').click();
        await defrag(page).getByRole('button', { name: 'Close' }).click();
        for (const id of ['defragWindow', 'defragReport', 'defragHumanTest']) await expect(page.locator(`#${id}`)).toBeHidden();

        await page.evaluate(() => openDefragWindow());
        await expect(status(page)).toContainText('in date order');
        await expect(button(page, 'Check for bad clusters')).toBeVisible();
    });

    test('on a small screen everything still opens on screen', async ({ page }) => {
        await page.setViewportSize({ width: 1024, height: 600 });
        await setup(page);
        await open(page);
        await button(page, 'Check for bad clusters').click();
        for (const win of [defrag(page), report(page)]) {
            const box = await win.boundingBox();
            expect(box.x).toBeGreaterThanOrEqual(0);
            expect(box.y).toBeGreaterThanOrEqual(0);
            expect(box.x + box.width).toBeLessThanOrEqual(1024);
            expect(box.y + box.height).toBeLessThanOrEqual(600);
        }
    });
});

test.describe('with the animations', () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    // Counts the drive starting and being silenced, in place of the sound
    async function stubDrive(page) {
        await page.evaluate(() => {
            window.drive = [];
            window.playDriveSound = duration => {
                window.drive.push(duration);
                return () => window.drive.push('silenced');
            };
        });
    }
    const drive = (page) => page.evaluate(() => window.drive);

    test('Defragment runs with the drive at work, and keeps every cheer on the map', async ({ page }) => {
        await setup(page);
        await open(page);
        await expect(status(page)).toContainText('15,757');
        await stubDrive(page);
        await button(page, 'Defragment').click();
        await expect(status(page)).toHaveText(/^\d+% complete$/);
        await expect(button(page, 'Defragment')).toBeFocused();
        await expect(button(page, 'Check for bad clusters')).toHaveAttribute('aria-disabled', 'true');
        expect(await isComplete(page)).toBe(true);
        // A second click while it runs does nothing
        await button(page, 'Defragment').dispatchEvent('click');

        await expect(status(page)).toHaveText('Defragmented. Sorted by what was picked.', { timeout: 15000 });
        expect(await blockColour(page, 42)).toBe(COLOURS.coffee);
        expect(await isComplete(page)).toBe(true);
        expect(await drive(page)).toEqual([7000, 'silenced']);
    });

    test('closing the window part way stops it, sound and all', async ({ page }) => {
        await setup(page);
        await open(page);
        await expect(status(page)).toContainText('15,757');
        await stubDrive(page);
        await button(page, 'Check for bad clusters').click();
        await expect(status(page)).toHaveText(/^Checking cluster/);
        await page.keyboard.press('Escape');
        await expect(page.locator('#defragWindow')).toBeHidden();
        expect(await drive(page)).toEqual([3500, 'silenced']);
        expect(await page.evaluate(() => defragState.run)).toBeNull();
        await page.waitForTimeout(4000);
        await expect(page.locator('#defragReport')).toBeHidden();
    });

    test('with Drive sound off it runs in silence', async ({ page }) => {
        await setup(page);
        await open(page);
        await expect(status(page)).toContainText('15,757');
        await stubDrive(page);
        await page.getByLabel('Drive sound').uncheck();
        await button(page, 'Check for bad clusters').click();
        await expect(report(page)).toBeVisible({ timeout: 10000 });
        expect(await drive(page)).toEqual([]);
    });
});
