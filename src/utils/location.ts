export interface DetectedLocation {
  lat: number;
  lon: number;
  source: 'gps' | 'network';
  accuracyMeters?: number;
  placeHint?: string;
}

export interface PersistedLocationState {
  lat: number;
  lon: number;
  source: 'gps' | 'network' | 'manual';
  label?: string;
  updatedAt: string;
}

const LOCATION_STORAGE_KEY = 'krishiconnect_realtime_location_v1';

export function loadPersistedLocation(): PersistedLocationState | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(LOCATION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedLocationState>;
    if (
      typeof parsed.lat === 'number' &&
      typeof parsed.lon === 'number' &&
      Number.isFinite(parsed.lat) &&
      Number.isFinite(parsed.lon) &&
      parsed.lat >= -90 &&
      parsed.lat <= 90 &&
      parsed.lon >= -180 &&
      parsed.lon <= 180
    ) {
      return {
        lat: parsed.lat,
        lon: parsed.lon,
        source:
          parsed.source === 'gps' || parsed.source === 'network' || parsed.source === 'manual'
            ? parsed.source
            : 'gps',
        label: typeof parsed.label === 'string' ? parsed.label : undefined,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function savePersistedLocation(state: PersistedLocationState | null): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (!state) {
      window.localStorage.removeItem(LOCATION_STORAGE_KEY);
    } else {
      window.localStorage.setItem(LOCATION_STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

interface GpsAttemptResult {
  ok: boolean;
  lat?: number;
  lon?: number;
  accuracyMeters?: number;
  permissionDenied?: boolean;
  errorCode?: number;
}

export function getCurrentPosOnce(options: PositionOptions): Promise<GpsAttemptResult> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve({ ok: false });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          ok: true,
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          accuracyMeters: pos.coords.accuracy,
        });
      },
      (err) => {
        resolve({
          ok: false,
          permissionDenied: err.code === err.PERMISSION_DENIED,
          errorCode: err.code,
        });
      },
      options,
    );
  });
}

function watchPosBriefly(timeoutMs = 4500): Promise<GpsAttemptResult> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve({ ok: false });
      return;
    }

    let settled = false;
    let watchId = -1;

    const finish = (result: GpsAttemptResult) => {
      if (settled) return;
      settled = true;
      if (watchId !== -1) {
        try {
          navigator.geolocation.clearWatch(watchId);
        } catch {
          // ignore
        }
      }
      window.clearTimeout(timer);
      resolve(result);
    };

    const timer = window.setTimeout(() => {
      finish({ ok: false, errorCode: 3 });
    }, timeoutMs);

    try {
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          finish({
            ok: true,
            lat: pos.coords.latitude,
            lon: pos.coords.longitude,
            accuracyMeters: pos.coords.accuracy,
          });
        },
        (err) => {
          finish({
            ok: false,
            permissionDenied: err.code === err.PERMISSION_DENIED,
            errorCode: err.code,
          });
        },
        { enableHighAccuracy: false, maximumAge: 300000, timeout: timeoutMs },
      );
    } catch {
      finish({ ok: false });
    }
  });
}

export async function tryBrowserGps(): Promise<GpsAttemptResult> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return { ok: false };
  }

  // Attempt 1: High-accuracy hardware GPS (mobile / outdoor / laptop Wi-Fi)
  const highAcc = await getCurrentPosOnce({
    enableHighAccuracy: true,
    timeout: 9000,
    maximumAge: 60000,
  });
  if (highAcc.ok || highAcc.permissionDenied) {
    return highAcc;
  }

  // Attempt 2: Network / Wi-Fi / OS coarse positioning
  const lowAcc = await getCurrentPosOnce({
    enableHighAccuracy: false,
    timeout: 8000,
    maximumAge: 300000,
  });
  if (lowAcc.ok || lowAcc.permissionDenied) {
    return lowAcc;
  }

  // Attempt 3: Brief watchPosition fallback for Android WebViews / Chrome quirks
  return watchPosBriefly(4500);
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 4500): Promise<T | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function tryNetworkLocation(): Promise<DetectedLocation | null> {
  // 1. Direct browser-side lookup (uses the user's real public IP directly)
  const geoJs = await fetchJsonWithTimeout<{
    latitude?: string | number;
    longitude?: string | number;
    city?: string;
    region?: string;
  }>('https://get.geojs.io/v1/ip/geo.json');
  if (geoJs) {
    const lat = Number(geoJs.latitude);
    const lon = Number(geoJs.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lon) && (lat !== 0 || lon !== 0)) {
      const placeHint = [geoJs.city, geoJs.region].filter(Boolean).join(', ') || undefined;
      return { lat, lon, source: 'network', placeHint };
    }
  }

  // 2. Secondary browser-side IP geolocation lookup
  const ipWho = await fetchJsonWithTimeout<{
    success?: boolean;
    latitude?: number;
    longitude?: number;
    city?: string;
    region?: string;
  }>('https://ipwho.is/');
  if (ipWho && ipWho.success !== false) {
    const lat = Number(ipWho.latitude);
    const lon = Number(ipWho.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lon) && (lat !== 0 || lon !== 0)) {
      const placeHint = [ipWho.city, ipWho.region].filter(Boolean).join(', ') || undefined;
      return { lat, lon, source: 'network', placeHint };
    }
  }

  // 3. Server-side X-Forwarded-For client IP fallback
  const serverLoc = await fetchJsonWithTimeout<{
    detected?: boolean;
    lat?: number;
    lon?: number;
    placeHint?: string;
  }>('/api/location/ip');
  if (
    serverLoc?.detected &&
    typeof serverLoc.lat === 'number' &&
    typeof serverLoc.lon === 'number' &&
    Number.isFinite(serverLoc.lat) &&
    Number.isFinite(serverLoc.lon)
  ) {
    return {
      lat: serverLoc.lat,
      lon: serverLoc.lon,
      source: 'network',
      placeHint: serverLoc.placeHint,
    };
  }

  return null;
}

export async function detectRealLocation(): Promise<DetectedLocation> {
  const gps = await tryBrowserGps();
  if (gps.ok && typeof gps.lat === 'number' && typeof gps.lon === 'number') {
    return {
      lat: gps.lat,
      lon: gps.lon,
      source: 'gps',
      accuracyMeters: gps.accuracyMeters,
    };
  }

  // If browser GPS is unavailable/timed out (or blocked inside an embedded preview iframe),
  // fall back to real client-IP geolocation so the user still gets live local coordinates.
  const net = await tryNetworkLocation();
  if (net) {
    return net;
  }

  if (gps.permissionDenied) {
    throw new Error('PERMISSION_DENIED');
  }
  throw new Error('LOCATION_UNAVAILABLE');
}
