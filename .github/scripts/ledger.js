/**
 * Alfred's ledger: what he remembers between commits, and the commit body he
 * writes from it.
 *
 * Each data workflow (coffee, vida, watching, sponsors, spotify, strava) commits as Alfred
 * with a one-line subject. This adds a memory. Before committing, the workflow runs
 *
 *     node .github/scripts/ledger.js <coffee|vida|watching|sponsors|spotify|strava> "<subject>"
 *
 * which compares the data file at HEAD with the freshly fetched one, updates
 * data/ledger/<source>.json, and prints the full commit message: the subject,
 * a remark or two drawn from the ledger, and trailers. The workflow commits
 * the ledger file alongside the data.
 *
 * One ledger file per source, so each workflow only ever writes its own and
 * two pushes close together can't conflict. The ledger is only ever updated
 * by a commit that was happening anyway. If anything here fails, the workflow
 * falls back to the subject alone and leaves the ledger as it was: a joke
 * never costs a data update.
 *
 * Everything in the ledger is worked out from the data files; nothing is
 * invented. Times are SAST.
 */

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { withLastCoffee } = require('./last-coffee.js');

const ROOT = path.join(__dirname, '..', '..');
const LEDGER_DIR = path.join(ROOT, 'data', 'ledger');
const SOURCES = {
    coffee: 'data/coffee-stats.json',
    vida: 'data/vida-coffees.json',
    watching: 'data/watching.json',
    sponsors: 'data/sponsors.json',
    spotify: 'data/spotify-data.json',
    strava: 'data/strava-pbs.json',
};

const TIME_ZONE = 'Africa/Johannesburg';
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_REMARKS = 2;
const ENTRY_MILESTONE = 50;      // a word about himself every 50th entry
const NOTABLE_GAP_DAYS = 7;      // a visit after a week or more away gets mentioned
const BATCH_EPISODES = 5;        // as do this many episodes in one report
const NO_COFFEE_DAYS = 7;        // the same quiet week as the site's PC Health
const PACE_MIN_DAYS = 28;        // watch a show this long before forecasting it
const PACE_MIN_EPISODES = 4;     // and see at least this much progress
const REIGN_NOTE_DAYS = 21;      // a top artist this long gets a word each week
const RUN_GAP_DAYS = 30;         // a run after this long without one gets mentioned
const DATE_WITH_YEAR_DAYS = 300; // older than this, "March 2027" rather than "3 March"

// --- small helpers ---

function isCount(n) {
    return Number.isInteger(n) && n >= 0;
}

function timeOf(iso) {
    const time = Date.parse(iso);
    return Number.isFinite(time) ? time : null;
}

function plural(n, one, many = `${one}s`) {
    return `${n} ${n === 1 ? one : many}`;
}

function ordinal(n) {
    const teen = n % 100 >= 11 && n % 100 <= 13;
    const suffix = teen ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');
    return `${n}${suffix}`;
}

function sastParts(time, options) {
    return new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, ...options }).format(new Date(time));
}

/** "2026-11", the month in SAST */
function monthKey(time) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit' }).format(new Date(time)).slice(0, 7);
}

