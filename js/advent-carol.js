// STILLENAG.MID: "Stille Nag" (Silent Night), for window 24 of the Advent
// calendar. Franz Gruber's melody from 1818, in the public domain, as it's
// usually sung now, for a music box.
//
// There's no recording: the notes are below and the Web Audio API plays them,
// so there's nothing to download but this file. advent.js loads it the first
// time Play is pressed. It never plays by itself, it's quiet, and it stops
// the moment Stop is pressed or the calendar closes.

// One verse: twelve bars of 6/8. Notes are written in C with their length in
// quavers, so each line of a bar adds up to six.
//   melody    the tune
//   second    a voice under it, mostly in thirds and sixths ('-' is a rest)
//   harmony   broken chords, one note to a quaver
const ADVENT_CAROL_BARS = [
    // Silent night, holy night
    { melody: 'G4 1.5 A4 .5 G4 1 E4 3', second: 'E4 1.5 F4 .5 E4 1 C4 3', harmony: 'C3 G3 C4 E4 C4 G3' },
    { melody: 'G4 1.5 A4 .5 G4 1 E4 3', second: 'E4 1.5 F4 .5 E4 1 C4 3', harmony: 'C3 G3 C4 E4 C4 G3' },
    // All is calm, all is bright
    { melody: 'D5 2 D5 1 B4 3', second: 'F4 2 F4 1 D4 3', harmony: 'G2 D3 G3 B3 G3 D3' },
    { melody: 'C5 2 C5 1 G4 3', second: 'E4 2 E4 1 E4 3', harmony: 'C3 G3 C4 E4 C4 G3' },
    // Round yon virgin mother and child
    { melody: 'A4 2 A4 1 C5 1.5 B4 .5 A4 1', second: 'F4 2 F4 1 A4 1.5 G4 .5 F4 1', harmony: 'F2 C3 F3 A3 F3 C3' },
    { melody: 'G4 1.5 A4 .5 G4 1 E4 3', second: 'E4 1.5 F4 .5 E4 1 C4 3', harmony: 'C3 G3 C4 E4 C4 G3' },
    // Holy infant so tender and mild
    { melody: 'A4 2 A4 1 C5 1.5 B4 .5 A4 1', second: 'F4 2 F4 1 A4 1.5 G4 .5 F4 1', harmony: 'F2 C3 F3 A3 F3 C3' },
    { melody: 'G4 1.5 A4 .5 G4 1 E4 3', second: 'E4 1.5 F4 .5 E4 1 C4 3', harmony: 'C3 G3 C4 E4 C4 G3' },
    // Sleep in heavenly peace
    { melody: 'D5 2 D5 1 F5 1.5 D5 .5 B4 1', second: 'B4 2 B4 1 D5 1.5 B4 .5 G4 1', harmony: 'G2 D3 G3 B3 G3 F3' },
    { melody: 'C5 3 E5 3', second: 'E4 3 G4 3', harmony: 'C3 G3 C4 E4 C4 G3' },
    // Sleep in heavenly peace
    { melody: 'C5 1 G4 1 E4 1 G4 1.5 F4 .5 D4 1', second: 'E4 1 E4 1 C4 1 - 3', harmony: 'C3 G3 C4 G2 D3 F3' },
    { melody: 'C4 6', second: '- 6', harmony: 'C3 E3 G3 C4 E4 G4' }
];

// It's played in B flat, as it's usually sung, an octave up for a music box
const ADVENT_CAROL_TRANSPOSE = 10;
// A quaver, in seconds. The last two bars slow down.
const ADVENT_CAROL_QUAVER = 0.52;
const ADVENT_CAROL_RITARDANDO = { 10: 1.12, 11: 1.35 };
// The last chord rings for this long after its bar
const ADVENT_CAROL_RING = 1.2;
const ADVENT_CAROL_VOLUME = 0.3;

// How loud each part is, and how long its notes ring at most, in seconds
const ADVENT_CAROL_PARTS = {
    melody: { level: 0.5, ring: 2.6 },
    second: { level: 0.2, ring: 2.2 },
    harmony: { level: 0.17, ring: 1.8 }
};

