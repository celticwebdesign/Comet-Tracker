// The hand-picked comets, with a short story for each. Used by the catalogue build script (to know
// what to fetch from JPL) and by the page (for the text). `des` is the designation JPL's database is searched
// with (the build looks up JPL's object number from it); `span` is the range of years to fetch orbit data for.
//
// The build also adds a few comets that are bright around the build date (see
// scripts/build-catalogue.mjs); they have no entry here.

export const CURATED = [
  {
    id: '1P', des: '1P', name: '1P/Halley', span: [1600, 2140], color: '#7fe0ff',
    story: 'The most famous comet. It comes back about every 76 years and has been recorded at every return since at least 240 BC, including on the Bayeux Tapestry in 1066. Edmond Halley predicted its 1758 return; the European probe Giotto flew through its coma in 1986. Dust from Halley causes two meteor showers each year, the Eta Aquariids in May and the Orionids in October. Next perihelion: 28 July 2061.',
  },
  {
    id: '2P', des: '2P', name: '2P/Encke', span: [1800, 2100],
    story: 'The comet with the shortest period of any well-known comet: it goes round the Sun every 3.3 years and never gets further out than Jupiter\'s orbit. Its dust makes the Taurid meteors in October and November.',
  },
  {
    id: '9P', des: '9P', name: '9P/Tempel 1', span: [1900, 2100],
    story: 'On 4 July 2005, NASA\'s Deep Impact mission fired a 370 kg copper projectile into this comet to see what is under the surface. The Stardust probe came back in 2011 to see the crater.',
  },
  {
    id: '12P', des: '12P', name: '12P/Pons–Brooks', span: [1800, 2100],
    story: 'A 71-year comet known for sudden outbursts. In 2023 its coma briefly took a horned shape and it was nicknamed the "devil comet". It was near the Sun in the sky during the North American total solar eclipse of 8 April 2024, two weeks before perihelion.',
  },
  {
    id: '21P', des: '21P', name: '21P/Giacobini–Zinner', span: [1900, 2100],
    story: 'The first comet visited by a spacecraft: NASA\'s ICE probe flew through its tail in September 1985. Its dust makes the Draconid meteors in October.',
  },
  {
    id: '46P', des: '46P', name: '46P/Wirtanen', span: [1900, 2100],
    story: 'A small comet that passed about 30 times the Moon\'s distance from Earth in December 2018. It was the original target of the Rosetta mission.',
  },
  {
    id: '55P', des: '55P', name: '55P/Tempel–Tuttle', span: [1800, 2100],
    story: 'Parent of the Leonid meteors in November. Every 33 years, when the comet returns, Earth can run into fresh dust trails: the 1833 and 1966 Leonid storms had thousands of meteors an hour.',
  },
  {
    id: '67P', des: '67P', name: '67P/Churyumov–Gerasimenko', span: [1900, 2100],
    story: 'The comet ESA\'s Rosetta orbited from 2014 to 2016. Its lander Philae touched down on 12 November 2014, the first landing on a comet. A close pass by Jupiter in 1959 moved its orbit much closer to the Sun: scrub back past 1959 to see its orbit change.',
  },
  {
    id: '81P', des: '81P', name: '81P/Wild 2', span: [1900, 2100],
    story: 'NASA\'s Stardust flew through its coma in January 2004, collected dust in aerogel and brought it back to Earth in 2006. A close pass by Jupiter in 1974 moved it onto its current orbit.',
  },
  {
    id: '103P', des: '103P', name: '103P/Hartley 2', span: [1900, 2100],
    story: 'A small, hyperactive comet. NASA\'s EPOXI mission (the reused Deep Impact probe) flew past it in November 2010 and saw jets of carbon dioxide carrying chunks of ice.',
  },
  {
    id: '109P', des: '109P', name: '109P/Swift–Tuttle', span: [1700, 2140],
    story: 'Parent of the Perseid meteors every August. About 26 km across, it is the largest known object that passes close to Earth\'s orbit again and again. It returns every 133 years; next perihelion July 2126.',
  },
  {
    id: '8P', des: '8P', name: '8P/Tuttle', span: [1800, 2100],
    story: 'A 13.6-year comet whose dust makes the Ursid meteors just before Christmas, radiating from near the Little Dipper. It was found by Pierre Méchain in 1790 and again by Horace Tuttle in 1858.',
  },
  {
    id: 'Thatcher', des: 'C/1861 G1', name: 'C/1861 G1 (Thatcher)', span: [1850, 2100],
    story: 'Seen only once, in 1861, and not due back until around the 2270s. Its dust makes the Lyrid meteors every April, the oldest recorded shower: Chinese astronomers saw it in 687 BC.',
  },
  {
    id: 'Hale-Bopp', des: 'C/1995 O1', name: 'C/1995 O1 (Hale–Bopp)', span: [1990, 2010],
    story: 'The Great Comet of 1997. It could be seen with the naked eye for a record 18 months, and was seen by more people than any comet before. Its nucleus is about 60 km across. It will next be near the Sun in about 2,400 years.',
  },
  {
    id: 'Hyakutake', des: 'C/1996 B2', name: 'C/1996 B2 (Hyakutake)', span: [1993, 1999],
    story: 'Passed only 0.1 AU (15 million km) from Earth in March 1996, so its tail stretched a third of the way across the sky. The Ulysses probe later found it had crossed the comet\'s ion tail 3.8 AU from the nucleus.',
  },
  {
    id: 'McNaught', des: 'C/2006 P1', name: 'C/2006 P1 (McNaught)', span: [2004, 2010],
    story: 'The Great Comet of 2007, the brightest comet for more than 40 years. From the southern hemisphere its curved dust tail, with long striations, stretched over 35° of sky.',
  },
  {
    id: 'Lovejoy', des: 'C/2011 W3', name: 'C/2011 W3 (Lovejoy)', span: [2010, 2013],
    story: 'A Kreutz sungrazer: on 16 December 2011 it passed just 140,000 km above the Sun\'s surface, through the corona, and came out the other side. It broke up a few days later.',
  },
  {
    id: 'NEOWISE', des: 'C/2020 F3', name: 'C/2020 F3 (NEOWISE)', span: [2018, 2023],
    story: 'The brightest comet in the northern sky since Hale–Bopp, seen low in the north-west at dusk in July 2020, during the first summer of the pandemic.',
  },
  {
    id: 'ZTF', des: 'C/2022 E3', name: 'C/2022 E3 (ZTF)', span: [2020, 2025],
    story: 'The "green comet" of early 2023: its coma glowed green from diatomic carbon. It passed 0.28 AU from Earth on 1 February 2023.',
  },
  {
    id: 'Tsuchinshan-ATLAS', des: 'C/2023 A3', name: 'C/2023 A3 (Tsuchinshan–ATLAS)', span: [2021, 2027],
    story: 'Bright in October 2024, with a long dust tail and a thin "anti-tail" pointing toward the Sun, an effect of seeing its dust sheet edge-on.',
  },
  {
    id: '1I', des: '1I', name: '1I/ʻOumuamua', span: [2015, 2020], interstellar: true,
    story: 'The first known object from another star system, found in October 2017 after it had already passed the Sun. It showed no coma, but sped up slightly as it left, as comets do when gas escapes. Its path is open: it is never coming back.',
  },
  {
    id: '2I', des: '2I', name: '2I/Borisov', span: [2017, 2022], interstellar: true,
    story: 'The first comet known to come from another star system, found by amateur astronomer Gennadiy Borisov in August 2019. It looked like an ordinary comet, but was moving far too fast to be bound to the Sun.',
  },
  {
    id: '3I', des: '3I', name: '3I/ATLAS', span: [2023, 2029], interstellar: true,
    story: 'The third known interstellar object, found by the ATLAS survey on 1 July 2025. It is moving even faster than 2I/Borisov and may be older than the Solar System. Perihelion was at the end of October 2025, just inside the orbit of Mars.',
  },
  {
    id: 'Phaethon', des: '3200', name: '3200 Phaethon', span: [1900, 2100], asteroid: true,
    story: 'An asteroid, not a comet, yet it makes the Geminids, the richest shower of the year. It passes closer to the Sun than Mercury, where the heat cracks its rock and sheds dust; NASA\'s STEREO and SOHO have seen it brighten and grow a faint tail of sodium. JAXA\'s DESTINY+ mission plans to fly past it.',
  },
  {
    id: '2003-EH1', des: '2003 EH1', name: '196256 (2003 EH1)', span: [1900, 2100], asteroid: true,
    story: 'A dark, inactive body that is probably what is left of a comet that broke up a few centuries ago. Its debris makes the Quadrantids in early January, a sharp shower that peaks for only a few hours.',
  },
];
