// The Christmas wallpaper: Table Mountain across Table Bay from Bloubergstrand,
// at Cape Town's time of day, with the tablecloth pouring over the edge. It's
// drawn in code, pixel by pixel, so there's no image to download: a small
// canvas scaled up, dithered the way Windows 95 did it in 256 colours.
//
// Left to right it's what you'd see from the beach: Devil's Peak, the table,
// Kloof Nek, Lion's Head and Signal Hill. The skyline was traced from
// photographs of the view and drawn half as tall again, the way everyone
// remembers it.
//
// christmas.js loads this and calls startChristmasWallpaper. Desktop Themes
// draws its preview with drawChristmasScene.

const ChristmasScene = (() => {
    // --- Small tools -------------------------------------------------------------

    const clamp = (n, low = 0, high = 1) => (n < low ? low : n > high ? high : n);
    const lerp = (a, b, t) => a + (b - a) * t;
    const smooth = (a, b, n) => {
        const t = clamp((n - a) / (b - a));
        return t * t * (3 - 2 * t);
    };

    // The same "random" number for the same input, so the scene never shuffles
    function hash(a, b = 0) {
        let n = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263);
        n = Math.imul(n ^ (n >>> 13), 1274126177);
        return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    }

    function noise(x, seed = 0) {
        const i = Math.floor(x);
        const t = x - i;
        return lerp(hash(i, seed), hash(i + 1, seed), t * t * (3 - 2 * t));
    }

    // A colour is [r, g, b] while it's being mixed, and one 32-bit number once
    // it's a pixel. Pixels only come in 37 levels of each (finer in the
    // dark, where it shows), which keeps a frame to about 256 colours.
    const parse = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    const mix = (a, b, t) => a.map((n, i) => lerp(n, b[i], t));
    const level = n => (n <= 0 ? 0 : n < 44 ? (n + 2) & 252 : n >= 248 ? 255 : (n + 4) & 248);
    const pack = ([r, g, b]) => ((255 << 24) | (level(b) << 16) | (level(g) << 8) | level(r)) >>> 0;

    // Straight lines between points: [[x, y], [x, y], ...]
    function along(points, x) {
        if (x <= points[0][0]) return points[0][1];
        for (let i = 1; i < points.length; i++) {
            if (x <= points[i][0]) {
                const [x0, y0] = points[i - 1];
                return lerp(y0, points[i][1], (x - x0) / (points[i][0] - x0));
            }
        }
        return points[points.length - 1][1];
    }

    // Ordered dithering, as Windows did it: an 8 by 8 grid of thresholds
    const BAYER = (() => {
        const grid = new Float32Array(64);
        for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
                let value = 0;
                for (let bit = 0; bit < 3; bit++) {
                    const bx = (x >> bit) & 1;
                    const by = (y >> bit) & 1;
                    value |= ((bx ^ by) << 1 | by) << (2 * (2 - bit));
                }
                grid[y * 8 + x] = (value + 0.5) / 64;
            }
        }
        return grid;
    })();
    const threshold = (x, y) => BAYER[(y & 7) * 8 + (x & 7)];

    // A few steps from one colour to the next, and the two nearest dithered
    function makeRamp(stops, steps) {
        const ramp = new Uint32Array(steps);
        for (let i = 0; i < steps; i++) {
            const at = i / (steps - 1);
            let s = 1;
            while (s < stops.length - 1 && stops[s][0] < at) s++;
            const [from, a] = stops[s - 1];
            const [to, b] = stops[s];
            ramp[i] = pack(mix(a, b, clamp((at - from) / (to - from))));
        }
        return ramp;
    }

    function pick(ramp, t, x, y) {
        const step = clamp(t) * (ramp.length - 1);
        const i = step | 0;
        return ramp[step - i > threshold(x, y) ? i + 1 : i];
    }

    // --- The light, through the day --------------------------------------------------
    // Late December: up at about 05:32, down at about 19:57. Between these
    // moments every colour is blended, so it moves a little each minute.
    // sky: from overhead down to the horizon. sea: from the horizon to the shore.
    // ambient and sun: how much light falls on everything, by red, green and blue.
    // night: how much the city lights and stars show.

    const NIGHT = {
        sky: ['#040720', '#070d2e', '#0c163e', '#162252', '#2c3464'],
        sea: ['#0e1638', '#0a122e', '#0b1532', '#101c3a', '#1b2a48'],
        haze: '#18224c', ambient: [0.14, 0.18, 0.33], sun: [0.09, 0.12, 0.2], night: 1
    };
    const MOMENTS = [
        { at: '00:00', ...NIGHT },
        { at: '04:15', ...NIGHT },
        {
            at: '04:55', sky: ['#080f30', '#122050', '#2c3e74', '#665f8c', '#b27a7e'],
            sea: ['#4e4a6c', '#262f58', '#1c2a50', '#223658', '#3c4a68'],
            haze: '#4a4a74', ambient: [0.22, 0.24, 0.38], sun: [0, 0, 0], night: 0.7
        },
        {
            at: '05:20', sky: ['#16285c', '#30498a', '#6f78b0', '#d49ca6', '#f8bc8c'],
            sea: ['#b48a96', '#5f6590', '#3e567e', '#4c7088', '#7e94a0'],
            haze: '#8a7c9c', ambient: [0.36, 0.35, 0.48], sun: [0.1, 0.05, 0.03], night: 0.35
        },
        {
            at: '05:40', sky: ['#274787', '#4c76b6', '#96acd4', '#efc6b6', '#ffe09c'],
            sea: ['#dcae9c', '#7f86a8', '#4f7698', '#5c94a2', '#9cb6b0'],
            haze: '#b49aa8', ambient: [0.44, 0.44, 0.57], sun: [1.0, 0.56, 0.32], night: 0.05
        },
        {
            at: '06:30', sky: ['#2560b0', '#4688ce', '#84b4e2', '#c8daec', '#f8e8cc'],
            sea: ['#8fb0c0', '#3f7ca0', '#2f7f98', '#4fa09c', '#a0cab4'],
            haze: '#a0b4cc', ambient: [0.5, 0.54, 0.66], sun: [0.95, 0.74, 0.5], night: 0
        },
        {
            at: '09:00', sky: ['#1656b4', '#2a78ce', '#5aa2e2', '#96caf0', '#d0e8f6'],
            sea: ['#1c5684', '#17688c', '#1f8a94', '#4fb2a2', '#a8d8bc'],
            haze: '#86aed4', ambient: [0.54, 0.59, 0.69], sun: [0.78, 0.72, 0.58], night: 0
        },
        {
            at: '13:00', sky: ['#104ca8', '#216ac6', '#4a94de', '#86c0ee', '#c4e2f4'],
            sea: ['#124a7c', '#125f86', '#1b8690', '#4cb4a2', '#aadcc0'],
            haze: '#7ca8d2', ambient: [0.58, 0.62, 0.7], sun: [0.68, 0.64, 0.56], night: 0
        },
        {
            at: '17:00', sky: ['#1954a8', '#3076c6', '#60a0d8', '#a0c8e6', '#e2e8dc'],
            sea: ['#2a5f88', '#1c6a8c', '#238690', '#54b0a0', '#b0d8b8'],
            haze: '#90b0ce', ambient: [0.53, 0.56, 0.65], sun: [0.9, 0.74, 0.52], night: 0
        },
        {
            at: '18:45', sky: ['#22529c', '#4478b8', '#84a8c8', '#dccca6', '#ffda8c'],
            sea: ['#9c9c94', '#4a7590', '#347c8c', '#62a094', '#c8c89c'],
            haze: '#b0aab0', ambient: [0.47, 0.47, 0.58], sun: [1.15, 0.72, 0.36], night: 0
        },
        {
            at: '19:35', sky: ['#274684', '#5469a4', '#ac8ca6', '#f2a87a', '#ffca5e'],
            sea: ['#d89c78', '#7f7288', '#506c86', '#6c8c8c', '#d0ae8c'],
            haze: '#a4889c', ambient: [0.43, 0.41, 0.52], sun: [1.05, 0.6, 0.3], night: 0.05
        },
        {
            at: '19:57', sky: ['#23346e', '#524f90', '#b0668e', '#f47e5e', '#ffb648'],
            sea: ['#e08a66', '#86608a', '#4c5480', '#5c6c84', '#b88c84'],
            haze: '#85688c', ambient: [0.38, 0.35, 0.48], sun: [0.55, 0.28, 0.14], night: 0.25
        },
        {
            at: '20:20', sky: ['#131d4e', '#302f70', '#70467e', '#c86066', '#f69c56'],
            sea: ['#b0686c', '#5e4a7c', '#33386a', '#3a486e', '#746a80'],
            haze: '#4e4270', ambient: [0.27, 0.26, 0.4], sun: [0, 0, 0], night: 0.65
        },
        {
            at: '20:45', sky: ['#0a1136', '#171e50', '#342b62', '#6e466a', '#b8705c'],
            sea: ['#5e4460', '#2e2c5a', '#1c2450', '#223054', '#3e4662'],
            haze: '#2c2c58', ambient: [0.18, 0.19, 0.33], sun: [0, 0, 0], night: 0.9
        },
        {
            at: '21:15', sky: ['#05081f', '#0a1030', '#141a44', '#262752', '#4a3c58'],
            sea: ['#1e1f42', '#12173a', '#0e1634', '#121e3a', '#20304a'],
            haze: '#191f48', ambient: [0.14, 0.17, 0.31], sun: [0.02, 0.03, 0.06], night: 1
        },
        { at: '21:50', ...NIGHT },
        { at: '24:00', ...NIGHT }
    ].map(({ at, sky, sea, haze, ...rest }) => ({
        at: Number(at.slice(0, 2)) * 60 + Number(at.slice(3)),
        sky: sky.map(parse), sea: sea.map(parse), haze: parse(haze), ...rest
    }));

    // Where the sun is, seen from the mountain's own point of view:
    // right (west along the skyline), up, and front (towards the beach).
    // The table faces almost north, so for most of a summer's day the sun
    // skims it, and the buttresses light up on one side.
    function sunDirection(minutes) {
        const radians = Math.PI / 180;
        const latitude = -33.93 * radians;
        const declination = -23.4 * radians;
        const facing = 17 * radians;
        const hourAngle = (minutes - 766) / 4 * radians;
        const up = Math.sin(latitude) * Math.sin(declination) +
            Math.cos(latitude) * Math.cos(declination) * Math.cos(hourAngle);
        const north = Math.cos(latitude) * Math.sin(declination) -
            Math.sin(latitude) * Math.cos(declination) * Math.cos(hourAngle);
        const west = Math.cos(declination) * Math.sin(hourAngle);
        return {
            right: west * Math.cos(facing) + north * Math.sin(facing),
            up,
            front: north * Math.cos(facing) - west * Math.sin(facing)
        };
    }

    function lightAt(hour, minute) {
        const minutes = clamp(hour * 60 + minute, 0, 1439);
        let i = 1;
        while (MOMENTS[i].at < minutes) i++;
        const a = MOMENTS[i - 1];
        const b = MOMENTS[i];
        const t = (minutes - a.at) / (b.at - a.at || 1);
        const sun = sunDirection(minutes);
        const daylight = sun.up > -0.02;
        return {
            minutes,
            sky: a.sky.map((colour, s) => mix(colour, b.sky[s], t)),
            sea: a.sea.map((colour, s) => mix(colour, b.sea[s], t)),
            haze: mix(a.haze, b.haze, t),
            ambient: mix(a.ambient, b.ambient, t),
            sun: mix(a.sun, b.sun, t),
            night: lerp(a.night, b.night, t),
            // By night, a little light from high on the left keeps the rock's shape
            from: daylight ? sun : { right: -0.5, up: 0.6, front: 0.6 },
            // The warm side of the sky: left at dawn, right in the evening
            side: minutes < 766 ? 0 : 1,
            glow: smooth(230, 320, minutes) * (1 - smooth(340, 480, minutes)) +
                smooth(1020, 1170, minutes) * (1 - smooth(1225, 1285, minutes))
        };
    }

    // A material's colour under this light, from full shade to full sun
    function lit(light, colour, sunshine) {
        return colour.map((n, i) => n * (light.ambient[i] + light.sun[i] * sunshine));
    }

    // --- The skyline -------------------------------------------------------------------
    // Traced from a photograph: across, then height above the sea, in the
    // photograph's own units. The massif runs from the Cape Flats to Kloof Nek.

    const MASSIF = [
        [-200, 0], [0, 26], [130, 52], [240, 84], [380, 140], [480, 176], [528, 200], [548, 225], [566, 250],
        [600, 272], [668, 289], [718, 311], [744, 320], [751, 336], [766, 357], [780, 376], [793, 380],
        [812, 374], [848, 366], [888, 354], [914, 345], [926, 332], [938, 324], [946, 343], [960, 350], [1118, 352],
        [1168, 346], [1268, 346], [1458, 340], [1468, 334], [1480, 323], [1492, 333], [1502, 339], [1568, 336],
        [1770, 336], [1774, 343], [1788, 343], [1793, 318], [1826, 302], [1858, 292], [1930, 272], [1951, 258],
        [1962, 223], [1974, 203], [2012, 186], [2047, 173], [2077, 153], [2132, 122], [2202, 104], [2302, 85],
        [2400, 78], [2520, 60], [2700, 0]
    ];
    const LIONS_HEAD = [
        [2230, 0], [2300, 80], [2372, 91], [2452, 124], [2512, 149], [2547, 177], [2572, 200], [2602, 222], [2620, 230],
        [2636, 230], [2652, 220], [2664, 191], [2692, 171], [2722, 157], [2772, 137], [2860, 118], [2960, 92], [3080, 0]
    ];
    const SIGNAL_HILL = [
        [2540, 0], [2590, 50], [2640, 76], [2692, 99], [2752, 124], [2800, 142], [2822, 148], [2842, 149], [2882, 138],
        [2952, 107], [3052, 71], [3112, 46], [3190, 24], [3260, 10], [3420, 7], [3480, 0]
    ];
    // The Hottentots Holland mountains, blue across the Cape Flats
    const FAR_RANGE = [
        [-3600, 40], [-3300, 78], [-3150, 60], [-2900, 96], [-2700, 82], [-2500, 118], [-2380, 94], [-2150, 104],
        [-1950, 72], [-1800, 92], [-1620, 66], [-1400, 80], [-1250, 58], [-1000, 62], [-820, 44], [-600, 46],
        [-420, 32], [-100, 30], [300, 24], [700, 0]
    ];

    // The gullies that cut the rock into buttresses, each one a line down the
    // face: where it starts, how far it drifts sideways on the way down, how
    // deep it is, and the height it fades out at. The deepest, at 1480, is
    // Platteklip Gorge, the way up on foot.
    const MASSIF_GULLIES = [
        [180, -0.5, 0.4, 0], [330, -0.7, 0.5, 0], [470, -0.8, 0.7, 0], [590, -0.75, 0.5, 90], [668, -0.6, 0.9, 0],
        [560, -0.7, 0.5, 60], [742, -0.35, 0.6, 130], [800, -0.05, 0.6, 210], [842, 0.12, 0.8, 30], [890, 0.3, 0.5, 200], [936, 0.72, 1.1, 0],
        [1005, 0.3, 0.45, 222], [1062, 0.5, 0.8, 80], [1132, 0.2, 0.5, 215], [1208, 0.36, 0.9, 0], [1290, 0.1, 0.5, 228],
        [1352, 0.22, 0.8, 95], [1418, 0.1, 0.45, 220], [1480, 0.14, 1.5, 0], [1556, 0, 0.6, 205], [1632, 0.02, 0.9, 60],
        [1706, -0.05, 0.5, 215], [1770, 0.02, 0.9, 0], [1838, 0.16, 0.7, 150], [1902, 0.2, 0.9, 20], [1964, 0.34, 0.7, 0],
        [2070, 0.4, 0.5, 0], [2210, 0.5, 0.5, 0], [2360, 0.5, 0.4, 0]
    ];
    const LIONS_GULLIES = [
        [2360, -0.5, 0.5, 0], [2470, -0.55, 0.6, 0], [2560, -0.5, 0.9, 0], [2606, -0.2, 0.8, 60], [2640, 0.12, 0.9, 40],
        [2676, 0.5, 0.8, 0], [2760, 0.7, 0.6, 0], [2880, 0.7, 0.5, 0]
    ];
    const SIGNAL_GULLIES = [
        [2620, -0.5, 0.4, 0], [2720, -0.5, 0.5, 0], [2800, -0.3, 0.4, 0], [2856, 0.4, 0.5, 0], [2940, 0.6, 0.5, 0],
        [3060, 0.6, 0.4, 0]
    ];

    // --- Laying it out ----------------------------------------------------------------

    // Everything's place for one canvas size. Works from a phone to an
    // ultrawide, and down to the preview in Desktop Themes.
    function layOut(width, height) {
        const tiny = height < 200;
        const portrait = height > width;
        const horizon = Math.round(height * (tiny ? 0.68 : portrait ? 0.79 : 0.755));
        const skylineHeight = Math.min(height * (tiny ? 0.3 : 0.245), width * 0.23);
        const up = skylineHeight / 380;
        const across = up / 1.55;
        const left = width / 2 - 1760 * across;
        return {
            width, height, tiny, horizon, up, across, left,
            // Where the sand starts: a little higher on the right, where Christmas is
            shore: x => horizon + (height - horizon) *
                (0.66 - 0.22 * smooth(0.2, 0.95, x / width) + 0.022 * Math.sin(x / width * 9 + 1)),
            ground: Math.round(height * (tiny ? 0.94 : 0.93)),
            toX: u => left + u * across,
            toU: x => (x - left) / across,
            toY: h => horizon - h * up
        };
    }

    // --- Painting ---------------------------------------------------------------------

    function paintSky(px, place, light) {
        const { width, horizon } = place;
        const at = [0, 0.38, 0.68, 0.88, 1];
        const ramp = makeRamp(light.sky.map((colour, i) => [at[i], colour]), 22);
        for (let x = 0; x < width; x++) {
            // The horizon's colours climb higher on the side the sun is
            const near = 1 - Math.abs(x / width - light.side * 1.1 + 0.05);
            const lift = light.glow * (near * 0.34 - 0.2);
            for (let y = 0; y <= horizon; y++) {
                const t = y / horizon;
                px[y * width + x] = pick(ramp, t + lift * t * (1.15 - t * 0.6), x, y);
            }
        }
    }

    // High, thin cloud that's only there to catch the light at either end of
    // the day. The rest of the time the south-easter keeps the sky clean, and
    // the tablecloth is the only cloud there is. Across and down as parts of
    // the sky, then length and depth.
    const CIRRUS = [
        [0.90, 0.64, 0.34, 0.030], [0.74, 0.53, 0.30, 0.026], [0.97, 0.43, 0.30, 0.034],
        [0.17, 0.60, 0.24, 0.020], [0.33, 0.45, 0.22, 0.018], [0.80, 0.28, 0.26, 0.022]
    ];

    function paintCirrus(px, place, light) {
        const { width, horizon } = place;
        const strength = clamp(light.glow * 1.1 - light.night * 0.3);
        if (strength < 0.1) return;
        CIRRUS.forEach(([cx, cy, length, depth], n) => {
            const half = length * width / 2;
            const tall = depth * horizon + 1;
            const closeness = 1 - Math.abs(cx - light.side);
            const glowing = pack(mix(light.sky[3], [255, 232, 200], 0.18 + 0.3 * closeness));
            const shaded = pack(mix(light.sky[2], light.sky[3], 0.45 + 0.35 * closeness));
            for (let x = Math.max(0, Math.round(cx * width - half)); x < Math.min(width, cx * width + half); x++) {
                const at = (x - cx * width) / half;
                const bend = -at * tall * 1.5 + (noise(x / (width * 0.07), n + 60) - 0.5) * tall * 0.9;
                for (let y = Math.round(cy * horizon + bend - tall); y <= cy * horizon + bend + tall; y++) {
                    const down = (y - cy * horizon - bend) / tall;
                    // Combed into strands by the wind, drawn out to nothing at the ends
                    const strand = noise(x / (width * 0.045) + n * 9, Math.floor((down + at * 0.7) * tall * 0.8) + n * 31);
                    const body = (1 - at * at) * (1 - down * down) * (0.35 + strand) - 0.18;
                    // Faint cloud is less cloud, not a scatter of dots
                    if (body * 1.45 - (1 - strength) * 0.85 > threshold(x, y)) {
                        px[y * width + x] = down < 0.15 ? shaded : glowing;
                    }
                }
            }
        });
    }

    // --- Stars ---

    // The Southern Cross and the Pointers: right ascension in hours,
    // declination in degrees, and how bright to draw each one
    const CROSS = [
        { name: 'Acrux', hours: 12.443, south: 63.1, size: 3 },
        { name: 'Mimosa', hours: 12.795, south: 59.69, size: 3 },
        { name: 'Gacrux', hours: 12.519, south: 57.11, size: 3, warm: true },
        { name: 'Imai', hours: 12.252, south: 58.75, size: 2 },
        { name: 'Ginan', hours: 12.356, south: 60.4, size: 1 },
        { name: 'Rigil Kentaurus', hours: 14.66, south: 60.83, size: 3, warm: true },
        { name: 'Hadar', hours: 14.063, south: 60.37, size: 3 }
    ];

    // It wheels around the south celestial pole through the night, so its tilt
    // tells the time: nearly upside down and low after a December dusk,
    // climbing until dawn. The pole is lifted a little, to keep it clear of the mountain.
    function crossStars(place, light) {
        const { width, horizon, toY } = place;
        const degree = Math.min(horizon * 0.0155, width * 0.0155);
        const poleX = width * 0.25;
        const poleY = toY(380) - degree * 36;
        // Local sidereal time in late December, in hours
        const sidereal = 6 + (light.minutes - 1440 - 46) / 60 + (light.minutes < 720 ? 24 : 0);
        return CROSS.map(star => {
            const angle = (sidereal - star.hours) * Math.PI / 12;
            const reach = (90 - star.south) * degree;
            return {
                ...star,
                x: Math.round(poleX + Math.sin(angle) * reach),
                y: Math.round(poleY - Math.cos(angle) * reach)
            };
        });
    }

    function paintStars(px, place, light) {
        const { width, horizon } = place;
        const show = smooth(0.55, 1, light.night);
        if (!show) return;
        const sky = light.sky[1];
        const faint = pack(mix(sky, [150, 165, 215], 0.45 * show));
        const middling = pack(mix(sky, [190, 202, 238], 0.75 * show));
        const bright = pack(mix(sky, [255, 255, 255], show));
        const golden = pack(mix(sky, [255, 214, 160], show));
        const put = (x, y, colour) => {
            if (x >= 0 && x < width && y >= 0 && y < horizon) px[y * width + x] = colour;
        };

        const cross = crossStars(place, light);
        const count = Math.round(width * horizon / 900);
        for (let i = 0; i < count; i++) {
            const x = Math.floor(hash(i, 1) * width);
            const y = Math.floor(Math.pow(hash(i, 2), 1.25) * horizon * 0.94);
            // Space around the Cross, so it's the thing you see
            if (cross.some(star => Math.abs(star.x - x) + Math.abs(star.y - y) < 15)) continue;
            const size = hash(i, 3);
            if (size > 1.4 - y / horizon * 0.8 || y > horizon * lerp(0.3, 0.94, show)) continue;
            put(x, y, size < 0.1 ? bright : size < 0.35 ? middling : faint);
        }

        cross.forEach(({ x, y, size, warm }) => {
            const colour = warm ? golden : bright;
            put(x, y, size === 1 ? middling : colour);
            if (size < 2 || place.tiny) return;
            [[1, 0], [0, 1], [1, 1]].forEach(([dx, dy]) => put(x + dx, y + dy, colour));
            if (size < 3) return;
            [[-1, 0], [-1, 1], [2, 0], [2, 1], [0, -1], [1, -1], [0, 2], [1, 2]]
                .forEach(([dx, dy]) => put(x + dx, y + dy, faint));
        });
    }

    // The evenings and nights of 24 and 25 December. It stands still, over
    // the mountain, and that's all it does.
    function showsBethlehemStar({ month, day }, light) {
        if (month !== 12 || light.night < 0.4) return false;
        const evening = light.minutes > 766;
        return evening ? day === 24 || day === 25 : day === 25 || day === 26;
    }

    function paintBethlehemStar(px, place, light) {
        const { width, horizon, toX, toY, tiny } = place;
        // Over Kloof Nek, low enough to be seen below the main window
        const cx = Math.round(toX(2420));
        const cy = Math.round(toY(tiny ? 450 : 345));
        const reach = tiny ? 5 : 14;
        const white = [255, 252, 236];
        for (let dy = -reach; dy <= reach * 1.7; dy++) {
            for (let dx = -reach; dx <= reach; dx++) {
                const x = cx + dx;
                const y = cy + dy;
                if (x < 0 || x >= width || y < 0 || y >= horizon) continue;
                const down = dy > 0 ? dy / 1.7 : -dy;
                const side = Math.abs(dx);
                // Four thin rays, the lowest longest, and a soft bloom
                const ray = Math.max(
                    dx === 0 ? 1.15 - down / reach : 0,
                    dy === 0 ? 1.05 - side / (reach * 0.72) : 0
                );
                const bloom = 0.62 - Math.hypot(dx, dy) / (reach * 0.75);
                const core = side + Math.abs(dy) <= (tiny ? 1 : 2) ? 1 : 0;
                const strength = Math.max(ray, core);
                if (strength > 0.55) px[y * width + x] = pack(white);
                else if (strength > 0) px[y * width + x] = pack(mix(light.sky[2], white, 0.35 + strength * 0.5));
                else if (bloom > threshold(x, y) * 0.9) px[y * width + x] = pack(mix(light.sky[3], white, 0.22));
            }
        }
    }

    // --- The mountain ---

    // How the rock is lit: for each pixel, which way it faces, and what it's
    // made of. Buttresses are the ground between two gullies, so each has a
    // side that faces left and a side that faces right, all the way down.
    function paintMountain(px, place, light, { profile, gullies, cliffs, haze, rough, grassy = 1 }) {
        const { width, horizon, toX, toU, toY, up, across } = place;
        const from = Math.max(0, Math.floor(toX(profile[0][0])));
        const to = Math.min(width - 1, Math.ceil(toX(profile[profile.length - 1][0])));
        const hazed = (colour, sunshine) => mix(lit(light, parse(colour), sunshine), light.haze, haze);
        const rampOf = (colour, dark) => makeRamp([
            [0, hazed(dark, 0)], [0.35, hazed(colour, 0.02)], [1, hazed(colour, 0.92)]
        ], 9);
        const rock = rampOf('#a08c7c', '#57525e');
        const scree = rampOf('#9a8262', '#5c5650');
        const bush = rampOf('#74804e', '#3f4c40');
        const { right, up: high, front } = light.from;
        // Overhead sun leaves a sheer face flat, so the front light is helped a little
        const facing = Math.max(front, 0) + 0.12;
        // With the sun gone, what shape there is comes from the brighter side of the sky
        const twilight = 0.05 + light.night * 0.1 * (light.from.right < 0 ? -1 : 1);
        const detail = across > 0.09;
        const deep = gullies.filter(gully => gully[2] >= 0.7);
        const lines = detail || !deep.length ? gullies : deep;

        // What only depends on how far across it is, worked out once per column:
        // the skyline with its small steps, and where the cliffs end
        const wide = to - from + 1;
        const top = new Int16Array(wide);
        const skyline = new Float32Array(wide);
        const cliffFoot = new Float32Array(wide);
        const dip = new Float32Array(wide);
        let highest = horizon;
        for (let i = 0; i < wide; i++) {
            const u = toU(from + i);
            skyline[i] = along(profile, u);
            top[i] = Math.round(toY(skyline[i] + (detail ? (noise(u / 13, 7) - 0.5) * rough : 0)));
            highest = Math.min(highest, top[i]);
            cliffFoot[i] = cliffs(u) + (noise(u / 41, 21) - 0.5) * 60 + (noise(u / 11, 23) - 0.5) * 16;
            dip[i] = noise(u / 90, 31) * 0.9;
        }

        // The long gullies shape the whole face, the short ones only the cliffs,
        // so where a short one runs out nothing jumps. They wander, as water does.
        const long = lines.filter(gully => gully[3] === 0);
        const short = lines.filter(gully => gully[3] > 0);
        const placeRow = (list, h) => {
            const row = list.map(([start, drift, depth, end]) => ({
                u: start + drift * (340 - h) + (noise(h / 38, start) - 0.5) * 22,
                depth: depth * (end ? smooth(end, end + 50, h) : 1)
            })).sort((one, other) => one.u - other.u);
            // One off each end, so there's always a gully on both sides
            return [{ u: row[0].u - 300, depth: 0.2 }, ...row, { u: row[row.length - 1].u + 300, depth: 0.2 }];
        };
        // Which side of its buttress this is, -1 to 1
        const sideOf = (before, after, u) => {
            const side = ((u - before.u) / (after.u - before.u) - 0.5) * 2;
            const depth = Math.min(1, side < 0 ? before.depth : after.depth);
            return clamp(side < 0 ? -Math.pow(-side, 0.8) : Math.pow(side, 0.8), -1, 1) * depth;
        };
        // And how deep in a gully
        const gullyOf = (before, after, u) => {
            const left = u - before.u;
            const right = after.u - u;
            return Math.max(
                left < 12 ? before.depth * (1 - smooth(0, 12, left)) : 0,
                right < 6 ? after.depth * (1 - smooth(0, 6, right)) : 0
            );
        };

        for (let y = highest; y < horizon; y++) {
            const h = (horizon - y) / up;
            const longRow = placeRow(long, h);
            const hasShort = short.some(gully => h > gully[3]);
            const allRow = hasShort ? placeRow(lines, h) : longRow;
            const waver = noise(h / 50, 3) * 1.6;
            const lowland = 0.55 + 0.45 * smooth(20, 130, h);
            const lush = (1 - smooth(60, 215, h)) * 0.62;
            let g = 1;
            let k = 1;
            for (let i = 0; i < wide; i++) {
                if (y < top[i]) continue;
                const x = from + i;
                const u = toU(x);
                while (g < longRow.length - 1 && longRow[g].u <= u) g++;
                while (k < allRow.length - 1 && allRow[k].u <= u) k++;
                const mainGully = gullyOf(longRow[g - 1], longRow[g], u);
                const gully = hasShort ? Math.max(mainGully, gullyOf(allRow[k - 1], allRow[k], u)) : mainGully;

                // Scree runs up from the foot of the cliffs into the gullies
                const steep = smooth(-8, 8, h - cliffFoot[i] - 30 * mainGully);

                // Which way it faces: soft on the slopes, sharper on the cliffs
                const mainSide = sideOf(longRow[g - 1], longRow[g], u);
                let side = mainSide * 0.62;
                let shade = 0;
                if (steep > 0) {
                    side = lerp(side, mainSide * 0.45 + sideOf(allRow[k - 1], allRow[k], u) * 0.55, steep);
                    if (detail) {
                        // Cracks down the cliff, and the ledges across it
                        side += (noise(u / 9 + waver, 11) - 0.5) * 0.85 * steep;
                        const bed = (skyline[i] - h) / 27 + dip[i];
                        const layer = Math.floor(bed);
                        const inBed = bed - layer;
                        if ((inBed < 0.2 || inBed > 0.8) && noise(u / 21, 50 + layer) > 0.3) shade = (inBed < 0.2 ? 0.15 : -0.17) * steep;
                    }
                }
                const sunshine = side * 0.85 * right + lerp(0.62, 0.2, steep) * Math.max(high, 0) + lerp(0.5, 0.72, steep) * facing;
                // Down near the city the slopes lose their contrast
                let t = 0.32 + sunshine * 0.62 + side * twilight + shade - gully * lerp(0.17, 0.3, steep);
                t = lerp(0.42, t, lowland);

                let ramp = rock;
                if (steep < 0.5) {
                    // Scree under the cliffs, then fynbos, thickest in the kloofs
                    const green = lush + gully * 0.35 + (noise(u / 24 + h / 40, 71) - 0.5) * 0.7;
                    ramp = green * grassy > threshold(x + 3, y + 5) ? bush : scree;
                    if (detail && hash(x, y) > 0.955) t -= 0.16;
                }
                px[y * width + x] = pick(ramp, t, x, y);
            }
        }
    }

    function paintFarRange(px, place, light) {
        const { width, horizon, toU, toY } = place;
        const base = mix(light.sky[4], light.haze, 0.5);
        const ridge = pack(mix(base, lit(light, parse('#5c6c8c'), 0.3), 0.42));
        const slope = pack(mix(base, lit(light, parse('#5c6c8c'), 0.3), 0.26));
        const flats = pack(mix(base, lit(light, parse('#6c7c60'), 0.4), 0.5));
        for (let x = 0; x < width && toU(x) < 700; x++) {
            const u = toU(x);
            const top = Math.round(toY(along(FAR_RANGE, u) + (noise(u / 40, 5) - 0.5) * 9));
            for (let y = top; y < horizon; y++) {
                const t = (y - top) / Math.max(1, horizon - top);
                const low = y >= toY(9 + 5 * noise(u / 60, 9));
                px[y * width + x] = low ? flats : t * 1.1 > threshold(x, y) ? slope : ridge;
            }
        }
    }

    // --- The city ---

    // How far up the slopes the houses go
    const CITY_EDGE = [
        [-900, 6], [100, 12], [500, 22], [800, 40], [1000, 50], [1250, 44], [1420, 66], [1700, 72], [2000, 78],
        [2220, 72], [2420, 58], [2600, 42], [2850, 40], [3050, 30], [3200, 18], [3400, 9], [3480, 4]
    ];
    const WALLS = ['#e8dcc4', '#d8c4a4', '#f2ece0', '#c8a888', '#b8b0a8', '#dccfb8'];
    const LAMPS = ['#ffb84c', '#ffd27a', '#ff9c3c', '#fff0c8', '#ffc766'];

    function paintCity(px, place, light) {
        const { width, horizon, toX, toU, toY, across, up, tiny } = place;
        const wall = WALLS.map(colour => pack(mix(lit(light, parse(colour), 0.55), light.haze, 0.3)));
        const shaded = WALLS.map(colour => pack(mix(lit(light, parse(colour), 0.06), light.haze, 0.3)));
        const tree = pack(mix(lit(light, parse('#4c5c40'), 0.2), light.haze, 0.3));
        const lamp = LAMPS.map(colour => pack(parse(colour)));
        const dim = LAMPS.map(colour => pack(mix(light.haze, parse(colour), 0.45)));
        const lateness = light.minutes > 1380 || light.minutes < 270 ? 0.62 : 1;
        const lights = [];
        const put = (x, y, colour) => {
            if (x >= 0 && x < width && y >= 0 && y < horizon) px[y * width + x] = colour;
        };
        const block = (x, y, w, h, n) => {
            const sunlit = light.from.right < 0 ? 0 : w - 1;
            for (let dx = 0; dx < w; dx++) {
                for (let dy = 0; dy < h; dy++) {
                    const day = dx === sunlit || w === 1 ? wall[n % wall.length] : shaded[n % wall.length];
                    put(x + dx, y - dy, day);
                    if (hash(x + dx, y - dy + 700) < light.night * 0.3 * lateness) put(x + dx, y - dy, lamp[(n + dy) % lamp.length]);
                }
            }
        };

        const from = Math.max(0, Math.floor(toX(-900)));
        const to = Math.min(width - 1, Math.ceil(toX(3480)));

        // Houses, street above street
        for (let y = Math.round(toY(84)); y < horizon; y++) {
            for (let x = from; x <= to; x++) {
                const u = toU(x);
                const edge = along(CITY_EDGE, u) + (noise(u / 45, 33) - 0.5) * 22;
                const h = (horizon - y) / up;
                if (h > edge) continue;
                const dense = 0.2 + 0.5 * (1 - h / Math.max(edge, 1));
                const chance = hash(x >> 1, y * 3 + 11);
                if (chance < dense) {
                    const n = Math.floor(hash(x >> 1, y) * 97);
                    put(x, y, (x & 1) === (light.from.right < 0 ? 0 : 1) ? wall[n % wall.length] : shaded[n % wall.length]);
                } else if (chance > 0.86) {
                    put(x, y, tree);
                }
                const lampChance = hash(x, y + 900);
                if (lampChance < light.night * (0.05 + 0.16 * dense) * lateness) {
                    put(x, y, (lampChance * 1000 & 3) ? dim[(x + y) % dim.length] : lamp[(x + y) % lamp.length]);
                    if (h < 26) lights.push(x);
                }
            }
        }
        if (tiny) return lights;

        // Harbour cranes and the city centre along the water's edge
        const crane = pack(mix(lit(light, parse('#5c6880'), 0.2), light.haze, 0.25));
        [1130, 1160, 1190, 1262, 1292, 1322].forEach(u => {
            const x = Math.round(toX(u));
            const tall = Math.round(24 * up);
            for (let dy = 0; dy < tall; dy++) {
                put(x, horizon - 1 - dy, crane);
                if (dy < tall - 2) put(x + 2, horizon - 1 - dy, crane);
            }
            for (let dx = -2; dx < 5; dx++) put(x + dx, horizon - tall + 1, crane);
            if (light.night > 0.5) put(x, horizon - tall, lamp[2]);
        });
        [
            [1880, 26], [1912, 34], [1940, 22], [1966, 48], [1990, 38], [2016, 56], [2040, 44], [2062, 66], [2088, 52],
            [2112, 38], [2136, 58], [2160, 42], [2186, 32], [2216, 40], [2246, 24], [2280, 28], [2320, 18]
        ].forEach(([u, tall], n) => {
            const w = Math.max(2, Math.round((n % 3 ? 15 : 21) * across));
            const x = Math.round(toX(u));
            block(x, horizon - 1, w, Math.round(tall * up), n * 5 + 2);
            if (light.night > 0.3) lights.push(x, x + 1);
        });

        // The three Disa Park towers, on their own above the houses in Vredehoek
        [1436, 1458, 1490].forEach((u, n) => {
            const x = Math.round(toX(u));
            const foot = Math.round(toY(58));
            for (let dy = 0; dy < Math.round(27 * up); dy++) {
                put(x, foot - dy, light.night > 0.5 && dy % 2 ? lamp[(n + dy) % 5] : wall[2]);
                put(x + 1, foot - dy, light.from.right > 0 ? wall[2] : shaded[2]);
            }
        });

        // The stadium in Green Point, a white bowl at the end of Signal Hill
        const bowl = Math.round(toX(3040));
        const half = Math.max(4, Math.round(40 * across));
        const deep = Math.max(3, Math.round(15 * up));
        const shell = pack(mix(lit(light, [248, 248, 252], 0.6), light.haze, 0.15));
        const shellShade = pack(mix(lit(light, [226, 228, 238], 0.1), light.haze, 0.2));
        for (let dy = 0; dy < deep; dy++) {
            const inset = dy === 0 ? 1 : dy === deep - 1 ? 1 : 0;
            for (let dx = -half + inset; dx <= half - inset; dx++) {
                put(bowl + dx, horizon - 1 - dy, dy === deep - 1 || (dx + 40) % 3 ? shell : shellShade);
            }
        }
        if (light.night > 0.3) lights.push(bowl - 2, bowl, bowl + 2);
        return lights;
    }

    // --- The bay ---

    // The lines of surf coming in, each a few stretches of white with green
    // water between them: how far down the bay, how thick, then the stretches
    const SURF = [
        { down: 0.4, thick: 1.3, runs: [[0.03, 0.17], [0.24, 0.46], [0.6, 0.69], [0.8, 0.96]] },
        { down: 0.63, thick: 2.3, runs: [[-0.02, 0.12], [0.2, 0.5], [0.56, 0.82], [0.9, 1.02]] },
        { down: 0.86, thick: 3.2, runs: [[-0.02, 0.31], [0.38, 0.7], [0.76, 1.02]] }
    ];

    function paintSea(px, place, light, lamps) {
        const { width, height, horizon, shore, tiny } = place;
        const at = [0, 0.16, 0.42, 0.75, 1];
        const ramp = makeRamp(light.sea.map((colour, i) => [at[i], colour]), 16);
        const foam = pack(lit(light, [255, 255, 255], 0.5).map(n => n * 0.98));
        const foamShade = pack(mix(light.sea[3], lit(light, [226, 240, 240], 0.2), 0.62));
        const face = pack(mix(light.sea[3], lit(light, [70, 180, 140], 0.4), 0.6));
        const trough = pack(mix(light.sea[2], light.sea[1], 0.6));

        const shift = Array.from({ length: height - horizon }, (_, y) => Math.floor(hash(y, 8) * 8));
        const edge = new Float32Array(width);
        for (let x = 0; x < width; x++) edge[x] = shore(x);

        for (let x = 0; x < width; x++) {
            const end = Math.ceil(edge[x]);
            for (let y = horizon; y < Math.min(height, end); y++) {
                const t = (y - horizon) / (edge[x] - horizon);
                // Ripples: long flat strokes that get longer nearer the beach
                const reach = 5 + t * 22;
                const ripple = noise(x / reach + hash(y, 4) * 50, y) - 0.5;
                const tt = t + ripple * (0.08 + 0.3 * t * (1 - t));
                // Dithered in dashes rather than dots, so it lies flat
                px[y * width + x] = pick(ramp, tt, (x >> 2) + shift[y - horizon], y);
            }
        }

        // City lights, drawn out on the water
        if (light.night > 0.3) {
            const amber = pack(mix(light.sea[1], [255, 190, 96], 0.62 * light.night));
            const dull = pack(mix(light.sea[1], [240, 170, 100], 0.3 * light.night));
            const depth = (height - horizon) * 0.36;
            lamps.forEach((x, n) => {
                if (n % 8) return;
                const length = depth * (0.35 + 0.65 * hash(x, 17));
                for (let dy = 1; dy < length; dy++) {
                    if (hash(x, dy + 60) < dy / length * 0.8 + 0.12) continue;
                    const wobble = Math.round((hash(dy, x) - 0.5) * (1 + dy / length * 2));
                    const at = (horizon + dy) * width + clamp(x + wobble, 0, width - 1);
                    px[at] = dy < length * 0.45 ? amber : dull;
                }
            });
        }

        // The surf
        SURF.forEach(({ down, thick, runs }, n) => {
            if (tiny && n === 0) return;
            const size = tiny ? thick * 0.45 : thick * clamp(height / 450, 0.7, 1.3);
            for (let x = 0; x < width; x++) {
                const f = x / width;
                const run = runs.find(([a, b]) => f >= a && f <= b);
                const y = Math.round(horizon + (edge[x] - horizon) * down + Math.sin(f * 7 + n * 2) * size * 0.7);
                if (!run) {
                    // The green face of a wave that hasn't broken yet
                    const h = Math.max(1, Math.round(size * 0.7));
                    for (let dy = 0; dy < h; dy++) px[(y - dy) * width + x] = dy === h - 1 && h > 1 ? trough : face;
                    continue;
                }
                const ends = Math.min(f - run[0], run[1] - f) * width;
                const tall = Math.max(1, Math.round(size * clamp(ends / 9, 0.3, 1) * (0.72 + 0.65 * noise(x / 3.2, n + 15))));
                for (let dy = 0; dy < tall; dy++) px[(y - dy) * width + x] = dy === 0 && tall > 1 ? foamShade : foam;
                // What it leaves behind it
                const wash = Math.round(size * 2.4 * noise(x / 11, n + 25));
                for (let dy = 1; dy <= wash; dy++) {
                    if (y + dy < edge[x] && noise(x / 5, y + dy) > 0.62 + dy / wash * 0.2) px[(y + dy) * width + x] = foamShade;
                }
            }
        });
        return { edge, foam, foamShade };
    }

    function paintBeach(px, place, light, { edge, foam, foamShade }) {
        const { width, height, tiny, horizon } = place;
        const sand = makeRamp([
            [0, lit(light, parse('#a8895c'), 0.05)],
            [0.5, lit(light, parse('#e4cb9a'), 0.3)],
            [1, lit(light, parse('#f6e2b8'), 0.62)]
        ], 8);
        const wet = makeRamp([
            [0, mix(lit(light, parse('#a08a72'), 0.25), light.sky[3], 0.42)],
            [1, mix(lit(light, parse('#c0a47c'), 0.3), light.sky[4], 0.12)]
        ], 5);
        const wetDepth = (height - horizon) * 0.1;
        for (let x = 0; x < width; x++) {
            const start = Math.ceil(edge[x]);
            for (let y = start; y < height; y++) {
                const inland = y - edge[x];
                const drying = wetDepth * (0.8 + 0.5 * noise(x / 40, 81));
                if (inland < drying) {
                    px[y * width + x] = pick(wet, inland / drying, (x >> 1) + (y & 1), y * 3);
                    continue;
                }
                // Low ridges the wind has made, lit along their tops
                const t = (y - edge[x]) / (height - edge[x] + 1);
                const wind = noise(x / 34 + y / 7, 83) * 0.5 + noise(x / 9 - y / 2.4, 85) * 0.22;
                px[y * width + x] = pick(sand, 0.38 + wind * 0.75 - t * 0.12, x, y);
            }
            // The last thin line of foam
            const lip = Math.round(edge[x] + Math.sin(x / 13) * 0.8);
            if (lip < height && noise(x / 7, 88) > 0.25) px[lip * width + x] = foam;
            if (!tiny && lip + 1 < height && noise(x / 7, 88) > 0.6) px[(lip + 1) * width + x] = foamShade;
        }
        if (tiny) return;
        // Shells and kelp left at the tide line
        const speck = pack(lit(light, parse('#6a5440'), 0.2));
        const shell = pack(lit(light, parse('#fff6e4'), 0.7));
        for (let i = 0; i < width / 7; i++) {
            const x = Math.floor(hash(i, 91) * width);
            const y = Math.round(edge[x] + wetDepth * 1.3 + hash(i, 92) * (height - edge[x]) * 0.8);
            if (y >= height) continue;
            px[y * width + x] = i % 3 ? speck : shell;
            if (i % 4 === 1 && x + 1 < width) px[y * width + x + 1] = speck;
        }
    }


    // --- Between here and the mountain ---

    // Stamps a small picture written out as text, one letter to a pixel
    function stamp(px, place, rows, left, top, colours) {
        rows.forEach((row, dy) => {
            for (let dx = 0; dx < row.length; dx++) {
                const colour = colours[row[dx]];
                const x = left + dx;
                const y = top + dy;
                if (colour === undefined || x < 0 || y < 0 || x >= place.width || y >= place.height) continue;
                px[y * place.width + x] = colour;
            }
        });
    }

    // Everything to do with a stamp's colours: { letter: '#hex' or [hex, sunshine] }
    function litColours(light, colours, extra = [0, 0, 0]) {
        return Object.fromEntries(Object.entries(colours).map(([letter, value]) => {
            const [hex, sunshine] = Array.isArray(value) ? value : [value, 0.45];
            const colour = parse(hex);
            return [letter, pack(lit(light, colour, sunshine).map((n, i) => n + colour[i] * extra[i]))];
        }));
    }

    // A bulk carrier at anchor in the roads, waiting for a berth
    const SHIP = [
        '..................m...',
        '.................ww...',
        '....m.......m....www..',
        '....m.......m...wwwww.',
        '....m...m...m...wbwbw.',
        'rr..m...m...m...wwwwwr',
        'rrrrrrrrrrrrrrrrrrrrrr',
        '.rrrrrrrrrrrrrrrrrrrr.',
        '..dddddddddddddddddd..'
    ];

    function paintShip(px, place, light) {
        const { horizon, toX, tiny } = place;
        if (tiny) return;
        const x = Math.round(toX(2440));
        const y = horizon - 4;
        stamp(px, place, SHIP, x, y, litColours(light, {
            r: ['#a83c2c', 0.5], d: ['#5c2420', 0.1], w: ['#f0ece0', 0.6], b: '#38485c', m: ['#8c8478', 0.3]
        }));
        if (light.night > 0.3) {
            const lamp = pack([255, 226, 160]);
            [[4, 2], [12, 2], [18, 0], [17, 4], [19, 4]].forEach(([dx, dy]) => {
                px[(y + dy) * place.width + x + dx] = lamp;
            });
        }
    }

    // Blouberg in a south-easter is never without one
    const KITE = ['...rrrr...', '.rryyyyrr.', 'rry....yrr', 'r........r'];
    const KITESURFER = ['.k.', 'kkk', '.k.', '.kk', 'wwwww'];

    function paintKite(px, place, light) {
        const { width, horizon, toX, tiny } = place;
        if (tiny || width < 400 || light.minutes < 600 || light.minutes > 1140) return;
        const x = Math.round(Math.max(toX(60), 66));
        const y = horizon + 14;
        const line = pack(mix(light.sky[4], [70, 80, 100], 0.4));
        for (let i = 0; i < 40; i += 2) {
            const px0 = Math.round(x + 2 + i * 0.75);
            px[Math.round(y - i * 1.15) * width + px0] = line;
        }
        stamp(px, place, KITE, x + 27, y - 51, litColours(light, { r: ['#ec2c4c', 0.8], y: ['#ffd23c', 0.8] }));
        stamp(px, place, KITESURFER, x, y, litColours(light, { k: '#28303c', w: ['#ffffff', 0.6] }));
    }

    // --- Christmas on the beach -----------------------------------------------------------

    // Red, gold, blue, green and pink, as on the string along the top of the screen
    const BULBS = ['#ff3030', '#ffcc33', '#4c8cff', '#3cdc5c', '#ff66cc'];

    // How big everything is, and where it stands, from the right-hand edge in.
    // All of it fits beside the main window, down to a 1440px screen.
    function layOutChristmas(place) {
        const { width, ground, tiny } = place;
        if (tiny) {
            return { tree: { x: width - 34, y: ground, tall: 27, half: 10 }, scale: 0.42, chair: null, cooler: null, braai: { x: width - 17, y: ground } };
        }
        const roomy = width >= 260;
        return {
            tree: { x: width - (roomy ? 111 : 82), y: ground - 2, tall: 66, half: 23 },
            scale: 1,
            chair: roomy ? { x: width - 66, y: ground - 1 } : null,
            cooler: roomy ? { x: width - 50, y: ground + 9 } : null,
            braai: { x: width - 32, y: ground - 3 }
        };
    }

    // A shadow on the sand, thrown away from the sun
    function paintShadow(px, place, light, x, y, half, deep) {
        const { width, height } = place;
        const { right, up } = light.from;
        const reach = clamp(0.35 / Math.max(up, 0.12), 0.35, 2) * half * 0.6;
        const cx = x - Math.sign(right) * reach * Math.min(1, Math.abs(right) * 2);
        const wide = half + reach * 0.5;
        const strength = 0.75 * (1 - light.night * 0.55);
        for (let dy = -deep; dy <= deep; dy++) {
            for (let dx = Math.floor(-wide); dx <= wide; dx++) {
                const px0 = Math.round(cx + dx);
                const py = y + dy;
                if (px0 < 0 || px0 >= width || py < 0 || py >= height) continue;
                const d = (dx / wide) ** 2 + (dy / (deep + 0.5)) ** 2;
                if ((1 - d) * 1.6 * strength > threshold(px0, py)) px[py * width + px0] = pack(lit(light, [150, 122, 88], 0.02));
            }
        }
    }

    // Light laid over what's already there, in coarser steps still, or every
    // pixel it touches would be a new colour
    const coarse = n => (n + 8) & 240;

    // Light spilling on to the sand after dark
    function paintGlow(px, place, light, x, y, reach, colour) {
        const { width, height, horizon } = place;
        if (light.night < 0.2) return;
        for (let py = Math.max(horizon, y - reach); py < Math.min(height, y + reach); py++) {
            for (let px0 = Math.max(0, x - reach); px0 < Math.min(width, x + reach); px0++) {
                const d = Math.hypot(px0 - x, (py - y) * 1.9) / reach;
                const step = Math.floor((1 - d) * 3.2 * light.night + threshold(px0, py));
                if (step <= 0) continue;
                const at = py * width + px0;
                const old = px[at];
                px[at] = pack([old & 255, (old >> 8) & 255, (old >> 16) & 255].map((n, i) => coarse(n + colour[i] * step)));
            }
        }
    }

    // A small fir in five tiers, each hanging over the one below
    function paintTree(px, place, light, { x, y, tall, half }) {
        const { width, tiny } = place;
        const extra = [0.2 * light.night, 0.24 * light.night, 0.14 * light.night];
        const greens = ['#0e3420', '#16482a', '#205e32', '#30783c', '#4c9648'].map((hex, i) => {
            const colour = parse(hex);
            return pack(lit(light, colour, i / 4).map((n, c) => n + colour[c] * extra[c]));
        });
        const trunk = litColours(light, { t: ['#6c4a2c', 0.5], s: ['#4a3020', 0.1] });
        const put = (px0, py, colour) => {
            if (px0 >= 0 && px0 < width && py >= 0 && py < place.height) px[py * width + px0] = colour;
        };
        const foot = Math.round(tall * 0.12);
        const thick = tiny ? 1 : 2;
        for (let dy = 0; dy < foot + 2; dy++) {
            for (let dx = -thick; dx < thick; dx++) put(x + dx, y - dy, dx < 0 === light.from.right < 0 ? trunk.t : trunk.s);
        }
        const tiers = tiny ? 3 : 5;
        const crown = tall - foot;
        const side = light.from.right < 0 ? -1 : 1;
        for (let tier = tiers - 1; tier >= 0; tier--) {
            const top = y - tall + Math.round(crown * (tier / tiers) * 0.86);
            const bottom = y - tall + Math.round(crown * ((tier + 1) / tiers));
            const reach = half * (0.3 + 0.7 * (tier + 1) / tiers);
            for (let py = top; py <= bottom + 2; py++) {
                const down = (py - top) / (bottom - top);
                const w = Math.max(0.5, reach * Math.pow(Math.min(1, down), 0.85));
                for (let dx = -Math.round(w); dx <= Math.round(w); dx++) {
                    // The ends of the branches droop in points
                    const point = Math.abs(((dx + 60 + tier * 2) % 5) - 2);
                    if (py > bottom - 2 + (tiny ? 1 : point) - Math.abs(dx) / half * 2) continue;
                    if (Math.abs(dx) >= w - 1 && (py + tier) % 3 === 0 && !tiny) continue;
                    const round = dx / (reach + 1) * side;
                    const shade = 0.42 + round * 0.42 + (0.5 - down) * 0.5 + (hash(dx + 90, py * 3) - 0.5) * 0.5;
                    put(x + dx, py, greens[clamp(Math.round(shade * 4 + (threshold(x + dx, py) - 0.5)), 0, 4)]);
                }
            }
        }
        // The star on top
        const gold = pack(light.night > 0.4 ? [255, 226, 110] : lit(light, [255, 214, 64], 0.9));
        const pale = pack(light.night > 0.4 ? [255, 250, 214] : lit(light, [255, 244, 180], 0.9));
        const crownTop = y - tall - (tiny ? 1 : 3);
        (tiny ? ['.g.', 'gpg', '.g.'] : ['...g...', '...g...', '.ggpgg.', '..gpg..', '..ggg..', '.g...g.'])
            .forEach((row, dy) => [...row].forEach((letter, dx) => {
                if (letter !== '.') put(x + dx - (row.length >> 1), crownTop + dy - (tiny ? 1 : 2), letter === 'g' ? gold : pale);
            }));
        // Sand heaped around the foot, to hold it up
        const heap = litColours(light, { a: ['#ecd4a4', 0.6], b: ['#b89a6c', 0.15] });
        const mound = tiny ? 3 : 8;
        for (let dx = -mound; dx <= mound; dx++) {
            const h = Math.round((1 - (dx / mound) ** 2) * (tiny ? 1.4 : 3.4));
            for (let dy = 0; dy < h; dy++) put(x + dx, y + 1 - dy, dy === h - 1 || dx * side > 2 ? heap.a : heap.b);
        }
    }

    // Lights on the tree, in five loops. Each one fades in and out in its own
    // time, never quicker than once in two seconds.
    function treeLights({ tree }, tiny) {
        const bulbs = [];
        const loops = tiny ? 3 : 5;
        for (let loop = 0; loop < loops; loop++) {
            const count = tiny ? loop + 1 : loop + 2;
            const reach = tree.half * (0.3 + 0.7 * (loop + 1) / loops) * 0.76;
            for (let i = 0; i < count; i++) {
                const f = count === 1 ? 0.2 : i / (count - 1) * 2 - 1;
                bulbs.push({
                    x: tree.x + Math.round(f * reach),
                    y: tree.y - tree.tall + Math.round(tree.tall * 0.88 * (loop + 0.62) / loops + (1 - f * f) * (tiny ? 0 : 3) + f),
                    colour: (loop * 2 + i) % BULBS.length,
                    beat: hash(loop * 7 + i, 5)
                });
            }
        }
        return bulbs;
    }

    function paintTreeLights(px, place, light, bulbs, seconds) {
        const { width, tiny } = place;
        bulbs.forEach(({ x, y, colour, beat }) => {
            const bulb = parse(BULBS[colour]);
            const on = Math.sin((seconds / (2.6 + beat * 2) + beat) * Math.PI * 2) > -0.45;
            const at = y * width + x;
            px[at] = pack(on ? mix(bulb, [255, 255, 255], 0.35) : mix(bulb, [0, 0, 0], 0.45));
            if (tiny) return;
            const rim = pack(on ? bulb : mix(bulb, [0, 0, 0], 0.55));
            px[at + 1] = rim;
            px[at + width] = rim;
            px[at + width + 1] = pack(mix(bulb, [0, 0, 0], on ? 0.3 : 0.65));
            if (!on || light.night < 0.3) return;
            // A halo, after dark
            [[-1, 0], [2, 0], [0, -1], [1, 2], [-1, 1], [2, 1], [1, -1], [0, 2]].forEach(([dx, dy]) => {
                const spot = (y + dy) * width + x + dx;
                const under = px[spot];
                px[spot] = pack(mix([under & 255, (under >> 8) & 255, (under >> 16) & 255], bulb, 0.3 * light.night).map(coarse));
            });
        });
    }

    // --- The presents: one for each day of December, up to Christmas Eve ---

    const PAPER = [
        { paper: '#d42a2a', ribbon: '#ffd75c' }, { paper: '#2a62c4', ribbon: '#ffffff' },
        { paper: '#1f8a48', ribbon: '#ff5046' }, { paper: '#e8b83a', ribbon: '#b01c2c' },
        { paper: '#f2ece0', ribbon: '#d42a2a' }, { paper: '#8a3ca8', ribbon: '#ffd75c' },
        { paper: '#2fa4a4', ribbon: '#ffffff' }, { paper: '#e0608c', ribbon: '#fff0c0' }
    ];

    // Placed by hand, in the order they arrive: across from the trunk, how far
    // forward its foot is, width, height, and which row it's in. The pile fills
    // out along the front, then stacks up.
    const PRESENTS = [
        [-11, 5, 12, 9, 0], [4, 6, 10, 7, 0], [-23, 4, 11, 10, 0], [15, 4, 12, 8, 0], [-3, 10, 9, 6, 1],
        [-34, 6, 10, 8, 0], [28, 5, 8, 10, 0], [-17, 11, 11, 6, 1], [9, 12, 12, 6, 1], [-22, -6, 9, 7, 0.1],
        [16, -4, 10, 7, 0.1], [-33, -2, 8, 7, 0.1], [23, 12, 10, 7, 1], [-30, 12, 11, 7, 1], [28, -5, 7, 6, 0.1],
        [-10, -4, 9, 6, 0.1], [5, -1, 8, 6, 0.1], [-21, -13, 7, 5, 0.2], [34, 12, 7, 5, 1], [-41, 9, 9, 9, 0.5],
        [17, -11, 8, 5, 0.2], [-6, 15, 11, 5, 2], [-40, 0, 7, 5, 0.6], [-9, -10, 7, 6, 0.2]
    ];

    function paintPresent(px, place, light, x, foot, w, h, { paper, ribbon }, extra) {
        const { width, height, tiny } = place;
        const shades = litColours(light, {
            face: [paper, 0.5], lid: [paper, 1], edge: [paper, 0.05], ribbon: [ribbon, 0.7], bow: [ribbon, 1], tuck: [ribbon, 0.1]
        }, extra);
        const put = (dx, dy, colour) => {
            const at = (foot - dy) * width + x + dx;
            if (x + dx >= 0 && x + dx < width && foot - dy >= 0 && foot - dy < height) px[at] = colour;
        };
        const middle = (w - 1) >> 1;
        const dark = light.from.right < 0 ? w - 1 : 0;
        for (let dy = 0; dy < h; dy++) {
            for (let dx = 0; dx < w; dx++) {
                let colour = dy >= h - 2 ? shades.lid : dx === dark || dy === 0 ? shades.edge : shades.face;
                if (dy === h - 3 && h > 5) colour = shades.edge;
                if (dx === middle || (dx === middle + 1 && w > 8)) colour = dy === h - 3 ? shades.tuck : shades.ribbon;
                put(dx, dy, colour);
            }
        }
        if (tiny) return;
        [[-2, 1], [-1, 1], [-2, 0], [2, 1], [1, 1], [2, 0], [0, 0]].forEach(([dx, dy]) => put(middle + dx, h + dy, dy ? shades.bow : shades.ribbon));
    }

    // Boxes with their lids off, and the paper nobody has picked up
    const OPENED = [
        [-26, 4, 13, 8, 0], [14, 5, 12, 7, 3], [-6, 9, 10, 6, 1]
    ];
    const SCRAPS = [
        [-38, 9, 0], [-13, 13, 3], [6, 12, 2], [30, 10, 5], [22, 14, 0], [-30, 14, 7], [36, 5, 4], [-1, 3, 6]
    ];

    function paintOpened(px, place, light, x, ground, scale, extra) {
        const { width, height, tiny } = place;
        const put = (px0, py, colour) => {
            if (px0 >= 0 && px0 < width && py >= 0 && py < height) px[py * width + px0] = colour;
        };
        SCRAPS.forEach(([dx, dy, n], i) => {
            const shades = litColours(light, { a: [PAPER[n].paper, 0.8], b: [PAPER[n].paper, 0.05], c: [PAPER[n].ribbon, 0.8] }, extra);
            const rows = tiny ? ['ab'] : i % 2 ? ['..a.a..', '.aabba.', 'abcaabb', '.bb.ab.'] : ['.aa...', 'aabca.', '.babba', '...bb.'];
            rows.forEach((row, r) => [...row].forEach((letter, c) => {
                if (letter !== '.') put(x + Math.round(dx * scale) + c, ground + Math.round(dy * scale) - rows.length + r, shades[letter]);
            }));
        });
        OPENED.slice(0, tiny ? 2 : 3).forEach(([dx, dy, w, h, n]) => {
            const { paper, ribbon } = PAPER[n];
            const shades = litColours(light, {
                face: [paper, 0.5], edge: [paper, 0.05], tissue: ['#ffffff', 0.7], fold: ['#c8ccd8', 0.2], ribbon: [ribbon, 0.7], lid: [paper, 1]
            }, extra);
            const bw = Math.max(4, Math.round(w * scale));
            const bh = Math.max(2, Math.round(h * scale));
            const left = x + Math.round(dx * scale);
            const foot = ground + Math.round(dy * scale);
            for (let r = 0; r < bh; r++) {
                for (let c = 0; c < bw; c++) {
                    put(left + c, foot - r, r === bh - 1 ? shades.edge : c === (bw >> 1) ? shades.ribbon : c === 0 || r === 0 ? shades.edge : shades.face);
                }
            }
            // Tissue paper standing up out of it, and the lid leaning on the side
            for (let c = 1; c < bw - 1; c++) {
                const up = 1 + Math.round(hash(c, n) * (tiny ? 0 : 2));
                for (let r = 0; r < up; r++) put(left + c, foot - bh - r, r === up - 1 ? shades.tissue : shades.fold);
            }
            if (tiny) return;
            for (let r = 0; r < w - 2; r++) {
                put(left + w + 1 + Math.floor(r / 4), foot - w + 3 + r, shades.lid);
                put(left + w + 2 + Math.floor(r / 4), foot - w + 3 + r, r === (w >> 1) - 1 ? shades.ribbon : shades.edge);
            }
        });
    }

    function paintPresents(px, place, light, { month, day }, { tree, scale }) {
        const extra = [0.42, 0.34, 0.24].map(n => n * light.night);
        const ground = tree.y;
        if ((month === 12 && day >= 25) || (month === 1 && day <= 6)) {
            paintOpened(px, place, light, tree.x, ground, scale, extra);
            return;
        }
        const count = month === 12 ? Math.min(day, 24) : 3;
        PRESENTS.slice(0, count)
            .map(([dx, foot, w, h, row], n) => ({ dx, foot, w, h, row, style: PAPER[(n * 5 + (n >> 3)) % PAPER.length] }))
            .sort((a, b) => a.row - b.row)
            .forEach(({ dx, foot, w, h, style }) => {
                paintPresent(px, place, light, tree.x + Math.round(dx * scale), ground + Math.round(foot * scale),
                    Math.max(3, Math.round(w * scale)), Math.max(3, Math.round(h * scale)), style, extra);
            });
    }

    // --- The braai, the cooler box and the chair ---

    // Half a drum on legs, with a coil of boerewors and two chops on the grid
    const BRAAI = [
        '......wwwww....mm...mm......',
        '.....wvvvvww..mnnm.mnnm.....',
        '.ssssssssssssssssssssssssss.',
        '..k......................k..',
        '..k......................k..',
        '..kkkkkkkkkkkkkkkkkkkkkkkk..',
        '..kdddlllldddddddddddddddk..',
        '..kddddddddddddddddddddddk..',
        '...kddddddddddddddddddddk...',
        '...kkddddddddddddddddddkk...',
        '....kkkddddddddddddddkkk....',
        '.....kkkkkkddddddkkkkkk.....',
        '.....g...kkkkkkkkkk...g.....',
        '.....g................g.....',
        '.....g................g.....',
        '....gg................gg....',
        '....g..................g....',
        '....gggggggggggggggggggg....',
        '....g..................g....',
        '...gg..................gg...',
        '...g....................g...',
        '...g....................g...'
    ];
    const SMALL_BRAAI = ['ssssssssss', 'k........k', 'kddddddddk', '.kkddddkk.', '..g.kk.g..', '..g....g..', '.g......g.'];
    const COOLER = [
        '...hhhhhhhhhhhh...',
        '..h............h..',
        '.WWWWWWWWWWWWWWWW.',
        'WWWWWWWWWWWWWWWWWw',
        'wwwwwwwwwwwwwwwwww',
        '.BBBBBBBBBBBBBBBb.',
        '.BBBBBBBBBBBBBBBb.',
        '.BBBWWWWBBBBBBBBb.',
        '.BBBBBBBBBBBBBBBb.',
        '.BBBBBBBBBBBBBBBb.',
        '.bbbbbbbbbbbbbbbb.'
    ];
    const CHAIR = [
        '..k..................k..',
        '..kGGGGGGGGGGGGGGGGGGk..',
        '..kGLLLLLLLLLLLLLLLLGk..',
        '..kGLLLLLLLLLLLLLLLGGk..',
        '..kGLLLLLLLLLLLLLLLGGk..',
        '..kGGLLLLLLLLLLLLLLGGk..',
        '..kGGGLLLLLLLLLLLGGGGk..',
        '..kGGGGGGGGGGGGGGGGGGk..',
        '..kgGGGGGGGGGGGGGGGGgk..',
        '..kgggGGGGGGGGGGGGgggk..',
        'kkkkggggggggggggggggkkkk',
        'kBBkkgggggggggggggggkBBk',
        '.k..GGGGGGGGGGGGGGGG..k.',
        '.k.GLLLLLLLLLLLLLLLLG.k.',
        '.k.GLLLLLLLLLLLLLLLLG.k.',
        '.kGGGGGGGGGGGGGGGGGGGGk.',
        '.kkggggggggggggggggggkk.',
        '.k.s...s........s...s.k.',
        '.k..s...s......s...s..k.',
        '.k...s...s....s...s...k.',
        '.k....s...s..s...s....k.',
        '.k.....s...ss...s.....k.',
        '.k....s...s..s...s....k.',
        '.k...s...s....s...s...k.',
        '.k..s...s......s...s..k.',
        '.kks..............s..kk.'
    ];
    const HAT = [
        '...RRRR....',
        '..RRRRRRR..',
        '.RRRRRrRRR.',
        '.RRRRr..rRR',
        '.RRRRr..WWW',
        'WWWWWWW.WWW',
        'WWWWWWW....'
    ];

    function paintBeachThings(px, place, light, date) {
        const things = layOutChristmas(place);
        const { tree, scale, chair, cooler, braai } = things;
        const small = place.tiny;
        const size = small ? 0.42 : 1;

        paintShadow(px, place, light, tree.x, tree.y + Math.round(4 * size), Math.round(30 * size), Math.max(1, Math.round(5 * size)));
        paintShadow(px, place, light, braai.x + Math.round(14 * size) - (small ? 1 : 0), braai.y, Math.round(14 * size), small ? 1 : 3);
        if (chair) paintShadow(px, place, light, chair.x + 12, chair.y, 13, 3);
        paintGlow(px, place, light, tree.x, tree.y, Math.round(62 * size), [26, 17, 8]);
        paintGlow(px, place, light, braai.x + Math.round(14 * size), braai.y - Math.round(4 * size), Math.round(40 * size), [34, 13, 3]);

        paintTree(px, place, light, tree);
        paintPresents(px, place, light, date, { tree, scale });

        const warm = [0.4, 0.27, 0.15].map(n => n * light.night);
        if (chair) {
            stamp(px, place, CHAIR, chair.x, chair.y - CHAIR.length + 1, litColours(light, {
                k: ['#383c44', 0.3], s: ['#8c929c', 0.5], G: ['#2c6c5c', 0.4], L: ['#3c8874', 0.7], g: ['#1c4a40', 0.1], B: '#50545c'
            }, warm));
            stamp(px, place, HAT, chair.x - 1, chair.y - CHAIR.length - 3, litColours(light, {
                R: ['#e01c24', 0.6], r: ['#98101c', 0.2], W: ['#ffffff', 0.7]
            }, warm));
        }
        stamp(px, place, small ? SMALL_BRAAI : BRAAI, braai.x, braai.y - (small ? SMALL_BRAAI : BRAAI).length + 1, litColours(light, {
            k: ['#24242a', 0.4], d: ['#3c3a40', 0.5], l: ['#6c6a70', 0.8], g: ['#4c4c54', 0.5], s: ['#b0b4bc', 0.7],
            w: ['#8c3c20', 0.8], v: ['#5c2414', 0.3], m: ['#a05a34', 0.8], n: ['#6c3018', 0.4]
        }, warm));
        if (cooler) {
            paintShadow(px, place, light, cooler.x + 9, cooler.y, 10, 2);
            stamp(px, place, COOLER, cooler.x, cooler.y - COOLER.length + 1, litColours(light, {
                h: ['#d8dce4', 0.7], W: ['#f8f8fc', 0.7], w: ['#b8c0cc', 0.2], B: ['#2458b4', 0.6], b: ['#163a80', 0.1]
            }, warm));
        }
        return { ...things, bulbs: treeLights(things, small) };
    }

    // The front of the dunes, along the bottom of the screen: how high the
    // sand is, as a part of the width across, in pixels above the bottom edge
    const DUNE = [
        [0, 34], [0.06, 31], [0.13, 34], [0.2, 25], [0.27, 19], [0.36, 17], [0.45, 10], [0.52, 4], [0.6, 0], [0.97, 0], [1, 9]
    ];
    // Tussocks of dune grass, leaning the way the south-easter leaves them.
    // Across, how many blades, how long.
    const TUSSOCKS = [
        [0.012, 34, 27], [0.052, 20, 17], [0.088, 38, 30], [0.128, 24, 20], [0.168, 32, 24], [0.205, 18, 15], [0.248, 26, 19],
        [0.30, 16, 13], [0.352, 22, 16], [0.42, 12, 10], [0.997, 22, 20]
    ];

    function paintDunes(px, place, light) {
        const { width, height, tiny } = place;
        if (tiny) return;
        const size = clamp(height / 450, 0.8, 1.2);
        const sand = makeRamp([
            [0, lit(light, parse('#a08050'), 0.02)], [0.5, lit(light, parse('#dcc28e'), 0.35)], [1, lit(light, parse('#f8e6be'), 0.7)]
        ], 6);
        const duneAt = x => height - (along(DUNE, x / width) + (noise(x / 26, 401) - 0.5) * 5) * size;
        for (let x = 0; x < width; x++) {
            const top = Math.round(duneAt(x));
            const slope = duneAt(x + 4) - duneAt(x - 4);
            for (let y = top; y < height; y++) {
                const deep = (y - top) / (34 * size);
                const t = 0.78 - deep * 0.75 - slope * 0.05 * light.from.right + (noise(x / 12 + y / 5, 403) - 0.5) * 0.4;
                px[y * width + x] = pick(sand, y === top ? 0.95 : t, x, y);
            }
        }

        const blades = ['#2c3c24', '#4a5c30', '#6c7a3c', '#98944c', '#c8b670', '#e4d69a']
            .map((hex, i) => pack(lit(light, parse(hex), 0.1 + i * 0.16)));
        TUSSOCKS.forEach(([across, count, long], n) => {
            const wide = count * 0.42 * size;
            // Back to front, so the short ones at the foot hide where it starts
            for (let i = 0; i < count; i++) {
                const front = i / count;
                const f0 = hash(i, n + 200) * 2 - 1;
                const x0 = across * width + f0 * wide;
                const y0 = duneAt(clamp(x0, 0, width - 1)) + 2 + front * 5;
                const length = long * size * (1 - front * 0.45) * (0.65 + 0.35 * hash(i, n + 220)) * (1 - Math.abs(f0) * 0.3);
                const lean = 0.42 + hash(i, n + 240) * 0.4 + f0 * 0.32;
                const tone = hash(i, n + 260);
                let lastY = Math.round(y0);
                for (let k = 0; k <= length; k += 0.5) {
                    const f = k / length;
                    const x = Math.round(x0 + lean * length * f * f);
                    const y = Math.round(y0 - k * (1 - f * f * 0.3));
                    if (x < 0 || x >= width || y < 0 || y >= height || y > lastY) continue;
                    lastY = y;
                    px[y * width + x] = blades[clamp(Math.floor(f * 3.4 + tone * 2.2 + front * 0.6 - 0.3), 0, 5)];
                }
            }
        });
    }

    // --- What moves ----------------------------------------------------------------------

    // A tile of soft cloud, worked out once
    let cloudTile = null;
    const TILE = 256;
    function getCloudTile() {
        if (cloudTile) return cloudTile;
        cloudTile = new Float32Array(TILE * TILE);
        [[8, 0.5], [16, 0.27], [32, 0.15], [64, 0.08]].forEach(([cells, weight], octave) => {
            const size = TILE / cells;
            const corner = (x, y) => hash(x % cells + octave * 71, y % cells + 300);
            for (let y = 0; y < TILE; y++) {
                const gy = Math.floor(y / size);
                const ty = smooth(0, 1, y / size - gy);
                for (let x = 0; x < TILE; x++) {
                    const gx = Math.floor(x / size);
                    const tx = smooth(0, 1, x / size - gx);
                    cloudTile[y * TILE + x] += weight * lerp(
                        lerp(corner(gx, gy), corner(gx + 1, gy), tx),
                        lerp(corner(gx, gy + 1), corner(gx + 1, gy + 1), tx), ty
                    );
                }
            }
        });
        return cloudTile;
    }

    // The tablecloth. The south-easter pushes damp air up the back of the
    // mountain, it turns to cloud at the top, spills over the front and warms
    // away to nothing partway down. So it isn't a cap that sits there: it's
    // billows that swell up behind the rim, roll over it and come apart, with
    // threads of cloud running down the gullies below them.

    // The edge it pours over: level along the table, then falling away past
    // the cable station towards Kloof Nek, where it's torn to scraps. It
    // starts in from the table's left end, so Devil's Peak and the gap beside
    // it always stand clear.
    const CLOTH_RIM = [
        [1000, 351], [1118, 353], [1458, 341], [1780, 337], [1850, 314], [1930, 288], [2040, 246], [2160, 206]
    ];
    // How high it stands above that edge
    const CLOTH_BANK = [
        [1040, 0], [1080, 12], [1150, 40], [1240, 66], [1330, 76], [1440, 68], [1600, 50], [1760, 32], [1850, 18], [2160, 6]
    ];
    const BILLOWS = 72;

    function makeCloth(place, light, day) {
        const { width, toX, toU, toY, up, across } = place;
        const from = Math.max(0, Math.floor(toX(1000)));
        const to = Math.min(width - 1, Math.ceil(toX(2240)));
        // It builds through the day and is at its thickest late in the afternoon
        const hour = light.minutes / 60;
        const strength = 0.84 + 0.2 * smooth(9, 16, hour) - 0.1 * smooth(21, 24, hour) + 0.1 * (hash(day, 77) - 0.5);
        const columns = [];
        for (let x = from; x <= to; x++) {
            const u = toU(x);
            // It finds the gullies, and runs furthest down Platteklip
            const gully = Math.max(...MASSIF_GULLIES.map(([start, drift, depth]) =>
                depth * (1 - smooth(0, 38, Math.abs(u - start - drift * 60)))));
            columns.push({
                rim: toY(along(CLOTH_RIM, u)),
                bank: along(CLOTH_BANK, u) * up * strength * 0.62,
                fall: up * strength * (62 + 78 * gully) * smooth(1040, 1150, u) * (1 - smooth(1760, 1950, u))
            });
        }
        const bright = lit(light, [255, 255, 255], 0.95);
        // Never brighter than white, or the light's own colour is lost
        const sunny = mix(bright.map(n => n * Math.min(1, 254 / Math.max(...bright))), [255, 255, 255], 0.2 * (1 - light.night));
        const shaded = mix(lit(light, [172, 190, 226], 0.02), light.sky[3], 0.22);
        const shades = makeRamp([[0, shaded], [0.5, mix(shaded, sunny, 0.5)], [1, sunny]], 7);
        // Where it's thin the rock shows through, so it's never as bright
        const rock = mix(lit(light, [140, 124, 112], 0.2), light.haze, 0.35);
        const veil = makeRamp([[0, mix(rock, shaded, 0.5)], [1, mix(shaded, sunny, 0.45)]], 5);
        const y = Math.max(0, Math.floor(toY(352 + 130)));
        return {
            x: from, y, w: to - from + 1, h: Math.ceil(toY(150)) - y,
            columns, shades, veil, strength, lean: light.from.right < 0 ? -1 : 1, grain: 0.19 / across
        };
    }

    function paintCloth(px, place, cloth, seconds) {
        const { width, up, across, toX, toY } = place;
        const { columns, shades, veil, grain, lean, strength } = cloth;
        const tile = getCloudTile();
        const mask = TILE - 1;
        const last = shades.length - 1;
        const right = cloth.x + cloth.w;
        const foot = cloth.y + cloth.h;

        // What's already over the edge, in threads
        for (let i = 0; i < cloth.w; i++) {
            const { rim, bank, fall } = columns[i];
            const x = cloth.x + i;
            const gx = i * grain;
            const run = fall * (0.3 + tile[(70 << 8) | ((gx * 1.3 - seconds * 0.3) & mask)] * 1.35);
            if (bank < 1.5 && run < 3) continue;
            const first = Math.max(cloth.y, Math.round(rim - bank));
            const end = Math.min(foot - 1, rim + run);
            for (let y = first; y <= end; y++) {
                const below = (y - rim) / (run + 0.01);
                const drop = (y - rim) * grain;
                const u = gx * 1.5 - drop * 0.4 - seconds * 0.3;
                const v = drop * 0.8 - seconds * 1.7;
                const thread = tile[((v & mask) << 8) | (u & mask)];
                const cover = below <= 0 ? 1 : 1.2 - below * 1.05 - (0.62 - thread) * 1.9 * Math.min(1, below * 4);
                const grid = threshold(x, y);
                if (cover <= grid) continue;
                px[y * width + x] = pick(veil, 0.95 - Math.max(0, below) * 0.95 + (thread - 0.5) * 1.1, x, y);
            }
        }

        // The billows, from the ones still coming up behind to the ones going over
        const billows = [];
        for (let i = 0; i < BILLOWS; i++) {
            const life = 34 + hash(i, 601) * 22;
            const turn = seconds / life + hash(i, 602);
            const born = Math.floor(turn);
            billows.push({ age: turn - born, u: 1066 + (i + hash(i, born + 603)) / BILLOWS * 1114, size: hash(i, born + 604) });
        }
        billows.sort((a, b) => a.age - b.age);
        billows.forEach(({ age, u: start, size }) => {
            const u = start + age * 46;
            const bank = along(CLOTH_BANK, u);
            const swell = Math.sin(Math.min(1, age * 1.5 + 0.12) * Math.PI * 0.62);
            const radius = (17 + size * 27) * (0.36 + bank / 88) * swell * strength;
            const h = along(CLOTH_RIM, u) + (bank - radius * 0.55) * (1 - age * age * 1.05) * strength - age * age * 26;
            const cx = toX(u);
            const cy = toY(h);
            // Past the cable station it's torn into flat scraps
            const torn = u > 1800;
            const rx = radius * across * (torn ? 2.5 : 1.88);
            const ry = radius * up * (torn ? 0.6 : 0.86);
            if (rx < 0.8 || u > 2120) return;
            const fade = clamp((1 - age) * 3.4);
            const appear = clamp(age * 9);
            for (let y = Math.max(cloth.y, Math.ceil(cy - ry)); y <= Math.min(foot - 1, cy + ry); y++) {
                const dy = (y - cy) / ry;
                const half = rx * Math.sqrt(1 - dy * dy);
                for (let x = Math.max(cloth.x, Math.ceil(cx - half)); x <= Math.min(right - 1, cx + half); x++) {
                    const dx = (x - cx) / rx;
                    // Nibbled at the edges, so they're not balls
                    const nibble = tile[(((y * 5 * grain + size * 200) & mask) << 8) | ((x * 5 * grain - cx * 5 * grain + size * 900) & mask)] - 0.5;
                    if (!torn && dx * dx + dy * dy > 0.86 + nibble * 0.9) continue;
                    const grid = threshold(x, y);
                    // Round and solid on top, nothing much underneath
                    const cover = Math.min(1.05 - Math.max(0, dy + 0.05) * (torn ? 0.3 : 1.25), fade * (1.3 - dx * dx * 0.7), appear * 1.2);
                    if (cover <= grid) continue;
                    const step = clamp(0.44 - dy * 0.62 + dx * lean * 0.26 + nibble * 0.7) * last;
                    const s = step | 0;
                    px[y * width + x] = shades[step - s > grid ? Math.min(last, s + 1) : s];
                }
            }
        });
    }

    // Coals, and a thread of smoke going the way the wind does
    function paintCoals(px, place, light, { braai }, seconds) {
        const { width, tiny } = place;
        const glow = ['#5c140c', '#b0280c', '#f05010', '#ff9428', '#ffd86c'].map(hex => pack(parse(hex)));
        const [left, top, w, h] = tiny ? [braai.x + 1, braai.y - 5, 8, 1] : [braai.x + 3, braai.y - 18, 22, 2];
        for (let dy = 0; dy < h; dy++) {
            for (let dx = 0; dx < w; dx++) {
                const breath = Math.sin(seconds * (0.5 + hash(dx, 41) * 0.7) + hash(dx, dy + 43) * 6.3) * 0.5 + 0.5;
                const heat = hash(dx, dy + 47) * 0.62 + breath * 0.38 + (dy ? 0.12 : -0.06);
                px[(top + dy) * width + left + dx] = glow[clamp(Math.floor(heat * 5), 0, 4)];
            }
        }
        if (tiny) return;
        const smoke = [
            pack(mix(light.sea[3], lit(light, [240, 240, 244], 0.6), 0.8)),
            pack(mix(light.sea[2], lit(light, [236, 238, 244], 0.5), 0.6))
        ];
        for (let k = 0; k < SMOKE_RISE; k++) {
            const f = k / SMOKE_RISE;
            const sway = Math.sin(k / 6.5 - seconds * 1.1) * (0.4 + f * 2.6) + Math.sin(k / 15 - seconds * 0.6) * f * 3;
            const x = Math.round(braai.x + 11 + f * f * 15 + sway);
            const y = braai.y - 23 - k;
            const thick = 1 + Math.floor(f * 2.6);
            for (let dx = 0; dx < thick; dx++) {
                if ((1 - f) * 0.95 < threshold(x + dx, y + Math.floor(seconds * 3)) || x + dx >= width || y < 0) continue;
                px[y * width + x + dx] = smoke[f < 0.5 ? 0 : 1];
            }
        }
    }
    const SMOKE_RISE = 46;

    // Sun on the water. Each glint lasts about half a second, then it's somewhere else.
    function paintGlints(px, place, light, edge, seconds) {
        const { width, horizon, tiny } = place;
        const colour = pack(light.night > 0.6
            ? mix(light.sea[2], [255, 206, 130], 0.55)
            : mix(light.sea[0], lit(light, [255, 250, 226], 1).map(n => Math.min(255, n * 1.1)), 0.85));
        // They gather under the sun: to the left early on, to the right late
        const sunward = light.night > 0.6 ? 0.55 : clamp(0.5 + light.from.right * 0.6, 0.05, 0.95);
        const count = Math.round(width / (light.night > 0.6 ? 26 : tiny ? 12 : 9));
        for (let i = 0; i < count; i++) {
            const pace = 1.1 + hash(i, 501);
            const turn = seconds / pace + hash(i, 502);
            const phase = Math.floor(turn);
            const age = turn - phase;
            if (age > 0.45) continue;
            const spot = hash(i * 31 + phase, 503);
            const x = Math.floor((i % 3 ? sunward + (spot - 0.5) * 0.55 : spot) * (width - 4));
            if (x < 0 || x > width - 4) continue;
            const y = Math.round(horizon + 2 + Math.pow(hash(phase, i + 504), 1.4) * (edge[x] - horizon) * 0.72);
            const long = age > 0.12 && age < 0.33 && !tiny ? 3 : 1;
            const start = y * width + x + (long === 3 ? 0 : 1);
            for (let dx = 0; dx < long; dx++) px[start + dx] = colour;
        }
    }

    // --- The noon gun ---

    // Fired at Lion Battery on Signal Hill at twelve, every day but Sundays
    // and public holidays. These are the ones in season, as month-day.
    const GUN_HOLIDAYS = ['12-16', '12-25', '12-26', '1-1'];
    const GUN_PLACE = { u: 2652, h: 82 };
    // How old the smoke is in a picture that doesn't move, in seconds
    const GUN_STILL = 5;

    /** Whether this is the minute it's fired. Without a year there's no telling a Sunday, so it isn't. */
    function firesNoonGun({ year, month, day, hour, minute }) {
        if (!year || hour !== 12 || minute !== 0) return false;
        const date = new Date(Date.UTC(year, month - 1, day));
        const isHoliday = () => GUN_HOLIDAYS.includes(`${date.getUTCMonth() + 1}-${date.getUTCDate()}`);
        const weekday = date.getUTCDay();
        if (weekday === 0 || isHoliday()) return false;
        // A holiday that falls on a Sunday is kept on the Monday
        date.setUTCDate(date.getUTCDate() - 1);
        return !(weekday === 1 && isHoliday());
    }

    // The part of the picture its smoke can reach
    function gunPatch({ width, horizon, toX, toY }) {
        const x = clamp(Math.floor(toX(2580)), 0, width);
        const y = Math.max(0, Math.floor(toY(260)));
        return { x, y, w: clamp(Math.ceil(toX(3080)), 0, width) - x, h: horizon - y };
    }

    // The lobes of one puff: across, up and radius, as parts of its size
    const PUFF = [[-0.55, -0.1, 0.5], [0.5, -0.12, 0.55], [-0.2, 0.32, 0.6], [0.32, 0.4, 0.5], [0, -0.05, 0.68], [0.95, 0.12, 0.36]];

    // It bursts in about a second, then goes the way the tablecloth goes, to
    // the right, spreading and thinning until the minute's up
    function paintNoonGun(px, place, light, age) {
        const { width, toX, toY, up, across } = place;
        const patch = gunPatch(place);
        const burst = 1 - Math.exp(-(age + 0.25) / 0.6);
        const gone = clamp(age / 58);
        if (gone >= 1) return;
        const size = up * (8 + 13 * burst + 21 * gone);
        const cx = toX(GUN_PLACE.u) + across * (10 * burst + 215 * gone);
        const cy = toY(GUN_PLACE.h + 9 * burst + 62 * Math.pow(gone, 0.8));
        const shades = makeRamp([
            [0, mix(lit(light, [176, 184, 200], 0.1), light.haze, 0.25)], [1, lit(light, [255, 255, 255], 0.95)]
        ], 5);
        const thick = 1.5 * Math.pow(1 - gone, 0.85);
        PUFF.forEach(([dx, dy, r], n) => {
            const rx = Math.max(1, r * size * (1.15 + gone * 0.9));
            const ry = Math.max(1, r * size);
            const lx = cx + dx * size * (1 + gone * 1.1) + Math.sin(age / 7 + n * 2) * gone * 2;
            const ly = cy - dy * size + Math.cos(age / 9 + n * 3) * gone * 1.5;
            for (let y = Math.max(patch.y, Math.ceil(ly - ry)); y <= Math.min(patch.y + patch.h - 1, ly + ry); y++) {
                for (let x = Math.max(patch.x, Math.ceil(lx - rx)); x <= Math.min(patch.x + patch.w - 1, lx + rx); x++) {
                    const ex = (x - lx) / rx;
                    const ey = (y - ly) / ry;
                    const d = ex * ex + ey * ey;
                    if (d > 1 || thick * (1.1 - d * 0.75 * gone - gone * 0.2) <= threshold(x, y)) continue;
                    px[y * width + x] = pick(shades, 0.62 - ey * 0.5, x, y);
                }
            }
        });
        // The flash, gone before you're sure you saw it
        if (age < 0.3) {
            const flash = pack([255, 216, 96]);
            const fx = Math.round(toX(GUN_PLACE.u));
            const fy = Math.round(toY(GUN_PLACE.h));
            for (let dx = 0; dx < 3; dx++) px[fy * width + fx + dx] = flash;
        }
    }

    // Eight reindeer would be a smudge at this size, so there are two
    const SLEIGH = [
        '...R................a.a......a.a.',
        '..bbW...............aa.......aa..',
        '.bbbkk..............kk.......kkn.',
        'k.bbkkk..k.sss.kkkkkkk.skkkkkkk..',
        'kkkkkkkkkks...s.kkkkkk.s.kkkkkk..',
        '.kkkkkkkk.......k.k.k.k..k.k.k.k.',
        '..k....k..k....k..k..k..k..k..k..',
        'kkkkkkkkkk.......................'
    ];

    function paintSleigh(px, place, light, { x, y }) {
        const silver = strength => pack(mix(light.sky[1], [206, 214, 244], strength));
        stamp(px, place, SLEIGH, x, y, {
            k: silver(0.6), a: silver(0.75), s: silver(0.3), b: pack([136, 96, 64]), R: pack([224, 48, 48]), W: silver(1), n: pack([255, 70, 56])
        });
    }

    // --- Putting it together ------------------------------------------------------------------

    /** Everything that stays still for this minute, and what's needed to paint the rest */
    function buildScene(width, height, date) {
        const image = new ImageData(width, height);
        const px = new Uint32Array(image.data.buffer);
        const place = layOut(width, height);
        const light = lightAt(date.hour, date.minute);

        paintSky(px, place, light);
        paintStars(px, place, light);
        paintCirrus(px, place, light);
        if (showsBethlehemStar(date, light)) paintBethlehemStar(px, place, light);
        paintFarRange(px, place, light);
        MOUNTAINS.forEach(mountain => paintMountain(px, place, light, mountain));
        const lamps = paintCity(px, place, light);
        const sea = paintSea(px, place, light, lamps);
        paintBeach(px, place, light, sea);
        paintShip(px, place, light);
        paintKite(px, place, light);
        const things = paintBeachThings(px, place, light, date);
        paintDunes(px, place, light);

        const cloth = makeCloth(place, light, date.day);
        const still = px.slice();
        const { tree, braai } = things;
        // The parts of the picture that are painted again on every tick
        const patches = [
            cloth,
            { x: 0, y: place.horizon, w: width, h: Math.min(height, Math.ceil(Math.max(...sea.edge))) - place.horizon },
            { x: tree.x - tree.half, y: tree.y - tree.tall, w: tree.half * 2, h: tree.tall }
        ];
        if (!place.tiny) {
            const top = braai.y - 24 - SMOKE_RISE;
            patches.push({ x: braai.x, y: top, w: width - braai.x, h: braai.y - top });
        }
        // gunAge: how many seconds ago the noon gun went off, or null
        const gunAge = firesNoonGun(date) ? GUN_STILL : null;
        if (gunAge !== null) patches.push(gunPatch(place));
        return { image, px, still, place, light, cloth, sea, things, patches, date, gunAge, sleigh: null };
    }

    const MOUNTAINS = [
        {
            profile: MASSIF, gullies: MASSIF_GULLIES, haze: 0.3, rough: 5,
            cliffs: u => (u < 940 ? 292 - Math.abs(u - 790) * 0.12 : u < 1800 ? 214 : 214 - (u - 1800) * 0.2)
        },
        { profile: LIONS_HEAD, gullies: LIONS_GULLIES, haze: 0.26, rough: 4, cliffs: () => 182 },
        // Signal Hill is all grass, and by December it's gone gold
        { profile: SIGNAL_HILL, gullies: SIGNAL_GULLIES, haze: 0.22, rough: 3, cliffs: () => 400, grassy: 0.6 }
    ];

    /** Puts back what was behind one patch */
    function restore({ px, still, place: { width } }, { x, y, w, h }) {
        for (let row = y; row < y + h; row++) {
            const at = row * width + x;
            px.set(still.subarray(at, at + w), at);
        }
    }

    // The night of the 24th, until it gets light on the 25th. Every four
    // minutes something small crosses the sky, and takes about 26 seconds.
    const SLEIGH_EVERY = 240;
    const SLEIGH_TAKES = 26;

    /** Moves the sleigh along, and says which part of the picture that touches */
    function moveSleigh(scene, seconds) {
        const { place, light, date: { month, day }, sleigh } = scene;
        const night = month === 12 && light.night > 0.85 && (light.minutes > 766 ? day === 24 : day === 25);
        const at = ((seconds + SLEIGH_EVERY - 60) % SLEIGH_EVERY) / SLEIGH_TAKES;
        scene.sleigh = null;
        if (night && at < 1 && !place.tiny) {
            const w = SLEIGH[0].length;
            const x = Math.round(lerp(-w, place.width + w, at));
            // Up over the mountain and down the other side
            const y = Math.round(place.toY(560) - Math.sin(at * Math.PI) * place.horizon * 0.09);
            scene.sleigh = { x, y, w, h: SLEIGH.length };
        }
        // Where it was as well as where it is, inside the edges
        return [sleigh, scene.sleigh].filter(Boolean).map(({ x, y, w, h }) => {
            const left = clamp(x, 0, place.width);
            return { x: left, y: Math.max(0, y), w: clamp(x + w, 0, place.width) - left, h };
        }).filter(({ w }) => w > 0);
    }

    /** Paints everything that moves, as it is at this many seconds */
    function paintMoving(scene, seconds) {
        const { px, place, light, cloth, sea, things } = scene;
        paintCloth(px, place, cloth, seconds);
        paintGlints(px, place, light, sea.edge, seconds);
        paintTreeLights(px, place, light, things.bulbs, seconds);
        paintCoals(px, place, light, things, seconds);
        if (scene.gunAge !== null) paintNoonGun(px, place, light, scene.gunAge);
        if (scene.sleigh) paintSleigh(px, place, light, scene.sleigh);
    }

    return { buildScene, restore, moveSleigh, paintMoving, firesNoonGun };
})();

