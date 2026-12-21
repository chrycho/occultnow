(() => {
  // Objetos usados quando a API real está indisponível ou não retorna eventos.
  const demoBodies = [
    ["(433) Eros", "Near-Earth asteroid", "NEA"], ["(704) Interamnia", "Main-belt asteroid", "MBA"],
    ["(50000) Quaoar", "Trans-Neptunian object", "TNO"], ["(10199) Chariklo", "Centaur", "CEN"],
    ["(2060) Chiron", "Centaur", "CEN"], ["(136199) Eris", "Dwarf planet", "TNO"],
    ["(4) Vesta", "Main-belt asteroid", "MBA"], ["(2) Pallas", "Main-belt asteroid", "MBA"],
    ["(10) Hygiea", "Main-belt asteroid", "MBA"], ["(16) Psyche", "Main-belt asteroid", "MBA"],
    ["(87) Sylvia", "Main-belt asteroid", "MBA"], ["(90) Antiope", "Main-belt asteroid", "MBA"],
    ["(20000) Varuna", "Trans-Neptunian object", "TNO"], ["(28978) Ixion", "Plutino", "TNO"],
    ["(90377) Sedna", "Detached object", "TNO"], ["(90482) Orcus", "Plutino", "TNO"],
    ["(120347) Salacia", "Trans-Neptunian object", "TNO"], ["(225088) Gonggong", "Scattered-disc object", "TNO"],
    ["(307261) 2002 MS4", "Trans-Neptunian object", "TNO"], ["(38628) Huya", "Plutino", "TNO"]
  ];
  const demoEvents = demoBodies.map(([name, base_dynclass, dynclass], i) => ({
    id: `demo-${String(i + 1).padStart(2, "0")}`,
    name,
    date_time: new Date(Date.now() + (1.5 + i * 1.1) * 3600000).toISOString(),
    g_star: Number((10.2 + i * .23).toFixed(2)),
    magnitude_drop: Number((.6 + i % 7 * .42).toFixed(2)),
    event_duration: Number((2.4 + i % 9 * .83).toFixed(2)),
    closest_approach_uncertainty_km: 18 + i * 9,
    closest_approach: Number((.42 + i * .217).toFixed(3)),
    position_angle: Number((42.5 + i * 11.37).toFixed(2)),
    velocity: Number((12.35 + i * .4137).toFixed(4)),
    delta: Number((.72 + i * .031).toFixed(3)),
    instant_uncertainty: Number((3.5 + i * 1.27).toFixed(1)),
    moon_separation: Number((22 + i * 6.7 % 150).toFixed(2)),
    moon_illuminated_fraction: Number((.08 + i * .041 % .9).toFixed(3)),
    sun_elongation: Number((68 + i * 4.37 % 110).toFixed(1)),
    created_at: new Date(Date.now() - (30 + i) * 86400000).toISOString(),
    bsp_source: "JPL",
    bsp_planetary: "de440",
    diameter: Number((45 + i * 73.4).toFixed(1)),
    base_dynclass,
    dynclass,
    ra_star_candidate: `${String((17 + i) % 24).padStart(2, "0")} 30 25.0174`,
    dec_star_candidate: `${i % 2 ? "-" : "+"}${String(20 + i % 50).padStart(2, "0")} 37 23.559`,
    ra_star_with_pm: `${String((17 + i) % 24).padStart(2, "0")} 30 25.0174`,
    dec_star_with_pm: `${i % 2 ? "-" : "+"}${String(20 + i % 50).padStart(2, "0")} 37 23.559`
  }));

  // Estado central da interface. Alterações nele são refletidas pela função render().
  const DEVICE_TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const state = {
    view: "home",
    event: 0,
    events: [],
    loading: true,
    lastSync: null,
    searchStatus: "idle",
    searchError: "",
    lastQueryKey: "",
    dataStatus: "loading",
    wakeLock: null,
    searchStartDate: "",
    searchEndDate: "",
    periodPreset: "next24h",
    timeZone: DEVICE_TIME_ZONE,
    timeMode: "UTC",
    hourFormat: "24h",
    unitSystem: "metric",
    dateFormat: "dmy",
    listSort: "date",
    detailsMode: "local",
    detailsSheetOpen: false,
    autoRefreshHours: 1,
    locations: [],
    activeLocationId: null,
    editingLocationId: null,
    locationDraft: null,
    locationPending: false,
    preferencesReturnToSearch: false,
    locationChangePending: false
  };

  let refreshTimer = null;
  let locationRequestId = 0;
  let detailsSheetSession = null;
  let detailsSheetDrag = null;
  let detailsSheetCloseTimer = null;
  let listScrollToRestore = null;

  // Atalhos de formatação e acesso ao DOM.
  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? "—").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = (v, d = 1) => Number.isFinite(Number(v)) ? Number(v).toFixed(d) : "—";
  const fmtTime = (iso, zone = "UTC") => formatInZone(iso, zone, "en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: state.hourFormat === "12h" ? "h12" : "h23" });
  const displayZone = () => state.timeMode === "LOCAL" ? state.timeZone : "UTC";
  const timeLabel = () => state.timeMode === "LOCAL" ? "LT" : "UTC";
  const KM_TO_MI = .621371;
  const monthNames = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  const formatDateParts = (year, month, day) => state.dateFormat === "iso" ? `${year}-${month}-${day}` : state.dateFormat === "mdy" ? `${monthNames[Number(month) - 1]} ${day}, ${year}` : `${day} ${monthNames[Number(month) - 1]} ${year}`;
  const displayDate = iso => { const parts = Object.fromEntries(formatInZone(iso, displayZone(), "en", { day: "2-digit", month: "2-digit", year: "numeric" }, true).map(p => [p.type, p.value])); return formatDateParts(parts.year, parts.month, parts.day) };
  const inputDateLabel = value => { const [year, month, day] = value.split("-"); return year && month && day ? formatDateParts(year, month, day) : value };
  const toKm = value => state.unitSystem === "imperial" ? Number(value) / KM_TO_MI : Number(value);
  const fromKm = value => state.unitSystem === "imperial" ? Number(value) * KM_TO_MI : Number(value);
  const distanceText = (value, digits = 0) => `${num(fromKm(value), digits)}${state.unitSystem === "imperial" ? "mi" : "km"}`;
  const localISODate = (days = 0) => formatInZone(new Date(Date.now() + days * 86400000), state.timeZone, "en-CA", { year: "numeric", month: "2-digit", day: "2-digit" });
  const localDateKey = iso => { const date = new Date(iso); return Number.isFinite(date.getTime()) ? formatInZone(date, state.timeZone, "en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }) : "" };
  const periodLabel = () => ({ next24h: "NEXT 24 HOURS", nextweek: "NEXT 7 DAYS", nextmonth: "NEXT 30 DAYS" }[state.periodPreset] || `${inputDateLabel(state.searchStartDate)} — ${inputDateLabel(state.searchEndDate)}`);
  const current = () => state.events[state.event] || null;
  const measured = (value, digits, unit = "") => value != null && value !== "" && Number.isFinite(Number(value)) ? `${num(value, digits)}${unit ? ` ${unit}` : ""}` : "—";
  const occultationLoader = () => `<svg class="occultation-loader" viewBox="0 16 240 62" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
    <defs>
      <filter id="occultationCurveGlow" x="-15%" y="-25%" width="130%" height="150%"><feGaussianBlur stdDeviation="2" /></filter>
      <mask id="occultationTrailMask" maskUnits="userSpaceOnUse" x="0" y="0" width="240" height="88"><path class="occultation-curve-mask" pathLength="1" d="M8 28 H72 V68 H168 V28 H232" /></mask>
    </defs>
    <line class="occultation-baseline" x1="8" y1="28" x2="232" y2="28" />
    <path class="occultation-curve-trail" pathLength="1" filter="url(#occultationCurveGlow)" mask="url(#occultationTrailMask)" d="M8 28 H72 V68 H168 V28 H232" />
    <path class="occultation-curve" pathLength="1" d="M8 28 H72 V68 H168 V28 H232" />
    <g class="occultation-star">
      <circle class="occultation-star-halo" r="6" />
      <circle class="occultation-star-glow" r="3.8" />
      <circle class="occultation-star-core" r="2.2" />
    </g>
  </svg>`;
  const skyPosition = value => value == null || value === "" ? "—" : String(value).replace(/:/g, " ");
  function eventInstantParts(iso) {
    if (iso == null) return null;
    const date = new Date(iso);
    if (!Number.isFinite(date.getTime())) return null;
    return {
      date: formatInZone(date, displayZone(), "en-US", { weekday: "short", day: "2-digit", month: "long", year: "numeric" }),
      time: `${fmtTime(date, displayZone())} ${timeLabel()}`,
    };
  }
  const utcCreationDate = iso => { const date = new Date(iso); if (!Number.isFinite(date.getTime())) return "—"; const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], pad = value => String(value).padStart(2, "0"); return `${days[date.getUTCDay()]} ${months[date.getUTCMonth()]} ${pad(date.getUTCDate())} ${date.getUTCFullYear()} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())} GMT+0000` };

  // Resume os filtros aplicados sem ocupar espaço vertical na lista.
  function activeFilterChips() {
    const unit = state.unitSystem === "imperial" ? "mi" : "km";
    const chips = [`G mag ≤ ${esc($("magnitude").value)}`, $("nightside").checked ? "Night-side only" : "Any local time", `Radius ≤ ${esc($("radius").value)} ${unit}`, `Uncert. ≤ ${esc($("uncertainty").value)} ${unit}`];
    if ($("magnitudeDrop").value) chips.push(`Mag drop ≥ ${esc($("magnitudeDrop").value)}`);
    if ($("eventDuration").value) chips.push(`Duration ≥ ${esc($("eventDuration").value)} s`);
    if ($("diameterMin").value) chips.push(`Diameter ≥ ${esc($("diameterMin").value)} km`);
    if ($("diameterMax").value) chips.push(`Diameter ≤ ${esc($("diameterMax").value)} km`);
    return chips.map(label => `<span class="filter-chip">${label}</span>`).join("");
  }

  // Ordena somente a apresentação, preservando o índice original de cada evento.
  function sortedEvents() {
    const value = (event, field, fallback) => Number.isFinite(Number(event[field])) ? Number(event[field]) : fallback;
    return state.events.map((event, index) => ({ event, index })).sort((a, b) => {
      if (state.listSort === "magnitude") return value(a.event, "g_star", Infinity) - value(b.event, "g_star", Infinity);
      if (state.listSort === "drop") return value(b.event, "magnitude_drop", -Infinity) - value(a.event, "magnitude_drop", -Infinity);
      if (state.listSort === "duration") return value(b.event, "event_duration", -Infinity) - value(a.event, "event_duration", -Infinity);
      return new Date(a.event.date_time) - new Date(b.event.date_time);
    });
  }

  // Seleção cronológica independente do DOM e da ordenação escolhida na List.
  function homeTimelineModel(events, selectedIndex, now = Date.now()) {
    const dated = events.map((event, index) => ({ event, index, time: Date.parse(event.date_time) }))
      .filter(item => Number.isFinite(item.time)).sort((a, b) => a.time - b.time);
    const upcoming = dated.filter(item => item.time >= now);
    const featured = upcoming[0] || dated.find(item => item.index === selectedIndex) || dated[dated.length - 1] || null;
    return {
      featured, upcoming, future: Boolean(featured && featured.time >= now),
      following: upcoming.filter(item => item.index !== featured?.index).slice(0, 3),
      following24h: upcoming.filter(item => item.index !== featured?.index && item.time <= now + 86400000).length,
    };
  }

  function homeCountdownParts(instant, now = Date.now()) {
    const remaining = Math.max(0, Math.floor((instant - now) / 1000));
    const pad = value => String(value).padStart(2, "0");
    return {
      days: pad(Math.floor(remaining / 86400)), hours: pad(Math.floor(remaining / 3600) % 24),
      minutes: pad(Math.floor(remaining / 60) % 60), seconds: pad(remaining % 60),
    };
  }

  function homeFeaturedValues(model) {
    const e = model.featured?.event;
    return {
      total: String(model.upcoming.length),
      name: e?.name ?? "—", classification: e?.dynclass || e?.base_dynclass || "Classification unavailable",
      date: e ? displayDate(e.date_time) : "—", time: e ? `${fmtTime(e.date_time, displayZone())} ${timeLabel()}` : "—",
      site: searchLocationName(),
      starMagnitude: measured(e?.g_star, 1), duration: measured(e?.event_duration, 2, "s"),
      following: `${model.following24h} more in the next 24 hours`,
    };
  }

  // O relógio atualiza somente os números, preservando foco e posição da rolagem.
  function updateHomeClock(now = Date.now()) {
    const view = $("view").querySelector(".home-view");
    if (!view || view.dataset.future !== "true") return;
    const instant = Number(view.dataset.featureTime);
    if (now > instant) { renderHome(); return }
    const parts = homeCountdownParts(instant, now), hasDays = Number(parts.days) > 0;
    view.querySelector("[data-home-days]").hidden = !hasDays;
    view.querySelector("[data-home-timer]").classList.toggle("has-days", hasDays);
    view.querySelectorAll("[data-countdown]").forEach(field => { field.textContent = parts[field.dataset.countdown] });
  }

  function renderHome() {
    const now = Date.now(), model = homeTimelineModel(state.events, state.event, now);
    const previous = $("view").querySelector(".home-view"), scrollTop = previous?.scrollTop || 0;
    const view = cloneTemplate("homeTemplate");
    fillTemplateFields(view, homeFeaturedValues(model));
    const searchStatus = homeSearchStatus(now), status = view.querySelector("[data-home-search-status]");
    status.textContent = searchStatus.text;
    status.dataset.status = searchStatus.kind;
    const hasEvent = Boolean(model.featured);
    view.querySelector("[data-home-feature]").hidden = !hasEvent;
    view.querySelector("[data-home-metrics]").hidden = !hasEvent;
    view.querySelector("[data-home-upcoming]").hidden = !hasEvent;
    view.querySelector("[data-home-empty]").hidden = hasEvent;
    view.dataset.future = String(model.future);
    if (hasEvent) {
      const { event, index, time } = model.featured;
      view.dataset.featureTime = String(time);
      view.querySelector("[data-home-badge]").textContent = String(event.id).startsWith("demo-") ? "DEMO EVENT" : model.future ? "NEXT EVENT" : "LAST LOADED EVENT";
      view.querySelector("[data-home-countdown]").hidden = !model.future;
      view.querySelector("[data-home-past]").hidden = model.future;
      const openEvent = view.querySelector("#homeNextEvent");
      openEvent.setAttribute("aria-label", `View details for ${event.name || "event"}`);
      openEvent.onclick = () => openEventDetails(index, openEvent);
    }
    const list = view.querySelector("[data-home-upcoming-list]");
    for (const item of model.following) {
      const row = cloneTemplate("homeUpcomingEventTemplate");
      fillTemplateFields(row, { name: item.event.name ?? "—", instant: `${displayDate(item.event.date_time)} · ${fmtTime(item.event.date_time, displayZone())} ${timeLabel()}` });
      row.dataset.homeEvent = String(item.index);
      row.onclick = () => openEventDetails(item.index, row);
      list.append(row);
    }
    view.querySelector("[data-home-following-empty]").hidden = model.following.length > 0;
    view.querySelector("#homeViewAll").onclick = () => { state.view = "events"; render() };
    view.querySelectorAll("[data-home-search]").forEach(button => {
      button.onclick = () => { state.view = "search"; render() };
    });
    $("view").replaceChildren(view);
    view.scrollTop = scrollTop;
    if (state.searchStatus === "failed") view.querySelector(".home-overview").after(createSearchFailureNotice());
    updateHomeClock(now);
  }

  // Alterna os temas e guarda a escolha no navegador.
  function setTheme(theme) {
    const next = theme === "light" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    const isDark = next === "dark";
    $("darkThemeToggle").checked = isDark;
    document.querySelector('meta[name="theme-color"]').content = isDark ? "#0b0b0b" : "#f3f4f6";
    try { localStorage.setItem("occ-color-theme", next) } catch { }
  }

  // Gera a contagem regressiva e o texto da última sincronização.

  function homeSearchStatus(now = Date.now()) {
    if (state.searchStatus === "searching") return { text: "Searching…", kind: "searching" };
    if (state.dataStatus === "demo") return { text: "Demo data · Search unavailable", kind: "warning" };
    if (state.searchStatus === "failed") return { text: "Update failed · Showing previous results", kind: "warning" };
    if (!state.lastSync || !Number.isFinite(new Date(state.lastSync).getTime())) return { text: "No search yet", kind: "idle" };
    const zone = displayZone();
    const dayOptions = { year: "numeric", month: "2-digit", day: "2-digit" };
    const sameDay = formatInZone(state.lastSync, zone, "en-CA", dayOptions) === formatInZone(now, zone, "en-CA", dayOptions);
    const time = formatInZone(state.lastSync, zone, "en-US", { hour: "2-digit", minute: "2-digit", hourCycle: state.hourFormat === "12h" ? "h12" : "h23" });
    const date = sameDay ? "" : `${formatInZone(state.lastSync, zone, "en-GB", { day: "numeric", month: "short" })}, `;
    return { text: `Last search · ${date}${time} ${timeLabel()}`, kind: "ready" };
  }

  // Reconstrói o conteúdo central conforme a visualização e o evento selecionados.
  function updateBottomNavigation() {
    const view = state.view === "event" ? "events" : state.view;
    $("pageTitle").textContent = ({ home: "Overview", events: "List", search: "Search", saved: "Your Events" })[view] || "Overview";
    document.querySelectorAll(".bottom-nav button").forEach(button => {
      const active = button.dataset.view === view;
      button.classList.toggle("active", active);
      button.setAttribute("aria-current", active ? "page" : "false")
    });
  }

  // Dados de detalhes vivem apenas nesta sessão. Cada revisão da previsão tem
  // seu cache; respostas atrasadas nunca são aplicadas ao evento ou sítio errado.
  const eventDetailsCache = new Map();
  const DETAILS_CACHE_MS = 10 * 60 * 1000;
  const localCalculator = { status: "idle", calculate: null };
  const eventDetailsKey = event => JSON.stringify(event);

  function detailsResources(event) {
    const key = eventDetailsKey(event);
    let entry = eventDetailsCache.get(key);
    if (!entry || (Date.now() - entry.createdAt > DETAILS_CACHE_MS && entry.event.status !== "loading" && entry.paths.status !== "loading")) {
      entry = { createdAt: Date.now(), event: { status: "idle" }, paths: { status: "idle" }, calculations: new Map() };
      eventDetailsCache.set(key, entry);
      // Limita eventos retidos; a busca principal e o snapshot permanecem separados.
      if (eventDetailsCache.size > 30) eventDetailsCache.delete(eventDetailsCache.keys().next().value);
    }
    return entry;
  }

  function updateSelectedDetails(event) {
    if ((state.view === "event" || state.detailsSheetOpen) && current() && eventDetailsKey(current()) === eventDetailsKey(event)) render();
  }

  function loadDetailsResource(event, kind) {
    const entry = detailsResources(event), resource = entry[kind];
    if (resource.status !== "idle") return resource;
    resource.status = "loading";
    resource.promise = (async () => {
      try {
        const response = await fetch(`/api/events/${encodeURIComponent(event.id)}${kind === "paths" ? "/paths" : ""}`, { cache: "no-store" });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || `HTTP ${response.status}`);
        if (!payload[kind] || typeof payload[kind] !== "object" || Array.isArray(payload[kind])) throw new Error("Invalid event details response");
        if (kind === "event" && String(payload.event.id) !== String(event.id)) throw new Error("Event identifier does not match");
        resource.data = payload[kind]; resource.status = "ready";
      } catch (error) {
        resource.status = "error"; resource.error = error;
        console.warn(`Could not load ${kind} for event ${event.id}`, error);
      }
      updateSelectedDetails(event);
    })();
    return resource;
  }

  function loadLocalCalculator() {
    if (localCalculator.status !== "idle") return;
    localCalculator.status = "loading";
    import("./local-circumstances.js?v=1").then(module => {
      localCalculator.calculate = module.calculateLocalCircumstances; localCalculator.status = "ready";
    }).catch(error => {
      localCalculator.status = "error"; console.warn("Could not load local circumstances calculator", error);
    }).finally(() => { if (state.view === "event" || state.detailsSheetOpen) render() });
  }

  function retryEventDetails(event) {
    const entry = detailsResources(event);
    const invalidCalculation = [...entry.calculations.values()].some(result => !result.ok);
    for (const kind of ["event", "paths"]) if (entry[kind].status === "error" || invalidCalculation) entry[kind] = { status: "idle" };
    entry.calculations.clear();
    if (localCalculator.status === "error") localCalculator.status = "idle";
    render();
  }

  function openEventDetails(index, trigger = null) {
    openEventDetailsSheet(index, trigger);
  }

  function openEventDetailsSheet(index, trigger = null) {
    if (!state.events[index]) return;
    clearTimeout(detailsSheetCloseTimer);
    const origin = trigger || document.activeElement;
    state.event = index;
    state.detailsMode = "local";
    state.detailsSheetOpen = true;
    detailsSheetSession = {
      eventId: String(current().id), origin, view: state.view, events: state.events,
      background: [...document.querySelectorAll('.app-shell > .statusbar, .app-shell > .locationbar, #view, #searchView, .bottom-nav')]
        .map(element => ({ element, inert: element.inert })),
    };
    document.querySelectorAll('.event-row[data-event]').forEach(row => {
      row.classList.toggle('selected', Number(row.dataset.event) === index);
    });
    const overlay = $("eventDetailsOverlay");
    overlay.hidden = false;
    renderEventDetails(current(), $("eventDetailsSheetContent"));
    detailsSheetSession.background.forEach(({ element }) => { element.inert = true });
    saveSnapshot();
    // Define a posição inicial antes de ativar a transição de entrada.
    void $("eventDetailsSheet").offsetHeight;
    overlay.classList.add("is-open");
    $("closeEventDetailsButton").focus({ preventScroll: true });
  }

  function closeEventDetailsSheet({ immediate = false, restoreFocus = true } = {}) {
    if (!state.detailsSheetOpen) return;
    const session = detailsSheetSession;
    state.detailsSheetOpen = false;
    detailsSheetSession = null;
    detailsSheetDrag = null;
    const overlay = $("eventDetailsOverlay"), sheet = $("eventDetailsSheet");
    overlay.classList.remove("is-open");
    sheet.classList.remove("is-dragging");
    sheet.style.removeProperty("--sheet-drag");
    session?.background.forEach(({ element, inert }) => { element.inert = inert });
    clearTimeout(detailsSheetCloseTimer);
    const finish = () => {
      if (state.detailsSheetOpen) return;
      overlay.hidden = true;
      $("eventDetailsSheetContent").replaceChildren();
      if (session?.events !== state.events && state.view === "events") {
        listScrollToRestore = document.querySelector(".event-list")?.scrollTop || 0;
        render();
      }
      if (state.view === "home") {
        if (session?.events !== state.events) renderHome();
        else updateHomeClock();
      }
      if (restoreFocus) {
        const index = state.events.findIndex(event => String(event.id) === session?.eventId);
        const target = session?.origin?.isConnected ? session.origin
          : state.view === "home"
            ? $("homeNextEvent") || document.querySelector('.bottom-nav [data-view="home"]')
            : document.querySelector(`.event-row[data-event="${index}"]`) || document.querySelector('.bottom-nav [data-view="events"]');
        target?.focus({ preventScroll: true });
      }
    };
    if (immediate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) finish();
    else detailsSheetCloseTimer = setTimeout(finish, 260);
  }

  function detailsSheetShouldClose(distance, elapsedMs) {
    return distance >= 96 || (distance >= 36 && distance / Math.max(1, elapsedMs) >= .55);
  }

  function moveEventDetailsSheet(x, y) {
    const drag = detailsSheetDrag;
    if (!drag) return;
    const distance = Math.max(0, y - drag.y);
    if (!drag.active && (distance < 8 || Math.abs(x - drag.x) > distance)) return;
    drag.active = true;
    drag.distance = distance;
    const sheet = $("eventDetailsSheet");
    sheet.classList.add("is-dragging");
    sheet.style.setProperty("--sheet-drag", `${distance}px`);
  }

  function finishEventDetailsDrag(cancelled = false) {
    const drag = detailsSheetDrag;
    detailsSheetDrag = null;
    if (!drag) return;
    if (!cancelled && drag.active && detailsSheetShouldClose(drag.distance, performance.now() - drag.started)) {
      closeEventDetailsSheet();
      return;
    }
    $("eventDetailsSheet").classList.remove("is-dragging");
    $("eventDetailsSheet").style.removeProperty("--sheet-drag");
  }

  function trapEventDetailsFocus(event) {
    const buttons = [...$("eventDetailsSheet").querySelectorAll('button, a[href], input, select, textarea, [tabindex]')]
      .filter(element => !element.disabled && element.tabIndex >= 0 && element.getClientRects().length);
    const first = buttons[0], last = buttons[buttons.length - 1];
    if (!first) { event.preventDefault(); $("eventDetailsSheet").focus(); return }
    if (event.shiftKey && (document.activeElement === first || !$("eventDetailsSheet").contains(document.activeElement))) {
      event.preventDefault(); last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !$("eventDetailsSheet").contains(document.activeElement))) {
      event.preventDefault(); first.focus();
    }
  }

  function setupEventDetailsSheet() {
    $("closeEventDetailsButton").onclick = () => closeEventDetailsSheet();
    $("eventDetailsBackdrop").onclick = () => closeEventDetailsSheet();
    const handle = $("eventDetailsSheetHandle");
    handle.addEventListener("pointerdown", event => {
      if (!state.detailsSheetOpen || event.button !== 0 || event.target.closest("button")) return;
      detailsSheetDrag = { type: "pointer", id: event.pointerId, x: event.clientX, y: event.clientY, started: performance.now(), distance: 0, active: false };
      try { handle.setPointerCapture(event.pointerId) } catch { /* O ponteiro pode ter sido cancelado pelo navegador. */ }
    });
    handle.addEventListener("pointermove", event => {
      if (detailsSheetDrag?.type === "pointer" && detailsSheetDrag.id === event.pointerId) moveEventDetailsSheet(event.clientX, event.clientY);
    });
    handle.addEventListener("pointerup", event => {
      if (detailsSheetDrag?.type !== "pointer" || detailsSheetDrag.id !== event.pointerId) return;
      finishEventDetailsDrag();
      if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);
    });
    handle.addEventListener("pointercancel", () => finishEventDetailsDrag(true));
    handle.addEventListener("lostpointercapture", () => { if (detailsSheetDrag?.type === "pointer") finishEventDetailsDrag(true) });
    const content = $("eventDetailsSheetContent");
    content.addEventListener("touchstart", event => {
      if (!state.detailsSheetOpen || event.touches.length !== 1 || (content.querySelector(".details-view")?.scrollTop || 0) > 0) {
        finishEventDetailsDrag(true); return;
      }
      const touch = event.touches[0];
      detailsSheetDrag = { type: "touch", x: touch.clientX, y: touch.clientY, started: performance.now(), distance: 0, active: false };
    }, { passive: true });
    content.addEventListener("touchmove", event => {
      if (detailsSheetDrag?.type !== "touch" || event.touches.length !== 1 || !event.cancelable) return;
      const touch = event.touches[0], dy = touch.clientY - detailsSheetDrag.y;
      if (!detailsSheetDrag.active && (dy < 8 || Math.abs(touch.clientX - detailsSheetDrag.x) > dy)) return;
      event.preventDefault();
      moveEventDetailsSheet(touch.clientX, touch.clientY);
    }, { passive: false });
    content.addEventListener("touchend", () => { if (detailsSheetDrag?.type === "touch") finishEventDetailsDrag() });
    content.addEventListener("touchcancel", () => { if (detailsSheetDrag?.type === "touch") finishEventDetailsDrag(true) });
  }

  // Prepara somente dados de apresentação; a estrutura está nos templates HTML.
  function localDetailsModel(event, entry, site) {
    if (!event.id || String(event.id).startsWith("demo-")) {
      return { kind: "notice", notice: { message: "Local circumstances are unavailable for demonstration events." } };
    }
    if (!site) {
      return { kind: "notice", notice: { message: "Choose an active observation site to calculate local circumstances." }, chooseLocation: true };
    }
    loadDetailsResource(event, "paths");
    loadLocalCalculator();
    if (entry.event.status === "error" || entry.paths.status === "error" || localCalculator.status === "error") {
      return { kind: "notice", notice: { message: "Could not load local circumstances. Check your connection and try again.", retry: true } };
    }
    if (entry.event.status !== "ready" || entry.paths.status !== "ready" || localCalculator.status !== "ready") {
      return { kind: "notice", notice: { message: "Calculating local circumstances…" }, loading: true };
    }
    const key = JSON.stringify([site.latitude, site.longitude, site.altitude]);
    if (!entry.calculations.has(key)) {
      entry.calculations.set(key, localCalculator.calculate(entry.event.data, site, entry.paths.data));
    }
    const result = entry.calculations.get(key);
    if (!result.ok) {
      return { kind: "notice", notice: { message: "Local circumstances are unavailable for this event.", retry: true } };
    }
    const c = result.circumstances;
    const sky = {
      starElevation: measured(c.starElevationDeg, 1, "°"),
      azimuth: measured(c.azimuthDeg, 1, "°"),
      sunElevation: measured(c.sunElevationDeg, 1, "°"),
      moonElevation: measured(c.moonElevationDeg, 1, "°"),
    };
    if (!c.starAboveHorizon) {
      return {
        kind: "local", belowHorizon: true, values: sky, phase: c.twilight,
        notice: { message: "Event not visible at this site: the star is below the horizon." },
      };
    }
    const notes = [];
    if (result.warnings.includes("diameter-unavailable")) {
      notes.push("Object diameter unavailable. Duration and probability cannot be calculated.");
    }
    if (result.warnings.includes("positional-uncertainty-unavailable")) {
      notes.push("Positional uncertainty unavailable. Probability and distance in σ cannot be calculated.");
    }
    return {
      kind: "local", instant: c.midTimeMs, phase: c.twilight, notes,
      values: {
        ...sky,
        probability: c.probabilityPercent == null ? "—" : `${num(c.probabilityPercent, 1)}%`,
        duration: c.durationSec === null && !result.warnings.includes("diameter-unavailable")
          ? "Site outside the nominal shadow path" : measured(c.durationSec, 1, "s"),
        distance: measured(c.distanceKm === null ? null : fromKm(Math.abs(c.distanceKm)), 1, state.unitSystem === "imperial" ? "mi" : "km"),
        deltaSigma: measured(c.deltaSigma, 1, "σ"),
      },
    };
  }

  function geocentricDetailsModel(event, loadError = false) {
    const moonFraction = event.moon_illuminated_fraction;
    return {
      kind: "geocentric", instant: event.date_time,
      notice: loadError ? { message: "Could not update details. Showing saved event data.", retry: true } : null,
      values: {
        starRA: `RA ${skyPosition(event.ra_star_candidate ?? event.ra_star_with_pm)}`,
        starDec: `Dec ${skyPosition(event.dec_star_candidate ?? event.dec_star_with_pm)}`,
        closestApproach: measured(event.closest_approach, 3, "arcsec"),
        positionAngle: measured(event.position_angle, 2, "deg"),
        velocity: measured(event.velocity, 4, "km/s"),
        geocentricDistance: measured(event.delta, 3, "AU"),
        starMagnitude: measured(event.g_star, 3),
        magnitudeDrop: measured(event.magnitude_drop, 1, "mag"),
        timeUncertainty: measured(event.instant_uncertainty, 1, "s"),
        closestApproachUncertainty: event.closest_approach_uncertainty_km != null
          ? measured(fromKm(event.closest_approach_uncertainty_km), 0, state.unitSystem === "imperial" ? "mi" : "km") : "—",
        moonSeparation: measured(event.moon_separation, 1, "deg"),
        moonFraction: moonFraction != null && Number.isFinite(Number(moonFraction)) ? `${num(Number(moonFraction) * 100, 1)}%` : "—",
        sunElongation: measured(event.sun_elongation, 1, "deg"),
        creationDate: utcCreationDate(event.created_at),
        ephemeris: event.ephemeris_version || [event.bsp_source, event.bsp_planetary].filter(Boolean).join(" · ") || "—",
      },
    };
  }

  function cloneTemplate(id) {
    return $(id).content.firstElementChild.cloneNode(true);
  }

  function fillTemplateFields(element, values) {
    element.querySelectorAll("[data-field]").forEach(field => {
      field.textContent = values[field.dataset.field] ?? "—";
    });
  }

  function createDetailsNotice(notice, event) {
    const element = cloneTemplate("detailsNoticeTemplate");
    element.querySelector("[data-details-message]").textContent = notice.message;
    const retry = element.querySelector("button");
    if (notice.retry) retry.onclick = () => retryEventDetails(event);
    else retry.remove();
    return element;
  }

  function renderDetailsContent(container, model, event) {
    container.setAttribute("aria-busy", String(Boolean(model.loading)));
    if (model.kind === "notice") {
      container.append(createDetailsNotice(model.notice, event));
      if (model.chooseLocation) {
        const button = cloneTemplate("detailsChooseLocationTemplate");
        button.onclick = () => { openDrawer("appSettingsDrawer"); showPreferencesPage("preferencesLocations") };
        container.append(button);
      }
      return;
    }
    const content = cloneTemplate(model.kind === "local" ? "localDetailsTemplate" : "geocentricDetailsTemplate");
    fillTemplateFields(content, model.values);
    if (model.kind === "local") {
      content.querySelectorAll("[data-sun-phase]").forEach(label => { label.hidden = label.dataset.sunPhase !== model.phase });
      if (model.belowHorizon) {
        content.querySelectorAll("[data-local-geometry]").forEach(row => row.remove());
        container.append(createDetailsNotice(model.notice, event));
      }
    }
    container.append(content);
    if (model.kind === "geocentric" && model.notice) container.append(createDetailsNotice(model.notice, event));
    for (const message of model.notes || []) container.append(createDetailsNotice({ message }, event));
  }

  function fillDetailsHeader(view, event, site, model, local) {
    view.querySelector("[data-details-count]").textContent = `EVENT ${String(state.event + 1).padStart(2, "0")} / ${String(state.events.length).padStart(2, "0")}`;
    view.querySelector("[data-details-name]").textContent = event.name ?? "—";
    view.querySelector("[data-details-classification]").textContent = event.dynclass || event.base_dynclass || "DYNAMIC CLASS UNAVAILABLE";
    const showProbability = local && model.kind === "local" && !model.belowHorizon;
    const probability = view.querySelector("[data-details-probability]");
    probability.hidden = false;
    probability.classList.toggle("details-header-probability--reserved", !showProbability);
    if (showProbability) probability.removeAttribute("aria-hidden");
    else probability.setAttribute("aria-hidden", "true");
    view.querySelector("[data-details-probability-value]").textContent = model.values?.probability || "—";
    const siteRow = view.querySelector("[data-details-site]");
    siteRow.classList.toggle("details-site--reserved", !local);
    if (local) siteRow.removeAttribute("aria-hidden");
    else siteRow.setAttribute("aria-hidden", "true");
    view.querySelector("[data-details-site-name]").textContent = site?.name || "No active site";
    view.querySelector("[data-details-instant-label]").textContent = local ? "Local mid-time" : "Geocentric C/A instant";
    const instant = eventInstantParts(model.instant);
    view.querySelector("[data-details-date]").textContent = instant ? displayDate(model.instant) : "—";
    const time = view.querySelector("[data-details-time]");
    time.textContent = instant?.time || "";
    time.hidden = !instant;
  }

  function renderEventDetails(event, target = $("view")) {
    const previous = target.querySelector(".details-view");
    const scrollTop = previous?.dataset.eventId === String(event.id) ? previous.scrollTop : 0;
    const local = state.detailsMode !== "geocentric";
    const demo = !event.id || String(event.id).startsWith("demo-");
    const entry = demo ? null : detailsResources(event);
    if (entry) loadDetailsResource(event, "event");
    const data = entry?.event.status === "ready" ? entry.event.data : event;
    const site = activeLocation();
    const model = local ? localDetailsModel(event, entry, site) : geocentricDetailsModel(data, entry?.event.status === "error");
    const view = cloneTemplate("eventDetailsTemplate");
    view.dataset.eventId = String(event.id);
    fillDetailsHeader(view, data, site, model, local);
    renderDetailsContent(view.querySelector("#detailsContent"), model, event);
    const officialLink = view.querySelector("[data-details-link]");
    officialLink.hidden = demo;
    if (!demo) officialLink.href = `https://solarsystem.linea.org.br/prediction-event-detail/${encodeURIComponent(data.id)}`;
    view.querySelector("[data-details-link-unavailable]").hidden = !demo;
    for (const [id, mode] of [["detailsLocalButton", "local"], ["detailsGeocentricButton", "geocentric"]]) {
      const button = view.querySelector(`#${id}`);
      button.setAttribute("aria-pressed", String(state.detailsMode === mode));
      button.onclick = () => { state.detailsMode = mode; render(); $(id)?.focus({ preventScroll: true }) };
    }
    target.replaceChildren(view);
    view.scrollTop = scrollTop;
  }

  function createSearchFailureNotice() {
    const notice = cloneTemplate("searchFailureTemplate");
    notice.querySelector("[data-search-error]").textContent = state.searchError || "The request could not be completed.";
    const demo = state.events.length && state.events.every(event => String(event.id).startsWith("demo-"));
    notice.querySelector("[data-search-kept]").textContent = demo
      ? "Showing demonstration events, not search results."
      : state.events.length ? "Previous results have been kept." : "No search results are available.";
    notice.querySelector("button").onclick = () => refreshEvents(true);
    return notice;
  }

  function render() {
    updateSearchLocationLabel();
    updateBottomNavigation();
    if (state.detailsSheetOpen) {
      if (state.view === detailsSheetSession?.view && current() && String(current().id) === detailsSheetSession?.eventId) {
        renderEventDetails(current(), $("eventDetailsSheetContent"));
        return;
      }
      closeEventDetailsSheet({ immediate: true, restoreFocus: false });
    }
    const searchVisible = state.view === "search";
    $("view").hidden = searchVisible; $("searchView").hidden = !searchVisible;
    if (searchVisible) return;
    if (state.view === "home") { renderHome(); return }
    const visibleLoader = $("view").querySelector(".loading:not(.loading-exit)");
    if (!state.loading && visibleLoader) {
      visibleLoader.classList.add("loading-exit");
      visibleLoader.addEventListener("animationend", render, { once: true });
      return
    }
    const e = current();
    if (state.loading) {
      const location = searchCoordinates(), locationMessage = location ? `Using observation site<br>${esc(searchLocationName())}` : "Waiting for an observation location.";
      $("view").innerHTML = `<div class="loading">${occultationLoader()}<b>Finding events</b><span>${locationMessage}</span></div>`; return
    }
    if (state.view === "saved") {
      $("view").innerHTML = '<div class="under-construction"><i class="material-icons">construction</i><span class="eyebrow">YOUR EVENTS</span><h1>Under development</h1><p>This feature is still under construction and will be available in a future version.</p></div>'; return
    }
    if (!e && state.searchStatus === "failed") {
      $("view").replaceChildren(createSearchFailureNotice()); return;
    }
    if (!e) {
      $("view").innerHTML = `<div class="empty"><b>No events found</b><span>No occultations match the filters for ${periodLabel().toLowerCase()}. Tap Search below to choose a date or widen the filters.</span></div>`; return
    }
    if (state.view === "events") {
      const restoredScroll = listScrollToRestore;
      listScrollToRestore = null;
      const sortLabels = { date: "DATE", magnitude: "STAR MAG", drop: "MAG DROP", duration: "DURATION" };
      const rows = sortedEvents().map(({ event: x, index: i }) => `<button class="event-row ${i === state.event ? "selected" : ""}" data-event="${i}"><small>${displayDate(x.date_time)}</small><b>${esc(x.name)}</b><span class="time">${fmtTime(x.date_time, displayZone())}<small> ${timeLabel()}</small></span><span class="meta"><i>G ${num(x.g_star)}</i><i>DROP ${num(x.magnitude_drop)}</i><i>${num(x.event_duration, 2)} s</i></span></button>`).join("");
      $("view").innerHTML = `<div class="events-head"><div><span class="eyebrow">${periodLabel()} · ${timeLabel()}</span><h1>Predicted events</h1></div><div class="events-head-actions"><button id="sortEventsButton" class="sort-events-button" aria-label="Change event sorting" title="Change event sorting"><i class="material-icons">sort</i><b>${sortLabels[state.listSort]}</b></button></div></div><div class="active-filters" aria-label="Active filters">${activeFilterChips()}</div><div class="event-list">${rows}</div>`;
      if (state.searchStatus === "failed") $("view").prepend(createSearchFailureNotice());
      if (restoredScroll !== null) $("view").querySelector(".event-list").scrollTop = restoredScroll;
      requestAnimationFrame(() => {
        if (state.detailsSheetOpen || state.view !== "events") return;
        const list = document.querySelector(".event-list"), selected = list?.querySelector(".event-row.selected");
        if (list && restoredScroll !== null) { list.scrollTop = restoredScroll; return }
        if (!list || !selected) return;
        const listBox = list.getBoundingClientRect(), selectedBox = selected.getBoundingClientRect();
        list.scrollTop += selectedBox.top - listBox.top - (listBox.height - selectedBox.height) / 2;
      });
      $("sortEventsButton").onclick = () => { const modes = ["date", "magnitude", "drop", "duration"]; state.listSort = modes[(modes.indexOf(state.listSort) + 1) % modes.length]; save(); render() };
      document.querySelectorAll("[data-event]").forEach(button => {
        button.setAttribute("aria-haspopup", "dialog");
        button.setAttribute("aria-controls", "eventDetailsSheet");
        button.onclick = () => openEventDetails(Number(button.dataset.event), button);
      }); return;
    }
    if (state.view === "event") {
      renderEventDetails(e); return;
    }
  }

  // Atualiza a localização e o indicador geral de sincronização.
  function setStatus(kind, description) { const dot = $("connectionDot"); if (!dot) return; dot.className = `dot ${kind}`; dot.setAttribute("aria-label", description); dot.title = description }
  function setConnection(kind, label, description = label) {
    setStatus(kind, description); updateSearchLocationLabel();
  }

  // Exibe uma confirmação curta no centro sem interromper a navegação.
  let toastTimer = null;
  function showToast(message) {
    const toast = $("toast");
    clearTimeout(toastTimer); toast.textContent = message; toast.classList.remove("show");
    void toast.offsetWidth; toast.classList.add("show");
    toastTimer = setTimeout(() => toast.classList.remove("show"), 2700);
  }

  // Persiste filtros, coordenadas, período e formato de horário no localStorage.
  function save() { const location = activeLocation(); localStorage.setItem("occ-phone-settings", JSON.stringify({ searchStartDate: state.searchStartDate, searchEndDate: state.searchEndDate, periodPreset: state.periodPreset, latitude: location?.latitude ?? "", longitude: location?.longitude ?? "", radiusKm: toKm($("radius").value), magnitude: $("magnitude").value, uncertaintyKm: toKm($("uncertainty").value), magnitudeDrop: $("magnitudeDrop").value, eventDuration: $("eventDuration").value, diameterMin: $("diameterMin").value, diameterMax: $("diameterMax").value, nightside: $("nightside").checked, timeZone: state.timeZone, timeMode: state.timeMode, hourFormat: state.hourFormat, unitSystem: state.unitSystem, dateFormat: state.dateFormat, listSort: state.listSort, autoRefreshHours: state.autoRefreshHours, locations: state.locations, activeLocationId: state.activeLocationId, locationChangePending: state.locationChangePending })) }

  // Mantém a última resposta disponível para reabrir o aplicativo sem consultar a API.
  function saveSnapshot() {
    try { localStorage.setItem("occ-phone-snapshot", JSON.stringify({ events: state.events, event: state.event, lastSync: state.lastSync, lastQueryKey: state.lastQueryKey })) } catch (error) { console.warn("Could not save the event snapshot", error) }
  }

  // Restaura somente snapshots válidos e ajusta o índice caso a lista tenha mudado.
  function restoreSnapshot() {
    try {
      const snapshot = JSON.parse(localStorage.getItem("occ-phone-snapshot"));
      if (!snapshot || !Array.isArray(snapshot.events) || !snapshot.events.length) return false;
      state.events = snapshot.events; state.event = Math.min(Math.max(Number(snapshot.event) || 0, 0), state.events.length - 1); state.lastSync = snapshot.lastSync || null; state.lastQueryKey = snapshot.lastQueryKey || "";
      state.dataStatus = state.events.every(event => String(event.id).startsWith("demo-")) ? "demo" : "saved"; state.loading = false;
      setConnection("saved", "Manual location", "Using saved event data"); return true;
    } catch (error) { console.warn("Could not restore the event snapshot", error); return false }
  }

  // Na primeira abertura de um novo dia, mantém o snapshot visível e o atualiza em segundo plano.
  function snapshotNeedsDailyRefresh() {
    return !state.lastSync || localDateKey(state.lastSync) !== localISODate()
  }

  // Recupera as preferências salvas; valores ausentes mantêm os padrões do HTML.
  function restore() {
    try {
      const s = JSON.parse(localStorage.getItem("occ-phone-settings"));
      if (s) {
        state.timeZone = s.timeZone || state.timeZone; state.timeMode = s.timeMode === "LOCAL" ? "LOCAL" : "UTC"; state.hourFormat = s.hourFormat === "12h" ? "12h" : "24h";
        state.periodPreset = ["next24h", "nextweek", "nextmonth", "custom"].includes(s.periodPreset) ? s.periodPreset : "next24h"; state.searchStartDate = s.searchStartDate || ""; state.searchEndDate = s.searchEndDate || "";
        state.dateFormat = ["dmy", "mdy", "iso"].includes(s.dateFormat) ? s.dateFormat : "dmy";
        state.listSort = ["date", "magnitude", "drop", "duration"].includes(s.listSort) ? s.listSort : "date";
        state.autoRefreshHours = [0, 1, 3, 6, 12, 24].includes(Number(s.autoRefreshHours)) ? Number(s.autoRefreshHours) : 1;
        state.locationChangePending = s.locationChangePending === true;
        ["magnitude", "magnitudeDrop", "eventDuration", "diameterMin", "diameterMax"].forEach(k => { if (s[k] != null) $(k).value = s[k] });
        state.locations = Array.isArray(s.locations) ? s.locations.map(normalizeLocation).filter(Boolean) : [];
        if (!state.locations.length && validCoordinates(s.latitude, s.longitude)) {
          state.locations = [{ id: "migrated-location", name: "Saved location", latitude: Number(s.latitude), longitude: Number(s.longitude), altitude: null, accuracy: null, source: "manual", timeZone: s.timeZone || DEVICE_TIME_ZONE }];
        }
        state.activeLocationId = state.locations.some(location => location.id === s.activeLocationId) ? s.activeLocationId : state.locations[0]?.id || null;
        syncActiveLocationToSearch();
        $("radius").value = s.radiusKm ?? s.radius ?? $("radius").value; $("uncertainty").value = s.uncertaintyKm ?? s.uncertainty ?? $("uncertainty").value; $("nightside").checked = s.nightside !== false;
        setUnitSystem(s.unitSystem === "imperial" ? "imperial" : "metric");
      } else setUnitSystem("metric");
    } catch { setUnitSystem("metric") }
    setPeriod(state.periodPreset, state.periodPreset !== "custom"); updateTimeButtons(); updateHourFormatButtons(); updateDateFormatButtons(); updateMagnitudeOutput();
    renderLocationsPreferences();
  }

  // Mantém a seleção visual e o estado anunciado pelos seletores em sincronia.
  function setChoiceActive(button, active) {
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  }

  // Configura os atalhos de período ou marca o intervalo como personalizado.
  function updateDateDisplays() {
    $("searchStartDateDisplay").textContent = inputDateLabel($("searchStartDate").value); $("searchEndDateDisplay").textContent = inputDateLabel($("searchEndDate").value)
  }
  function openDatePicker(id) {
    const input = $(id); try { if (typeof input.showPicker === "function") input.showPicker(); else input.click() } catch { input.click() }
  }
  function setPeriod(preset, replaceDates = true) {
    state.periodPreset = preset; const days = { next24h: 1, nextweek: 7, nextmonth: 30 }[preset]; if (days && replaceDates) { state.searchStartDate = localISODate(); state.searchEndDate = localISODate(days) } $("searchStartDate").value = state.searchStartDate || localISODate(); $("searchEndDate").value = state.searchEndDate || localISODate(1); updateDateDisplays();["next24h", "nextweek", "nextmonth"].forEach(p => setChoiceActive($(`${p}Button`), preset === p)); $("dateHelp").textContent = preset === "custom" ? "Includes both full calendar days in the detected local time zone." : { next24h: "From now through the next 24 hours.", nextweek: "From now through the next 7 days.", nextmonth: "From now through the next 30 days." }[preset]
  }
  function updateCustomPeriod() { state.searchStartDate = $("searchStartDate").value; state.searchEndDate = $("searchEndDate").value; setPeriod("custom", false) }
  function updatePreferenceSummaries() {
    const dates = { dmy: "dd/mm/yyyy", mdy: "mm/dd/yyyy", iso: "yyyy-mm-dd" };
    const refreshLabel = state.autoRefreshHours === 0 ? "Off" : `Every ${state.autoRefreshHours} hour${state.autoRefreshHours === 1 ? "" : "s"}`;
    $("dateTimeSummary").textContent = `${timeLabel()} · ${dates[state.dateFormat]} · ${state.hourFormat.toUpperCase()}`;
    $("unitsSummary").textContent = state.unitSystem === "imperial" ? "Imperial · mi" : "Metric · km";
    $("refreshSummary").textContent = refreshLabel;
    $("searchRefreshSummary").textContent = refreshLabel;
    const location = activeLocation();
    $("locationsSummary").textContent = location ? location.name : "No location saved";
    updateSearchLocationUI();
    document.querySelectorAll("[data-refresh-hours]").forEach(button => setChoiceActive(button, Number(button.dataset.refreshHours) === state.autoRefreshHours));
  }

  function scheduleAutoRefresh() {
    if (refreshTimer) clearInterval(refreshTimer);
    refreshTimer = state.autoRefreshHours > 0 ? setInterval(() => refreshEvents(true), state.autoRefreshHours * 60 * 60 * 1000) : null;
  }

  function setAutoRefresh(hours) {
    state.autoRefreshHours = hours;
    updatePreferenceSummaries();
    scheduleAutoRefresh();
    save();
  }
  function updateTimeButtons() { setChoiceActive($("utcTimeButton"), state.timeMode === "UTC"); setChoiceActive($("localTimeButton"), state.timeMode === "LOCAL"); updatePreferenceSummaries() }
  function updateHourFormatButtons() { setChoiceActive($("hour24Button"), state.hourFormat === "24h"); setChoiceActive($("hour12Button"), state.hourFormat === "12h"); updatePreferenceSummaries() }

  // Converte somente a apresentação; a API continua recebendo quilômetros.
  function updateRadiusOutput() { $("radiusOutput").value = `${$("radius").value} ${state.unitSystem === "imperial" ? "mi" : "km"}` }
  function setUnitSystem(system) { const radiusKm = toKm($("radius").value), uncertaintyKm = toKm($("uncertainty").value); state.unitSystem = system; const imperial = system === "imperial"; $("radius").min = imperial ? "6" : "10"; $("radius").max = imperial ? "311" : "500"; $("radius").step = imperial ? "5" : "10"; $("uncertainty").step = imperial ? "5" : "10"; $("radius").value = Math.round(fromKm(radiusKm)); $("uncertainty").value = Math.round(fromKm(uncertaintyKm)); $("uncertaintyLabel").textContent = `Max uncertainty (${imperial ? "mi" : "km"})`; setChoiceActive($("metricUnitsButton"), !imperial); setChoiceActive($("imperialUnitsButton"), imperial); updateRadiusOutput(); updatePreferenceSummaries(); render() }

  // Atualiza o formato de todas as datas geradas pela aplicação.
  function setDateFormat(format) {
    state.dateFormat = format; updateDateFormatButtons(); updateDateDisplays(); render()
  }
  function updateDateFormatButtons() { ["dmy", "mdy", "iso"].forEach(format => setChoiceActive($(`date${format[0].toUpperCase()}${format.slice(1)}Button`), state.dateFormat === format)); updatePreferenceSummaries() }

  // Barra de magnitude máxima para a buscar
  function updateMagnitudeOutput() {
    $("magnitudeOutput").value = $("magnitude").value;
  }

  function validCoordinates(latitude, longitude) {
    if (latitude == null || longitude == null || String(latitude).trim() === "" || String(longitude).trim() === "") return false;
    const lat = Number(latitude), lon = Number(longitude);
    return Number.isFinite(lat) && lat >= -90 && lat <= 90 && Number.isFinite(lon) && lon >= -180 && lon <= 180
  }

  function fixedOffsetMinutes(zone) {
    const match = typeof zone === "string" && zone.match(/^UTC([+-])(\d{2}):(\d{2})$/);
    if (!match) return null;
    const minutes = (Number(match[2]) * 60 + Number(match[3])) * (match[1] === "+" ? 1 : -1);
    return Number(match[3]) < 60 && minutes >= -720 && minutes <= 840 ? minutes : null
  }

  function utcOffsetLabel(minutes) {
    const absolute = Math.abs(minutes);
    return `UTC${minutes < 0 ? "-" : "+"}${String(Math.floor(absolute / 60)).padStart(2, "0")}:${String(absolute % 60).padStart(2, "0")}`
  }

  // Usa UTC para formatar offsets fixos também em navegadores sem esse suporte em Intl.
  function formatInZone(value, zone, locale, options, parts = false) {
    const offset = fixedOffsetMinutes(zone), date = new Date(value);
    if (offset !== null) date.setTime(date.getTime() + offset * 60000);
    const formatter = new Intl.DateTimeFormat(locale, { ...options, timeZone: offset === null ? zone : "UTC" });
    return parts ? formatter.formatToParts(date) : formatter.format(date)
  }

  function validTimeZone(timeZone) {
    if (typeof timeZone !== "string" || !timeZone.trim()) return false;
    if (fixedOffsetMinutes(timeZone) !== null) return true;
    try { new Intl.DateTimeFormat("en", { timeZone }).format(); return true } catch { return false }
  }

  function normalizeLocation(location) {
    if (!location || !validCoordinates(location.latitude, location.longitude)) return null;
    return {
      id: String(location.id || `location-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`),
      name: String(location.name || "Saved location").trim().slice(0, 50) || "Saved location",
      latitude: Number(location.latitude), longitude: Number(location.longitude),
      altitude: location.altitude == null || location.altitude === "" || !Number.isFinite(Number(location.altitude)) ? null : Number(location.altitude),
      accuracy: location.accuracy == null || location.accuracy === "" || !Number.isFinite(Number(location.accuracy)) ? null : Number(location.accuracy),
      source: location.source === "gps" ? "gps" : "manual",
      timeZone: validTimeZone(location.timeZone) ? location.timeZone : DEVICE_TIME_ZONE,
      timeZoneMode: location.timeZoneMode === "manual" ? "manual" : "auto"
    }
  }

  function activeLocation() { return state.locations.find(location => location.id === state.activeLocationId) || null }

  function searchLocationName() {
    return activeLocation()?.name || "Location required"
  }

  function updateSearchLocationLabel() {
    const name = searchLocationName();
    const label = $("locationLabel");
    if (label) { label.textContent = name; label.title = name }
  }

  function hemisphereCoordinate(value, positive, negative) {
    return `${Math.abs(Number(value)).toFixed(4)}° ${Number(value) < 0 ? negative : positive}`
  }

  function updateSearchLocationUI() {
    updateSearchLocationLabel();
    const location = activeLocation(), hasLocation = Boolean(location);
    $("searchLocationButton").hidden = !hasLocation; $("searchLocationEmpty").hidden = hasLocation;
    if (location) {
      $("searchLocationName").textContent = location.name;
      $("searchLocationSource").textContent = location.source === "gps" ? "GPS" : "Manual coordinates";
      $("searchLocationCoordinates").textContent = `${hemisphereCoordinate(location.latitude, "N", "S")}, ${hemisphereCoordinate(location.longitude, "E", "W")}`;
      $("searchLocationTimeZone").textContent = utcOffsetLabel(timeZoneOffsetMinutes(location.timeZone))
    }
    $("locationChangeNotice").hidden = !state.locationChangePending
  }

  function timeZoneOffsetLabel(timeZone) {
    try {
      const label = new Intl.DateTimeFormat("en", { timeZone, timeZoneName: "shortOffset" }).formatToParts(new Date()).find(part => part.type === "timeZoneName")?.value || "UTC";
      return label.replace("GMT", "UTC")
    } catch { return "UTC" }
  }

  function timeZoneOffsetMinutes(timeZone) {
    const fixed = fixedOffsetMinutes(timeZone);
    if (fixed !== null) return fixed;
    const match = timeZoneOffsetLabel(timeZone).match(/^UTC(?:([+-])(\d{1,2})(?::(\d{2}))?)?$/);
    if (!match || !match[1]) return 0;
    const minutes = Number(match[2]) * 60 + Number(match[3] || 0);
    return match[1] === "-" ? -minutes : minutes
  }

  function populateTimeZoneOptions() {
    const offsets = [];
    for (let minutes = -720; minutes <= 840; minutes += 60) offsets.push(utcOffsetLabel(minutes));
    $("locationTimeZone").innerHTML = `<option value="__auto__">Auto · ${utcOffsetLabel(timeZoneOffsetMinutes(DEVICE_TIME_ZONE))}</option>${offsets.map(offset => `<option value="${offset}">${offset}</option>`).join("")}`
  }

  function syncActiveLocationToSearch() {
    state.timeZone = activeLocation()?.timeZone || DEVICE_TIME_ZONE;
    updateSearchLocationUI()
  }

  function closeSearchLocationPicker(restoreFocus = false) {
    $("searchLocationPicker").hidden = true;
    $("searchLocationButton").setAttribute("aria-expanded", "false");
    if (restoreFocus) $("searchLocationButton").focus({ preventScroll: true })
  }

  function chooseSearchLocation(id) {
    if (!state.locations.some(location => location.id === id)) return;
    activateLocation(id);
    closeSearchLocationPicker(true)
  }

  function toggleSearchLocationPicker() {
    const picker = $("searchLocationPicker");
    if (!picker.hidden) { closeSearchLocationPicker(true); return }
    if (!state.locations.length) return;
    picker.innerHTML = state.locations.map(location => `<button type="button" class="search-location-option" data-search-location-id="${esc(location.id)}" aria-pressed="${location.id === state.activeLocationId}"><span class="search-location-option-marker" aria-hidden="true"></span><span><b>${esc(location.name)}</b><small>${esc(utcOffsetLabel(timeZoneOffsetMinutes(location.timeZone)))}</small></span></button>`).join("");
    picker.querySelectorAll("[data-search-location-id]").forEach(button => button.onclick = () => chooseSearchLocation(button.dataset.searchLocationId));
    picker.hidden = false;
    $("searchLocationButton").setAttribute("aria-expanded", "true");
    const selected = picker.querySelector('[aria-pressed="true"]') || picker.querySelector("button");
    selected?.focus({ preventScroll: true }); selected?.scrollIntoView({ block: "nearest" })
  }

  function renderLocationsPreferences() {
    const list = $("locationsList");
    if (!list) return;
    list.innerHTML = state.locations.length ? state.locations.map(location => `<div class="saved-location-row ${location.id === state.activeLocationId ? "active" : ""}"><label class="saved-location-selector"><input type="radio" name="activeObservationLocation" value="${esc(location.id)}" data-active-location-id="${esc(location.id)}" aria-label="Use ${esc(location.name)} as the active site" ${location.id === state.activeLocationId ? "checked" : ""}></label><button type="button" class="saved-location-edit" data-location-id="${esc(location.id)}" aria-label="Edit ${esc(location.name)}"><span><b>${esc(location.name)}</b><small>${num(location.latitude, 4)}, ${num(location.longitude, 4)} · ${location.source === "gps" ? "GPS" : "Manual coordinates"}</small></span><i class="material-icons" aria-hidden="true">chevron_right</i></button></div>`).join("") : '<div class="locations-empty"><b>No saved locations</b><small>Add a manual location or use the device GPS.</small></div>';
    list.querySelectorAll("[data-active-location-id]").forEach(input => input.onchange = () => { if (input.checked) activateLocation(input.dataset.activeLocationId) });
    list.querySelectorAll("[data-location-id]").forEach(button => button.onclick = () => openLocationEditor(button.dataset.locationId));
    updatePreferenceSummaries()
  }

  function cancelLocationRequest() {
    locationRequestId++; state.locationPending = false;
    $("saveLocationButton").disabled = false
  }

  function updateAutolocationControls() {
    const automatic = $("useAutolocation").checked;
    $("locationLatitude").readOnly = automatic; $("locationLongitude").readOnly = automatic;
    $("saveLocationButton").disabled = state.locationPending
  }

  function openLocationEditor(id = null) {
    cancelLocationRequest();
    state.editingLocationId = id;
    const location = state.locations.find(item => item.id === id) || null;
    state.locationDraft = { altitude: location?.altitude ?? null, accuracy: location?.accuracy ?? null };
    $("locationName").value = location?.name || "";
    $("locationLatitude").value = location?.latitude ?? "";
    $("locationLongitude").value = location?.longitude ?? "";
    $("locationAltitude").value = location?.altitude ?? "";
    populateTimeZoneOptions();
    const zone = location?.timeZoneMode === "manual" ? location.timeZone : "__auto__";
    // Preserva fusos regionais e offsets fracionários de sítios já cadastrados.
    if (zone !== "__auto__" && !Array.from($("locationTimeZone").options).some(option => option.value === zone)) {
      const option = document.createElement("option"); option.value = zone;
      option.textContent = fixedOffsetMinutes(zone) !== null ? zone : `${utcOffsetLabel(timeZoneOffsetMinutes(zone))} · ${zone}`;
      $("locationTimeZone").appendChild(option)
    }
    $("locationTimeZone").value = zone;
    $("useAutolocation").checked = location?.source === "gps";
    $("gpsStatus").textContent = location?.source === "gps" ? "Saved position. Turn autolocation off and on to capture a new position." : "Enter coordinates or turn on autolocation to capture your current position.";
    updateAutolocationControls();
    $("deleteLocationButton").hidden = !location;
    showPreferencesPage("preferencesLocationEditor")
  }

  function saveLocationEditor() {
    if (state.locationPending) { showToast("Wait for the current position or turn autolocation off."); return false }
    const name = $("locationName").value.trim(), latitude = $("locationLatitude").value, longitude = $("locationLongitude").value, selectedTimeZone = $("locationTimeZone").value, timeZone = selectedTimeZone === "__auto__" ? DEVICE_TIME_ZONE : selectedTimeZone;
    if (!name || !validCoordinates(latitude, longitude)) { showToast("Enter a name and valid coordinates."); return false }
    const altitude = String($("locationAltitude").value).trim();
    if ($("locationAltitude").validity?.badInput || (altitude && !Number.isFinite(Number(altitude)))) { showToast("Enter a valid altitude in meters or leave it empty."); return false }
    if (!validTimeZone(timeZone)) { showToast("Choose a valid UTC offset."); return false }
    const source = $("useAutolocation").checked ? "gps" : "manual";
    const data = normalizeLocation({ id: state.editingLocationId || `location-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, name, latitude, longitude, altitude, accuracy: source === "gps" ? state.locationDraft?.accuracy : null, source, timeZone, timeZoneMode: selectedTimeZone === "__auto__" ? "auto" : "manual" });
    const index = state.locations.findIndex(location => location.id === data.id);
    const activeWasEdited = state.activeLocationId === data.id;
    if (index >= 0) state.locations[index] = data; else state.locations.push(data);
    if (!state.activeLocationId) state.activeLocationId = data.id;
    if (state.activeLocationId === data.id) {
      syncActiveLocationToSearch();
      if (activeWasEdited || index < 0) { state.locationChangePending = true; state.dataStatus = state.events.length ? "saved" : "idle"; setConnection("idle", "Manual location", "Active location changed; search to update events") }
    }
    state.editingLocationId = data.id; save(); renderLocationsPreferences(); showPreferencesPage("preferencesLocations"); render(); return true
  }

  function activateLocation(id) {
    const location = state.locations.find(item => item.id === id);
    if (!location || location.id === state.activeLocationId) return;
    state.activeLocationId = location.id; state.locationChangePending = true; state.dataStatus = state.events.length ? "saved" : "idle"; syncActiveLocationToSearch(); save(); renderLocationsPreferences(); updateTimeButtons(); updateDateDisplays(); setConnection("idle", "Manual location", "Location changed; search to update events"); render()
  }

  function deleteEditedLocation() {
    const location = state.locations.find(item => item.id === state.editingLocationId);
    if (!location || !window.confirm(`Delete ${location.name}?`)) return;
    const activeWasDeleted = state.activeLocationId === location.id;
    state.locations = state.locations.filter(item => item.id !== location.id);
    if (activeWasDeleted) { state.activeLocationId = state.locations[0]?.id || null; state.locationChangePending = true }
    syncActiveLocationToSearch(); if (activeWasDeleted) setConnection("idle", activeLocation() ? "Manual location" : "Location required", "Location changed; search to update events"); save(); renderLocationsPreferences(); showPreferencesPage("preferencesLocations"); render()
  }

  function setAutolocation(enabled) {
    cancelLocationRequest();
    $("useAutolocation").checked = enabled;
    updateAutolocationControls();
    if (!enabled) { $("gpsStatus").textContent = "Enter coordinates manually. Saved sites do not follow the device."; return }
    useCurrentGpsPosition()
  }

  function useCurrentGpsPosition() {
    const requestId = ++locationRequestId;
    const failed = message => {
      if (requestId !== locationRequestId) return;
      state.locationPending = false; $("useAutolocation").checked = false;
      $("gpsStatus").textContent = message; updateAutolocationControls()
    };
    if (!("geolocation" in navigator)) { failed("Autolocation is not available in this browser. Enter coordinates manually."); return }
    if (!window.isSecureContext) { failed("Autolocation requires HTTPS or localhost. Enter coordinates manually on this connection."); return }
    state.locationPending = true; updateAutolocationControls();
    $("gpsStatus").textContent = "Requesting permission and current position…";
    try {
      navigator.geolocation.getCurrentPosition(position => {
        if (requestId !== locationRequestId || !$("useAutolocation").checked) return;
        const { latitude, longitude, altitude, accuracy } = position.coords;
        if (!validCoordinates(latitude, longitude)) { failed("The device returned invalid coordinates. Try again or enter them manually."); return }
        $("locationLatitude").value = latitude.toFixed(6); $("locationLongitude").value = longitude.toFixed(6);
        $("locationAltitude").value = Number.isFinite(altitude) ? altitude.toFixed(1) : "";
        state.locationDraft = { altitude, accuracy };
        state.locationPending = false; updateAutolocationControls();
        $("gpsStatus").textContent = `Position obtained${Number.isFinite(accuracy) ? ` · accuracy ${num(accuracy, 0)} m` : ""}. Review the site name and save.`
      }, error => {
        const messages = { 1: "Location permission denied. Enter coordinates manually or allow location access and try again.", 2: "Could not determine the position. Check device location settings or enter coordinates manually.", 3: "Position request timed out. Try again or enter coordinates manually." };
        failed(messages[error.code] || "Could not obtain the position. Enter coordinates manually.")
      }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 })
    } catch { failed("Could not request the position. Enter coordinates manually.") }
  }

  function openGpsLocationCreation() {
    state.preferencesReturnToSearch = true; openDrawer("appSettingsDrawer"); openLocationEditor(); setAutolocation(true)
  }

  function searchCoordinates() {
    const location = activeLocation();
    return location ? { latitude: location.latitude, longitude: location.longitude } : null
  }

  // Consulta o intervalo completo; o servidor reúne todas as páginas antes de responder.
  async function refreshEvents(force = false, background = false) {
    const loc = searchCoordinates();
    if (!loc) { state.searchStatus = "idle"; state.loading = false; state.dataStatus = state.events.length ? "saved" : "idle"; setConnection("idle", "Location required", "Enter valid coordinates"); if (!force) showToast("Choose an observation location before searching."); saveSnapshot(); render(); return }
    state.searchStatus = "searching";
    state.searchError = "";
    if (!background) state.loading = true;
    setStatus("searching", background ? "Updating saved events in the background" : "Searching for events");
    render();
    try {
      setStatus("searching", "Searching for events");
      const q = new URLSearchParams({ latitude: loc.latitude, longitude: loc.longitude, timezone: state.timeZone, radius: toKm($("radius").value), magnitude: $("magnitude").value, uncertainty: toKm($("uncertainty").value), magnitude_drop: $("magnitudeDrop").value, event_duration: $("eventDuration").value, diameter_min: $("diameterMin").value, diameter_max: $("diameterMax").value, nightside: $("nightside").checked, limit: "50" });
      if (state.periodPreset === "custom") { q.set("date_from", state.searchStartDate); q.set("date_to", state.searchEndDate) } else q.set("period", state.periodPreset);
      const queryKey = `details-v2:${q.toString()}`;
      const selectedId = queryKey === state.lastQueryKey ? current()?.id : null;
      const r = await fetch(`/api/events?${q}`, { cache: "no-store" }); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `HTTP ${r.status}`); const p = await r.json();
      if (!p || !Array.isArray(p.events)) throw new Error("Invalid event response from the server. Please retry the search.");
      const received = p.events;
      state.events = received;
      state.event = Math.max(0, state.events.findIndex(event => event.id === selectedId));
      state.searchStatus = "ready"; state.lastQueryKey = queryKey; state.dataStatus = p.cached ? "cached" : "live"; state.lastSync = new Date().toISOString(); state.locationChangePending = false;
      save(); updateSearchLocationUI();
      setConnection("live", "Manual location", received.length ? `${received.length} events loaded · All pages received` : "No events match the search filters");
    } catch (err) { state.searchStatus = "failed"; state.searchError = err.message || "Could not connect to the server."; if (!state.events.length) { state.events = demoEvents; state.dataStatus = "demo"; setConnection("error", "Using demo data (development mode)", "API or network unavailable") } else { state.dataStatus = state.events.every(event => String(event.id).startsWith("demo-")) ? "demo" : "saved"; setConnection("saved", "Using saved events · Update unavailable", "Update failed; using saved event data") } console.warn(err) } finally { if (!background) state.loading = false; saveSnapshot(); render() }
  }

  // Mantém a tela ligada em navegadores que oferecem a API Wake Lock.
  async function requestWakeLock() { try { if ("wakeLock" in navigator) state.wakeLock = await navigator.wakeLock.request("screen") } catch { } }

  // Controla os dois painéis laterais usando o mesmo fundo escurecido.
  function closeDrawers() {
    closeSearchLocationPicker();
    cancelLocationRequest();
    [
      "appSettingsDrawer"
    ].forEach(
      id => {
        $(id).classList.remove("open");
        $(id).setAttribute("aria-hidden", "true")
      }
    );
    $(
      "drawerBackdrop"
    ).hidden = true
    updateBottomNavigation();
  }
  function showPreferencesPage(id = "preferencesMain") {
    if (id !== "preferencesLocationEditor") cancelLocationRequest();
    const titles = { preferencesMain: "Menu", preferencesDate: "Date format", preferencesUnits: "Units", preferencesRefresh: "Automatic refresh", preferencesLocations: "Locations", preferencesLocationEditor: state.editingLocationId ? "Edit location" : "Add location" };
    document.querySelectorAll(".preferences-page").forEach(page => page.classList.toggle("active", page.id === id));
    $("preferencesTitle").textContent = titles[id] || "Menu";
    $("preferencesBackButton").hidden = id === "preferencesMain";
    if (id === "preferencesLocations") renderLocationsPreferences()
  }
  function openDrawer(id) { closeDrawers(); if (id === "appSettingsDrawer") showPreferencesPage(); $(id).classList.add("open"); $(id).setAttribute("aria-hidden", "false"); $("drawerBackdrop").hidden = false; updateBottomNavigation() }

  // Permite rolagem vertical; o arrasto horizontal para a direita fecha o Menu.
  function setupMenuGesture() {
    const drawer = $("appSettingsDrawer");
    let drag = null, blockClickUntil = 0;
    const reset = () => {
      drag = null;
      drawer.classList.remove("is-dragging");
      drawer.style.removeProperty("--menu-drag");
    };
    drawer.addEventListener("pointerdown", event => {
      if (!drawer.classList.contains("open") || !event.isPrimary || event.button !== 0
        || event.target.closest('input, select, textarea, [contenteditable="true"]')) return;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, start: performance.now(), distance: 0, active: false };
    });
    drawer.addEventListener("pointermove", event => {
      if (!drag || drag.id !== event.pointerId) return;
      const dx = event.clientX - drag.x, dy = Math.abs(event.clientY - drag.y);
      if (!drag.active) {
        if (dy > 10 && dy > Math.abs(dx)) { reset(); return }
        if (dx < 10 || dx <= dy) return;
        drag.active = true;
        drawer.classList.add("is-dragging");
        try { drawer.setPointerCapture(event.pointerId) } catch { }
      }
      drag.distance = Math.max(0, dx);
      drawer.style.setProperty("--menu-drag", `${drag.distance}px`);
    });
    drawer.addEventListener("pointerup", event => {
      if (!drag || drag.id !== event.pointerId) return;
      const { distance, start, active } = drag;
      const close = active && (distance >= 80 || (distance >= 36 && distance / Math.max(1, performance.now() - start) >= .55));
      if (active) blockClickUntil = performance.now() + 300;
      reset();
      if (close) closeDrawers();
    });
    drawer.addEventListener("pointercancel", reset);
    drawer.addEventListener("lostpointercapture", reset);
    drawer.addEventListener("click", event => {
      if (performance.now() < blockClickUntil) { event.preventDefault(); event.stopImmediatePropagation() }
    }, true);
  }

  // Liga os elementos HTML às ações da aplicação.
  document.querySelectorAll(".bottom-nav button[data-view]").forEach(b => b.onclick = () => { closeDrawers(); state.view = b.dataset.view; render() });
  setupEventDetailsSheet();
  setupMenuGesture();
  $("drawerBackdrop").onclick = closeDrawers;
  $("closeMenuButton").onclick = closeDrawers;
  $("appSettingsButton").onclick = () => { state.preferencesReturnToSearch = false; openDrawer("appSettingsDrawer") };
  $("preferencesBackButton").onclick = () => {
    if ($("preferencesMain").classList.contains("active")) closeDrawers();
    else if ($("preferencesLocationEditor").classList.contains("active")) showPreferencesPage("preferencesLocations");
    else if ($("preferencesLocations").classList.contains("active") && state.preferencesReturnToSearch) { state.preferencesReturnToSearch = false; closeDrawers(); state.view = "search"; render() }
    else showPreferencesPage()
  };
  document.querySelectorAll("[data-preferences-page]").forEach(button => button.onclick = () => showPreferencesPage(button.dataset.preferencesPage));
  $("darkThemeToggle").onchange = event => setTheme(event.target.checked ? "dark" : "light");
  document.querySelectorAll("[data-refresh-hours]").forEach(button => button.onclick = () => setAutoRefresh(Number(button.dataset.refreshHours)));
  $("radius").oninput = updateRadiusOutput;
  $("magnitude").oninput = updateMagnitudeOutput;
  $("addLocationButton").onclick = () => openLocationEditor();
  $("searchLocationButton").onclick = toggleSearchLocationPicker;
  document.addEventListener("click", event => {
    if (!$("searchLocationPicker").hidden && !$("searchLocationButton").contains(event.target) && !$("searchLocationPicker").contains(event.target)) closeSearchLocationPicker()
  });
  document.addEventListener("keydown", event => {
    if (state.detailsSheetOpen && !$("appSettingsDrawer").classList.contains("open")) {
      if (event.key === "Escape") { event.preventDefault(); closeEventDetailsSheet(); return }
      if (event.key === "Tab") { trapEventDetailsFocus(event); return }
    }
    if (event.key === "Escape" && !$("searchLocationPicker").hidden) { event.preventDefault(); closeSearchLocationPicker(true) }
  });
  $("chooseLocationButton").onclick = () => { state.preferencesReturnToSearch = true; openDrawer("appSettingsDrawer"); showPreferencesPage("preferencesLocations") };
  $("searchGpsButton").onclick = openGpsLocationCreation;
  $("locationEditorForm").onsubmit = event => { event.preventDefault(); saveLocationEditor() };
  $("useAutolocation").onchange = event => setAutolocation(event.target.checked);
  $("deleteLocationButton").onclick = deleteEditedLocation;
  $("metricUnitsButton").onclick = () => { setUnitSystem("metric"); save() }; $("imperialUnitsButton").onclick = () => { setUnitSystem("imperial"); save() };
  $("dateDmyButton").onclick = () => { setDateFormat("dmy"); save() }; $("dateMdyButton").onclick = () => { setDateFormat("mdy"); save() }; $("dateIsoButton").onclick = () => { setDateFormat("iso"); save() };
  $("searchStartDate").onchange = updateCustomPeriod; $("searchEndDate").onchange = updateCustomPeriod;
  $("searchStartDateButton").onclick = () => openDatePicker("searchStartDate"); $("searchEndDateButton").onclick = () => openDatePicker("searchEndDate");
  $("next24hButton").onclick = () => setPeriod("next24h"); $("nextweekButton").onclick = () => setPeriod("nextweek"); $("nextmonthButton").onclick = () => { setPeriod("nextmonth"); showToast("Long searches may be incomplete, narrow filters if necessary.") };
  $("utcTimeButton").onclick = () => { state.timeMode = "UTC"; updateTimeButtons(); tick(); render(); save() }; $("localTimeButton").onclick = () => { state.timeMode = "LOCAL"; updateTimeButtons(); tick(); render(); save() };
  $("hour24Button").onclick = () => { state.hourFormat = "24h"; updateHourFormatButtons(); tick(); render(); save() }; $("hour12Button").onclick = () => { state.hourFormat = "12h"; updateHourFormatButtons(); tick(); render(); save() };
  $("settingsForm").onsubmit = e => { e.preventDefault(); if (state.periodPreset === "custom") { updateCustomPeriod(); if (!state.searchStartDate || !state.searchEndDate || state.searchEndDate < state.searchStartDate) { $("dateHelp").textContent = "Choose a valid range with the end date on or after the start date."; return } } if ($("diameterMin").value && $("diameterMax").value && Number($("diameterMin").value) > Number($("diameterMax").value)) { showToast("Minimum diameter cannot exceed maximum diameter."); return } if (!searchCoordinates()) { showToast("Choose an observation location."); return } save(); closeDrawers(); state.view = "events"; refreshEvents() };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") requestWakeLock() });
  window.addEventListener("offline", () => { setStatus(state.events.length ? "saved" : "error", state.events.length ? "Offline; using saved event data" : "Offline with no saved event data"); render() });
  window.addEventListener("online", () => { setStatus(state.events.length ? "saved" : "idle", state.events.length ? "Connection restored; using saved event data" : "Connection restored; waiting for synchronization"); render() });
  // Atualiza relógio e contagem regressiva sem reconstruir a Home a cada segundo.
  const tick = () => { if (state.view === "home" && !state.loading && !state.detailsSheetOpen) updateHomeClock() };

  // Inicialização da aplicação.
  populateTimeZoneOptions(); setTheme(document.documentElement.dataset.theme); tick(); setInterval(tick, 1000);
  restore(); scheduleAutoRefresh(); const hasSnapshot = restoreSnapshot(); requestWakeLock();
  if (!hasSnapshot) refreshEvents();
  else if (snapshotNeedsDailyRefresh()) refreshEvents(true, true);
  render();
})();
