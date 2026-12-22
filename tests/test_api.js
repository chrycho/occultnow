// Executado por test_api.py com respostas geradas pelo proxy real.
const read = path => imports.byteArray.toString(imports.gi.GLib.file_get_contents(path)[1]);
const fixture = JSON.parse(read(ARGV[0]));
class Params extends Map {
  constructor(values) { super(values instanceof Map ? values : Object.entries(values)); }
  toString() { return JSON.stringify(Object.fromEntries(this)); }
}
const createApi = new Function("URLSearchParams", read("public/dashboard/api.js") + "\nreturn createApi;")(Params);
function check(ok, message) { if (!ok) throw new Error(message); }
const sorted = (_, x) => x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x;
const response = data => ({ ok: true, json: async () => data });
async function testColdStart() {
  const create = new Function("URLSearchParams", "AbortController", "setTimeout", "clearTimeout",
    read("public/dashboard/api.js") + "\nreturn createApi;")(Params, class {}, () => 1, () => {});
  const requests = [];
  let wake, cancel;
  const signal = {
    addEventListener(_, fn) { cancel = fn; },
    removeEventListener() { cancel = null; }
  };
  const client = create({proxyOrigin: "https://test.example"}, async url => {
    requests.push(url);
    if (url.endsWith("/health")) return new Promise(resolve => { wake = resolve; });
    return response(fixture);
  }, () => {});
  check(!requests.length, "Unexpected wake-up at startup");
  const search = client.searchEvents(new Params(fixture.query), null, {signal}).catch(e => e);
  const detail = client.getEventDetails(fixture.event.id);
  check(requests.length === 1 && wake, "Expected one shared health request");
  signal.aborted = true;
  cancel();
  check((await search).message === "Cancelled", "Search did not stop during cold start");
  wake(response({ok:true}));
  await detail;
  await client.getEventPaths(fixture.event.id);
  check(requests.length === 3 && !requests.some(url => url.includes("?")), "Unexpected search or duplicate wake-up");
}

async function testClassIntervals() {
  const requests = [];
  const proxy = createApi({}, async url => {
    requests.push(JSON.parse(url.split("?")[1]));
    return response({events: []});
  });
  const query = new Params({date_time_after: "2027-02-02T23:30:00Z",
    date_time_before: "2027-02-03T00:30:00Z", dynclass: "KBO>Resonant>3:2"});
  await proxy.searchEvents(query);
  await proxy.searchEvents(query);
  check(requests.length === 2 && requests.every(p => p.dynclass === "KBO>Resonant>3:2"), "Class cache");
  check(requests[0].date_time_after === "2027-02-02T23:30:00.000Z" &&
    requests[0].date_time_before === "2027-02-03T00:00:00.000Z" &&
    requests[1].date_time_after === requests[0].date_time_before &&
    requests[1].date_time_before === "2027-02-03T00:30:00.000Z", "UTC day boundaries");
  query.delete("dynclass");
  query.set("base_dynclass", "Main Belt");
  await proxy.searchEvents(query);
  check(requests.length === 4 && requests[2].base_dynclass === "Main Belt", "Separate caches by class");
  query.set("latitude", "0");
  query.set("longitude", "0");
  const direct = createApi({mode: "direct"}, async url => {
    check(JSON.parse(url.split("?")[1]).base_dynclass === "Main Belt", "Direct class filter");
    return response({results: []});
  });
  await direct.searchEvents(query);
}

