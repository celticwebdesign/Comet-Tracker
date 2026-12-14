// Observed light curves for comets whose JPL brightness parameters (M1, K1) are a poor guide.
// JPL's values often come from faint, distant observations, and can miss a comet's real peak by
// several magnitudes (NEOWISE: JPL gives mag ≈ 5 in July 2020; it was about mag 1-2).
//
// Source: Seiichi Yoshida's Comet Catalog (http://www.aerith.net/comet/catalog/), which fits the
// standard formula m1 = H + 5 log Δ + K log r to observers' reports, in pieces by days from
// perihelion. Each piece is [fromDay, toDay, H, K, lagDays]: it applies from fromDay up to toDay
// after perihelion (null = open-ended), and with a lag, r is taken lagDays earlier, as Yoshida's
// "log r(t − lag)", for comets that peak a little after perihelion.
//
// These are fits to what was seen, so they show the comet as it really looked, but not short
// outbursts or the forward-scattering surge of Tsuchinshan–ATLAS in October 2024.
const AERITH = 'http://www.aerith.net/comet/catalog/';

export const LIGHT_CURVES = {
  NEOWISE: { code: '2020F3', pieces: [
    [null, -66, 3.5, 30], [-66, 0, 7.0, 12.0], [0, 68, 6.0, 10.0], [68, 95, 5.0, 15.0], [95, null, 9.0, 15.0],
  ] },
  'Hale-Bopp': { code: '1995O1', pieces: [
    [null, -520, -10, 20], [-520, -215, -2.0, 10.0], [-215, -35, -0.3, 7.5], [-35, 0, -0.7, 16.9],
    [0, 200, -1.0, 7.9], [200, 450, -1.3, 10.0], [450, 2250, -2.0, 10.0], [2250, null, -14.5, 20],
  ] },
  Hyakutake: { code: '1996B2', pieces: [
    [null, -85, 6.5, 10.0], [-85, -20, 5.2, 8.7], [-20, 35, 4.6, 5.0], [35, 90, 4.6, 8.2],
    [90, 150, 2.0, 18.0], [150, null, 6.3, 15.0],
  ] },
  McNaught: { code: '2006P1', pieces: [
    [null, -75, 4.0, 17.5], [-75, -19, 6.0, 10.0], [-19, 8, 6.4, 14.0, 1.4], [8, 55, 3.8, 10.0], [55, null, 3.0, 15.0],
  ] },
  Lovejoy: { code: '2011W3', pieces: [[null, 0, 15.5, 15.0], [0, null, 11.0, 15.0]] },
  ZTF: { code: '2022E3', pieces: [[null, -288, -2.0, 25], [-288, null, 7.0, 10.0]] },
  'Tsuchinshan-ATLAS': { code: '2023A3', pieces: [
    [null, -575, -17.0, 35], [-575, -247, 4.5, 10.0], [-247, 0, 6.0, 7.5], [0, 19, 23.5, 60, 9],
    [19, 130, 6.0, 7.5], [130, null, 3.0, 15.0],
  ] },
};

/** The light-curve piece for a comet at `days` from perihelion, or null when there is no curve. */
export function lightPiece(id, days) {
  const lc = LIGHT_CURVES[id];
  if (!lc) return null;
  const p = lc.pieces.find(([a, b]) => (a === null || days >= a) && (b === null || days < b));
  return p ? { H: p[2], K: p[3], lag: p[4] ?? 0 } : null;
}

/** Link to the source page for a comet's light curve. */
export const lightCurveUrl = (id) => (LIGHT_CURVES[id] ? `${AERITH}${LIGHT_CURVES[id].code}/${LIGHT_CURVES[id].code}.html` : null);
