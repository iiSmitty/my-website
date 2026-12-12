/**
 * Saves my running personal bests and completed-distance counts from Strava
 * to data/strava-pbs.json, for the Strava PBs page.
 *
 * The file is only written when the bests or the counts change, so a day
 * without a run makes no commit. Alfred commits the result, so this also
 * prints an in-character commit message and passes it to the workflow as the
 * step output `message`.
 *
 * No dependencies: Node's built-in fetch does the talking.
 */

const fs = require('fs');
const path = require('path');
const { lastSaid, subject } = require('./alfred-voice.js');

const DATA_PATH = path.join(__dirname, '..', '..', 'data', 'strava-pbs.json');
const TOKEN_ENDPOINT = 'https://www.strava.com/oauth/token';
const API = 'https://www.strava.com/api/v3';
const REQUEST_TIMEOUT_MS = 15000;

// Standard running distances in meters - simplified to only what we need
const standardDistances = {
  '5k': 5000,
  '10k': 10000,
  'half_marathon': 21097.5
};

// Tolerance range (in meters) for identifying activities at standard distances
const distanceTolerance = {
  '5k': 300,       // ±300m for 5K
  '10k': 600,      // ±600m for 10K
  'half_marathon': 1200  // ±1200m for half marathon
};

// Helper function to format time for logging
function formatTime(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = Math.floor(seconds % 60);

  return hours > 0
      ? `${hours}:${minutes.toString().padStart(2, '0')}:${remainingSeconds.toString().padStart(2, '0')}`
      : `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
}

// --- Strava ---------------------------------------------------------------------------

/**
 * A failure that retrying won't fix, such as missing credentials or a
 * refresh token Strava no longer accepts. The workflow only retries other
 * failures: a 5xx, a 429, a timeout or a dropped connection.
 */
class NoRetryError extends Error {}
const NO_RETRY_EXIT_CODE = 2;

/**
 * Whether Strava refused us outright. 400 and 401 from the token endpoint
 * mean a revoked refresh token or a bad client; 401 and 403 from the API mean
 * a token without the activity:read_all scope. A 429 or a 5xx is worth retrying.
 */
function isRefusal(url, status) {
  if (url === TOKEN_ENDPOINT) return status === 400 || status === 401;
  return status === 401 || status === 403;
}

async function stravaJson(url, options = {}) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  const text = await response.text();
  if (!response.ok) {
    const detail = `${url.split('?')[0]}: HTTP ${response.status} ${text.replace(/\s+/g, ' ').slice(0, 200)}`;
    throw isRefusal(url, response.status) ? new NoRetryError(`Strava refused, not retrying: ${detail}`) : new Error(detail);
  }
  return JSON.parse(text);
}

async function getAccessToken({ clientId, clientSecret, refreshToken }) {
  const data = await stravaJson(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token'
    }).toString()
  });
  return data.access_token;
}

async function fetchActivities(accessToken, perPage = 200, maxPages = 30) {
  const allActivities = [];
  for (let page = 1; page <= maxPages; page++) {
    console.log(`Fetching page ${page} of activities...`);
    const params = new URLSearchParams({ per_page: String(perPage), page: String(page) });
    const activities = await stravaJson(`${API}/athlete/activities?${params}`, {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    allActivities.push(...activities);

    // A short page is the last one
    if (activities.length < perPage) break;
    // A short pause between pages, to stay inside Strava's rate limits
    await new Promise(resolve => setTimeout(resolve, 1000));
  }

  console.log(`Fetched a total of ${allActivities.length} activities`);
  return allActivities;
}

function isRunningActivity(activity) {
  return activity.type === 'Run' || activity.type === 'Trail Run';
}

function countCompletedDistances(activities) {
  // Filter only running activities
  const runningActivities = activities.filter(isRunningActivity);
  console.log(`Total running activities for counting: ${runningActivities.length}`);

  // Initialize counters
  const completedCounts = {
    '5k': 0,
    '10k': 0,
    'half_marathon': 0,
    'marathon': 0
  };

  // Track uncategorized runs
  let uncategorizedRuns = [];
  let zeroDistanceRuns = 0;

  // Define distance thresholds (in meters)
  const distanceThresholds = {
    '5k': { min: 4700, target: 5000, max: 9499 },         // 5K range
    '10k': { min: 9500, target: 10000, max: 19999 },      // 10K range
    'half_marathon': { min: 20000, target: 21097.5, max: 39999 }, // Half-marathon range
    'marathon': { min: 40000, target: 42195, max: Infinity }  // Marathon and above
  };

  // Count activities, placing each in best matching category
  runningActivities.forEach(activity => {
    // Skip activities with no distance data
    if (!activity.distance || activity.distance <= 0) {
      zeroDistanceRuns++;
      return;
    }

    // Find the appropriate category for this activity
    let bestMatch = null;

    // Check which distance category this activity belongs to
    for (const [distanceKey, threshold] of Object.entries(distanceThresholds)) {
      if (activity.distance >= threshold.min && activity.distance < threshold.max) {
        bestMatch = distanceKey;
        break; // Stop at the first matching category (ordered from shortest to longest)
      }
    }

    // If we found a matching category, increment its counter
    if (bestMatch) {
      completedCounts[bestMatch]++;
    } else {
      // Track activities that don't match any category
      uncategorizedRuns.push({
        name: activity.name || "Unnamed activity",
        distance: activity.distance,
        type: activity.type,
        id: activity.id
      });
    }
  });

  // Calculate total categorized runs
  const totalCategorized = Object.values(completedCounts).reduce((sum, count) => sum + count, 0);

  console.log("Completed Runs Summary:");
  Object.entries(completedCounts).forEach(([distance, count]) => {
    console.log(`${distance}: ${count}`);
  });
  console.log(`Total categorized: ${totalCategorized}`);
  console.log(`Zero distance runs: ${zeroDistanceRuns}`);
  console.log(`Uncategorized runs: ${uncategorizedRuns.length}`);

  if (uncategorizedRuns.length > 0) {
    console.log("Sample of uncategorized runs:");
    uncategorizedRuns.slice(0, 5).forEach(run => {
      console.log(`  ${run.name}: ${run.distance}m (${run.type})`);
    });

    // Show distribution of uncategorized runs
    const distanceBuckets = {
      "< 1km": 0,
      "1-2km": 0,
      "2-3km": 0,
      "3-4km": 0,
      "4-4.7km": 0,
      "Other": 0
    };

    uncategorizedRuns.forEach(run => {
      const distance = run.distance;
      if (distance < 1000) distanceBuckets["< 1km"]++;
      else if (distance < 2000) distanceBuckets["1-2km"]++;
      else if (distance < 3000) distanceBuckets["2-3km"]++;
      else if (distance < 4000) distanceBuckets["3-4km"]++;
      else if (distance < 4700) distanceBuckets["4-4.7km"]++;
      else distanceBuckets["Other"]++;
    });

    console.log("Distribution of uncategorized runs:");
    Object.entries(distanceBuckets).forEach(([range, count]) => {
      console.log(`  ${range}: ${count}`);
    });
  }

  return completedCounts;
}

async function fetchDetailedActivity(accessToken, activityId) {
  try {
    console.log(`Fetching detailed activity ${activityId}...`);
    return await stravaJson(`${API}/activities/${activityId}?include_all_efforts=true`, {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
  } catch (error) {
    if (error instanceof NoRetryError) throw error;
    console.error(`Error fetching detailed activity ${activityId}:`, error.message);
    return null;
  }
}

// Find PRs using Strava's best efforts data
async function findPersonalBests(activities, accessToken) {
  // Filter only running activities
  const runningActivities = activities.filter(isRunningActivity);
  console.log(`Found ${runningActivities.length} running activities to check for best efforts`);

  // Initialize structure to store best efforts
  const personalBests = {};

  // Map effort names as they appear in Strava to our standardized keys
  const effortNameMap = {
    '5k': '5k',
    '5K': '5k',
    '10k': '10k',
    '10K': '10k',
    'Half-Marathon': 'half_marathon'
  };

  // Set of target distances we're looking for
  const targetDistances = new Set(Object.keys(effortNameMap));
  console.log(`Looking for PRs for these distances: ${Array.from(targetDistances).join(', ')}`);

  // Start with most recent activities (most likely to contain PRs)
  const sortedActivities = [...runningActivities].sort(
      (a, b) => new Date(b.start_date) - new Date(a.start_date)
  );

  // Take the top 30 most recent activities - adjust as needed
  const recentActivities = sortedActivities.slice(0, 30);

  console.log(`Analyzing ${recentActivities.length} most recent activities for best efforts...`);

  // Track which distances we've found PRs for
  const foundDistances = new Set();

  // Process activities until we've found all the PRs we're looking for
  for (const activity of recentActivities) {
    if (targetDistances.size === foundDistances.size) {
      console.log("Found all target PRs, stopping search");
      break;
    }

    console.log(`Checking activity ${activity.name} (${activity.id}) from ${new Date(activity.start_date).toLocaleDateString()} for best efforts...`);
    const detailedActivity = await fetchDetailedActivity(accessToken, activity.id);

    if (!detailedActivity || !detailedActivity.best_efforts || detailedActivity.best_efforts.length === 0) {
      console.log(`No best efforts found for activity ${activity.id}`);
      continue;
    }

    console.log(`Found ${detailedActivity.best_efforts.length} best efforts in activity`);

    for (const effort of detailedActivity.best_efforts) {
      // Skip if this isn't a standard distance we're tracking
      // Using case-insensitive comparison
      if (!targetDistances.has(effort.name) &&
          !Array.from(targetDistances).some(dist => dist.toLowerCase() === effort.name.toLowerCase()))
        continue;

      // Get the normalized key for this effort
      const normalizedEffortName = effort.name.toLowerCase();

      // Skip if we already found this distance
      if (Array.from(foundDistances).some(d => d.toLowerCase() === normalizedEffortName))
        continue;

      // Check if this is a PR (pr_rank of 1)
      if (effort.pr_rank === 1) {
        // Find the matching key ignoring case
        const matchingKey = Array.from(targetDistances).find(
            key => key.toLowerCase() === effort.name.toLowerCase()
        );
        const ourKey = effortNameMap[matchingKey] || effortNameMap[effort.name];

        console.log(`Found PR for ${effort.name} (${ourKey}): ${formatTime(effort.elapsed_time)}`);

        // Calculate pace
        const pacePerKm = effort.elapsed_time / (effort.distance / 1000);
        const paceMinutes = Math.floor(pacePerKm / 60);
        const paceRemainingSeconds = Math.round(pacePerKm % 60);

        personalBests[ourKey] = {
          id: activity.id,
          name: activity.name,
          start_date: activity.start_date,
          elapsed_time: effort.elapsed_time,
          distance: effort.distance,
          normalized_time: effort.elapsed_time,
          pace_per_km: Math.round(pacePerKm * 10) / 10,
          formatted_time: formatTime(effort.elapsed_time),
          formatted_pace: `${paceMinutes}:${paceRemainingSeconds.toString().padStart(2, '0')}/km`,
          strava_url: `https://www.strava.com/activities/${activity.id}`,
          display_name: getDisplayName(ourKey)
        };

        foundDistances.add(effort.name);
      } else {
        console.log(`Found effort for ${effort.name} but it's not a PR (rank: ${effort.pr_rank})`);
      }
    }
  }

  // Log final PRs found
  console.log("\nBest Efforts PRs found:");
  Object.keys(standardDistances).forEach(distance => {
    if (personalBests[distance]) {
      console.log(`${getDisplayName(distance)}: ${personalBests[distance].formatted_time}`);
    } else {
      console.log(`${getDisplayName(distance)}: Not found via best efforts`);
    }
  });

  return personalBests;
}

