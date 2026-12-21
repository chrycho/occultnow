const EVENT_FIELDS = "id name date_time g_star magnitude_drop event_duration closest_approach position_angle velocity delta instant_uncertainty closest_approach_uncertainty closest_approach_uncertainty_km moon_separation moon_illuminated_fraction sun_elongation created_at ephemeris_version bsp_source bsp_planetary diameter base_dynclass dynclass ra_star_candidate dec_star_candidate ra_star_with_pm dec_star_with_pm".split(" ");
const EXTRA_FIELDS = "ra_star_deg dec_star_deg ra dec vel geocentric_distance ca pa pmra pmdec off_ra off_dec predict_step diameter_err_min diameter_err_max".split(" ");
const PATH_FIELDS = "datetime diameter central_path_latitude central_path_longitude warning".split(" ");
const selectFields = (data, keys) => Object.fromEntries(keys.map(key => [key, data[key] ?? null]));

const LINEA_API = "https://solarsystem.linea.org.br/api/occultations/";
const DAY_MS = 86400000;

// Primeiro instante do dia local, inclusive em transições de horário de verão.
function startOfDay(day, zone) {
  if (zone === "UTC") return day;
  const fixed = /^UTC([+-])(\d\d):(\d\d)$/.exec(zone);
  if (fixed) {
    const minutes = (+fixed[2] * 60 + +fixed[3]) * (fixed[1] === "+" ? 1 : -1);
    if (+fixed[3] > 59 || minutes < -720 || minutes > 840) throw new Error("Invalid UTC offset");
    return day - minutes * 60000;
  }
  const fmt = new Intl.DateTimeFormat("en", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" });
  let low = day - DAY_MS, high = day + DAY_MS;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    const parts = Object.fromEntries(fmt.formatToParts(mid).map(p => [p.type, p.value]));
    if (Date.UTC(parts.year, parts.month - 1, parts.day) < day) low = mid + 1;
    else high = mid;
  }
  return low;
}

function searchInterval(query, now = Date.now()) {
  const days = { next24h: 1, nextweek: 7, nextmonth: 30 }[query.get("period")];
  let start = now, end = now + (days || 1) * DAY_MS;
  if (!days && (query.get("date_from") || query.get("date_to"))) {
    const zone = query.get("timezone") || "UTC";
    start = startOfDay(Date.parse(query.get("date_from")), zone);
    end = startOfDay(Date.parse(query.get("date_to")) + DAY_MS, zone);
    if (!(end > start)) throw new Error("Invalid date range");
  }
  return { start, end };
}

function lineaFilters(query) {
  const { start, end } = searchInterval(query);
  function number(key, low, high, fallback) {
    const raw = query.get(key);
    const value = raw == null || raw.trim() === "" ? NaN : Number(raw);
    if (fallback !== undefined) return Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : fallback;
    if (!(value >= low && value <= high)) throw new Error(`${key} must be between ${low} and ${high}`);
    return value;
  }
  const filters = new URLSearchParams({
    date_time_after: new Date(start).toISOString(), date_time_before: new Date(end).toISOString(),
    latitude: number("latitude", -90, 90).toFixed(6), longitude: number("longitude", -180, 180).toFixed(6),
    location_radius: number("radius", 1, 2000, 100), magnitude_max: number("magnitude", -10, 30, 15),
    closest_approach_uncertainty_km_max: number("uncertainty", 0, 100000, 200),
    nightside: query.get("nightside") !== "false", ordering: "date_time",
    pageSize: Math.trunc(number("limit", 1, 100, 50)),
  });
  for (const [key, field, min, max] of [
    ["magnitude_drop", "magnitude_drop_min", 1, 24], ["event_duration", "event_duration_min", 0, 100000],
    ["diameter_min", "diameter_min", 0, 1000000], ["diameter_max", "diameter_max", 0, 1000000],
  ]) {
    if (query.get(key)?.trim()) filters.set(field, number(key, min, max));
  }
  return filters;
}

async function searchLinea(query, read) {
  const filters = lineaFilters(query);
  const events = [];
  let page = 1, pages = 0, count;
  const invalid = () => new Error("Incomplete or invalid LIneA results. Please retry the search.");
  while (true) {
    filters.set("page", page);
    const data = await read(LINEA_API + "?" + filters);
    const rows = Array.isArray(data) ? data : data?.results ?? data?.data;
    if (!Array.isArray(rows) || rows.some(row => !row || typeof row !== "object" || Array.isArray(row))) throw invalid();
    if ("pageParam" in data && data.pageParam !== page) throw invalid();
    if (data.count != null) {
      if (!Number.isSafeInteger(data.count) || data.count < 0 || (count != null && count !== data.count)) throw invalid();
      count = data.count;
    }
    for (const row of rows) events.push(selectFields(row, EVENT_FIELDS));
    pages++;
    if (data.next == null) {
      if (count != null && events.length !== count) throw invalid();
      return { events, pages, count: events.length, cached: false };
    }
    if (!Number.isSafeInteger(data.next) || data.next <= page || !rows.length || events.length >= count) throw invalid();
    page = data.next;
  }
}

