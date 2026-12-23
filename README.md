<div align="center">

# ☄️ Comet Tracker

**[Open the live site → sol-comet-tracker.pages.dev](https://sol-comet-tracker.pages.dev)**

Also at [sol-comet-tracker.netlify.app](https://sol-comet-tracker.netlify.app), which can be a version behind.

[![CI](https://github.com/celticwebdesign/Comet-Tracker/actions/workflows/ci.yml/badge.svg)](https://github.com/celticwebdesign/Comet-Tracker/actions/workflows/ci.yml)
[![Netlify Status](https://api.netlify.com/api/v1/badges/df748eed-4e74-4781-a182-406c9ad0e0e6/deploy-status)](https://app.netlify.com/projects/sol-comet-tracker/deploys)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow.svg)](LICENSE)
[![Built with Three.js](https://img.shields.io/badge/built%20with-three.js-black.svg)](https://threejs.org)
[![Orbits from JPL](https://img.shields.io/badge/orbits-JPL%20Horizons-1f6feb.svg)](https://ssd.jpl.nasa.gov/horizons/)

### Follow comets through the solar system in 3D, and watch them light up as they come in to the Sun.

*Comets spend most of their lives in the dark. This shows you the few months when they don't.*

<a href="https://sol-comet-tracker.netlify.app/?t=1986-03-20T00:00Z&c=1P"><img src="docs/images/hero.jpg" alt="Comet Tracker on 20 March 1986: Halley's Comet just past perihelion, with its gas and dust tails pointing away from the Sun, its orbit coloured above and below Earth's orbital plane, and a panel of facts" width="900"></a>

A free, open-source comet simulator that runs in your browser. Scrub through time, from Halley's 1607 return to its 2134 one, and see where every comet is, how fast it's going and how bright it should look from Earth, then where to look for it in your own sky tonight.

Sister project of **[Sol Eclipse Tracker](https://github.com/celticwebdesign/Sol-Eclipse-Tracker)**.

</div>

---

## What it does

- **3D solar system.** The Sun, the eight planets and every comet in the catalogue, positioned from JPL orbits. 1 unit = 1 AU; zoom from Mercury's orbit out past Neptune.
- **Orbits that show their tilt.** Each comet's orbit is coloured above and below Earth's orbital plane, so you can see the steep, often backwards paths that comets take compared with the planets.
- **Gas and dust tails.** The blue gas tail points straight away from the Sun; the yellow dust tail curves back along the orbit. Both grow as the comet gets closer to the Sun (lengths are illustrative).
- **Famous comets, with their stories.** Halley, Encke, Tempel 1 (Deep Impact), 67P (Rosetta), Wild 2 (Stardust), Swift–Tuttle (the Perseids), Hale–Bopp, Hyakutake, McNaught, Lovejoy, NEOWISE, the "green comet" ZTF, Tsuchinshan–ATLAS and more.
- **Interstellar visitors.** ʻOumuamua, 2I/Borisov and 3I/ATLAS on their open paths through the solar system, never to return.
- **Bright around now.** Each catalogue build adds the comets predicted to be brightest over the next two years, counting only times when they are well away from the Sun in our sky.
- **Meteor showers and the comets that make them.** Eleven major showers, from the Quadrantids to the Ursids, each linked to its parent: Halley's dust makes two of them, Swift–Tuttle the Perseids, Tempel–Tuttle the Leonids, and two asteroids make the Quadrantids and Geminids. Pick one to watch Earth run through the dust stream where its orbit crosses the parent's. A banner shows which shower Earth is passing through, at any date. Each shower is also worked out from the parent's orbit alone, and the page says where that matches the real shower and where the dust has drifted.
- **Your sky tonight.** Choose a place (by browser location or latitude/longitude; kept in your browser only, never sent anywhere or put in links). Get an all-sky chart with stars, constellations, planets, the Moon, comets with their tails and active meteor radiants, plus a list of the comets and showers worth looking for that night: best time, how high, which direction, which constellation, and the Moon's interference.
- **Comet Finder.** A separate page for phones, [`/point.html`](https://sol-comet-tracker.pages.dev/point.html): point the camera at the sky and see where each comet is right now, with an arrow to the one you choose. Most comets are far too faint to see, and it says so; stars, planets and the Moon are drawn too, so you can line the view up with something real.
- **Facts at any moment.** Distance from the Sun and Earth, speed, brightness (naked eye, binoculars or telescope; from observed light curves for the famous past comets), angle from the Sun in our sky, perihelion and period.
- **Time machine.** Play, reverse, real time up to 10 years a second, jump to the previous or next perihelion, or type any date. Share any moment with a link such as `?t=1986-02-09T11:00Z&c=1P`.

## Quick start

```bash
git clone https://github.com/celticwebdesign/Comet-Tracker.git
cd Comet-Tracker
npm install
npm run dev               # local dev server
npm run build             # production build into dist/
npm run test:kepler       # orbit solver vs the classical Kepler equations
npm run test:pointing     # phone pointing maths for the camera view
npm run check:showers     # meteor showers from their parents' orbits vs observed showers
npm run check:comets      # site positions vs JPL Horizons (needs internet)
npm run check:sky         # "Your sky tonight": alt/az, comet directions and night times (needs internet once)
npm run build:catalogue   # re-fetch public/data/comets.json from JPL (needs internet)
```

No accounts or API keys needed. It's a static site: deploy `dist/` anywhere. Cloudflare Pages redeploys the live site on every push to `main` (build command `npm run build`, output directory `dist`, `NODE_VERSION` 22.23.4). `netlify.toml` is included for Netlify, which is deployed by hand.

The camera and compass only work on a secure (https) page, so try Comet Finder on a phone from the deployed site. On a computer it shows the same sky, and you drag to look round.

## How accurate is it?

Comet orbits change: Jupiter pulls them about, and gas jetting off the nucleus pushes them. So instead of one orbit per comet, the catalogue stores JPL Horizons' **osculating elements** at regular dates: yearly for periodic comets, every 10 days around close passes by Jupiter, monthly for one-time visitors. The page uses the set nearest in time and solves the orbit from it.

`npm run check:comets` compares the result with JPL Horizons' full numerical integration:

| Check | Result |
|---|---|
| Halley at its 1607, 1910, 1986 and 2061 returns | within 2′ as seen from Earth (most within seconds of arc) |
| 67P before and during its 1959 close pass by Jupiter | within 30″ |
| Lovejoy grazing the Sun's surface, 0.006 AU from its centre | within 0.2″ |
| ʻOumuamua, 2I/Borisov and 3I/ATLAS | within 0.1″ |
| All 23 test positions | within 0.1° |

`npm run check:showers` works out each meteor shower from its parent's orbit alone and compares it with the observed shower (International Meteor Organization):

| Shower | Parent | Peak date | Entry speed | Radiant |
|---|---|---|---|---|
| Perseids | 109P/Swift–Tuttle | within 0.1 day | 60 vs 59 km/s | 0.9° off |
| Leonids | 55P/Tempel–Tuttle | same day | 72 vs 71 km/s | 1.6° off |
| Geminids | 3200 Phaethon | within 0.2 day | 36 vs 35 km/s | 2.2° off |
| Lyrids, Draconids, Ursids, Quadrantids, Eta Aquariids | | within 1 day | within 4 km/s | within 4° |

The Taurids and Orionids match their parents' present orbits only roughly (peak within 5 days, radiant 4–12° off). Their dust left Encke and Halley thousands of years ago and has drifted, and the page says so.

`npm run check:sky` checks the "Your sky tonight" maths: altitude and azimuth match Astronomy Engine exactly for the Sun, Moon, planets and stars; comet directions match JPL Horizons to within 1′ (Halley, NEOWISE, Hyakutake, 46P, 3I); sunset and darkness times match to the minute, including the midnight Sun and polar night.

`npm run test:pointing` checks the camera view's maths, including a simulated iPhone with a shaky compass. Comet directions are far better than a phone can point: compasses are often 5–15° out, and read magnetic north. Use **Adjust** in the camera view to line the labels up with the Moon, a planet or a bright star.

Known simplifications: outside the years fetched for each comet, positions are a two-body estimate (the page says so). Brightness uses the standard comet formula, m = H + 5 log Δ + K log r. For the famous past comets (Hale–Bopp, Hyakutake, McNaught, Lovejoy 2011, NEOWISE, ZTF, Tsuchinshan–ATLAS) H and K come from observed light curves in [Seiichi Yoshida's Comet Catalog](http://www.aerith.net/comet/catalog/), fitted piece by piece through each apparition (`src/lightcurves.js`). JPL's M1/K1 put NEOWISE at magnitude 6 in early July 2020 and Hale–Bopp at 5 at its peak; the observed curves give about 1 and −0.7, as seen. Other comets use JPL's M1/K1 and can be wrong by a magnitude or more: comets are unpredictable. Within 0.05 AU of the Sun brightness is shown as unknown. Tail lengths are illustrative.

## How it works

| File | What it does |
|---|---|
| `src/kepler.js` | Two-body orbits from perihelion distance, eccentricity and perihelion time, with a universal-variable solver: ellipses, parabolas and hyperbolas in one code path |
| `src/lightcurves.js` | Observed light curves (Yoshida's Comet Catalog) for the famous past comets |
| `src/sky.js` | Planet positions (Astronomy Engine, rotated to the ecliptic), choosing the nearest element set, comet brightness |
| `src/comets.js` | The hand-picked comets and their stories |
| `src/showers.js` | Meteor showers (IMO data) and where Earth's orbit crosses each parent's orbit |
| `src/showerui.js` | Showers card, "passing through" banner, dust stream in 3D |
| `src/localsky.js` | The sky from one place: alt/az, darkness, best times, Moon, meteor rates |
| `src/skyui.js` | "Your sky tonight" card: place, all-sky chart, tonight's list |
| `src/point.js`, `point.html` | Comet Finder: the camera view, comet list and lining up |
| `src/pointing.js` | Phone tilt and compass → where the camera looks → screen positions |
| `src/scene.js` | Three.js scene; orbits, tails, labels and camera views |
| `src/main.js` | Time controls, links, facts panel and comet list |
| `src/dates.js` | Calendar helpers (Julian before 1582), shared with Sol Eclipse Tracker |
| `scripts/build-catalogue.mjs` | JPL Small-Body Database + Horizons → `public/data/comets.json` |

Built with [Vite](https://vite.dev), [Three.js](https://threejs.org) and [Astronomy Engine](https://github.com/cosinekitty/astronomy).

## Roadmap

- A "bright now" list that refreshes itself

Ideas welcome: open a [feature request](https://github.com/celticwebdesign/Comet-Tracker/issues/new/choose).

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). For security issues, see [SECURITY.md](SECURITY.md).

## Credits and data

- Comet orbits and physical data: [JPL Horizons](https://ssd.jpl.nasa.gov/horizons/) and the [JPL Small-Body Database](https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html), NASA/JPL-Caltech.
- Meteor showers: [International Meteor Organization](https://www.imo.net) 2026 Meteor Shower Calendar (Table 5).
- Stars and constellation lines: [d3-celestial](https://github.com/ofrohn/d3-celestial), Copyright (c) 2015 Olaf Frohn (BSD 3-clause; full notice in [LICENSE-d3-celestial.txt](LICENSE-d3-celestial.txt)), from the Hipparcos catalogue.
- Observed comet light curves: [Seiichi Yoshida's Comet Catalog](http://www.aerith.net/comet/catalog/).
- Planet positions: [Astronomy Engine](https://github.com/cosinekitty/astronomy) by Don Cross (MIT).

## Licence

[MIT](LICENSE) © 2026 Darren Stevens