async function findCalculatedPersonalBests(activities) {
  // Filter only running activities
  const runningActivities = activities.filter(isRunningActivity);
  console.log(`Found ${runningActivities.length} running activities for calculating PRs`);

  // Initialize structure for storing PRs
  const personalBests = {};

  // Process each activity to find best times for each standard distance
  runningActivities.forEach(activity => {
    // Skip activities with invalid data
    if (!activity.distance || activity.distance <= 0 || !activity.elapsed_time || activity.elapsed_time <= 0) {
      return;
    }

    // Check each standard distance
    Object.entries(standardDistances).forEach(([distanceKey, distanceValue]) => {
      const minDistance = distanceValue - distanceTolerance[distanceKey];
      const maxDistance = distanceValue + distanceTolerance[distanceKey];

      if (activity.distance >= minDistance && activity.distance <= maxDistance) {
        // Calculate normalized time
        const pacePerMeter = activity.elapsed_time / activity.distance;
        const normalizedTime = Math.round(pacePerMeter * distanceValue);

        // If this is faster than current best (or we haven't found one yet)
        if (!personalBests[distanceKey] || normalizedTime < personalBests[distanceKey].normalized_time) {
          // Calculate pace
          const pacePerKm = Math.round((normalizedTime / (distanceValue / 1000)) * 10) / 10;
          const paceMinutes = Math.floor(pacePerKm / 60);
          const paceRemainingSeconds = Math.round(pacePerKm % 60);

          personalBests[distanceKey] = {
            id: activity.id,
            name: activity.name,
            start_date: activity.start_date,
            elapsed_time: activity.elapsed_time,
            distance: activity.distance,
            normalized_time: normalizedTime,
            pace_per_km: pacePerKm,
            formatted_time: formatTime(normalizedTime),
            formatted_pace: `${paceMinutes}:${paceRemainingSeconds.toString().padStart(2, '0')}/km`,
            strava_url: `https://www.strava.com/activities/${activity.id}`,
            display_name: getDisplayName(distanceKey)
          };
        }
      }
    });
  });

  // Manual correction for known activity with timing discrepancy
  if (personalBests['5k'] && personalBests['5k'].id === 14003519637) {
    console.log("Applying manual correction for 5K time (DURBAC TT)");
    personalBests['5k'].normalized_time = 1259; // 20:59 in seconds
    personalBests['5k'].formatted_time = "20:59";

    // Recalculate pace
    const pacePerKm = 1259 / 5;
    const paceMinutes = Math.floor(pacePerKm / 60);
    const paceRemainingSeconds = Math.round(pacePerKm % 60);
    personalBests['5k'].pace_per_km = Math.round(pacePerKm * 10) / 10;
    personalBests['5k'].formatted_pace = `${paceMinutes}:${paceRemainingSeconds.toString().padStart(2, '0')}/km`;
  }

  // Log results
  console.log("\nCalculated PRs found:");
  Object.keys(standardDistances).forEach(distance => {
    if (personalBests[distance]) {
      console.log(`${getDisplayName(distance)}: ${personalBests[distance].formatted_time}`);
    } else {
      console.log(`${getDisplayName(distance)}: Not found by calculation`);
    }
  });

  return personalBests;
}

