// Run from the project root: gjs -m tests/test_event_details.js
import GLib from 'gi://GLib';
import { calculateLocalCircumstances } from '../public/dashboard/local-circumstances.js';

function assert(condition, message) { if (!condition) throw new Error(message); }
const read = path => new TextDecoder().decode(GLib.file_get_contents(path)[1]);
const event = JSON.parse(read('tests/fixtures/local-circumstances/event.json'));
const paths = JSON.parse(read('tests/fixtures/local-circumstances/paths.json'));
const examples = JSON.parse(read('tests/fixtures/local-circumstances/reference.json')).cases;
const source = read('public/dashboard/app.js');
new Function(source);
const helpers = source.slice(source.indexOf('  // Dados de detalhes vivem'), source.indexOf('\n  function render()'));
const requests = [];
let selected = event, renders = 0, calculations = 0;
const context = {
  state: { view: 'event', unitSystem: 'metric' }, current: () => selected,
  render: () => { renders++; }, console: { warn() {} },
  fromKm: n => n, num: (v, d) => Number(v).toFixed(d),
  skyPosition: value => value == null ? "—" : String(value).replace(/:/g, " "),
  utcCreationDate: value => value || "—",
  measured: (v, digits, unit) => v == null ? '—' : `${Number(v).toFixed(digits)} ${unit}`,
  fetch: url => new Promise(resolve => requests.push({ url, resolve })),
};
context.api = new Function(read('public/dashboard/api.js') + '\nreturn createApi;')()({}, context.fetch);
const api = new Function('context', `with (context) { ${helpers}; return {detailsResources, loadDetailsResource, retryEventDetails, localDetailsModel, geocentricDetailsModel, localCalculator, detailsSheetShouldClose}; }`)(context);
api.localCalculator.status = 'ready';
api.localCalculator.calculate = (...args) => { calculations++; return calculateLocalCircumstances(...args); };
const respond = (request, data, ok = true) => request.resolve({ ok, json: async () => data });

const entry = api.detailsResources(event);
const detail = api.loadDetailsResource(event, 'event');
const loading = api.localDetailsModel(event, entry, examples[0].site);
assert(loading.loading && requests.length === 2, 'Starts event and path requests and shows loading');
api.loadDetailsResource(event, 'event'); api.localDetailsModel(event, entry, examples[0].site);
assert(requests.length === 2, 'Deduplicates requests while rendering pending data');
respond(requests[0], { event }); respond(requests[1], { paths });
await Promise.all([detail.promise, entry.paths.promise]);
const center = api.localDetailsModel(event, entry, examples[0].site);
assert(center.values.probability === '84.2%' && center.instant === examples[0].circumstances.midTimeMs, 'Shows actual local calculation');
const nearby = api.localDetailsModel(event, entry, examples[1].site);
assert(nearby.values.probability === '83.5%' && nearby.instant !== center.instant && calculations === 2, 'Site change recalculates distance, probability and time');
api.localDetailsModel(event, entry, { ...examples[0].site, name: 'Renamed site' });
assert(calculations === 2 && requests.length === 2, 'Reuses calculations for unchanged coordinates and reuses remote data across sites');
const below = api.localDetailsModel(event, entry, examples[2].site);
assert(below.belowHorizon && below.notice.message.includes('below the horizon') && !('probability' in below.values), 'Does not present an occultation probability for a star below the horizon');
assert(api.localDetailsModel(event, entry, null).notice.message.includes('active observation site'), 'Explains missing active site');
assert(api.localDetailsModel({ id: 'demo-1' }, null, examples[0].site).notice.message.includes('demonstration'), 'Demo events do not request real local data');
assert(requests.length === 2, 'Unavailable sites/demos do not trigger extra requests');

// A changed prediction with the same id gets new geometry and calculations.
const revision = { ...event, velocity: event.velocity + 1 };
selected = revision;
const revised = api.detailsResources(revision);
const revisedEvent = api.loadDetailsResource(revision, 'event');
const revisedPaths = api.loadDetailsResource(revision, 'paths');
respond(requests[2], { event: revision }); respond(requests[3], { error: 'offline' }, false);
await Promise.all([revisedEvent.promise, revisedPaths.promise]);
assert(revised !== entry && revised.paths.status === 'error', 'Changed event data does not reuse an older geometry bucket');
assert(api.localDetailsModel(revision, revised, examples[0].site).notice.retry, 'Path failure offers retry');
api.retryEventDetails(revision);
assert(revised.event.status === 'ready' && revised.paths.status === 'idle', 'Retry preserves successfully loaded event data');
const retried = api.loadDetailsResource(revision, 'paths');
respond(requests[4], { paths }); await retried.promise;
assert(api.localDetailsModel(revision, revised, examples[0].site).instant != null && requests.length === 5, 'Retry requests only the failed resource and recovers');

// Late responses stay in their own bucket, without replacing current details.
const older = { ...event, id: 'older-event' };
selected = older;
const oldResource = api.loadDetailsResource(older, 'event');
selected = revision;
const previousRenders = renders;
respond(requests[5], { event: older }); await oldResource.promise;
assert(renders === previousRenders && api.detailsResources(revision).event.data === revision, 'Late event response does not update another selected event');
revised.createdAt -= 11 * 60 * 1000;
assert(api.detailsResources(revision) !== revised, 'Expired cache is refreshed');
const geocentric = api.geocentricDetailsModel(event);
assert(geocentric.instant === event.date_time && geocentric.values.closestApproach === '9.281 arcsec', 'Preserves geocentric instant and closest approach');
const missing = api.geocentricDetailsModel({ ...event, moon_illuminated_fraction: null, closest_approach_uncertainty_km: null });
assert(missing.values.moonFraction === '—' && missing.values.closestApproachUncertainty === '—', 'Missing geocentric values remain unavailable');
assert(api.geocentricDetailsModel(event, true).notice.retry, 'A detail error keeps geocentric values and offers retry');
assert(api.detailsSheetShouldClose(120, 1000), 'A deliberate downward drag closes the sheet');
assert(api.detailsSheetShouldClose(45, 60), 'A short but fast downward swipe closes the sheet');
assert(!api.detailsSheetShouldClose(20, 10), 'Small movements do not close the sheet');
assert(!api.detailsSheetShouldClose(50, 1000), 'A short slow drag returns to its original position');
assert(!api.detailsSheetShouldClose(-100, 60), 'An upward gesture cannot close the sheet');
print('PASS: local/geocentric models, loading, cache, site changes, revisions, retry, late responses, missing sites and demo data');
