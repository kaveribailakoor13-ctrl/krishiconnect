import type { ClimateHistorySummary } from '../src/types.ts';

const MONTH_ABBR = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const LOCATION_ALIASES: Record<string, string[]> = {
  bagalkot: ['Bagalkote'],
  bagalkote: ['Bagalkot'],
  belgaum: ['Belagavi'],
  belagavi: ['Belgaum'],
  bellary: ['Ballari'],
  ballari: ['Bellary'],
  bijapur: ['Vijayapura'],
  vijayapura: ['Bijapur'],
  gulbarga: ['Kalaburagi'],
  kalaburagi: ['Gulbarga'],
  mysore: ['Mysuru'],
  mysuru: ['Mysore'],
  bangalore: ['Bengaluru'],
  bengaluru: ['Bangalore'],
  shimoga: ['Shivamogga'],
  shivamogga: ['Shimoga'],
  tumkur: ['Tumakuru'],
  tumakuru: ['Tumkur'],
  hubli: ['Hubballi'],
  hubballi: ['Hubli'],
  mangalore: ['Mangaluru'],
  mangaluru: ['Mangalore'],
  chickmagalur: ['Chikkamagaluru'],
  chikmagalur: ['Chikkamagaluru'],
  chikkamagaluru: ['Chikmagalur'],
  dharwar: ['Dharwad'],
  hospet: ['Hosapete'],
  hosapete: ['Hospet'],
  davanagere: ['Davangere'],
  davangere: ['Davanagere'],
};

function cleanPlaceSegment(raw: string): string {
  return raw
    .trim()
    .replace(
      /^(?:district|dist\.?|taluk|taluka|tq\.?|tehsil|sub[-\s]?district|village|vill\.?|city|town|hobli|post|block|mandal)\s*[:\-–]?\s+/i,
      '',
    )
    .replace(
      /\s+(?:district|dist\.?|taluk|taluka|tq\.?|tehsil|sub[-\s]?district|division|hobli|mandal)$/i,
      '',
    )
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildLocationSearchCandidates(rawQuery: string): string[] {
  const candidates: string[] = [];
  const seen = new Set<string>();
  const add = (val: string) => {
    const clean = val.trim();
    if (!clean || clean.length < 2) return;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      candidates.push(clean);
    }
  };

  const parts = rawQuery
    .split(/[,;/|]/)
    .map((p) => cleanPlaceSegment(p))
    .filter(Boolean);

  for (const part of parts) {
    add(part);
    const aliases = LOCATION_ALIASES[part.toLowerCase()];
    if (aliases) aliases.forEach(add);
  }

  const wholeCleaned = cleanPlaceSegment(rawQuery);
  add(wholeCleaned);
  const wholeAliases = LOCATION_ALIASES[wholeCleaned.toLowerCase()];
  if (wholeAliases) wholeAliases.forEach(add);

  if (parts[0] && parts[0].includes(' ')) {
    const firstWord = parts[0].split(' ')[0];
    if (!/^(new|north|south|east|west|upper|lower|old)$/i.test(firstWord)) {
      add(firstWord);
      const wordAliases = LOCATION_ALIASES[firstWord.toLowerCase()];
      if (wordAliases) wordAliases.forEach(add);
    }
  }

  return candidates;
}