// Best efforts first, then the calculated fallback for any distance they miss,
// in the order the page shows them
async function findAllPersonalBests(activities, accessToken) {
  console.log('Finding personal bests using Strava best efforts...');
  const personalBests = await findPersonalBests(activities, accessToken);

  const missingDistances = Object.keys(standardDistances).filter(distance => !personalBests[distance]);
  if (missingDistances.length > 0) {
    console.log(`\nCouldn't find PRs for these distances using best efforts: ${missingDistances.join(', ')}`);
    console.log('Falling back to calculated PRs for these distances...');
    const calculatedPRs = await findCalculatedPersonalBests(activities);
    missingDistances.forEach(distance => {
      if (calculatedPRs[distance]) {
        console.log(`Using calculated PR for ${distance}: ${calculatedPRs[distance].formatted_time}`);
        personalBests[distance] = calculatedPRs[distance];
      }
    });
  }

  const sorted = {};
  Object.keys(standardDistances).forEach(distance => {
    if (personalBests[distance]) sorted[distance] = personalBests[distance];
  });
  return sorted;
}

// --- Alfred's commit message ----------------------------------------------------------

const DISTANCE_LABELS = { '5k': '5K', '10k': '10K', 'half_marathon': 'half marathon' };

// Alfred's remarks (alfred-voice.js picks one)
const REMARKS = {
  newBest: {
    lines: [
      'Shall I have the trophy cabinet dusted, sir?',
      'I shall amend the record books, sir.',
      'Quicker than the post, sir.',
      'I had scarcely put the kettle on, sir.'
    ],
    nods: [
      'Why do we run, sir? So that we can come back faster.'
    ]
  },
  run: {
    lines: [
      'Duly noted in the running log, sir.',
      'Your shoes are by the door, sir. Drying.',
      'Another one for the log, sir.',
      'I have put the kettle on, sir.'
    ],
    nods: [
      'Some men just want to watch the splits burn, sir.'
    ]
  },
  updated: {
    lines: [
      'The records are corrected, sir.',
      'A small amendment, sir.'
    ]
  },
  filed: {
    lines: [
      'All in order, sir.',
      'Nothing further to report, sir.'
    ]
  }
};

