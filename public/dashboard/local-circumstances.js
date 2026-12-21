/**
 * Circunstâncias de uma ocultação para um sítio, sem DOM, rede ou formatação.
 * Adaptação do pipeline do LIneA TNO; origem e licença em vendor/linea-occultation/.
 * Todos os ângulos de entrada são graus decimais. Tempos de saída são UTC (Unix ms).
 */
import { R_EARTH_KM } from './vendor/linea-occultation/constants.js';
import { rad } from './vendor/linea-occultation/angles.js';
import { normalizeOccultationEvent, validateOccultationEvent } from './vendor/linea-occultation/event.js';
import { getStarSubEarthPoint, getSunDirectionInStarFrame, getMoonDirectionInStarFrame } from './vendor/linea-occultation/time.js';
import { generateShadowPlaneCentralPoint, shadowPlaneVelocityMetersPerSec } from './vendor/linea-occultation/geometry.js';
import { localCircumstances } from './vendor/linea-occultation/localCircumstances.js';
import { fctrep } from './vendor/linea-occultation/statistics.js';
import { perpendicularDistanceKm } from './vendor/linea-occultation/map-distance.js';

function numeric(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !value.trim()) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function firstNumber(object, ...keys) {
  for (const key of keys) {
    const value = numeric(object[key]);
    if (value !== null) return value;
  }
  return null;
}

function failure(reasons) {
  return { ok: false, reasons, warnings: [], circumstances: null };
}

/**
 * @param {object} event Evento completo da API do Portal (não o snapshot compacto).
 * @param {{latitude:number, longitude:number, altitude?:number}} site Sítio de observação.
 * @param {object|null} [pathsData=null] Resposta de get_occultation_paths.
 * @returns {{ok:boolean, reasons:string[], warnings:string[], circumstances:object|null}}
 *
 * Para reproduzir o popup do Portal, forneça pathsData. Sem ele, a distância é
 * calculada no plano da sombra e sinalizada por distanceMethod e warnings.
 * Altitude não é usada pelo algoritmo original. Ausência de diâmetro/incerteza
 * produz null nas grandezas dependentes, sem impedir o cálculo do instante/céu.
 * starAboveHorizon=false indica que o evento não é visível nesse sítio.
 */