/** One still frame, at the canvas's own size. Desktop Themes uses it for its preview. */
function drawChristmasScene(canvas, date) {
    const scene = ChristmasScene.buildScene(canvas.width, canvas.height, date);
    ChristmasScene.paintMoving(scene, 40);
    canvas.getContext('2d').putImageData(scene.image, 0, 0);
}

let christmasWallpaper = null;

// About 7 pictures a second: enough for a cloud, and cheap
const CHRISTMAS_TICK_MS = 145;

function startChristmasWallpaper() {
    if (christmasWallpaper) return;
    const canvas = document.createElement('canvas');
    canvas.id = 'christmasWallpaper';
    canvas.setAttribute('aria-hidden', 'true');
    // Behind everything, and never in the way of a click on the desktop. Set
    // here so it can't push the page down if christmas.css didn't load.
    Object.assign(canvas.style, { position: 'fixed', top: 0, left: 0, zIndex: -1, pointerEvents: 'none' });
    const context = canvas.getContext('2d');
    const stillPlease = window.matchMedia('(prefers-reduced-motion: reduce)');
    const listeners = new AbortController();
    const { signal } = listeners;
    let scene = null;
    let drawn = '';
    let resizing = 0;
    // The minute on show, and when it began
    let minute = '';
    let minuteBegan = 0;
    // How long the picture has been moving for. It only counts while it does,
    // so after a rest everything carries on from where it was.
    let moving = 0;

    // Two or three screen pixels to each of the picture's, so it matches the
    // icons, and a 4K screen has no more to draw than a laptop
    function measure() {
        const { innerWidth } = window;
        // On a phone the address bar comes and goes as you scroll. 100vh is
        // the height without it, so the picture is always tall enough, and
        // stays as it is until the phone is turned.
        const probe = makeElement('div');
        probe.style.cssText = 'position: fixed; top: 0; width: 0; height: 100vh; visibility: hidden';
        document.body.append(probe);
        const fullHeight = probe.offsetHeight;
        probe.remove();
        const scale = Math.max(2, Math.round(Math.min(innerWidth, fullHeight * 16 / 9) / 960));
        return { scale, width: Math.ceil(innerWidth / scale), height: Math.ceil(fullHeight / scale) };
    }

    function draw() {
        const date = Christmas.today();
        const { scale, width, height } = measure();
        const now = [date.month, date.day, date.hour, date.minute].join();
        const key = [now, width, height].join();
        if (key === drawn || !width || !height) return;
        drawn = key;
        if (now !== minute) {
            minute = now;
            minuteBegan = performance.now() - secondsInto(date) * 1000;
        }
        if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
            // A whole number of screen pixels each, even if that runs a pixel over the edge
            canvas.style.width = `${width * scale}px`;
            canvas.style.height = `${height * scale}px`;
        }
        scene = ChristmasScene.buildScene(width, height, date);
        ageNoonGun();
        ChristmasScene.paintMoving(scene, seconds());
        context.putImageData(scene.image, 0, 0);
    }

    // The time that drives everything that moves. Fixed for anyone who'd
    // rather nothing did.
    function seconds() {
        return stillPlease.matches ? 40 : moving + 40;
    }

    // How far into this minute it is, for a page opened halfway through it.
    // A preview date's minutes begin when it's first seen, and so do the
    // clock's if it's only just noticed them.
    function secondsInto({ month, day, hour, minute: minutes }) {
        const real = new Date(Date.now() + 2 * 60 * 60 * 1000); // South Africa is UTC+2 all year
        const isLive = real.getUTCMonth() + 1 === month && real.getUTCDate() === day &&
            real.getUTCHours() === hour && real.getUTCMinutes() === minutes;
        return isLive && real.getUTCSeconds() > 3 ? real.getUTCSeconds() : 0;
    }

    // Not while In Memoriam.txt is open, and one still puff with reduced motion
    function ageNoonGun() {
        if (scene.gunAge === null) return;
        if (isRemembering()) scene.gunAge = Infinity;
        else if (!stillPlease.matches) scene.gunAge = (performance.now() - minuteBegan) / 1000;
    }

    // While In Memoriam.txt is open the picture holds still, like the lights
    function isRemembering() {
        const note = document.getElementById('inMemoriamWindow');
        return Boolean(note) && !note.hidden;
    }

    // A maximized window covers the whole desktop
    function isCovered() {
        const mainWindow = document.querySelector('.win95-container.is-maximized');
        return Boolean(mainWindow && mainWindow.getClientRects().length);
    }

    function tick() {
        if (!scene || document.hidden || stillPlease.matches || isCovered() || isRemembering()) return;
        moving += CHRISTMAS_TICK_MS / 1000;
        const now = seconds();
        ageNoonGun();
        const patches = scene.patches.concat(ChristmasScene.moveSleigh(scene, now));
        patches.forEach(patch => ChristmasScene.restore(scene, patch));
        ChristmasScene.paintMoving(scene, now);
        patches.forEach(({ x, y, w, h }) => context.putImageData(scene.image, 0, 0, x, y, w, h));
    }

    // The clock is read often and cheaply, but only drawn when the minute changes
    const clock = setInterval(() => {
        if (!document.hidden) draw();
    }, 2000);
    const ticker = setInterval(tick, CHRISTMAS_TICK_MS);
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) draw();
    }, { signal });

    window.addEventListener('resize', () => {
        clearTimeout(resizing);
        resizing = setTimeout(draw, 150);
    }, { signal });

    draw();
    document.body.prepend(canvas);
    if (!stillPlease.matches) canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 900, easing: 'ease-out' });

    christmasWallpaper = {
        stop() {
            clearInterval(clock);
            clearInterval(ticker);
            clearTimeout(resizing);
            listeners.abort();
            canvas.remove();
        }
    };
}

function stopChristmasWallpaper() {
    if (!christmasWallpaper) return;
    christmasWallpaper.stop();
    christmasWallpaper = null;
}
