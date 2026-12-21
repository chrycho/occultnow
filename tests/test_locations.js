// Run with: gjs tests/test_locations.js
const source = imports.byteArray.toString(imports.gi.GLib.file_get_contents('public/dashboard/app.js')[1]);
new Function(source);
const locationSource = source.slice(source.indexOf('  function validCoordinates('), source.indexOf('  // Consulta o intervalo completo;'));
function assert(condition, message) { if (!condition) throw new Error(message); }

const nodes = {};
function node(id) {
    if (!nodes[id]) {
        nodes[id] = {value: '', checked: false, hidden: true, options: [], querySelectorAll: () => [], querySelector: () => null, setAttribute(key, value) { this[key] = value; }, focus() { this.focused = true; }, appendChild(option) { this.options.push(option); }};
        Object.defineProperty(nodes[id], 'innerHTML', {
            get() { return this.html || ''; },
            set(value) { this.html = value; this.options = [...value.matchAll(/<option value="([^"]+)"/g)].map(match => ({value: match[1]})); },
        });
    }
    return nodes[id];
}
const requests = [];
const state = {locations: [], activeLocationId: null, events: []};
const context = {
    cloneTemplate() {
        const fields = {b: {}, small: {}};
        return {querySelector: key => fields[key], setAttribute(key, value) { this[key] = value; }};
    },
    state, $: node, locationRequestId: 0, DEVICE_TIME_ZONE: 'America/Sao_Paulo',
    esc: value => String(value), num: (value, digits) => Number(value).toFixed(digits),
    window: {isSecureContext: true, confirm: () => true},
    navigator: {geolocation: {getCurrentPosition(success, failure, options) { requests.push({success, failure, options}); }}},
    document: {createElement: () => ({})},
    showToast() {}, save() {}, showPreferencesPage() {}, openDrawer() {},
    updatePreferenceSummaries() {}, setConnection() {}, updateTimeButtons() {}, updateDateDisplays() {}, render() {},
};
const api = new Function('context', `with (context) { ${locationSource}; return {openLocationEditor, saveLocationEditor, setAutolocation, cancelLocationRequest, normalizeLocation, formatInZone, fixedOffsetMinutes, activateLocation, searchCoordinates, toggleSearchLocationPicker, chooseSearchLocation}; }`)(context);

api.openLocationEditor();
assert(requests.length === 0 && !node('useAutolocation').checked, 'Opening a new form does not request location');
node('locationName').value = 'Remote observatory';
node('locationLatitude').value = '-23.55'; node('locationLongitude').value = '-46.63';
node('locationAltitude').value = '350';
node('locationTimeZone').value = 'UTC+05:00';
assert(api.saveLocationEditor(), 'Saves a manual site');
const id = state.locations[0].id;
assert(state.activeLocationId === id && state.timeZone === 'UTC+05:00', 'First site becomes active with selected fixed offset');
assert(state.locations[0].name === 'Remote observatory', 'Keeps the user-provided site name');
assert(state.locations[0].altitude === 350, 'Saves a manual altitude in meters');

api.openLocationEditor(id);
api.setAutolocation(true);
assert(state.locationPending && node('saveLocationButton').disabled, 'Cannot save while a position is pending');
assert(node('locationLatitude').readOnly && node('locationLongitude').readOnly, 'Automatic coordinates are read-only');
assert(!api.saveLocationEditor(), 'Submission also rejects a pending position');
requests[0].success({coords: {latitude: -25.2, longitude: -50.6, altitude: 900, accuracy: 15}});
assert(node('locationAltitude').value === '900.0', 'Autolocation fills altitude when available');
assert(node('locationName').value === 'Remote observatory' && node('locationTimeZone').value === 'UTC+05:00', 'Autolocation preserves site name and manual offset');
assert(node('gpsStatus').textContent.includes('15 m') && !node('saveLocationButton').disabled, 'Shows precision after one capture');
assert(api.saveLocationEditor() && state.locations[0].source === 'gps', 'Saves the captured coordinates');
assert(requests.length === 1 && requests[0].options.maximumAge === 0, 'Uses one current-position request, without tracking');

api.openLocationEditor(id);
assert(requests.length === 1 && node('locationLatitude').value === -25.2, 'Reopening a GPS site does not recapture or move it');
api.setAutolocation(true);
const stale = requests[1];
api.setAutolocation(false);
node('locationLatitude').value = '10';
stale.success({coords: {latitude: 80, longitude: 90}});
assert(node('locationLatitude').value === '10' && !node('locationLatitude').readOnly, 'A late response cannot overwrite manual editing');

api.setAutolocation(true);
const closed = requests[2];
api.cancelLocationRequest();
closed.success({coords: {latitude: 80, longitude: 90}});
assert(node('locationLatitude').value === '10', 'Leaving the editor invalidates a pending response');

api.setAutolocation(true);
requests[3].failure({code: 1});
assert(!node('useAutolocation').checked && !node('locationLatitude').readOnly && !node('saveLocationButton').disabled, 'Denied permission returns to manual editing');
context.window.isSecureContext = false;
api.setAutolocation(true);
assert(requests.length === 4 && node('gpsStatus').textContent.includes('HTTPS'), 'HTTP network access explains manual fallback without requesting location');

const legacy = api.normalizeLocation({id: 'old', name: 'Existing site', latitude: 1, longitude: 2,
    timeZone: 'America/New_York', timeZoneMode: 'manual', altitude: 100});
state.locations.push(legacy);
api.openLocationEditor('old');
assert(node('locationTimeZone').value === 'America/New_York', 'Existing regional time zones stay available in the simplified selector');
assert(api.saveLocationEditor() && state.locations[1].timeZone === 'America/New_York' && state.locations[1].altitude === 100, 'Saving an old site preserves its regional zone and altitude metadata');
node('locationAltitude').value = '';
assert(api.saveLocationEditor() && state.locations[1].altitude === null, 'A blank altitude remains optional');
assert(state.activeLocationId === id, 'Editing another site does not activate it');
const eventsBeforeSelection = state.events;
api.activateLocation('old');
assert(state.activeLocationId === 'old' && state.timeZone === 'America/New_York', 'Selection updates the active site and time zone');
assert(node('locationLabel').textContent === 'Existing site', 'Status bar displays the selected site name instead of coordinates');
assert(api.searchCoordinates().latitude === 1 && api.searchCoordinates().longitude === 2, 'Selected site coordinates are used for the next search');
assert(state.locationChangePending && state.events === eventsBeforeSelection, 'Selection requests a new search without replacing loaded events');
api.activateLocation('missing');
assert(state.activeLocationId === 'old', 'Invalid selections do not remove the active site');
node('searchLocationOptions').replaceChildren = (...items) => { node('searchLocationOptions').items = items; };
api.toggleSearchLocationPicker();
assert(!node('searchLocationPicker').hidden && state.activeLocationId === 'old', 'Opening the search picker preserves the active site');
assert(node('searchLocationOptions').items.some(item => item.querySelector('b').textContent === 'Existing site' && item['aria-pressed'] === 'true'), 'Picker includes saved sites and identifies the active one');
api.chooseSearchLocation(id);
assert(state.activeLocationId === id && node('searchLocationName').textContent === 'Remote observatory', 'Picking a site updates the search card');
assert(node('searchLocationPicker').hidden && node('searchLocationButton')['aria-expanded'] === 'false' && node('searchLocationButton').focused, 'Selection closes the picker and restores focus to the card');
api.toggleSearchLocationPicker();
api.chooseSearchLocation(id);
assert(node('searchLocationPicker').hidden, 'Choosing the current site also closes the picker');
const instant = '2027-06-15T01:00:00Z';
const dateOptions = {year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'};
const parts = api.formatInZone(instant, 'UTC-03:00', 'en', dateOptions, true);
const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
assert(values.day === '14' && values.hour === '22', 'Negative offsets shift both display time and calendar date');
const nepal = Object.fromEntries(api.formatInZone(instant, 'UTC+05:45', 'en', dateOptions, true).map(part => [part.type, part.value]));
assert(nepal.hour === '06' && nepal.minute === '45', 'Quarter-hour offsets display correctly');
assert(api.fixedOffsetMinutes('UTC+14:15') === null && api.fixedOffsetMinutes('UTC-12:15') === null, 'Rejects offsets outside supported bounds');
print('PASS: manual sites, autolocation, failed/cancelled requests, legacy sites and UTC offsets');