// A music box's tooth: the note, and quieter, shorter overtones
const ADVENT_CAROL_PARTIALS = [[1, 1, 1], [2, 0.22, 0.5], [4, 0.1, 0.22]];

const ADVENT_CAROL_SEMITONES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** 'A4' to 440, before transposing */
function adventCarolFrequency(name, transpose = ADVENT_CAROL_TRANSPOSE) {
    const midi = 12 * (Number(name[1]) + 1) + ADVENT_CAROL_SEMITONES[name[0]] + transpose;
    return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Every note as { part, name, at, length }, in seconds, and how long it all takes */
function adventCarolScore() {
    const notes = [];
    let barAt = 0;
    ADVENT_CAROL_BARS.forEach((bar, index) => {
        const quaver = ADVENT_CAROL_QUAVER * (ADVENT_CAROL_RITARDANDO[index] || 1);
        const add = (part, name, start, quavers) => {
            if (name !== '-') notes.push({ part, name, at: barAt + start * quaver, length: quavers * quaver });
        };
        ['melody', 'second'].forEach(part => {
            const tokens = bar[part].split(' ');
            let start = 0;
            for (let i = 0; i < tokens.length; i += 2) {
                const quavers = Number(tokens[i + 1]);
                add(part, tokens[i], start, quavers);
                start += quavers;
            }
        });
        bar.harmony.split(' ').forEach((name, i) => add('harmony', name, i, 1));
        barAt += 6 * quaver;
    });
    return { notes, duration: barAt + ADVENT_CAROL_RING };
}

/** Schedules the whole verse on an audio context, live or offline. Returns its length in seconds. */
function scheduleAdventCarol(ctx, output, startAt) {
    const { notes, duration } = adventCarolScore();
    const end = startAt + duration;
    const volume = ctx.createGain();
    volume.gain.setValueAtTime(ADVENT_CAROL_VOLUME, 0);
    volume.gain.setValueAtTime(ADVENT_CAROL_VOLUME, end - 1);
    volume.gain.linearRampToValueAtTime(0, end);
    volume.connect(output);

    notes.forEach(({ part, name, at, length }) => {
        const { level, ring } = ADVENT_CAROL_PARTS[part];
        const start = startAt + at;
        ADVENT_CAROL_PARTIALS.forEach(([multiple, share, decay]) => {
            // The harmony is only there to be leaned on, so it gets no overtones
            if (part === 'harmony' && multiple > 1) return;
            const tone = ctx.createOscillator();
            const envelope = ctx.createGain();
            const stop = Math.min(start + Math.max(length, ring) * decay + 0.05, end);
            tone.frequency.value = adventCarolFrequency(name) * multiple;
            // Plucked: there at once, then dying away
            envelope.gain.setValueAtTime(0, start);
            envelope.gain.linearRampToValueAtTime(level * share, start + 0.006);
            envelope.gain.setTargetAtTime(0, start + 0.006, Math.max(length, ring) * decay / 5);
            tone.connect(envelope).connect(volume);
            tone.start(start);
            tone.stop(stop);
        });
    });
    return duration;
}

// --- Playing it ------------------------------------------------------------------------

// The performance in progress, if any: { ctx, timer, onEnd }
let adventCarolPlaying = null;

/** Starts from the beginning, on an audio context that stopping will close. Returns false if this browser can't play it. */
function startAdventCarol(ctx, { onProgress, onEnd }) {
    stopAdventCarol();

    try {
        const startAt = ctx.currentTime + 0.08;
        const duration = scheduleAdventCarol(ctx, ctx.destination, startAt);
        const timer = setInterval(() => {
            const elapsed = ctx.currentTime - startAt;
            if (elapsed < duration) {
                onProgress(Math.max(0, elapsed));
                return;
            }
            stopAdventCarol();
            onEnd();
        }, 250);
        adventCarolPlaying = { ctx, timer };
        return true;
    } catch (e) {
        // Sound is a nice-to-have
        return false;
    }
}

/** Silence, at once */
function stopAdventCarol() {
    if (!adventCarolPlaying) return;
    const { ctx, timer } = adventCarolPlaying;
    adventCarolPlaying = null;
    clearInterval(timer);
    ctx.close();
}