async function testProtection() {
  const query = new Params({date_from:"2026-12-22", date_to:"2026-12-22"});
  for (const status of [429, 502, 503, 504]) {
    let requests = 0;
    const api = createApi({}, async () => {
      requests++;
      return {ok:false, status, json:async () => ({error:"Busy", retryAfter:20})};
    });
    const error = await api.searchEvents(query).catch(e => e);
    check(requests === 1 && error.message.includes("20 s"), "Respect Retry-After");
  }
  const html = {ok:true, headers:{get: name => name === "Content-Type" ? "text/html" : null}};
  const event = {id:"abc",date_time:"2026-12-22T12:00:00Z"};
  for (const bad of [html, response({events:[event,event]}), response({events:[{}]}),
                     response({events:[event], count:2})]) {
    let requests = 0;
    const api = createApi({}, async () => ++requests === 1 ? bad : response({events:[event]}));
    const error = await api.searchEvents(query).catch(e => e);
    check(error instanceof Error && !error.message.includes("<html"), "Bad data must fail safely");
    check((await api.searchEvents(query)).count === 1 && requests === 2, "Recover without a polluted cache");
  }
}

async function run() {
  await testProtection();
  await testClassIntervals();
  await testColdStart();
  const proxy = createApi({proxyOrigin: "https://test.example"}, async url => {
    check(url.startsWith("https://test.example/api/events"), "Configured proxy origin");
    return response(url.includes("?") ? fixture.result : fixture);
  });
  const calls = [];
  const direct = createApi({mode:"direct"}, async url => {
    if (url.includes("?")) {
      calls.push(JSON.parse(url.split("?")[1]));
      return response(fixture.pages[calls.at(-1).page - 1]);
    }
    check(url.endsWith("/" + fixture.event.id + "/") || url.endsWith("/get_occultation_paths/"), "Detail URL");
    return response(url.endsWith("/get_occultation_paths/") ? fixture.paths : fixture.event);
  });
  const query = new Params(fixture.query);
  for (const [method, arg] of [["searchEvents", query], ["getEventDetails", fixture.event.id], ["getEventPaths", fixture.event.id]]) {
    const a = await proxy[method](arg), b = await direct[method](arg);
    if (method === "searchEvents") check(a.events.length === 2, "Both results within the interval");
    if (method === "searchEvents") { delete a.fetchedAt; delete b.fetchedAt; }
    check(JSON.stringify(a, sorted) === JSON.stringify(b, sorted), method + " differs from proxy");
  }
  check(calls.length === 4, "Expected two pages for each UTC day");
  calls.sort((a, b) => a.date_time_after.localeCompare(b.date_time_after) || a.page - b.page);
  calls.forEach((params, i) => {
    check(params.page === i % 2 + 1, "Page sequence");
    for (const [key, expected] of Object.entries(fixture.filters)) {
      const day = Math.floor(Date.parse(fixture.filters.date_time_after) / 86400000) + Math.floor(i / 2);
      const matches = key.startsWith("date_time")
        ? Date.parse(params[key]) === (day + Number(key === "date_time_before")) * 86400000
        : String(params[key]) === expected;
      check(matches, key + " differs from proxy");
    }
  });
  const start = Date.parse(fixture.filters.date_time_after), end = Date.parse(fixture.filters.date_time_before);
  const days = createApi({}, async () => response({events: [start - 1, start, end - 1, end].map(t => ({id: String(t), date_time: new Date(t).toISOString()}))}));
  const times = (await days.searchEvents(query)).events.map(e => Date.parse(e.date_time));
  check(times.join() === [start, end - 1].join(), "Local boundaries or duplicate dates");
  const failingDay = createApi({}, async url => {
    const params = JSON.parse(url.split("?")[1]);
    if (params.date_from === calls[2].date_time_after.slice(0, 10)) throw new Error("Second day offline");
    return response({ events: [fixture.event] });
  });
  let error;
  try { await failingDay.searchEvents(query); } catch (e) { error = e; }
  check(error?.message === "Second day offline", "Should reject partial multi-day results");
  const timeout = { ok: false, status: 504, json: async () => ({ error: "Remote service timed out" }) };
  const failedDate = calls[0].date_time_after.slice(0, 10);
  const attempts = [], retries = [];
  let unavailable = true;
  const resumable = createApi({}, async url => {
    const date = JSON.parse(url.split("?")[1]).date_from;
    attempts.push(date);
    return unavailable && date === failedDate ? timeout : response({events: [fixture.event]});
  });
  let failure;
  try {
    await resumable.searchEvents(query, (_, __, date) => { if (date) retries.push(date); });
  } catch (e) { failure = e; }
  check(failure?.message.includes(failedDate) && attempts.length === 3 && retries[0] === failedDate,
    "Retry only the failed day once and report its date");
  unavailable = false;
  const resumed = await resumable.searchEvents(query);
  check(attempts.length === 4 && attempts[3] === failedDate && resumed.events.length === 1,
    "Resume without reloading the successful day or duplicating events");
  await resumable.searchEvents(query);
  check(attempts.length === 4, "Complete days remain cached after success");
  await resumable.searchEvents(query, null, {refresh:true});
  check(attempts.length === 6, "Explicit refresh bypasses saved days");
  let n = 0;
  const transient = createApi({}, async () => ++n === 1 ? timeout : response({ events: [fixture.event] }));
  check((await transient.searchEvents(query)).events.length === 1 && n === 3, "Transient timeout recovers automatically");
  const week = new Params({...fixture.query, timezone: "UTC", date_from: "2026-03-01", date_to: "2026-03-08"});
  const requested = [];
  const partial = createApi({}, async url => {
    const date = JSON.parse(url.split("?")[1]).date_from;
    requested.push(date);
    if (date === "2026-03-02" && requested.length <= 8) {
      return {ok: false, status: 502, json: async () => { throw new SyntaxError("HTML gateway response"); }};
    }
    return response({events: [{id:date, date_time: date + "T12:00:00Z"}]});
  });
  let incomplete;
  try { await partial.searchEvents(week); } catch (e) { incomplete = e; }
  check(incomplete?.partialEvents.length === 7 && incomplete.message.includes("7 of 8") &&
    incomplete.message.includes("HTTP 502"), "Keep all completed days separate after a persistent gateway failure");
  const complete = await partial.searchEvents(week);
  check(complete.count === 8 && requested.length === 10 && requested.at(-1) === "2026-03-02",
    "Only the missing date should be fetched when resuming");
  const extended = new Params({...fixture.query, timezone: "UTC", date_from: "2026-03-01", date_to: "2026-03-09"});
  const more = await partial.searchEvents(extended);
  check(more.count === 9 && requested.length === 11, "Extending a period fetches only new days");
  extended.set("radius", "333");
  await partial.searchEvents(extended);
  check(requested.length === 20, "A filter change must isolate cached dates");
  let active = 0, peak = 0, sent = 0;
  const sequential = createApi({}, async url => {
    peak = Math.max(peak, ++active);
    sent++;
    await Promise.resolve();
    active--;
    return response({events: [{id:String(sent), date_time: JSON.parse(url.split("?")[1]).date_from+"T12:00:00Z"}]});
  });
  const progress = [];
  const signal = {aborted:false};
  let cancelled = false;
  try {
    await sequential.searchEvents(week, (done, total, retry, rows) => {
      if (rows?.length) progress.push(rows[0].date_time);
      if (done === 3) signal.aborted = true;
    }, {signal});
  } catch (e) { cancelled = e.message === "Cancelled"; }
  check(cancelled && sent === 3 && progress.length === 3 && peak === 1, "One request at a time and no new days after cancellation");
  const recovered = await sequential.searchEvents(week);
  check(sent === 8 && recovered.count === 8, "Reuse completed days after cancellation");
  for (const bad of [{ results: [], count: 2 }, { results: [{}], next: 1 }, { results: [], pageParam: 3 }]) {
    const api = createApi({mode:"direct"}, async () => response(bad));
    let rejected = false;
    try { await api.searchEvents(query); } catch { rejected = true; }
    check(rejected, "Accepted partial search");
  }
}
let failed = false;
run().catch(error => { failed = true; logError(error); }).finally(() => imports.mainloop.quit("api"));
imports.mainloop.run("api");
if (failed) imports.system.exit(1);