function totalRuns(data) {
  const counts = (data && data.completedCounts) || {};
  return Object.values(counts).reduce((sum, count) => sum + (Number.isInteger(count) ? count : 0), 0);
}

/** The distances whose best got faster, as { label: '5K', time: '20:41' } */
function fasterBests(before, after) {
  const was = (before && before.personalBests) || {};
  return Object.entries(after.personalBests || {})
    .filter(([key, pb]) => !was[key] || pb.normalized_time < was[key].normalized_time)
    .map(([key, pb]) => ({ label: DISTANCE_LABELS[key] || key, time: pb.formatted_time }));
}

/** Whether the bests and counts are as stored, so there is nothing to save */
function sameRunningData(stored, next) {
  return Boolean(stored) &&
    JSON.stringify(stored.personalBests) === JSON.stringify(next.personalBests) &&
    JSON.stringify(stored.completedCounts) === JSON.stringify(next.completedCounts);
}

/**
 * An in-character commit message for what changed. `lastSaid` is Alfred's
 * last subject for Strava (his ledger keeps it), so he doesn't repeat a
 * remark. Only called when something did change.
 */
function describeChange(before, after, lastSaid = '') {
  const choice = { seed: `strava:${totalRuns(after)}:${after.lastUpdated || ''}`, lastSaid };

  if (!before) {
    return subject('🏃', 'The running log is filed', { ...choice, pool: REMARKS.filed });
  }
  const bests = fasterBests(before, after);
  if (bests.length === 1) {
    return subject('🏃', `New ${bests[0].label} best: ${bests[0].time}`, { ...choice, pool: REMARKS.newBest });
  }
  if (bests.length > 1) {
    const named = bests.map(({ label, time }) => `${label} ${time}`);
    return subject('🏃', `New bests: ${named.slice(0, -1).join(', ')} and ${named[named.length - 1]}`, { ...choice, pool: REMARKS.newBest });
  }
  const runs = totalRuns(after) - totalRuns(before);
  if (runs > 0) {
    return subject('🏃', runs === 1 ? 'Run logged' : `${runs} runs logged`, { ...choice, pool: REMARKS.run });
  }
  return subject('🏃', 'The running log is updated', { ...choice, pool: REMARKS.updated });
}

