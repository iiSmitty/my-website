document.addEventListener('DOMContentLoaded', function() {
    loadCoffeeStats();
    loadVidaCoffees();
});

// The loyalty card gives one point per drink bought; 10 points is a free one
const POINTS_PER_FREE = 10;

// The stats file, fetched once. PC Health (pc-health.js) reads it too.
let coffeeStatsRequest = null;
function getCoffeeStats() {
    if (!coffeeStatsRequest) {
        coffeeStatsRequest = fetch('data/coffee-stats.json').then(response => {
            if (!response.ok) {
                throw new Error(`Failed to load coffee data: ${response.status}`);
            }
            return response.json();
        });
    }
    return coffeeStatsRequest;
}

// The free Vidas (.github/scripts/vida-fetcher.js), fetched once like the stats
let vidaCoffeesRequest = null;
function getVidaCoffees() {
    if (!vidaCoffeesRequest) {
        vidaCoffeesRequest = fetch('data/vida-coffees.json').then(response => {
            if (!response.ok) {
                throw new Error(`Failed to load the Vida coffees: ${response.status}`);
            }
            return response.json();
        });
    }
    return vidaCoffeesRequest;
}

/**
 * The coffee stats, with lastVisitAt moved on if my last Vida was later, for
 * PC Health. Either file will do; null when neither loads.
 */
async function getLastCoffee() {
    const [seattle, vida] = await Promise.all([getCoffeeStats().catch(() => null), getVidaCoffees().catch(() => null)]);
    const vidaAt = Date.parse(vida && vida.lastCoffeeAt);
    if (!Number.isFinite(vidaAt)) return seattle;
    const seattleAt = Date.parse(seattle && seattle.lastVisitAt);
    return seattleAt >= vidaAt ? seattle : { ...seattle, lastVisitAt: vida.lastCoffeeAt };
}

async function loadCoffeeStats() {
    try {
        const data = await getCoffeeStats();
        updateEnhancedCoffeeDisplay(data);

    } catch (error) {
        console.error('Error loading coffee data:', error);
        updateEnhancedCoffeeDisplay(null, true);
    }
}

function loyaltyTier(totalVisits) {
    if (totalVisits >= 150) return 'platinum';
    if (totalVisits >= 100) return 'gold';
    if (totalVisits >= 50) return 'silver';
    return 'bronze';
}

/**
 * Everything the panel shows, worked out from the stats file. The free coffee
 * figures are null for a file written before the loyalty API was read for them.
 */
function deriveCoffeeMetrics(data) {
    const visits = data.totalSiteVisits;
    const balance = data.currentBalance || 0;
    const hasFree = Number.isFinite(data.freeBeveragesRedeemed) && Number.isFinite(data.freeBeveragesAvailable);
    const redeemed = hasFree ? data.freeBeveragesRedeemed : null;
    const available = hasFree ? data.freeBeveragesAvailable : null;
    const earned = hasFree ? redeemed + available : null;
    // Every point ever earned is a drink bought; free ones are on top of that
    const bought = hasFree ? earned * POINTS_PER_FREE + balance : null;
    const cups = hasFree ? bought + redeemed : null;

    // Monthly average (started in 2024)
    const startDate = new Date('2024-01-01');
    const now = new Date();
    const months = Math.max(1, (now.getFullYear() - startDate.getFullYear()) * 12 +
        (now.getMonth() - startDate.getMonth()));

    return {
        visits, balance, redeemed, available, earned, bought, cups,
        monthly: Math.round(visits / months),
        perVisit: cups !== null && visits > 0 ? cups / visits : null,
        tier: loyaltyTier(visits)
    };
}

function monthlyText(monthly) {
    if (monthly < 1) return 'under 1 visit a month';
    return `about ${monthly} ${monthly === 1 ? 'visit' : 'visits'} a month`;
}

function freeCoffeeText(m) {
    if (m.earned === null) return '';
    if (m.earned === 0) return `First one at ${POINTS_PER_FREE} points`;
    if (m.available === 0) return `${m.redeemed} redeemed · none in the bank`;
    if (m.redeemed === 0) return `${m.available} in the bank`;
    return `${m.redeemed} redeemed · ${m.available} in the bank`;
}

// What a free Vida saves me: a Mucho (medium) cappuccino, at the price in
// Vida's own app on 23 December 2026
const VIDA_PRICE_RAND = 45;

