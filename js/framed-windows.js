// The desktop windows that show one of the site's own pages in a frame: the
// Experience explorer (experience.html) and Strava (strava-pbs.html). Each page
// also stands on its own, for phones, search engines and shared links. In here
// it's loaded with ?embed, which leaves off the parts the window supplies.

function openFramedWindow(windowId, hash = '') {
    const win = document.getElementById(windowId);
    const frame = win.querySelector('iframe');

    // Load the page on first open only, so the home page doesn't pay for it.
    // After that, a hash only moves within the page.
    if (hash || !frame.getAttribute('src')) {
        frame.setAttribute('src', frame.dataset.src + hash);
    }

    WindowManager.open(win);
}

function openExperienceWindow() {
    openFramedWindow('experienceWindow');
}

function closeExperienceWindow() {
    WindowManager.close(document.getElementById('experienceWindow'));
}

// Opens on the tab it was left on, or on Devices when that's asked for
function openStravaWindow({ devices = false } = {}) {
    openFramedWindow('stravaWindow', devices ? '#devices' : '');
}

function closeStravaWindow() {
    WindowManager.close(document.getElementById('stravaWindow'));
}

document.addEventListener('DOMContentLoaded', function() {
    WindowManager.register(document.getElementById('experienceWindow'), { maximizable: true });
    WindowManager.register(document.getElementById('stravaWindow'), { maximizable: true });
});