// --- Main -----------------------------------------------------------------------------

function readStored() {
  try {
    return JSON.parse(fs.readFileSync(DATA_PATH, 'utf8').replace(/^﻿/, ''));
  } catch (e) {
    return null; // first run
  }
}

async function main() {
  const credentials = {
    clientId: process.env.STRAVA_CLIENT_ID,
    clientSecret: process.env.STRAVA_CLIENT_SECRET,
    refreshToken: process.env.STRAVA_REFRESH_TOKEN
  };
  if (!credentials.clientId || !credentials.clientSecret || !credentials.refreshToken) {
    throw new NoRetryError('Missing required environment variables: STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET, STRAVA_REFRESH_TOKEN');
  }

  const stored = readStored();
  const accessToken = await getAccessToken(credentials);
  const activities = await fetchActivities(accessToken);

  const personalBests = await findAllPersonalBests(activities, accessToken);
  console.log('Counting completed distances...');
  const completedCounts = countCompletedDistances(activities);

  // The same data next time would fail the same way, so retrying won't help
  if (!validatePRs(personalBests)) throw new NoRetryError('Not saving: some personal bests look invalid');

  if (sameRunningData(stored, { personalBests, completedCounts })) {
    console.log('The bests and counts are unchanged; nothing to save');
    return;
  }

  // Anything else already in the file is kept
  const next = { ...(stored || {}), personalBests, completedCounts, lastUpdated: new Date().toISOString() };
  const message = describeChange(stored, next, lastSaid('strava'));

  fs.writeFileSync(DATA_PATH, JSON.stringify(next, null, 2) + '\n');
  console.log('Personal bests data updated successfully');
  console.log(message);
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `message=${message}\n`);
  }
}

// Helper function to get display name for a distance
function getDisplayName(distanceKey) {
  const displayNames = {
    '5k': '5 Kilometers',
    '10k': '10 Kilometers',
    'half_marathon': 'Half Marathon'
  };
  return displayNames[distanceKey] || distanceKey;
}

// Validate PRs before saving to file
function validatePRs(personalBests) {
  console.log("\nValidating PRs before saving...");
  let hasInvalidPRs = false;

  Object.entries(personalBests).forEach(([key, pr]) => {
    if (!pr || !pr.normalized_time || pr.normalized_time <= 0 || pr.formatted_time === "0:00") {
      console.error(`ERROR: Invalid ${key} PR detected: ${pr ? pr.formatted_time : 'undefined'}`);
      hasInvalidPRs = true;
    } else {
      console.log(`✓ Valid ${key} PR: ${pr.formatted_time}`);
    }
  });

  if (hasInvalidPRs) {
    console.error("WARNING: Some PRs appear to be invalid. Check the data before proceeding.");
  } else {
    console.log("All PRs validated successfully!");
  }

  return !hasInvalidPRs;
}

if (require.main === module) {
  main().catch(error => {
    console.error(error.message);
    process.exit(error instanceof NoRetryError ? NO_RETRY_EXIT_CODE : 1);
  });
}

module.exports = {
  NoRetryError, REMARKS, countCompletedDistances, describeChange, findCalculatedPersonalBests,
  isRefusal, sameRunningData, stravaJson
};