/** The Monday of a day's week. Days are "2026-12-23", in South Africa. */
function weekStart(day) {
    const date = new Date(`${day}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
    return date.toISOString().slice(0, 10);
}

/** This week's free Vidas, all of them, and the first day; null when there are none */
function deriveVidaMetrics(data, now) {
    const days = Object.entries((data && data.days) || {}).filter(([, count]) => Number.isInteger(count) && count > 0);
    if (!days.length) return null;
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
    const monday = weekStart(today);
    const sum = entries => entries.reduce((total, [, count]) => total + count, 0);
    return {
        week: sum(days.filter(([day]) => day >= monday && day <= today)),
        total: sum(days),
        since: days.map(([day]) => day).sort()[0]
    };
}

async function loadVidaCoffees() {
    const box = document.getElementById('vida');
    if (!box) return;
    try {
        const vida = deriveVidaMetrics(await getVidaCoffees(), Date.now());
        if (!vida) return;
        setText('vida-week', vida.week.toLocaleString());
        setText('vida-total', vida.total.toLocaleString());
        setText('vida-since', `since ${vida.since.split('-').reverse().join('/')}`);
        setText('vida-saved', `≈R${(vida.total * VIDA_PRICE_RAND).toLocaleString()}`);
        setText('vida-price', `at R${VIDA_PRICE_RAND} a Mucho`);
        box.hidden = false;
    } catch (error) {
        console.error('Error loading the Vida coffees:', error); // the box stays hidden
    }
}

function setText(id, text) {
    const element = document.getElementById(id);
    if (element) element.textContent = text;
    return element;
}

function updateEnhancedMetrics(m) {
    const dash = '—';

    setText('coffee-monthly-avg', monthlyText(m.monthly));

    // "≈" rather than "~": fonts centre it on the digits, but put "~" at
    // different heights
    const cupsElement = setText('coffee-cups', m.cups === null ? dash : `≈${m.cups.toLocaleString()}`);
    if (cupsElement) {
        // The cups figure rests on one point per drink, so show the working
        cupsElement.title = m.cups === null ? '' :
            `${m.bought.toLocaleString()} bought (1 point per drink) + ${m.redeemed.toLocaleString()} free = ${m.cups.toLocaleString()}`;
    }
    setText('coffee-cups-per-visit', m.perVisit === null ? '' : `about ${m.perVisit.toFixed(1)} per visit`);

    setText('coffee-free-earned', m.earned === null ? dash : m.earned.toLocaleString());
    const freeDetailElement = setText('coffee-free-detail', freeCoffeeText(m));
    if (freeDetailElement) freeDetailElement.classList.toggle('is-quiet', m.earned === 0);

    const label = m.tier.charAt(0).toUpperCase() + m.tier.slice(1);
    setText('coffee-loyalty-status', `${label} Member`);
    const medalElement = document.getElementById('coffee-loyalty-medal');
    if (medalElement) {
        medalElement.className = `coffee-loyalty-medal tier-${m.tier}`;
    }

    // Punch card toward the next free coffee
    const progressElement = document.getElementById('coffee-progress-fill');
    if (progressElement) {
        progressElement.style.width = `${(m.balance / POINTS_PER_FREE) * 100}%`;
    }
    setText('coffee-progress-text', `${m.balance}/${POINTS_PER_FREE} points`);
}

function updateEnhancedCoffeeDisplay(data, isError = false) {
    const coffeeCountElement = document.getElementById('coffee-total-visits');

    if (coffeeCountElement) {
        if (isError || !data || !data.success) {
            coffeeCountElement.textContent = 'Error';
            coffeeCountElement.classList.add('coffee-error');
        } else {
            coffeeCountElement.textContent = data.totalSiteVisits.toLocaleString();
            coffeeCountElement.classList.remove('coffee-loading', 'coffee-error');
            updateEnhancedMetrics(deriveCoffeeMetrics(data));
        }
    }

    // Update last updated timestamp with SA date format (DD/MM/YYYY)
    const coffeeUpdatedElement = document.getElementById('coffee-last-updated');
    if (coffeeUpdatedElement && data && data.lastUpdated) {
        coffeeUpdatedElement.textContent = `Last updated: ${formatDate(data.lastUpdated)}`;
    }
}
