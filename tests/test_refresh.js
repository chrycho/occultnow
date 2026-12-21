// Run with: gjs tests/test_refresh.js (GJS 1.72+).
// Exercises the actual refresh function with a simulated DOM and HTTP transport.
const GLib = imports.gi.GLib;
const ByteArray = imports.byteArray;
const Mainloop = imports.mainloop;
const source = ByteArray.toString(GLib.file_get_contents('public/dashboard/app.js')[1]);
const start = source.indexOf('  function cancelSearch(');
const end = source.indexOf('  // Mantém a tela ligada', start);
const refreshSource = source.slice(start, end).trim();

function assert(condition, message) {
    if (!condition) throw new Error(message);
}

// GJS has no browser URLSearchParams; only the operations used by refreshEvents.
class SearchParams {
    constructor(values) { this.values = {...(values.values ?? values)}; }
    get(key) { return this.values[key]; }
    delete(key) { delete this.values[key]; }
    set(key, value) { this.values[key] = value; }
    toString() {
        return Object.entries(this.values).map(([key, value]) =>
            `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join('&');
    }
}

async function run() {
    let response = {ok: true, json: async () => ({events: [{id: 'a'}, {id: 'b'}]})};
    const requests = [];
    const state = {
        events: [{id: 'old-partial-result'}], event: 0, lastQueryKey: 'details-v1:old',
        timeZone: 'America/Sao_Paulo',
        searchStartDate: '2027-06-15T11:30:00Z', searchEndDate: '2027-06-15T12:30:00Z',
    };
    const context = {
        state, URLSearchParams: SearchParams,
        AbortController: class { constructor() { this.signal = {aborted: false}; } abort() { this.signal.aborted = true; } },
        updateSearchControls() {},
        searchCoordinates: () => ({latitude: -23, longitude: -46}),
        $: () => ({value: '', checked: true}), toKm: value => value,
        current: () => state.events[state.event],
        fetch: async (url) => {
            requests.push(url);
            const data = await response.json();
            if (data.events) data.events = data.events.map(e => ({...e, date_time: '2027-06-15T12:00:00Z'}));
            return {...response, json: async () => data};
        },
        setStatus() {}, setConnection() {}, showToast() {}, saveSnapshot() {},
        save() {}, updateSearchLocationUI() {}, render() {},
        console: {warn() {}},
    };
    context.api = new Function('URLSearchParams', ByteArray.toString(GLib.file_get_contents('public/dashboard/api.js')[1]) + '\nreturn createApi;')(SearchParams)({}, context.fetch);
    const refresh = new Function('context', `with (context) { ${refreshSource}; return refreshEvents; }`)(context);

    await refresh();
    assert(state.events.length === 2 && state.events[0].id === 'a', 'Replaces an old partial snapshot');
    assert(!requests[0].match(/[?&]after=/), 'Searches the full interval');
    assert(requests[0].includes('date_time_after=2027-06-15'), 'Keeps distant date filters');

    state.event = 1;
    response = {ok: true, json: async () => ({events: [{id: 'new'}, {id: 'b'}, {id: 'revised'}]})};
    await refresh({refresh:true});
    assert(state.events.length === 3 && state.events[0].id === 'new', 'Refresh replaces results, including earlier additions');
    assert(context.current().id === 'b', 'Preserves the selected event when still present');
    assert(!requests[1].match(/[?&]after=/), 'Repeated searches do not use a timestamp cursor');

    const saved = state.events;
    response = {ok: false, json: async () => ({error: 'Page 2 failed'})};
    await refresh({refresh:true});
    assert(state.events === saved && state.dataStatus === 'saved', 'A failed page keeps the previous results');
    assert(state.searchStatus === 'failed' && state.searchError === 'Page 2 failed', 'Keeps the actual server error for the failure notice');

    const savedSync = state.lastSync;
    response = {ok: true, json: async () => ({results: []})};
    await refresh({refresh:true});
    assert(state.events === saved && state.lastSync === savedSync, 'Malformed response does not erase valid results or search time');
    assert(state.searchStatus === 'failed' && state.searchError.includes('Invalid event response'), 'Malformed response is an error, not an empty search');

    response = {ok: true, json: async () => ({events: []})};
    await refresh({refresh:true});
    assert(state.events.length === 0 && state.dataStatus === 'live', 'Zero real matches do not become demo events');
    assert(state.loading === false, 'Loading completes');
    assert(state.searchStatus === 'ready' && state.searchError === '', 'A successful retry clears the error');

    response = {ok: false, json: async () => ({error: 'Remote service timed out'})};
    await refresh({refresh:true});
    assert(state.events.length === 0 && state.dataStatus === 'error' && state.searchError === 'Remote service timed out', 'Timeout shows the error without fabricated events');
    await refresh({refresh:true});
    assert(state.events.length === 0 && state.searchStatus === 'failed', 'Repeated failures leave the list empty');
    let release, firstSignal;
    context.api = {searchEvents: (query, progress, {signal}) => {
        if (!firstSignal) {
            firstSignal = signal;
            return new Promise(resolve => { release = resolve; });
        }
        return Promise.resolve({events: [{id: "newest"}], fetchedAt: Date.now()});
    }};
    const earlier = refresh();
    state.searchEndDate = "2027-06-15T13:30:00Z";
    await refresh();
    assert(firstSignal.aborted, "Changing the search aborts the previous request");
    release({events: [{id: "stale"}], fetchedAt: Date.now()});
    await earlier;
    assert(state.events[0].id === "newest" && state.lastQueryKey.includes("13%3A30"),
        "Late results cannot overwrite the new search");
    print('PASS: refresh replacement, future dates, selection, failure preservation, and empty results');
}

let failed = false;
run().catch(error => { failed = true; printerr(error.stack); }).finally(() => Mainloop.quit('tests'));
Mainloop.run('tests');
if (failed) imports.system.exit(1);
