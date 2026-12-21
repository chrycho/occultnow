// A interface recebe o mesmo formato de dados em todas as hospedagens.
function createApi({ proxyOrigin = "" }, request = fetch) {
  async function read(url) {
    const response = await request(url, { cache: "no-store" });
    if (!response.ok) {
      const error = await response.json().catch(() => null);
      throw new Error(error?.error || `HTTP ${response.status}`);
    }
    return response.json();
  }

  async function searchEvents(query) {
    const data = await read(`${proxyOrigin}/api/events?${query}`);
    if (!Array.isArray(data?.events)) throw new Error("Invalid event response from the server. Please retry the search.");
    return data;
  }

  async function detail(id, kind) {
    const suffix = kind === "paths" ? "/paths" : "";
    const payload = await read(`${proxyOrigin}/api/events/${encodeURIComponent(id)}${suffix}`);
    const data = payload?.[kind];
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Invalid event details response");
    if (kind === "event" && String(data.id) !== String(id)) throw new Error("Event identifier does not match");
    return data;
  }

  return { searchEvents, getEventDetails: id => detail(id, "event"), getEventPaths: id => detail(id, "paths") };
}
