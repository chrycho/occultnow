// Executado por test_api.py com respostas geradas pelo proxy real.
const read = path => imports.byteArray.toString(imports.gi.GLib.file_get_contents(path)[1]);
const fixture = JSON.parse(read(ARGV[0]));
class Params extends Map {
  constructor(values) { super(Object.entries(values)); }
  toString() { return JSON.stringify(Object.fromEntries(this)); }
}
const createApi = new Function("URLSearchParams", read("public/dashboard/api.js") + "\nreturn createApi;")(Params);
function check(ok, message) { if (!ok) throw new Error(message); }
const sorted = (_, x) => x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x;
const response = data => ({ ok: true, json: async () => data });
async function run() {
  const proxy = createApi({proxyOrigin: "https://test.example"}, async url => {
    check(url.startsWith("https://test.example/api/events"), "Configured proxy origin");
    return response(url.includes("?") ? fixture.result : fixture);
  });
  const calls = [];
  const direct = createApi({mode:"direct"}, async url => {
    if (url.includes("?")) {
      calls.push(JSON.parse(url.split("?")[1]));
      return response(fixture.pages[calls.length - 1]);
    }
    check(url.endsWith("/" + fixture.event.id + "/") || url.endsWith("/get_occultation_paths/"), "Detail URL");
    return response(url.endsWith("/get_occultation_paths/") ? fixture.paths : fixture.event);
  });
  const query = new Params(fixture.query);
  for (const [method, arg] of [["searchEvents", query], ["getEventDetails", fixture.event.id], ["getEventPaths", fixture.event.id]]) {
    const a = await proxy[method](arg), b = await direct[method](arg);
    check(JSON.stringify(a, sorted) === JSON.stringify(b, sorted), method + " differs from proxy");
  }
  check(calls.length === 2, "Expected two pages");
  calls.forEach((params, i) => {
    check(params.page === i + 1, "Page sequence");
    for (const [key, expected] of Object.entries(fixture.filters)) {
      const matches = key.startsWith("date_time") ? Date.parse(params[key]) === Date.parse(expected) : String(params[key]) === expected;
      check(matches, key + " differs from proxy");
    }
  });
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
