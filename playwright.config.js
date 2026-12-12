const { defineConfig, devices } = require('@playwright/test');

// Smoke-test config for the static site. Playwright starts its own copy of the
// same static server the site is served with, runs the specs in tests/, then
// shuts the server down.
//
// PORT lets two checkouts (git worktrees, say) run the suite at the same time
// without one reusing the other's server.
const PORT = Number(process.env.PORT) || 3000;

// On Windows, use the system-installed Microsoft Edge (always present there)
// instead of downloading Playwright's bundled Chromium. Avoids the ~180MB
// browser download, which a corporate proxy/firewall blocks.
//
// No proxy: with Windows' "Automatically detect settings" on, Edge spent
// about 5 seconds looking for a proxy before every test's first page load,
// and the slowest tests ran out of time. That machine connects directly, so
// there's no proxy to find. If tests ever need a proxy to reach the internet,
// remove this and raise the timeout instead.
const edge = {
    name: 'msedge',
    use: {
        ...devices['Desktop Edge'],
        channel: 'msedge',
        launchOptions: { args: ['--no-proxy-server'] },
    },
};

// Everywhere else, Playwright's own Chromium: the build this Playwright
// version is tested against, with the lighter headless shell for headless
// runs. Install it once with `npx playwright install chromium`.
const chromium = {
    name: 'chromium',
    use: { ...devices['Desktop Chrome'] },
};

module.exports = defineConfig({
    testDir: './tests',
    fullyParallel: true,
    reporter: 'list',
    use: {
        baseURL: `http://localhost:${PORT}`,
    },
    projects: [process.platform === 'win32' ? edge : chromium],
    webServer: {
        command: `npx -y serve -l ${PORT} .`,
        port: PORT,
        reuseExistingServer: !process.env.CI,
    },
});
