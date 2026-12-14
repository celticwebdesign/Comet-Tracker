# Comet Tracker

Follow comets through the solar system in 3D: Halley, Hale–Bopp, NEOWISE, the interstellar visitors and the comets in the sky around now. Sister project to [Sol Eclipse Tracker](https://sol-eclipse-tracker.netlify.app).

```bash
npm install
npm run dev               # local dev server (port 5181 via .claude/launch.json)
npm run build             # production build into dist/
npm run build:catalogue   # re-fetch public/data/comets.json from JPL (also picks the "bright around now" comets)
npm run test:kepler       # orbit solver vs classical Kepler; continuity across e = 1
npm run check:comets      # site positions vs JPL Horizons
```

## How it works

| File | What it does |
|---|---|
| `src/kepler.js` | Two-body orbits from q, e, tp with a universal-variable solver: ellipses, parabolas and hyperbolas in one code path |
| `src/sky.js` | Planet positions (Astronomy Engine, rotated to the ecliptic), picking the nearest element set, comet brightness |
| `src/comets.js` | The hand-picked comets and their stories |
| `src/scene.js` | Three.js scene, 1 unit = 1 AU; orbits coloured above/below the ecliptic; illustrative gas and dust tails |
| `src/main.js` | Time controls, `?t=` and `?c=` links, info panel, comet list |
| `src/dates.js` | Calendar helpers, copied from Sol Eclipse Tracker |
| `scripts/build-catalogue.mjs` | JPL SBDB + Horizons → `public/data/comets.json` |

Each comet carries osculating elements from JPL Horizons at regular epochs: yearly for periodic comets (every 10 days around close passes by Jupiter), monthly for one-time visitors. The page uses the set nearest in time, so the planets' pull and the comets' own gas jets are included in the orbits.

## Accuracy

`npm run check:comets` compares 21 positions with JPL Horizons. Covered: Halley from 1607 to 2061, 67P before and during its 1959 Jupiter pass, sungrazer Lovejoy, and all three interstellar objects. All are within 0.1° as seen from Earth; most are within a few arcseconds. Outside each comet's data span, the page says the position is an estimate.

Brightness uses the standard comet formula with JPL's M1/K1 values, and is often wrong by a magnitude or more. The tails show direction (gas straight away from the Sun, dust curving back along the orbit), but their lengths are illustrative.

## Data

[JPL Small-Body Database](https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html), [JPL Horizons](https://ssd.jpl.nasa.gov/horizons/), [Astronomy Engine](https://github.com/cosinekitty/astronomy) (MIT).
