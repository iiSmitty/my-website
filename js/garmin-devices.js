// The Strava page's two tabs, and its Devices tab: every Garmin I've had, as
// Windows 95's Device Manager. The drawings are in garmin-drawings.js.

// Oldest first. All second-hand. Only the last sync of each is known, so it's
// also taken as the day the next one took over. The times are South African.
// Display and battery figures are Garmin's, the battery in smartwatch mode.
const GARMIN_WATCHES = [
    {
        id: 'forerunner-310xt',
        name: 'Garmin Forerunner 310XT',
        lastSync: '2018-02-09T12:22',
        display: '160 x 100',
        battery: '20 hours with GPS on',
        note: 'The cheapest one I could afford in high school, when I was getting into cycling. Bought on BikeHub and used as my head unit.',
        draw: drawForerunner310XT
    },
    {
        id: 'instinct',
        name: 'Garmin Instinct',
        lastSync: '2021-07-11T16:28',
        display: 'MIP, 128 x 128',
        battery: '14 days',
        note: 'I wanted to get into running, and I liked the colour of it. Something different.',
        draw: drawInstinctSeafoam
    },
    {
        id: 'instinct-tactical',
        name: 'Garmin Instinct Tactical',
        lastSync: '2024-01-15T17:49',
        display: 'MIP, 128 x 128',
        battery: '14 days',
        note: 'The label "Tactical" caught my eye and I wanted to see what it was all about.',
        draw: drawInstinctTactical
    },
    {
        id: 'instinct-2x-solar-tactical',
        name: 'Garmin Instinct 2X Solar Tactical',
        lastSync: '2024-06-03T17:14',
        display: 'MIP, 176 x 176',
        battery: '40 days, unlimited with enough sun',
        note: 'My introduction to Garmin Pay. I can never go back to a watch without it.',
        draw: drawInstinct2XTactical
    },
    {
        id: 'fenix-7x-sapphire-solar',
        name: 'Garmin Fenix 7X Sapphire Solar',
        lastSync: '2026-02-26T14:03',
        display: 'Colour MIP, 280 x 280',
        battery: '28 days, 37 with enough sun',
        status: 'It was sold to fund my wife\'s wedding ring.',
        note: 'I wanted offline maps and Garmin\'s flagship at the time. An awesome watch, but the price of a new one is insane. It can\'t even make coffee.',
        draw: drawFenix7X
    },
    {
        id: 'instinct-2x-solar',
        name: 'Garmin Instinct 2X Solar',
        lastSync: null,
        display: 'MIP, 176 x 176',
        battery: '40 days, unlimited with enough sun',
        note: 'I just like the MIP models, and this is the perfect balance without spending Fenix money. It does pretty much everything a Fenix does, except offline maps and some sensors I\'d never use.',
        draw: drawInstinct2XSolar
    }
];

const GARMIN_DISPLAYS = [
    {
        id: 'mip',
        name: 'Memory-in-pixel (MIP)',
        status: ['This device is working properly.']
    },
    {
        id: 'amoled',
        name: 'AMOLED',
        hasProblem: true,
        status: ['The drivers for this device are not installed. (Code 28)', 'The user declined.']
    }
];

// How each screen looks as the light changes, from dark to bright. MIP
// reflects the light that falls on it; AMOLED has to outshine it.
const GARMIN_LIGHT = [
    {
        name: 'Night',
        sky: '#101830',
        mip: { background: '#070807', ink: '#2c302a', says: 'Dark until you press the light button.' },
        amoled: { background: '#000000', ink: '#ffffff', says: 'Lovely, to be fair.' }
    },
    {
        name: 'Indoors',
        sky: '#8c8474',
        mip: { background: '#0e0f0d', ink: '#8c9286', says: 'Readable.' },
        amoled: { background: '#0c0c0c', ink: '#ffffff', says: 'Bright.' }
    },
    {
        name: 'Overcast',
        sky: '#a8b4bc',
        mip: { background: '#141513', ink: '#c4cabc', says: 'Clearer.' },
        amoled: { background: '#484848', ink: '#e8e8e8', says: 'Working hard.' }
    },
    {
        name: 'Cape Town at noon',
        sky: '#58b8f8',
        mip: { background: '#1a1b18', ink: '#f8fcee', says: 'Clearest now, and charging.' },
        amoled: { background: '#94948f', ink: '#c4c4be', says: 'Is it on?' }
    }
];

const GARMIN_DISTANCES = { '5k': '5K', '10k': '10K', half_marathon: 'half marathon', marathon: 'marathon' };

let garminPersonalBests = {};
let garminLight = 1;

// The watch I was wearing at the time of a run, going by the last syncs
function garminWornAt(isoTime) {
    const time = Date.parse(isoTime);
    return GARMIN_WATCHES.find(watch => !watch.lastSync || time <= Date.parse(`${watch.lastSync}+02:00`));
}

