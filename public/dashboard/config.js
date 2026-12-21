// Local e Render usam a própria origem. No Pages, somente a API usa o Render.
// "direct" requer a mesma origem do Portal ou permissão CORS do LIneA.
const API_CONFIG = {
  mode: "proxy",
  proxyOrigin: location.hostname === "chrycho.github.io" ? "https://occultnow.onrender.com" : "",
};