export async function geocodeLocationName(rawQuery: string): Promise<{
  latitude: number;
  longitude: number;
  name: string;
  admin1?: string;
  admin2?: string;
  displayLabel: string;
} | null> {
  const candidates = buildLocationSearchCandidates(rawQuery);
  if (candidates.length === 0) return null;

  for (const candidate of candidates) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const geoResp = await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(candidate)}&count=5&language=en&format=json`,
        { signal: controller.signal },
      );
      if (!geoResp.ok) continue;

      const geoData = (await geoResp.json()) as {
        results?: Array<{
          name: string;
          admin1?: string;
          admin2?: string;
          country_code?: string;
          latitude: number;
          longitude: number;
        }>;
      };
      const match =
        geoData.results?.find((r) => r.country_code === 'IN') || geoData.results?.[0];
      if (match) {
        const displayLabel = [match.name, match.admin2, match.admin1].filter(Boolean).join(', ');
        return {
          latitude: match.latitude,
          longitude: match.longitude,
          name: match.name,
          admin1: match.admin1,
          admin2: match.admin2,
          displayLabel: displayLabel || candidate,
        };
      }
    } catch {
      // Try next candidate
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}

async function resolveCoordinatesForClimate(options: {
  locationText?: string;
  lat?: number;
  lon?: number;
}): Promise<{ latitude: number; longitude: number; resolvedLocation: string }> {
  const hasCoords =
    typeof options.lat === 'number' &&
    typeof options.lon === 'number' &&
    Number.isFinite(options.lat) &&
    Number.isFinite(options.lon) &&
    options.lat >= -90 &&
    options.lat <= 90 &&
    options.lon >= -180 &&
    options.lon <= 180;

  if (hasCoords) {
    const latitude = options.lat!;
    const longitude = options.lon!;
    let resolvedLocation = options.locationText?.trim() || `${latitude.toFixed(3)}, ${longitude.toFixed(3)}`;

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const url = `https://api-bdc.io/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=en`;
      const resp = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (resp.ok) {
        const data = (await resp.json()) as {
          locality?: string;
          city?: string;
          principalSubdivision?: string;
        };
        const parts = [data.locality || data.city, data.principalSubdivision].filter(Boolean);
        if (parts.length > 0) {
          resolvedLocation = parts.join(', ');
        }
      }
    } catch {
      // Fall through to Nominatim
    }

    if (resolvedLocation === `${latitude.toFixed(3)}, ${longitude.toFixed(3)}`) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3500);
        const nomResp = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}`,
          {
            signal: controller.signal,
            headers: { 'User-Agent': 'KrishiConnect/1.0' },
          },
        );
        clearTimeout(timer);
        if (nomResp.ok) {
          const nom = (await nomResp.json()) as {
            address?: {
              village?: string;
              hamlet?: string;
              town?: string;
              suburb?: string;
              city?: string;
              state_district?: string;
              state?: string;
            };
          };
          const addr = nom.address;
          const local =
            addr?.village ||
            addr?.hamlet ||
            addr?.town ||
            addr?.suburb ||
            addr?.city ||
            addr?.state_district;
          const parts = [local, addr?.state].filter(Boolean);
          if (parts.length > 0) {
            resolvedLocation = parts.join(', ');
          }
        }
      } catch {
        // Keep coordinate fallback
      }
    }

    return { latitude, longitude, resolvedLocation };
  }

  const rawQuery = options.locationText?.trim();
  if (!rawQuery) {
    throw new Error(
      'Field location is missing. Please select GPS, pick a point on the map, or enter your village, taluk, or district name.',
    );
  }

  const match = await geocodeLocationName(rawQuery);
  if (!match) {
    const cleaned = buildLocationSearchCandidates(rawQuery)[0] || rawQuery;
    throw new Error(
      `Location "${cleaned}" could not be matched to coordinates. Please enter a nearby taluk or district name, use GPS, or pick your field on the map.`,
    );
  }

  return {
    latitude: match.latitude,
    longitude: match.longitude,
    resolvedLocation: match.displayLabel,
  };
}

function formatDateIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export async function fetchFieldClimateAnalysis(options: {
  locationText?: string;
  lat?: number;
  lon?: number;
}): Promise<ClimateHistorySummary> {
  const { latitude, longitude, resolvedLocation } = await resolveCoordinatesForClimate(options);
  const dataLimitations: string[] = [];

  // 5-year rolling historical period ending 7 days ago (ERA5 reanalysis lag is ~5 days)
  const now = new Date();
  const endDateObj = new Date(now.getTime() - 7 * 86400000);
  const startDateObj = new Date(endDateObj);
  startDateObj.setFullYear(startDateObj.getFullYear() - 5);
  const startDate = formatDateIso(startDateObj);
  const endDate = formatDateIso(endDateObj);

  const curMonth = now.getMonth(); // 0..11
  const upcomingMonths = new Set<number>([
    curMonth,
    (curMonth + 1) % 12,
    (curMonth + 2) % 12,
  ]);
  const seasonalWindowLabel = `${MONTH_ABBR[curMonth]}–${MONTH_ABBR[(curMonth + 2) % 12]} seasonal window`;

  const archiveUrl =
    `https://archive-api.open-meteo.com/v1/archive?latitude=${latitude}&longitude=${longitude}` +
    `&start_date=${startDate}&end_date=${endDate}` +
    `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=auto`;

  const forecastUrl =
    `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}` +
    `&current=temperature_2m,relative_humidity_2m,wind_speed_10m` +
    `&hourly=soil_moisture_0_to_7cm,soil_temperature_0_to_7cm` +
    `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max` +
    `&forecast_days=14&timezone=auto`;

  const [archiveRes, forecastRes] = await Promise.all([
    (async () => {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 9000);
        const resp = await fetch(archiveUrl, { signal: controller.signal });
        clearTimeout(timer);
        if (!resp.ok) return null;
        return (await resp.json()) as {
          daily?: {
            time?: string[];
            temperature_2m_max?: Array<number | null>;
            temperature_2m_min?: Array<number | null>;
            precipitation_sum?: Array<number | null>;
          };
        };
      } catch {
        return null;
      }
    })(),
    (async () => {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 7000);
        const resp = await fetch(forecastUrl, { signal: controller.signal });
        clearTimeout(timer);
        if (!resp.ok) return null;
        return (await resp.json()) as {
          current?: {
            temperature_2m?: number;
            relative_humidity_2m?: number;
            wind_speed_10m?: number;
          };
          hourly?: {
            soil_moisture_0_to_7cm?: Array<number | null>;
            soil_temperature_0_to_7cm?: Array<number | null>;
          };
          daily?: {
            time?: string[];
            temperature_2m_min?: Array<number | null>;
            temperature_2m_max?: Array<number | null>;
            precipitation_sum?: Array<number | null>;
            precipitation_probability_max?: Array<number | null>;
          };
        };
      } catch {
        return null;
      }
    })(),
  ]);

  // Process 5-year historical data
  let historicalAvailable = false;
  let annualRainfallMm: Array<{ year: number; totalMm: number }> = [];
  let meanAnnualRainfallMm: number | null = null;
  let seasonalHistoricalAvgRainfallMm: number | null = null;
  let seasonalHistoricalMeanMinC: number | null = null;
  let seasonalHistoricalMeanMaxC: number | null = null;
  let extremeHotDays5Yr: number | null = null;
  let heavyRainDays5Yr: number | null = null;

  const times = archiveRes?.daily?.time ?? [];
  const tMaxArr = archiveRes?.daily?.temperature_2m_max ?? [];
  const tMinArr = archiveRes?.daily?.temperature_2m_min ?? [];
  const precipArr = archiveRes?.daily?.precipitation_sum ?? [];

  if (times.length > 365) {
    historicalAvailable = true;
    const byYear = new Map<number, { rain: number; days: number }>();
    const seasonalByYear = new Map<number, number>();
    let seasonalMinSum = 0;
    let seasonalMinCount = 0;
    let seasonalMaxSum = 0;
    let seasonalMaxCount = 0;
    let hotDays = 0;
    let heavyDays = 0;

    for (let i = 0; i < times.length; i += 1) {
      const dateStr = times[i];
      const year = Number(dateStr.slice(0, 4));
      const monthIdx = Number(dateStr.slice(5, 7)) - 1;
      const rain = precipArr[i];
      const tMax = tMaxArr[i];
      const tMin = tMinArr[i];

      if (Number.isFinite(year)) {
        const yRec = byYear.get(year) ?? { rain: 0, days: 0 };
        yRec.days += 1;
        if (typeof rain === 'number' && Number.isFinite(rain)) {
          yRec.rain += rain;
          if (rain >= 50) heavyDays += 1;
        }
        byYear.set(year, yRec);

        if (upcomingMonths.has(monthIdx)) {
          if (typeof rain === 'number' && Number.isFinite(rain)) {
            seasonalByYear.set(year, (seasonalByYear.get(year) ?? 0) + rain);
          }
          if (typeof tMin === 'number' && Number.isFinite(tMin)) {
            seasonalMinSum += tMin;
            seasonalMinCount += 1;
          }
          if (typeof tMax === 'number' && Number.isFinite(tMax)) {
            seasonalMaxSum += tMax;
            seasonalMaxCount += 1;
          }
        }
      }

      if (typeof tMax === 'number' && Number.isFinite(tMax) && tMax >= 38) {
        hotDays += 1;
      }
    }

    // Keep years with at least 300 observed days for reliable annual totals
    const fullYears = Array.from(byYear.entries())
      .filter(([, rec]) => rec.days >= 300)
      .sort(([a], [b]) => a - b)
      .slice(-5);

    annualRainfallMm = fullYears.map(([year, rec]) => ({
      year,
      totalMm: Math.round(rec.rain),
    }));

    if (annualRainfallMm.length > 0) {
      meanAnnualRainfallMm = Math.round(
        annualRainfallMm.reduce((s, y) => s + y.totalMm, 0) / annualRainfallMm.length,
      );
    }

    const seasonalVals = Array.from(seasonalByYear.values());
    if (seasonalVals.length > 0) {
      seasonalHistoricalAvgRainfallMm = Math.round(
        seasonalVals.reduce((s, v) => s + v, 0) / seasonalVals.length,
      );
    }

    if (seasonalMinCount > 0) {
      seasonalHistoricalMeanMinC = Math.round((seasonalMinSum / seasonalMinCount) * 10) / 10;
    }
    if (seasonalMaxCount > 0) {
      seasonalHistoricalMeanMaxC = Math.round((seasonalMaxSum / seasonalMaxCount) * 10) / 10;
    }
    extremeHotDays5Yr = hotDays;
    heavyRainDays5Yr = heavyDays;
  } else {
    dataLimitations.push(
      '5-year historical archive data could not be retrieved right now; historical averages are unavailable.',
    );
  }

  // Process current + 14-day forecast + modelled topsoil moisture
  let forecastAvailable = false;
  let forecastDays = 0;
  let currentTempC: number | null = null;
  let currentHumidityPct: number | null = null;
  let currentWindKmh: number | null = null;
  let forecastTotalRainMm: number | null = null;
  let forecastMinTempC: number | null = null;
  let forecastMaxTempC: number | null = null;
  let forecastMaxRainProbPct: number | null = null;
  let modelledTopsoilMoisture: number | null = null;
  let modelledSoilTempC: number | null = null;

  if (forecastRes?.daily?.time && forecastRes.daily.time.length > 0) {
    forecastAvailable = true;
    forecastDays = forecastRes.daily.time.length;
    if (typeof forecastRes.current?.temperature_2m === 'number') {
      currentTempC = Math.round(forecastRes.current.temperature_2m * 10) / 10;
    }
    if (typeof forecastRes.current?.relative_humidity_2m === 'number') {
      currentHumidityPct = Math.round(forecastRes.current.relative_humidity_2m);
    }
    if (typeof forecastRes.current?.wind_speed_10m === 'number') {
      currentWindKmh = Math.round(forecastRes.current.wind_speed_10m);
    }

    const fRain = (forecastRes.daily.precipitation_sum ?? []).filter(
      (v): v is number => typeof v === 'number' && Number.isFinite(v),
    );
    const fMin = (forecastRes.daily.temperature_2m_min ?? []).filter(
      (v): v is number => typeof v === 'number' && Number.isFinite(v),
    );
    const fMax = (forecastRes.daily.temperature_2m_max ?? []).filter(
      (v): v is number => typeof v === 'number' && Number.isFinite(v),
    );
    const fProb = (forecastRes.daily.precipitation_probability_max ?? []).filter(
      (v): v is number => typeof v === 'number' && Number.isFinite(v),
    );

    if (fRain.length > 0) {
      forecastTotalRainMm = Math.round(fRain.reduce((s, v) => s + v, 0) * 10) / 10;
    }
    if (fMin.length > 0) {
      forecastMinTempC = Math.round(Math.min(...fMin) * 10) / 10;
    }
    if (fMax.length > 0) {
      forecastMaxTempC = Math.round(Math.max(...fMax) * 10) / 10;
    }
    if (fProb.length > 0) {
      forecastMaxRainProbPct = Math.round(Math.max(...fProb));
    }

    const moistureVal = (forecastRes.hourly?.soil_moisture_0_to_7cm ?? []).find(
      (v): v is number => typeof v === 'number' && Number.isFinite(v),
    );
    const soilTempVal = (forecastRes.hourly?.soil_temperature_0_to_7cm ?? []).find(
      (v): v is number => typeof v === 'number' && Number.isFinite(v),
    );
    if (typeof moistureVal === 'number') {
      modelledTopsoilMoisture = Math.round(moistureVal * 1000) / 1000;
    }
    if (typeof soilTempVal === 'number') {
      modelledSoilTempC = Math.round(soilTempVal * 10) / 10;
    }
  } else {
    dataLimitations.push(
      '14-day live weather forecast could not be retrieved right now.',
    );
  }

  dataLimitations.push(
    'Satellite/modelled topsoil moisture (0–7 cm) is a regional estimate and does not replace a field soil-health laboratory test.',
  );

  return {
    resolvedLocation,
    latitude,
    longitude,
    historicalAvailable,
    historicalPeriod: `${startDate} to ${endDate} (5-year archive)`,
    historicalSource: 'Open-Meteo Historical Weather Archive (Copernicus ERA5 Reanalysis)',
    annualRainfallMm,
    meanAnnualRainfallMm,
    seasonalWindowLabel,
    seasonalHistoricalAvgRainfallMm,
    seasonalHistoricalMeanMinC,
    seasonalHistoricalMeanMaxC,
    extremeHotDays5Yr,
    heavyRainDays5Yr,
    forecastAvailable,
    forecastSource: 'Open-Meteo Weather & Soil Forecast (WMO / National Meteorological Models)',
    forecastDays,
    currentTempC,
    currentHumidityPct,
    currentWindKmh,
    forecastTotalRainMm,
    forecastMinTempC,
    forecastMaxTempC,
    forecastMaxRainProbPct,
    modelledTopsoilMoisture,
    modelledSoilTempC,
    dataLimitations,
  };
}
