// A hard drive at work: a low spin, and the heads seeking, a tick at a time
// and in bursts. Wilhelm Kirschbaum's idea. Synthesised like Skype's sounds,
// so there's no file to download. PC Health's Run Defrag and the Disk
// Defragmenter load it the first time either window opens.

const DRIVE_VOLUME = 0.25;
let driveAudio = null;

/**
 * Plays the drive for `duration` ms. Returns a function that silences it at
 * once, or null if it can't play. Browsers only allow sound after a click,
 * so call it from one.
 */
function playDriveSound(duration) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass || duration <= 0) return null;

    try {
        driveAudio = driveAudio || new AudioContextClass();
        const ctx = driveAudio;
        if (ctx.state === 'suspended') ctx.resume();

        const out = ctx.createGain();
        out.gain.value = DRIVE_VOLUME;
        out.connect(ctx.destination);

        const start = ctx.currentTime + 0.02;
        const end = start + duration / 1000;

        // The spindle: a low hum that fades in and out
        const spin = ctx.createOscillator();
        const spinLevel = ctx.createGain();
        spin.type = 'triangle';
        spin.frequency.value = 120;
        spinLevel.gain.setValueAtTime(0, start);
        spinLevel.gain.linearRampToValueAtTime(0.06, start + 0.15);
        spinLevel.gain.setValueAtTime(0.06, end - 0.15);
        spinLevel.gain.linearRampToValueAtTime(0, end);
        spin.connect(spinLevel).connect(out);
        spin.start(start);
        spin.stop(end + 0.05);

        // A seek: a 12 ms burst of noise that dies away fast
        const tick = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.012), ctx.sampleRate);
        const samples = tick.getChannelData(0);
        for (let i = 0; i < samples.length; i++) {
            samples[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / samples.length, 3);
        }

        for (let t = start + 0.05; t < end - 0.05;) {
            // Mostly single ticks, sometimes a burst of them
            const burst = Math.random() < 0.35 ? 3 + Math.floor(Math.random() * 6) : 1;
            for (let i = 0; i < burst && t < end - 0.05; i++) {
                const source = ctx.createBufferSource();
                const tone = ctx.createBiquadFilter();
                const level = ctx.createGain();
                source.buffer = tick;
                tone.type = 'bandpass';
                tone.frequency.value = 1800 + Math.random() * 1800;
                tone.Q.value = 1.5;
                level.gain.value = 0.4 + Math.random() * 0.5;
                source.connect(tone).connect(level).connect(out);
                source.start(t);
                t += 0.012 + Math.random() * 0.02;
            }
            t += 0.03 + Math.random() * 0.12;
        }

        // Anything still scheduled plays to nothing
        return () => out.disconnect();
    } catch (e) {
        // Sound is a nice-to-have
        return null;
    }
}