// A interface recebe o mesmo formato de dados em todas as hospedagens.
function createApi({ mode = "proxy", proxyOrigin = "" }, request = fetch) {
  if (!["proxy", "direct"].includes(mode)) throw new Error("Invalid API mode");
  const direct = mode === "direct";
  async function read(url) {
    const response = await request(url, { cache: "no-store" });
    if (!response.ok) {
      const error = await response.json().catch(() => null);
      const failure = new Error(error?.error || `HTTP ${response.status}`);
      failure.status = response.status;
      failure.retryable = response.status === 504 || (response.status === 502 &&
        (!error?.error || ["Remote service returned HTTP 502", "Could not reach remote service"].includes(error.error)));
      throw failure;
    }
    return response.json();
  }

  async function searchDay(query) {
    if (direct) return searchLinea(query, read);
    const data = await read(`${proxyOrigin}/api/events?${query}`);
    if (!Array.isArray(data?.events)) throw new Error("Invalid event response from the server. Please retry the search.");
    return data;
  }

  // Retenha apenas dias completos de uma busca interrompida nesta sessão.
  // A chave inclui os filtros e a data UTC, sem reaproveitar outro sítio.
  let interrupted = null;

  async function searchEvents(query, onProgress) {
    const { start, end } = searchInterval(query);
    if (!Number.isFinite(start) || !Number.isFinite(end)) throw new Error("Invalid date range");
    const firstDay = Math.floor(start / DAY_MS) * DAY_MS;
    const total = Math.ceil((end - firstDay) / DAY_MS);
    const key = query.toString();
    const completed = interrupted?.key === key ? interrupted.days : new Map();
    const current = { key, days: completed };
    interrupted = current;
    const events = [];
    let pages = 0, cached = true, done = 0;
    const failures = [];

    async function loadDay(date) {
      const saved = completed.get(date);
      if (saved && Date.now() < saved.expires) return { ...saved.result, cached: true };
      const params = new URLSearchParams(query);
      params.delete("period");
      params.set("timezone", "UTC");
      params.set("date_from", date);
      params.set("date_to", date);
      const result = await searchDay(params);
      if (result.events.some(event => !Number.isFinite(Date.parse(event?.date_time)))) {
        throw new Error("Invalid event date from server");
      }
      if (completed.size >= 32) completed.delete(completed.keys().next().value);
      completed.set(date, { result, expires: Date.now() + 600000 });
      return result;
    }

    // Termine o par antes de repetir, para não sobrecarregar o Portal.
    onProgress?.(done, total);
    for (let day = firstDay; day < end; day += 2 * DAY_MS) {
      const batch = [day];
      if (day + DAY_MS < end) batch.push(day + DAY_MS);
      const dates = batch.map(t => new Date(t).toISOString().slice(0, 10));
      const results = await Promise.allSettled(dates.map(async date => {
        const result = await loadDay(date);
        done++;
        onProgress?.(done, total);
        return result;
      }));
      const previousFailures = failures.length;
      for (const [index, outcome] of results.entries()) {
        const midnight = batch[index];
        let result = outcome.value;
        if (outcome.status === "rejected") {
          if (!outcome.reason?.retryable) throw outcome.reason;
          const date = dates[index];
          onProgress?.(done, total, date);
          try {
            result = await loadDay(date);
          } catch (error) {
            if (!error.retryable) throw error;
            failures.push({ date, status: error.status });
            continue;
          }
          done++;
          onProgress?.(done, total);
        }
        pages += result.pages ?? 1;
        cached = cached && !!result.cached;
        for (const event of result.events) {
          const instant = Date.parse(event.date_time);
          if (instant >= Math.max(start, midnight) && instant < Math.min(end, midnight + DAY_MS)) events.push(event);
        }
      }
      // Pare se os dois dias do lote falharem mesmo após a segunda tentativa.
      if (failures.length - previousFailures === 2) break;
    }
    if (failures.length) {
      const reason = failures.some(f => f.status === 504) ? "Request timed out" : "HTTP 502";
      const dates = failures.map(f => f.date).join(", ");
      const error = new Error(`${reason} · ${dates} UTC. ${done} of ${total} UTC days checked.`);
      error.partialEvents = events;
      throw error;
    }
    if (interrupted === current) interrupted = null;
    return { events, count: events.length, pages, cached };
  }

  async function detail(id, kind) {
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(String(id))) throw new Error("Invalid event identifier");
    const paths = kind === "paths";
    const payload = await read(direct
      ? LINEA_API + id + (paths ? "/get_occultation_paths/" : "/")
      : proxyOrigin + "/api/events/" + id + (paths ? "/paths" : ""));
    const data = direct ? payload : payload?.[kind];
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Invalid event details response");
    if (kind === "event" && String(data.id) !== String(id)) throw new Error("Event identifier does not match");
    if (!direct) return data;
    if (!paths) {
      if (!data.date_time) throw new Error("Missing event date");
      return selectFields(data, [...EVENT_FIELDS, ...EXTRA_FIELDS]);
    }
    const lat = data.central_path_latitude, lon = data.central_path_longitude;
    const numeric = x => (typeof x === "number" || typeof x === "string" && x.trim()) && Number.isFinite(Number(x));
    if (!Array.isArray(lat) || !Array.isArray(lon) || lat.length < 2 || lat.length !== lon.length ||
        lat.some((x, i) => !numeric(x) || Math.abs(x) > 90 || !numeric(lon[i]))) {
      throw new Error("Invalid shadow path");
    }
    return selectFields(data, PATH_FIELDS);
  }

  return { searchEvents, getEventDetails: id => detail(id, "event"), getEventPaths: id => detail(id, "paths") };
}