export function calculateLocalCircumstances(event, site, pathsData = null) {
  if (!event || typeof event !== 'object') return failure(['Event is required.']);
  if (!site || typeof site !== 'object') return failure(['Observation site is required.']);

  const reasons = [];
  const latitude = numeric(site.latitude), longitude = numeric(site.longitude);
  if (latitude === null || Math.abs(latitude) > 90) reasons.push('Latitude must be between -90 and 90 degrees.');
  if (longitude === null || Math.abs(longitude) > 180) reasons.push('Longitude must be between -180 and 180 degrees.');

  const raw = {
    id: event.id, name: event.name,
    date_time: pathsData?.datetime ?? event.date_time,
    velocity: firstNumber(event, 'velocity', 'vel'),
    delta: firstNumber(event, 'delta', 'geocentric_distance'),
    closest_approach: firstNumber(event, 'closest_approach', 'ca'),
    position_angle: firstNumber(event, 'position_angle', 'pa'),
    diameter: numeric(pathsData?.diameter ?? event.diameter),
    closest_approach_uncertainty_km: numeric(event.closest_approach_uncertainty_km),
  };
  // Os campos *_with_pm da API são graus decimais, não texto sexagesimal.
  const correctedRA = numeric(event.ra_star_with_pm), correctedDec = numeric(event.dec_star_with_pm);
  raw.ra_star_deg = correctedRA !== null && correctedDec !== null
    ? correctedRA : firstNumber(event, 'ra_star_deg', 'ra');
  raw.dec_star_deg = correctedRA !== null && correctedDec !== null
    ? correctedDec : firstNumber(event, 'dec_star_deg', 'dec');
  if (raw.ra_star_deg === null || raw.ra_star_deg < 0 || raw.ra_star_deg > 360) reasons.push('Star RA in decimal degrees is required (0 to 360).');
  if (raw.dec_star_deg === null || Math.abs(raw.dec_star_deg) > 90) reasons.push('Star declination in decimal degrees is required (-90 to 90).');
  if (raw.velocity === null || raw.velocity === 0) reasons.push('Nonzero shadow velocity in km/s is required.');
  if (raw.delta === null || raw.delta <= 0) reasons.push('Positive geocentric distance in AU is required.');
  if (raw.closest_approach === null) reasons.push('Closest approach in arcseconds is required.');
  if (raw.position_angle === null) reasons.push('Position angle in degrees is required.');
  else raw.position_angle = ((raw.position_angle % 360) + 360) % 360;
  if (typeof raw.date_time !== 'string' || !/(Z|[+-]\d{2}:\d{2})$/i.test(raw.date_time) || !Number.isFinite(Date.parse(raw.date_time))) {
    reasons.push('Event time must be an ISO timestamp with an explicit UTC offset.');
  }
  for (const key of ['pmra', 'pmdec', 'off_ra', 'off_dec', 'predict_step', 'diameter_err_min', 'diameter_err_max']) {
    const value = event[key];
    raw[key] = numeric(value);
    if (value != null && value !== '' && raw[key] === null) reasons.push(`Invalid numeric field: ${key}.`);
  }
  if (raw.closest_approach_uncertainty_km !== null && raw.closest_approach_uncertainty_km < 0) {
    reasons.push('Closest approach uncertainty cannot be negative.');
  }

  let centralPath = null;
  if (pathsData !== null) {
    const lat = pathsData?.central_path_latitude, lon = pathsData?.central_path_longitude;
    if (!Array.isArray(lat) || !Array.isArray(lon) || lat.length !== lon.length || lat.length < 2) {
      reasons.push('Central path must contain matching latitude/longitude arrays with at least two points.');
    } else {
      centralPath = lat.map((value, i) => [numeric(value), numeric(lon[i])]);
      if (centralPath.some(([a, b]) => a === null || b === null || Math.abs(a) > 90)) {
        reasons.push('Central path contains invalid coordinates.');
      } else {
        // Aceita trajetórias que cruzam ±180°, sem loops com valores extremos.
        centralPath = centralPath.map(([a, b]) => [a, ((b + 180) % 360 + 360) % 360 - 180]);
      }
    }
  }
  if (reasons.length) return failure(reasons);

  const warnings = [];
  if (!centralPath) warnings.push('central-path-unavailable');
  if (!(raw.diameter > 0)) warnings.push('diameter-unavailable');
  if (numeric(site.altitude) !== null) warnings.push('altitude-ignored');

  try {
    // Não passa apparent_diameter: o Portal usa diâmetro físico (km), e o
    // apparent_diameter da API é angular (mas). Mantém o mesmo mapeamento.
    const normalized = normalizeOccultationEvent(raw);
    const validation = validateOccultationEvent(normalized);
    if (!validation.ok) return failure(validation.reasons);
    const [centerLon, centerLat] = getStarSubEarthPoint(
      normalized.raDeg, normalized.decDeg, normalized.t0Ms, normalized.t0Ms,
      normalized.pmraMasYr, normalized.pmdecMasYr,
    );
    const earthRadiusM = R_EARTH_KM * 1000;
    const [originX, originY] = generateShadowPlaneCentralPoint(normalized);
    const [velX, velY] = shadowPlaneVelocityMetersPerSec(normalized);
    const [sunX, sunY, sunZ] = getSunDirectionInStarFrame(normalized.raDeg, normalized.decDeg, normalized.t0Ms);
    const [moonX, moonY, moonZ] = getMoonDirectionInStarFrame(normalized.raDeg, normalized.decDeg, normalized.t0Ms);
    const radiusKm = normalized.shadowDiameterKm / 2;
    const positionalSigma = Math.hypot(normalized.objectRadiusErrorKm, normalized.closestApproachErrorKm);
    const sigmaKm = raw.closest_approach_uncertainty_km !== null && positionalSigma > 0 ? positionalSigma : null;
    if (sigmaKm === null) warnings.push('positional-uncertainty-unavailable');
    const c = localCircumstances({
      clickLonDeg: longitude, clickLatDeg: latitude,
      mapCenterLonRad: rad(centerLon), mapCenterLatRad: rad(centerLat),
      shadowOriginX: originX / earthRadiusM, shadowOriginY: originY / earthRadiusM,
      shadowVelX: velX / earthRadiusM * 86400, shadowVelY: velY / earthRadiusM * 86400,
      bodyRadiusEarthRadii: radiusKm / R_EARTH_KM,
      uncertaintyEarthRadii: (sigmaKm ?? 0) / R_EARTH_KM,
      cosDecStar: Math.cos(rad(normalized.decDeg)), sinDecStar: Math.sin(rad(normalized.decDeg)),
      sunDirX: sunX, sunDirY: sunY, sunDirZ: sunZ,
      moonDirX: moonX, moonDirY: moonY, moonDirZ: moonZ,
    });
    const distanceKm = centralPath ? perpendicularDistanceKm(centralPath, latitude, longitude) : c.distanceKm;
    const absDistance = Math.abs(distanceKm);
    const speed = Math.hypot(velX, velY) / 1000;
    // Nunca mantém uma duração do plano da sombra quando a trajetória indica
    // que o sítio está fora do corpo (caso não tratado pelo popup original).
    const durationSec = radiusKm > 0 && absDistance < radiusKm
      ? (centralPath ? Math.round(2 * Math.sqrt(radiusKm ** 2 - absDistance ** 2) / speed) : c.durationSec)
      : null;
    const probabilityPercent = radiusKm > 0 && sigmaKm !== null
      ? Math.round((fctrep((absDistance + radiusKm) / sigmaKm) - fctrep((absDistance - radiusKm) / sigmaKm)) * 1000) / 10
      : null;
    const circumstances = {
      midTimeMs: normalized.t0Ms + c.dtimeDays * 86400000,
      durationSec, distanceKm, probabilityPercent, sigmaKm,
      deltaSigma: sigmaKm === null ? null : absDistance / sigmaKm,
      starElevationDeg: c.starElevationDeg, azimuthDeg: c.azimuthDeg,
      sunElevationDeg: c.sunElevationDeg, moonElevationDeg: c.moonElevationDeg,
      twilight: c.twilight, starAboveHorizon: c.starAboveHorizon,
      distanceMethod: centralPath ? 'central-path' : 'shadow-plane',
    };
    if (Object.values(circumstances).some(value => typeof value === 'number' && !Number.isFinite(value))) {
      return failure(['Calculation produced non-finite values.']);
    }
    return { ok: true, reasons: [], warnings, circumstances };
  } catch (error) {
    return failure([`Local circumstances calculation failed: ${error.message}`]);
  }
}
