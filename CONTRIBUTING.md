# Contributing

Thanks for your interest! Bug reports, accuracy checks, ideas and pull requests are all welcome.

## Getting started

```bash
npm install
npm run dev
```

## Before opening a pull request

- `npm run test:kepler` must pass. It checks the orbit solver against the classical Kepler
  equations for every orbit shape.
- If you change orbits or the comet list, run `npm run build:catalogue` and then
  `npm run check:comets`, which compares positions with JPL Horizons. Both need internet access;
  responses are cached in `scripts/.cache`.
- If you change meteor showers or their parents, run `npm run check:showers`.
- If you change the "Your sky tonight" maths (`src/localsky.js`), run `npm run check:sky`. It
  compares altitudes, comet directions and night times with Astronomy Engine and JPL Horizons
  (needs internet the first time). `npm run build:stars` rebuilds the star data from d3-celestial.
- If you change the camera view's pointing maths (`src/pointing.js`), run `npm run test:pointing`,
  and try it on a real phone if you can.
- Comet brightness: the famous past comets use observed light curves in `src/lightcurves.js`
  (Seiichi Yoshida's Comet Catalog). Give the source for any new or changed curve.
- `npm run build` must succeed.
- Keep the maths in pure modules (no DOM or Three.js) so it can be checked in Node, as
  `src/kepler.js`, `src/sky.js` and `src/localsky.js` are.
- Describe *how you verified* any astronomical claim (JPL Horizons, the MPC, a published paper).

## Adding a comet

Add an entry to `src/comets.js` (designation, years to fetch and a short story), then rebuild
the catalogue. Stories should be short, plain and checkable.

## Code style

Plain modern JavaScript (ES modules), small focused files, comments that explain *why*.