// Once the PBs have loaded (strava-pbs.js), each watch lists its own
function setGarminPersonalBests(personalBests) {
    garminPersonalBests = personalBests;
    const selected = document.querySelector('.device-item[aria-selected="true"]');
    if (selected) showGarminDevice(selected.dataset.device);
}

// --- The device list -------------------------------------------------------

function buildGarminTree() {
    const tree = document.getElementById('deviceTree');

    [['Watches', GARMIN_WATCHES], ['Display adapters', GARMIN_DISPLAYS]].forEach(([name, devices]) => {
        const group = makeElement('div', 'device-group');
        group.setAttribute('role', 'group');
        group.setAttribute('aria-label', name);
        const heading = makeElement('div', 'device-group-name', name);
        heading.setAttribute('aria-hidden', 'true');
        group.append(heading, ...devices.map(makeGarminTreeItem));
        tree.append(group);
    });

    tree.addEventListener('click', event => {
        const item = event.target.closest('.device-item');
        if (item) selectGarminDevice(item.dataset.device);
    });
    tree.addEventListener('keydown', onGarminTreeKeydown);
}

function makeGarminTreeItem(device) {
    const item = makeElement('div', 'device-item');
    item.id = `device-${device.id}`;
    item.dataset.device = device.id;
    item.setAttribute('role', 'option');
    item.classList.toggle('is-disconnected', Boolean(device.lastSync));
    item.classList.toggle('is-display', GARMIN_DISPLAYS.includes(device));
    item.classList.toggle('has-problem', Boolean(device.hasProblem));

    const icon = makeElement('span', 'device-icon');
    icon.setAttribute('aria-hidden', 'true');
    item.append(icon, makeElement('span', 'device-name', device.name));
    // What the icon says, for screen readers
    if (device.lastSync) item.setAttribute('aria-label', `${device.name}, not connected`);
    if (device.hasProblem) item.setAttribute('aria-label', `${device.name}, has a problem`);
    return item;
}

function onGarminTreeKeydown(event) {
    const items = [...document.querySelectorAll('.device-item')];
    const index = items.findIndex(item => item.getAttribute('aria-selected') === 'true');
    const moves = {
        ArrowDown: Math.min(index + 1, items.length - 1),
        ArrowUp: Math.max(index - 1, 0),
        Home: 0,
        End: items.length - 1
    };
    if (!(event.key in moves)) return;
    event.preventDefault();
    const item = items[moves[event.key]];
    selectGarminDevice(item.dataset.device);
    item.scrollIntoView({ block: 'nearest' });
}

function selectGarminDevice(id) {
    document.querySelectorAll('.device-item').forEach(item => {
        item.setAttribute('aria-selected', String(item.dataset.device === id));
    });
    document.getElementById('deviceTree').setAttribute('aria-activedescendant', `device-${id}`);
    showGarminDevice(id);
}

// --- A device's properties -------------------------------------------------

function showGarminDevice(id) {
    const watch = GARMIN_WATCHES.find(candidate => candidate.id === id);
    const properties = document.getElementById('deviceProperties');
    properties.replaceChildren(...(watch
        ? garminWatchProperties(watch)
        : garminDisplayProperties(GARMIN_DISPLAYS.find(candidate => candidate.id === id))));
}

// A Win95 group box
function makeGarminGroup(title, lines) {
    const group = makeElement('fieldset', 'device-box');
    group.append(makeElement('legend', '', title), ...lines.map(line => makeElement('p', '', line)));
    return group;
}

function makeGarminCanvas(label) {
    const canvas = makeElement('canvas', 'device-drawing');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', label);
    return canvas;
}

function garminWatchProperties(watch) {
    const canvas = makeGarminCanvas(`Drawing of a ${watch.name}`);
    watch.draw(canvas, watch.lastSync ? new Date(watch.lastSync) : new Date());
    if (!watch.lastSync) canvas.id = 'currentGarmin';

    const figure = makeElement('figure', 'device-figure');
    figure.append(canvas, makeElement('figcaption', '', watch.lastSync
        ? 'Its clock stopped at the last sync.'
        : 'Keeping time.'));

    const bests = Object.entries(GARMIN_DISTANCES)
        .filter(([distance]) => garminPersonalBests[distance] &&
            garminWornAt(garminPersonalBests[distance].start_date) === watch)
        .map(([distance, name]) => `${name} ${garminPersonalBests[distance].formatted_time}`);

    const fields = makeElement('dl', 'device-fields');
    [
        ['Last synced', watch.lastSync ? formatDateTime(watch.lastSync) : 'Still on my wrist'],
        ['Bought', 'Second-hand'],
        ['Display', watch.display],
        ['Battery', watch.battery],
        ['PBs', bests.join(', ')]
    ].filter(([, value]) => value).forEach(([name, value]) => {
        fields.append(makeElement('dt', '', name), makeElement('dd', '', value));
    });

    const status = watch.lastSync
        ? ['Currently, this hardware device is not connected. (Code 45)', watch.status].filter(Boolean)
        : ['This device is working properly.'];

    const about = makeElement('div', 'device-about');
    about.append(fields, makeGarminGroup('Device status', status), makeGarminGroup('Comments', [watch.note]));
    const sheet = makeElement('div', 'device-sheet');
    sheet.append(figure, about);
    return [makeElement('h2', '', watch.name), sheet];
}

