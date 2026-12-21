// Run from the project root: gjs tests/test_home.js
const read = path => imports.byteArray.toString(imports.gi.GLib.file_get_contents(path)[1]);
const source = read('public/dashboard/app.js');
new Function(source);
const start = source.indexOf('  // Seleção cronológica independente');
const end = source.indexOf('  // Alterna os temas', start);
const api = new Function(`${source.slice(start, end)}; return {homeTimelineModel, homeCountdownParts};`)();
function assert(condition, message) { if (!condition) throw new Error(message); }
const now = Date.parse('2026-10-24T00:00:00Z');
const event = (name, offset) => ({ name, date_time: new Date(now + offset).toISOString() });
const events = [event('past', -1000), event('second', 3600000), event('first', 1000),
  { name: 'invalid', date_time: 'invalid' }, event('third', 2 * 86400000), event('fourth', 3 * 86400000), event('fifth', 4 * 86400000)];
const original = JSON.stringify(events);
const model = api.homeTimelineModel(events, 0, now);
assert(model.featured.index === 2 && model.future, 'Features the next event, preserving its original list index');
assert(model.upcoming.length === 5 && model.following.map(item => item.index).join(',') === '1,4,5', 'Previews the next three future events in chronological order');
assert(model.following24h === 1, 'Counts following events within 24 hours, excluding the featured event');
assert(JSON.stringify(events) === original, 'Home selection does not remove past events or reorder the stored list');
const rollover = api.homeTimelineModel(events, 0, now + 1001);
assert(rollover.featured.index === 1, 'Moves to the next future event after the first passes');
const past = api.homeTimelineModel(events, 0, now + 5 * 86400000);
assert(past.featured.index === 0 && !past.future && past.upcoming.length === 0, 'Keeps a selected past event as explicitly historical context');
const invalidSelected = api.homeTimelineModel(events, 3, now + 5 * 86400000);
assert(invalidSelected.featured.event.name === 'fifth', 'An invalid selected date cannot break the Home');
assert(api.homeTimelineModel([], 0, now).featured === null, 'Empty search has no invented featured event');
assert(api.homeTimelineModel([{ date_time: 'invalid' }], 0, now).featured === null, 'Invalid dates do not create an invalid clock');
const parts = api.homeCountdownParts(now + (2 * 86400 + 3 * 3600 + 4 * 60 + 5) * 1000, now);
assert(JSON.stringify(parts) === JSON.stringify({ days: '02', hours: '03', minutes: '04', seconds: '05' }), 'Long intervals split into days/hours/minutes/seconds');
const expired = api.homeCountdownParts(now - 1000, now);
assert(Object.values(expired).every(value => value === '00'), 'Expired countdown values never become negative');
print('PASS: Home chronology, preview, 24-hour count, rollover, past events, empty results and countdown');