function previousMonthKey(key) {
    const [year, month] = key.split('-').map(Number);
    return month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, '0')}`;
}

/** "October", for a month key */
function monthName(key) {
    return sastParts(Date.parse(`${key}-15T12:00:00Z`), { month: 'long' });
}

/** "3 November" */
function dayAndMonth(time) {
    return sastParts(time, { day: 'numeric', month: 'long' });
}

/** "March 2028" */
function monthAndYear(time) {
    return sastParts(time, { month: 'long', year: 'numeric' });
}

function clone(value) {
    return JSON.parse(JSON.stringify(value));
}

/** Text from outside (titles, names) stays on its line */
function oneLine(text) {
    return String(text).replace(/\s+/g, ' ').trim();
}

// --- empty ledgers ---

function emptyLedger(source) {
    if (source === 'coffee') return { entries: 0, visitsByMonth: {}, longestGap: null };
    if (source === 'watching') return { entries: 0, episodesByMonth: {}, seriesFinished: 0, shows: {} };
    if (source === 'spotify') return { entries: 0, reign: null, longestReign: null, lastAtTop: {} };
    return { entries: 0 };
}

/** A ledger as read from disk, with anything missing filled in */
function normalise(source, ledger) {
    return { ...emptyLedger(source), ...(ledger && typeof ledger === 'object' ? clone(ledger) : {}) };
}

// --- coffee ---

/**
 * The portal has no visit history, so a visit is a rise in totalSiteVisits,
 * timed by lastVisitAt (when the run first saw it, within a day).
 */
function recordCoffee(ledger, before, after, now) {
    const remarks = [];
    const oldVisits = before && isCount(before.totalSiteVisits) ? before.totalSiteVisits : null;
    const newVisits = after && isCount(after.totalSiteVisits) ? after.totalSiteVisits : null;
    const visits = oldVisits !== null && newVisits !== null && newVisits > oldVisits ? newVisits - oldVisits : 0;

    if (visits > 0) {
        const visitAt = timeOf(after.lastVisitAt) || now;
        const month = monthKey(visitAt);
        const lastMonth = previousMonthKey(month);
        const thisMonthBefore = ledger.visitsByMonth[month] || 0;
        const thisMonth = thisMonthBefore + visits;
        ledger.visitsByMonth[month] = thisMonth;

        const previousVisitAt = timeOf(before.lastVisitAt);
        const gapDays = previousVisitAt !== null ? Math.floor((visitAt - previousVisitAt) / DAY_MS) : null;
        const record = gapDays !== null && (!ledger.longestGap || gapDays > ledger.longestGap.days);
        if (record) ledger.longestGap = { days: gapDays, endedAt: new Date(visitAt).toISOString() };

        if (record && gapDays >= NOTABLE_GAP_DAYS) {
            remarks.push(`The first visit in ${gapDays} days, the longest gap in my records.`);
        } else if (gapDays !== null && gapDays >= NOTABLE_GAP_DAYS) {
            remarks.push(`The first visit in ${gapDays} days.`);
        }
        if (visits > 1) remarks.push(`${plural(visits, 'visit')} since my last report.`);

        const lastMonthTotal = ledger.visitsByMonth[lastMonth] || 0;
        if (lastMonthTotal > 0 && thisMonthBefore <= lastMonthTotal && thisMonth > lastMonthTotal) {
            remarks.push(`That makes ${thisMonth} this month, already more than all of ${monthName(lastMonth)}.`);
        } else {
            remarks.push(`The ${ordinal(thisMonth)} visit this month.`);
        }
    }

    const trailers = [];
    const ledgerLine = [
        newVisits !== null && plural(newVisits, 'visit'),
        isCount(after && after.freeBeveragesRedeemed) && `${after.freeBeveragesRedeemed} free`,
        isCount(after && after.freeBeveragesAvailable) && `${after.freeBeveragesAvailable} in reserve`,
    ].filter(Boolean).join(', ');
    if (ledgerLine) trailers.push(['Ledger', ledgerLine]);
    if (isCount(after && after.currentBalance)) trailers.push(['Card', `${after.currentBalance}/10`]);
    return { remarks, trailers, resumed: visits > 0 };
}

// --- vida ---

/** The free Vidas my voucher app counted (vida-fetcher.js), per day */
function recordVida(ledger, before, after) {
    const sum = days => Object.values(days).reduce((total, count) => total + (isCount(count) ? count : 0), 0);
    const oldDays = (before && before.days) || {};
    const newDays = (after && after.days) || {};
    const added = sum(newDays) - sum(oldDays);

    const remarks = [];
    if (added > 0) {
        const month = Object.keys(newDays).sort().at(-1).slice(0, 7);
        const thisMonth = sum(Object.fromEntries(Object.entries(newDays).filter(([day]) => day.startsWith(month))));
        remarks.push(`${plural(thisMonth, 'free coffee')} in ${monthName(month)} so far.`);
    }
    return { remarks, trailers: [['Vida', `${sum(newDays)} free`]], resumed: added > 0 };
}

// --- watching ---

/** Where a show will be done at the rate seen since the ledger first saw it */
function forecast(memory, show, now) {
    if (!memory || !isCount(show.aired) || !isCount(show.watched) || show.watched >= show.aired) return null;
    const days = (now - timeOf(memory.firstSeenAt)) / DAY_MS;
    const progress = show.watched - memory.firstWatched;
    if (!(days >= PACE_MIN_DAYS) || progress < PACE_MIN_EPISODES) return null;
    const perDay = progress / days;
    return now + ((show.aired - show.watched) / perDay) * DAY_MS;
}

/**
 * Trakt reports progress per show, daily, for the few shows in progress, so
 * the ledger remembers every show it has seen: a show that drops out of the
 * list and comes back isn't counted twice. Episodes count in the month they
 * were watched (the show's lastWatchedAt).
 */
function recordWatching(ledger, before, after, now, context = {}) {
    const remarks = [];
    const shows = (after && Array.isArray(after.inProgress) ? after.inProgress : []).filter(show => show && show.traktId);
    let episodes = 0;

    const count = (n, at) => {
        if (!(n > 0)) return;
        episodes += n;
        const month = monthKey(timeOf(at) || now);
        ledger.episodesByMonth[month] = (ledger.episodesByMonth[month] || 0) + n;
    };

    // A series that moved from in progress to finished: its last episodes, then the count
    const finished = after && after.previous;
    const finishedBefore = before && before.previous;
    if (finished && finished.traktId && !(finishedBefore && finishedBefore.traktId === finished.traktId)) {
        const memory = ledger.shows[finished.traktId];
        if (memory && isCount(finished.episodes)) count(finished.episodes - memory.watched, finished.finishedAt);
        delete ledger.shows[finished.traktId];
        ledger.seriesFinished += 1;
        remarks.push(`The ${ordinal(ledger.seriesFinished)} series finished since I began keeping count.`);
    }

    let latest = null; // the show with the newest progress this report
    for (const show of shows) {
        if (!isCount(show.watched)) continue;
        const memory = ledger.shows[show.traktId];
        const progress = memory ? show.watched - memory.watched : show.watched;
        count(progress, show.lastWatchedAt);
        if (progress > 0 && (!latest || (timeOf(show.lastWatchedAt) || 0) > (timeOf(latest.lastWatchedAt) || 0))) latest = show;
        ledger.shows[show.traktId] = memory
            ? { ...memory, title: oneLine(show.title), watched: show.watched }
            : { title: oneLine(show.title), watched: show.watched, firstSeenAt: new Date(now).toISOString(), firstWatched: show.watched };
    }

    if (episodes >= BATCH_EPISODES) {
        const coffeeAt = timeOf(context.coffee && context.coffee.lastVisitAt);
        const dry = coffeeAt !== null && now - coffeeAt > NO_COFFEE_DAYS * DAY_MS;
        remarks.push(`${plural(episodes, 'episode')} since my last report${dry ? `, and no coffee since ${dayAndMonth(coffeeAt)}` : ''}.`);
    }

    if (latest) {
        const done = forecast(ledger.shows[latest.traktId], latest, now);
        if (done) remarks.push(`At the present rate, ${oneLine(latest.title)} concludes in ${monthAndYear(done)}. I have pencilled it in.`);
    }

    const month = monthKey(now);
    if (episodes > 0 && ledger.episodesByMonth[month]) {
        remarks.push(`${plural(ledger.episodesByMonth[month], 'episode')} this month so far.`);
    }

    const trailers = shows
        .filter(show => isCount(show.watched) && isCount(show.aired))
        .map(show => ['Watching', `${oneLine(show.title)} ${show.watched}/${show.aired}`]);
    return { remarks, trailers, resumed: episodes > 0 || newestFilmAt(after) > newestFilmAt(before) };
}

/** When the newest film in a watching report was watched, or -Infinity */
function newestFilmAt(watching) {
    const movies = watching && Array.isArray(watching.movies) ? watching.movies : [];
    return Math.max(-Infinity, ...movies.map(movie => movie && timeOf(movie.watchedAt)).filter(time => typeof time === 'number'));
}

// --- sponsors ---

function patronCoffees(data) {
    const sponsors = data && Array.isArray(data.sponsors) ? data.sponsors : [];
    return sponsors.reduce((sum, sponsor) => sum + (isCount(sponsor && sponsor.coffees) ? sponsor.coffees : 0), 0);
}

function recordSponsors(ledger, before, after, now, context = {}) {
    const remarks = [];
    const was = patronCoffees(before);
    const is = patronCoffees(after);
    const card = context.coffee && context.coffee.freeBeveragesRedeemed;

    if (is > was) {
        if (isCount(card) && is > card && was <= card) {
            remarks.push('Patrons have now stood you more coffees than the loyalty card has given away. I make no comment.');
        } else {
            remarks.push(`That makes ${plural(is, 'coffee')} from patrons in all.`);
        }
    }

    const patrons = after && Array.isArray(after.sponsors) ? after.sponsors.length : 0;
    return { remarks, trailers: [['Patrons', `${patrons}, ${plural(is, 'coffee')} stood`]] };
}

// --- spotify ---

function artistNames(data) {
    const artists = data && Array.isArray(data.topArtists) ? data.topArtists : [];
    return artists.filter(artist => artist && typeof artist.name === 'string').map(artist => oneLine(artist.name));
}

/** "A", "A and B", "A, B and C" */
function listNames(names) {
    return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
}

/**
 * Spotify gives the top artists of roughly the last four weeks, once a week.
 * The ledger remembers who holds the top spot and since when (dated by the
 * report that first saw them there), the longest such run, and when each
 * artist was last seen at the top. The subject already says who took the top
 * spot from whom, so the remarks don't repeat it.
 */
function recordSpotify(ledger, before, after, now) {
    const remarks = [];
    const top = artistNames(after)[0] || null;
    const hadRecords = ledger.entries > 1; // record() has already counted this entry
    const nowIso = new Date(now).toISOString();

    if (top) {
        const reign = ledger.reign;
        if (reign && reign.artist === top) {
            const since = timeOf(reign.since) || now;
            const days = Math.floor((now - since) / DAY_MS);
            const best = ledger.longestReign;
            if (best && best.since !== reign.since && days > best.days) {
                remarks.push(`At the top since ${dayAndMonth(since)}, the longest run in my records.`);
            } else if (days >= REIGN_NOTE_DAYS) {
                remarks.push(`At the top since ${dayAndMonth(since)}.`);
            }
            if (!best || days > best.days) ledger.longestReign = { artist: top, since: reign.since, days };
        } else {
            const last = timeOf(ledger.lastAtTop[top]);
            if (last !== null) {
                const when = now - last > DATE_WITH_YEAR_DAYS * DAY_MS ? `in ${monthAndYear(last)}` : `on ${dayAndMonth(last)}`;
                remarks.push(`Back at the top, last seen there ${when}.`);
            } else if (hadRecords) {
                remarks.push('New to the top spot, in my records.');
            }
            ledger.reign = { artist: top, since: nowIso };
        }
        ledger.lastAtTop[top] = nowIso;
    }

    const known = artistNames(before);
    if (known.length) {
        const newNames = artistNames(after).filter(name => name !== top && !known.includes(name));
        if (newNames.length === 1) remarks.push(`${newNames[0]} is new to the top five.`);
        else if (newNames.length > 1) remarks.push(`New to the top five: ${listNames(newNames)}.`);
    }

    const trailers = [];
    if (top) trailers.push(['Top artist', top]);
    const track = after && Array.isArray(after.topTracks) && after.topTracks[0];
    if (track && typeof track.name === 'string') {
        trailers.push(['Top track', typeof track.artist === 'string' ? `${track.name} by ${track.artist}` : track.name]);
    }
    return { remarks, trailers };
}

// --- strava ---

const DISTANCE_LABELS = { '5k': '5K', '10k': '10K', half_marathon: 'half marathon', marathon: 'marathon' };

/** "3 November", or "March 2027" when it's long ago */
function sinceWhen(time, now) {
    return now - time > DATE_WITH_YEAR_DAYS * DAY_MS ? monthAndYear(time) : dayAndMonth(time);
}

/**
 * The Strava file is only written when the bests or the counts change. The
 * subject already names a new best, so the remarks say how long the old one
 * stood, and mention a return after a long spell without a change.
 */
function recordStrava(ledger, before, after, now) {
    const remarks = [];
    const was = (before && before.personalBests) || {};
    const is = (after && after.personalBests) || {};

    const lastChange = before ? timeOf(before.lastUpdated) : null;
    if (lastChange !== null && now - lastChange >= RUN_GAP_DAYS * DAY_MS) {
        remarks.push(`The first entry in the running log since ${sinceWhen(lastChange, now)}.`);
    }

    for (const [key, pb] of Object.entries(is)) {
        const old = was[key];
        const stood = old && timeOf(old.start_date);
        if (pb && old && pb.normalized_time < old.normalized_time && stood !== null) {
            remarks.push(`The old ${DISTANCE_LABELS[key] || key} best had stood since ${sinceWhen(stood, now)}.`);
        }
    }

    const trailers = [];
    const bests = Object.entries(is).filter(([, pb]) => pb && typeof pb.formatted_time === 'string');
    if (bests.length) trailers.push(['Bests', bests.map(([key, pb]) => `${DISTANCE_LABELS[key] || key} ${pb.formatted_time}`).join(', ')]);
    const counts = Object.entries((after && after.completedCounts) || {}).filter(([, count]) => isCount(count));
    if (counts.length) trailers.push(['Runs', counts.map(([key, count]) => `${DISTANCE_LABELS[key] || key} ${count}`).join(', ')]);
    return { remarks, trailers };
}

// --- the entry ---

const RECORDERS = { coffee: recordCoffee, vida: recordVida, watching: recordWatching, sponsors: recordSponsors, spotify: recordSpotify, strava: recordStrava };

/**
 * One entry in the ledger: the updated ledger and the full commit message.
 * `context.entriesElsewhere` is the other sources' entry counts, so the entry
 * number runs across all of Alfred's commits. `context.quietNotice` is the
 * number of an open quiet-week notice (quiet-week.js): a coffee, an episode or
 * a film ends the quiet spell, so the commit closes it. Pure: nothing is read or written.
 */
function record(source, { ledger, before, after, now, subject, context = {} }) {
    const next = normalise(source, ledger);
    next.entries += 1;
    // So the next subject doesn't repeat this one's remark (alfred-voice.js),
    // and so his profile can quote his latest remark across the sources
    next.lastSubject = oneLine(subject);
    next.lastEntryAt = new Date(now).toISOString();
    const entry = next.entries + (context.entriesElsewhere || 0);

    const { remarks, trailers, resumed } = RECORDERS[source](next, before || null, after || null, now, context);
    if (entry % ENTRY_MILESTONE === 0) remarks.unshift(`My ${ordinal(entry)} entry in this log, sir. I keep a copy.`);
    trailers.push(['Entry', String(entry)]);

    const closes = resumed && Number.isInteger(context.quietNotice) && context.quietNotice > 0 ? context.quietNotice : null;
    const said = closes
        ? [...remarks.slice(0, MAX_REMARKS - 1), 'Normal service resumes, sir.']
        : remarks.slice(0, MAX_REMARKS);
    return { ledger: next, message: composeMessage(subject, said, trailers, closes) };
}

/** Subject, the remarks as one paragraph, a closing line if any, then the trailers */
function composeMessage(subject, remarks, trailers, closes = null) {
    const parts = [oneLine(subject)];
    if (remarks.length) parts.push(remarks.join(' '));
    if (closes) parts.push(`Closes #${closes}`);
    if (trailers.length) parts.push(trailers.map(([key, value]) => `${key}: ${oneLine(value)}`).join('\n'));
    return parts.join('\n\n') + '\n';
}

