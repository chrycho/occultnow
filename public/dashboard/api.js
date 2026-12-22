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
  if (query.get("date_time_after") || query.get("date_time_before")) {
    const start = Date.parse(query.get("date_time_after"));
    const end = Date.parse(query.get("date_time_before"));
    if (!(end > start)) throw new Error("Invalid date range");
    return { start, end };
  }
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
  for (const key of ["base_dynclass", "dynclass"]) {
    if (query.get(key)) filters.set(key, query.get(key));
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
function createApi({ mode = "proxy", proxyOrigin = "" }, request = fetch, onConnection) {
  if (!["proxy", "direct"].includes(mode)) throw new Error("Invalid API mode");
  const direct = mode === "direct";
  // Uma única verificação para buscas e detalhes simultâneos, sem acessar o LIneA.
  let lastReady = 0, pendingHealth;
  const htmlResponse = response => response.headers?.get("Content-Type")?.toLowerCase().includes("text/html");
  function pause(ms, signal) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(signal.reason || new Error("Cancelled"));
      const timer = setTimeout(() => {
        signal?.removeEventListener?.("abort", stop);
        resolve();
      }, ms);
      function stop() {
        clearTimeout(timer);
        reject(signal.reason || new Error("Cancelled"));
      }
      signal?.addEventListener?.("abort", stop, { once: true });
    });
  }

  async function checkHealth() {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 90000);
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        const response = await request(proxyOrigin + "/api/health", {
          cache: "no-store", signal: controller.signal, headers: { Accept: "application/json" }
        });
        if (!attempt && htmlResponse(response) && response.status !== 429 && !response.headers.get("Retry-After")) {
          await pause(3000, controller.signal);
          continue;
        }
        if (!response.ok || (await response.json()).ok !== true) throw new Error();
        break;
      }
      lastReady = Date.now();
    } catch {
      throw new Error("Could not connect to OccultNow. Check your connection and try again.");
    } finally {
      clearTimeout(timeout);
      pendingHealth = null;
    }
  }

  let waiting = 0, notice;
  async function ensureReady(signal) {
    if (Date.now() - lastReady < 14 * 60000) return;
    if (!waiting++) notice = setTimeout(() => onConnection(true), 800);
    let cancel;
    try {
      if (!pendingHealth) pendingHealth = checkHealth();
      if (!signal) return await pendingHealth;
      const cancelled = new Promise((_, reject) => {
        cancel = () => reject(signal.reason || new Error("Cancelled"));
        signal.addEventListener("abort", cancel, { once: true });
      });
      await Promise.race([pendingHealth, cancelled]);
    } finally {
      if (cancel) signal.removeEventListener("abort", cancel);
      if (!--waiting) {
        clearTimeout(notice);
        onConnection(false);
      }
    }
  }

  async function read(url, signal) {
    if (!direct && proxyOrigin && onConnection) {
      await ensureReady(signal);
      if (signal?.aborted) throw signal.reason || new Error("Cancelled");
    }
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    if (signal?.aborted) throw signal.reason || new Error("Cancelled");
    const cancel = () => controller?.abort();
    const timer = setTimeout(cancel, 75000);
    signal?.addEventListener?.("abort", cancel, { once: true });
    try {
      const response = await request(url, {
        cache: "no-store", signal: controller?.signal ?? signal, headers: { Accept: "application/json" }
      });
      if (htmlResponse(response)) {
        throw new Error("The server is not ready. Please wait and try again.");
      }
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        const delay = data?.retryAfter ?? response.headers?.get("Retry-After");
        const wait = Number(delay) > 0 ? ` Try again in ${Number(delay)} s.` : "";
        const failure = new Error((data?.error || `HTTP ${response.status}`) + wait);
        failure.status = response.status;
        failure.retryable = !wait && (response.status === 504 || (response.status === 502 &&
          (data?.upstreamStatus === 502 || !data?.error ||
           ["Remote service returned HTTP 502", "Could not reach remote service"].includes(data.error))));
        throw failure;
      }
      if (!data || typeof data !== "object") {
        throw new Error("Invalid server response. Please try again.");
      }
      if (!direct) lastReady = Date.now();
      return data;
    } catch (error) {
      if (controller?.signal?.aborted && !signal?.aborted) {
        lastReady = 0;
        throw new Error("The server took too long to respond. Please try again.");
      }
      if (!error.status && !signal?.aborted) lastReady = 0;
      throw error;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener?.("abort", cancel);
    }
  }

  async function searchDay(query, fetchDay) {
    if (direct) return searchLinea(query, fetchDay);
    const data = await fetchDay(`${proxyOrigin}/api/events?${query}`);
    if (!Array.isArray(data?.events) || (data.count != null && data.count !== data.events.length)) throw new Error("Invalid event response from the server. Please retry the search.");
    return data;
  }

  const ttl = 3 * 60 * 60 * 1000;
  const days = new Map();
  const prefix = "occ-days-v2:" + mode + ":" + proxyOrigin + ":";
  const indexKey = prefix + "index";
  let index = [];
  try {
    const keys = JSON.parse(sessionStorage.getItem(indexKey));
    if (Array.isArray(keys)) index = keys.filter(k => typeof k === "string" && k.startsWith(prefix));
  } catch { /* O cache em memória funciona sem armazenamento persistente. */ }

  function cachedDay(key) {
    let day = days.get(key);
    if (!day) {
      try { day = JSON.parse(sessionStorage.getItem(key)); } catch { return null; }
    }
    if (!day || !Number.isFinite(day.fetchedAt) || Date.now() - day.fetchedAt >= ttl ||
        !Array.isArray(day.events) || day.events.some(e => !Number.isFinite(Date.parse(e?.date_time)))) return null;
    return { ...day, cached: true };
  }

  function rememberDay(key, day) {
    days.delete(key);
    days.set(key, day);
    if (days.size > 64) days.delete(days.keys().next().value);
    try {
      index = index.filter(k => k !== key);
      sessionStorage.removeItem(key);
      while (index.length >= 64) sessionStorage.removeItem(index.shift());
      sessionStorage.setItem(key, JSON.stringify(day));
      index.push(key);
      sessionStorage.setItem(indexKey, JSON.stringify(index));
    } catch { /* Uma quota cheia não invalida a busca. */ }
  }

  // Cada parte respeita o intervalo solicitado e os limites do dia UTC.
  async function searchEvents(query, onProgress, { signal, refresh = false } = {}) {
    const { start, end } = searchInterval(query);
    if (!Number.isFinite(start) || !Number.isFinite(end)) throw new Error("Invalid date range");
    const firstDay = Math.floor(start / DAY_MS) * DAY_MS;
    const total = Math.ceil((end - firstDay) / DAY_MS);
    const events = [], failures = [];
    let pages = 0, cached = true, done = 0, consecutiveFailures = 0;
    let oldest = Infinity;
    const check = () => {
      if (signal?.aborted) throw signal.reason || new Error("Cancelled");
    };
    async function loadDay(date) {
      check();
      const params = new URLSearchParams(query);
      params.delete("period");
      params.set("timezone", "UTC");
      if (query.get("date_time_after")) {
        const midnight = Date.parse(date);
        params.set("date_time_after", new Date(Math.max(start, midnight)).toISOString());
        params.set("date_time_before", new Date(Math.min(end, midnight + DAY_MS)).toISOString());
      } else {
        params.set("date_from", date);
        params.set("date_to", date);
      }
      const key = prefix + params.toString();
      const saved = !refresh && cachedDay(key);
      if (saved) return saved;
      if (refresh && !direct) params.set("refresh", "1");
      const result = await searchDay(params, url => {
        check();
        return read(url, signal);
      });
      check();
      const ids = new Set();
      for (const event of result.events) {
        const id = String(event?.id ?? "");
        if (!/^[A-Za-z0-9_-]{1,128}$/.test(id) || ids.has(id) || !Number.isFinite(Date.parse(event.date_time))) {
          throw new Error("Incomplete or duplicate event data. Please retry the search.");
        }
        ids.add(id);
      }
      const day = { ...result, fetchedAt: result.fetchedAt ?? Date.now() };
      rememberDay(key, day);
      return day;
    }

    check();
    onProgress?.(0, total);
    for (let midnight = firstDay; midnight < end; midnight += DAY_MS) {
      const date = new Date(midnight).toISOString().slice(0, 10);
      let result;
      try {
        result = await loadDay(date);
      } catch (error) {
        check();
        if (!error.retryable) throw error;
        onProgress?.(done, total, date);
        await pause(1500, signal);
        try {
          result = await loadDay(date);
        } catch (retryError) {
          check();
          if (!retryError.retryable) throw retryError;
          failures.push({ date, status: retryError.status });
          if (++consecutiveFailures >= 2) break;
          continue;
        }
      }
      check();
      consecutiveFailures = 0;
      pages += result.pages ?? 1;
      cached = cached && !!result.cached;
      oldest = Math.min(oldest, result.fetchedAt);
      const added = [];
      for (const event of result.events) {
        const instant = Date.parse(event.date_time);
        if (instant >= Math.max(start, midnight) && instant < Math.min(end, midnight + DAY_MS)) {
          events.push(event);
          added.push(event);
        }
      }
      done++;
      onProgress?.(done, total, null, added);
    }
    if (failures.length) {
      const reason = failures.some(f => f.status === 504) ? "Request timed out" : "HTTP 502";
      const dates = failures.map(f => f.date).join(", ");
      const error = new Error(`${reason} · ${dates} UTC. ${done} of ${total} UTC days checked.`);
      error.partialEvents = events;
      throw error;
    }
    return { events, count: events.length, pages, cached, fetchedAt: oldest };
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
