// Run from the project root: gjs -m tests/test_local_circumstances.js
import GLib from 'gi://GLib';
import { calculateLocalCircumstances } from '../public/dashboard/local-circumstances.js';

const readJSON = name => JSON.parse(new TextDecoder().decode(
  GLib.file_get_contents(`tests/fixtures/local-circumstances/${name}.json`)[1],
));
function assert(condition, message) { if (!condition) throw new Error(message); }
function close(actual, expected, tolerance, message) {
  assert(typeof actual === 'number' && Math.abs(actual - expected) <= tolerance,
    `${message}: expected ${expected}, received ${actual}`);
}
const event = readJSON('event'), paths = readJSON('paths');
const reference = readJSON('reference');

// Golden values computed by executing the original LIneA helper and the
// Map2DView overrides at the pinned commit, independently of this adapter.
for (const example of reference.cases) {
  const result = calculateLocalCircumstances({ ...event, ...example.eventOverrides }, example.site, paths);
  assert(result.ok, `${example.site.name}: ${result.reasons.join(', ')}`);
  for (const key of ['midTimeMs', 'durationSec', 'distanceKm', 'probabilityPercent', 'sigmaKm', 'deltaSigma',
    'starElevationDeg', 'azimuthDeg', 'sunElevationDeg', 'moonElevationDeg', 'twilight', 'starAboveHorizon']) {
    const expected = example.circumstances[key], actual = result.circumstances[key];
    if (typeof expected === 'number') close(actual, expected, key === 'midTimeMs' ? 0.01 : 1e-8, `${example.site.name}.${key}`);
    else assert(actual === expected, `${example.site.name}.${key}: expected ${expected}, received ${actual}`);
  }
  assert(result.circumstances.distanceMethod === 'central-path', 'Uses the backend central path');
}

const site = reference.cases[0].site;
const originalInput = JSON.stringify({ event, site, paths });
const baseline = calculateLocalCircumstances(event, site, paths);
assert(JSON.stringify({ event, site, paths }) === originalInput, 'Does not mutate any input');
const below = calculateLocalCircumstances(event, reference.cases[2].site, paths);
assert(below.ok && !below.circumstances.starAboveHorizon, 'Identifies a star below the horizon');

const fallback = calculateLocalCircumstances(event, site);
assert(fallback.ok && fallback.warnings.includes('central-path-unavailable'), 'Identifies missing backend geometry');
assert(fallback.circumstances.distanceMethod === 'shadow-plane', 'Labels the alternative distance calculation');
close(fallback.circumstances.midTimeMs, baseline.circumstances.midTimeMs, 0.001, 'Geometry does not alter the mid time calculation');

const noDiameter = calculateLocalCircumstances({ ...event, diameter: null }, site, { ...paths, diameter: null });
assert(noDiameter.ok && noDiameter.circumstances.durationSec === null && noDiameter.circumstances.probabilityPercent === null,
  'Unknown diameter does not become a zero duration or probability');
assert(noDiameter.warnings.includes('diameter-unavailable'), 'Reports missing diameter');
const unknownSigma = calculateLocalCircumstances({ ...event, closest_approach_uncertainty_km: null }, site, paths);
assert(unknownSigma.ok && unknownSigma.circumstances.probabilityPercent === null && unknownSigma.circumstances.deltaSigma === null,
  'Unknown positional uncertainty does not become zero probability');
const zeroSigma = calculateLocalCircumstances({ ...event, closest_approach_uncertainty_km: 0 }, site, paths);
assert(zeroSigma.ok && zeroSigma.circumstances.probabilityPercent === null, 'A zero sigma does not divide by zero');
const altitude = calculateLocalCircumstances(event, { ...site, altitude: 900 }, paths);
assert(JSON.stringify(altitude.circumstances) === JSON.stringify(baseline.circumstances) && altitude.warnings.includes('altitude-ignored'),
  'Explicitly documents the original algorithm ignoring altitude');
const corrected = calculateLocalCircumstances({ ...event, ra_star_deg: null, dec_star_deg: null,
  ra_star_with_pm: event.ra_star_deg, dec_star_with_pm: event.dec_star_deg }, site, paths);
assert(corrected.ok && JSON.stringify(corrected.circumstances) === JSON.stringify(baseline.circumstances),
  'Accepts corrected star coordinates in decimal degrees');

const datelinePath = { ...paths, central_path_latitude: [0, 0], central_path_longitude: [179.8, -179.8] };
const dateline = calculateLocalCircumstances(event, { latitude: 0.2, longitude: 180 }, datelinePath);
assert(dateline.ok, 'Handles a path crossing the antimeridian');
close(Math.abs(dateline.circumstances.distanceKm), 22.264, 1e-8, 'Antimeridian distance');
const outside = calculateLocalCircumstances(event, site, { ...paths,
  central_path_latitude: [site.latitude + 5, site.latitude + 6],
  central_path_longitude: [site.longitude, site.longitude],
});
assert(outside.ok && outside.circumstances.durationSec === null, 'Does not keep a shadow-plane duration outside the central-path body limits');

for (const bad of [null, { ...site, latitude: '' }, { ...site, longitude: 181 }, { ...site, latitude: NaN },
  { ...site, longitude: Infinity }, { ...site, latitude: true }]) {
  assert(!calculateLocalCircumstances(event, bad, paths).ok, 'Rejects invalid site coordinates');
}
for (const changes of [{ velocity: 0 }, { velocity: Infinity }, { delta: null }, { delta: -1 },
  { ra_star_deg: null }, { ra_star_deg: '23 18 11.1714' }, { dec_star_deg: 91 }, { closest_approach: null },
  { position_angle: null }, { date_time: '2026-07-01T21:17:56' }, { date_time: 'invalid' },
  { off_ra: Infinity }, { closest_approach_uncertainty_km: -1 }]) {
  const result = calculateLocalCircumstances({ ...event, ...changes }, site);
  assert(!result.ok && result.circumstances === null && result.reasons.length > 0,
    `Rejects invalid/missing event fields: ${Object.keys(changes)}`);
}
for (const bad of [{}, { central_path_latitude: [1, 2], central_path_longitude: [1] },
  { central_path_latitude: [1, 2], central_path_longitude: [1, Infinity] },
  { central_path_latitude: [1, 91], central_path_longitude: [1, 2] }]) {
  assert(!calculateLocalCircumstances(event, site, bad).ok, 'Rejects supplied but invalid geometry');
}
const positiveVelocity = calculateLocalCircumstances({ ...event, velocity: Math.abs(event.velocity) }, site, paths);
assert(positiveVelocity.ok && positiveVelocity.circumstances.durationSec >= 0, 'Supports both signs of shadow velocity');
print(`PASS: ${reference.cases.length} upstream numerical references, missing data, horizon, antimeridian, altitude and invalid inputs`);