// --- reading and writing ---

function readJson(file) {
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
    } catch (e) {
        return null;
    }
}

function readCommitted(relativePath) {
    try {
        const raw = execSync(`git show HEAD:${relativePath}`, { cwd: ROOT, encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] });
        return JSON.parse(raw.replace(/^﻿/, ''));
    } catch (e) {
        return null; // a new file
    }
}

function ledgerPath(source) {
    return path.join(LEDGER_DIR, `${source}.json`);
}

function main(source, subject) {
    if (!RECORDERS[source]) throw new Error(`Unknown source "${source}". Use one of: ${Object.keys(SOURCES).join(', ')}`);
    if (!subject) throw new Error('No subject given');

    const entriesElsewhere = Object.keys(SOURCES)
        .filter(other => other !== source)
        .reduce((sum, other) => sum + (normalise(other, readJson(ledgerPath(other))).entries || 0), 0);

    const { ledger, message } = record(source, {
        ledger: readJson(ledgerPath(source)),
        before: readCommitted(SOURCES[source]),
        after: readJson(path.join(ROOT, SOURCES[source])),
        now: Date.now(),
        subject,
        context: {
            entriesElsewhere,
            coffee: withLastCoffee(readJson(path.join(ROOT, SOURCES.coffee)), readJson(path.join(ROOT, SOURCES.vida))),
            quietNotice: Number(process.env.QUIET_NOTICE) || null, // from quiet-week.js open-notice
        },
    });

    // Last, so a failure above leaves the ledger untouched
    fs.mkdirSync(LEDGER_DIR, { recursive: true });
    fs.writeFileSync(ledgerPath(source), JSON.stringify(ledger, null, 2) + '\n');
    process.stdout.write(message);
}

if (require.main === module) {
    try {
        main(process.argv[2], process.argv[3]);
    } catch (error) {
        console.error(`The ledger could not be written: ${error.message}`);
        process.exit(1);
    }
}

module.exports = { record, recordCoffee, recordWatching, recordSponsors, recordSpotify, recordStrava, composeMessage, emptyLedger, normalise, ordinal, monthKey };