// --- MIP against AMOLED ----------------------------------------------------

function garminDisplayProperties(display) {
    const comparison = makeElement('fieldset', 'device-box');
    comparison.innerHTML = `
        <legend>The same watch with each screen</legend>
        <label class="display-light">
            <span>Light:</span>
            <input type="range" id="displayLight" min="0" max="${GARMIN_LIGHT.length - 1}" step="1">
            <output id="displayLightName" for="displayLight"></output>
        </label>
        <div class="display-scene" id="displayScene">
            <figure><figcaption>MIP</figcaption><p id="mipSays"></p></figure>
            <figure><figcaption>AMOLED</figcaption><p id="amoledSays"></p></figure>
        </div>
        <p class="device-small">Drawn by someone who prefers MIP.</p>`;
    ['mip', 'amoled'].forEach((screen, i) => {
        const canvas = makeGarminCanvas(`The watch with ${i === 0 ? 'a MIP' : 'an AMOLED'} screen`);
        canvas.id = `${screen}Watch`;
        comparison.querySelectorAll('figure')[i].prepend(canvas);
    });

    const battery = makeElement('fieldset', 'device-box');
    battery.innerHTML = `
        <legend>Battery, with the screen always on</legend>
        <dl class="display-battery">
            <dt>MIP</dt><dd><span class="display-bar"></span><span>40 days</span></dd>
            <dt>AMOLED</dt><dd><span class="display-bar" style="width: 22.5%"></span><span>9 days</span></dd>
        </dl>
        <p class="device-small">Garmin's figures for the Instinct 2X Solar and the 50mm Instinct 3 AMOLED. With three
            hours of strong sun a day, the 2X Solar's battery is unlimited. The AMOLED gets to 24 days if its screen
            turns off between glances.</p>`;

    const light = comparison.querySelector('#displayLight');
    light.value = garminLight;
    light.addEventListener('input', () => {
        garminLight = Number(light.value);
        showGarminLight(comparison);
    });
    showGarminLight(comparison);

    return [makeElement('h2', '', display.name), makeGarminGroup('Device status', display.status), comparison, battery];
}

function showGarminLight(comparison) {
    const light = GARMIN_LIGHT[garminLight];
    const now = new Date();
    comparison.querySelector('#displayScene').style.backgroundColor = light.sky;
    comparison.querySelector('#displayLight').setAttribute('aria-valuetext', light.name);
    comparison.querySelector('#displayLightName').textContent = light.name;
    ['mip', 'amoled'].forEach(screen => {
        drawInstinct2XSolar(comparison.querySelector(`#${screen}Watch`), now, light[screen]);
        comparison.querySelector(`#${screen}Says`).textContent = light[screen].says;
    });
}

// --- Tabs ------------------------------------------------------------------

function selectStravaTab(tab) {
    document.querySelectorAll('.strava-tab').forEach(other => {
        const isSelected = other === tab;
        other.setAttribute('aria-selected', String(isSelected));
        other.tabIndex = isSelected ? 0 : -1;
        document.getElementById(other.getAttribute('aria-controls')).hidden = !isSelected;
    });
}

// The page's address says which tab is open (#devices), so it can be linked to
function selectStravaTabFromAddress() {
    selectStravaTab(document.getElementById(location.hash === '#devices' ? 'tabDevices' : 'tabBests'));
}

function chooseStravaTab(tab) {
    selectStravaTab(tab);
    tab.focus({ preventScroll: true });
    history.replaceState(null, '', location.pathname + location.search + (tab.id === 'tabDevices' ? '#devices' : ''));
}

document.addEventListener('DOMContentLoaded', () => {
    buildGarminTree();
    selectGarminDevice(GARMIN_WATCHES[GARMIN_WATCHES.length - 1].id);

    const tabs = [...document.querySelectorAll('.strava-tab')];
    tabs.forEach((tab, index) => {
        tab.addEventListener('click', () => chooseStravaTab(tab));
        // With two tabs, left and right both go to the other one
        tab.addEventListener('keydown', event => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            event.preventDefault();
            chooseStravaTab(tabs[1 - index]);
        });
    });
    selectStravaTabFromAddress();
    window.addEventListener('hashchange', selectStravaTabFromAddress);

    // The current watch keeps time
    setInterval(() => {
        const current = document.getElementById('currentGarmin');
        if (current) drawInstinct2XSolar(current, new Date());
    }, 10 * 1000);
});
