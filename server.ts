import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import type {
  BookingRecord,
  EquipmentItem,
  FieldAdvisorInput,
  KnowledgeFaq,
  LanguageCode,
  LoanProgram,
  UserPublic,
  WeatherResponse,
} from './src/types.ts';
import { hashPassword, signSessionToken, verifyPassword, verifySessionToken } from './server/auth.ts';
import {
  buildLocationSearchCandidates,
  fetchFieldClimateAnalysis,
  geocodeLocationName,
} from './server/climate.ts';
import {
  GeminiServiceError,
  generateCropRecommendation,
  generateFarmingAssistantReply,
} from './server/gemini.ts';
import {
  consumeAndVerifyOtp,
  getOtpProviderStatus,
  issueAndSendOtp,
  maskOtpDestination,
  normalizeOtpTarget,
  type OtpChannel,
} from './server/otp.ts';
import { loadDb, saveDb, toPublicUser } from './server/store.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const ADMIN_ID = 'admin-krishiconnect';

interface AuthenticatedRequest extends express.Request {
  authUser?: UserPublic | null;
}

function resolveAuthUser(req: AuthenticatedRequest): UserPublic | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  const payload = verifySessionToken(token);
  if (!payload) return null;

  if (payload.role === 'admin' && payload.sub === ADMIN_ID) {
    return {
      id: ADMIN_ID,
      name: 'KrishiConnect Hub Admin',
      phone: 'Admin Console',
      village: 'Central Hub',
      role: 'admin',
    };
  }

  const db = loadDb();
  const user = db.users.find((u) => u.id === payload.sub);
  return user ? toPublicUser(user) : null;
}

function attachAuth(req: AuthenticatedRequest, _res: express.Response, next: express.NextFunction): void {
  req.authUser = resolveAuthUser(req);
  next();
}

function requireFarmerOrAdmin(
  req: AuthenticatedRequest,
  res: express.Response,
  next: express.NextFunction,
): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required. Please sign in first.' });
    return;
  }
  next();
}

function requireAdmin(
  req: AuthenticatedRequest,
  res: express.Response,
  next: express.NextFunction,
): void {
  if (!req.authUser || req.authUser.role !== 'admin') {
    res.status(403).json({ error: 'Administrator permission required.' });
    return;
  }
  next();
}

function mapWmoWeatherCode(code: number): string {
  if (code === 0) return 'Clear sky';
  if (code <= 3) return 'Partly cloudy';
  if (code === 45 || code === 48) return 'Fog / mist';
  if (code >= 51 && code <= 57) return 'Light drizzle';
  if (code >= 61 && code <= 67) return 'Rain';
  if (code >= 71 && code <= 77) return 'Snow / sleet';
  if (code >= 80 && code <= 82) return 'Rain showers';
  if (code >= 95) return 'Thunderstorm';
  return 'Moderate conditions';
}

function buildFarmingWeatherTips(
  tempC: number,
  condition: string,
  windKmh: number,
  humidity = 50,
  rainMm = 0,
  maxRainProb = 0,
): string[] {
  const tips: string[] = [];
  const lower = condition.toLowerCase();
  const rainyNow =
    rainMm >= 0.5 || lower.includes('rain') || lower.includes('drizzle') || lower.includes('thunder');

  if (rainyNow) {
    tips.push(
      'Active rain detected: avoid rotavation or boom spraying today to prevent soil compaction and chemical runoff.',
    );
    tips.push('Inspect field bunds and drainage channels so excess water drains before tractor entry.');
  } else {
    if (maxRainProb >= 60) {
      tips.push(
        `Rain is likely in the next 3 days (${maxRainProb}% chance): finish seedbed preparation and sowing in dry windows and delay fertilizer top-dressing.`,
      );
    } else {
      tips.push(
        'Dry, workable field window: good conditions for primary ploughing, cultivator passes, rotavation, and seedbed leveling.',
      );
    }

    if (windKmh >= 15) {
      tips.push(
        `Wind is ${windKmh} km/h: avoid pesticide or foliar spraying right now to prevent drift.`,
      );
    } else {
      tips.push(
        `Calm winds (${windKmh} km/h): suitable window for early-morning or evening spraying if crops require it.`,
      );
    }

    if (tempC >= 33) {
      tips.push(
        `High temperature (${tempC}°C): schedule field work and irrigation early morning or after 4 PM to conserve soil moisture.`,
      );
    } else if (humidity >= 80) {
      tips.push(
        `High humidity (${humidity}%): monitor seedlings and leaves closely for fungal spots and ensure good row airflow.`,
      );
    }
  }

  return tips.slice(0, 3);
}

async function reverseGeocodeCoords(lat: number, lon: number, hint?: string): Promise<string> {
  const cleanHint = hint?.trim();
  const fallback = cleanHint || `${lat.toFixed(3)}, ${lon.toFixed(3)}`;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const url = `https://api-bdc.io/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`;
    const resp = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (resp.ok) {
      const data = (await resp.json()) as {
        locality?: string;
        city?: string;
        principalSubdivision?: string;
      };
      const place = data.locality || data.city;
      const parts = [place, data.principalSubdivision].filter(Boolean);
      if (parts.length > 0) return parts.join(', ');
    }
  } catch {
    // Fall through to Nominatim
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const nomUrl = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}`;
    const nomResp = await fetch(nomUrl, {
      signal: controller.signal,
      headers: { 'User-Agent': 'KrishiConnect/1.0' },
    });
    clearTimeout(timer);
    if (nomResp.ok) {
      const nom = (await nomResp.json()) as {
        address?: {
          village?: string;
          hamlet?: string;
          suburb?: string;
          town?: string;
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
      if (parts.length > 0) return parts.join(', ');
    }
  } catch {
    // Use hint or coordinate fallback
  }

  return fallback;
}

function isPrivateOrLocalIp(rawIp: string): boolean {
  const ip = rawIp.trim().replace(/^::ffff:/, '');
  if (!ip || ip === '::1' || ip === 'localhost') return true;
  if (ip.startsWith('127.') || ip.startsWith('10.') || ip.startsWith('192.168.') || ip.startsWith('0.')) {
    return true;
  }
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return true;
  if (/^(fc|fd|fe80)/i.test(ip)) return true;
  return false;
}

async function fetchOpenMeteoWeather(options: {
  location?: string;
  lat?: number;
  lon?: number;
  hint?: string;
}): Promise<WeatherResponse> {
  const hasCoords =
    typeof options.lat === 'number' &&
    typeof options.lon === 'number' &&
    Number.isFinite(options.lat) &&
    Number.isFinite(options.lon);

  const rawLocation = (options.location || 'Mandya').trim() || 'Mandya';
  const cleanCity = buildLocationSearchCandidates(rawLocation)[0] || rawLocation;

  try {
    let latitude = options.lat ?? 0;
    let longitude = options.lon ?? 0;
    let placeLabel = cleanCity;

    if (hasCoords) {
      placeLabel = await reverseGeocodeCoords(latitude, longitude, options.hint);
    } else {
      const match = await geocodeLocationName(rawLocation);
      if (!match) {
        return {
          connected: false,
          location: cleanCity,
          message: `Location "${cleanCity}" was not found. Try a nearby town or district name (e.g., Mandya, Mysuru, Hubballi).`,
        };
      }
      latitude = match.latitude;
      longitude = match.longitude;
      placeLabel = [match.name, match.admin1].filter(Boolean).join(', ') || match.displayLabel;
    }

    const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code,precipitation&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code&forecast_days=3&timezone=auto`;
    const wxResp = await fetch(forecastUrl);
    if (!wxResp.ok) {
      return {
        connected: false,
        location: placeLabel,
        message: `Live weather service returned status ${wxResp.status}.`,
      };
    }

    const wx = (await wxResp.json()) as {
      current?: {
        temperature_2m?: number;
        relative_humidity_2m?: number;
        wind_speed_10m?: number;
        weather_code?: number;
        precipitation?: number;
      };
      daily?: {
        time?: string[];
        temperature_2m_min?: number[];
        temperature_2m_max?: number[];
        precipitation_probability_max?: number[];
        weather_code?: number[];
      };
    };

    const tempC = Math.round((wx.current?.temperature_2m ?? 0) * 10) / 10;
    const humidity = Math.round(wx.current?.relative_humidity_2m ?? 0);
    const windKmh = Math.round(wx.current?.wind_speed_10m ?? 0);
    const rainMm = Math.round((wx.current?.precipitation ?? 0) * 10) / 10;
    const condition = mapWmoWeatherCode(wx.current?.weather_code ?? 0);

    const forecast = (wx.daily?.time ?? []).map((date, idx) => ({
      date,
      tempMinC: Math.round((wx.daily?.temperature_2m_min?.[idx] ?? 0) * 10) / 10,
      tempMaxC: Math.round((wx.daily?.temperature_2m_max?.[idx] ?? 0) * 10) / 10,
      condition: mapWmoWeatherCode(wx.daily?.weather_code?.[idx] ?? 0),
      rainProb: Math.round(wx.daily?.precipitation_probability_max?.[idx] ?? 0),
    }));

    const maxRainProb = forecast.reduce((max, d) => Math.max(max, d.rainProb ?? 0), 0);

    return {
      connected: true,
      location: placeLabel,
      latitude,
      longitude,
      message: `Live weather loaded for ${placeLabel}.`,
      current: { tempC, humidity, condition, windKmh, rainMm },
      forecast,
      farmingTips: buildFarmingWeatherTips(tempC, condition, windKmh, humidity, rainMm, maxRainProb),
    };
  } catch {
    return {
      connected: false,
      location: cleanCity,
      message: 'Unable to reach live weather service right now.',
    };
  }
}

async function fetchWeatherInfo(options: {
  location?: string;
  lat?: number;
  lon?: number;
  hint?: string;
}): Promise<WeatherResponse> {
  const apiKey = process.env.WEATHER_API_KEY?.trim();
  const hasUsableKey = Boolean(apiKey && apiKey !== 'MY_WEATHER_API_KEY');
  const hasCoords =
    typeof options.lat === 'number' &&
    typeof options.lon === 'number' &&
    Number.isFinite(options.lat) &&
    Number.isFinite(options.lon);

  if (hasUsableKey && apiKey) {
    try {
      const url = hasCoords
        ? `https://api.openweathermap.org/data/2.5/weather?lat=${options.lat}&lon=${options.lon}&units=metric&appid=${encodeURIComponent(apiKey)}`
        : `https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent((options.location || 'Mandya,IN').trim())}&units=metric&appid=${encodeURIComponent(apiKey)}`;
      const resp = await fetch(url);
      if (resp.ok) {
        const data = (await resp.json()) as {
          name?: string;
          coord?: { lat?: number; lon?: number };
          main?: { temp?: number; humidity?: number };
          weather?: Array<{ description?: string }>;
          wind?: { speed?: number };
        };
        const tempC = Math.round((data.main?.temp ?? 0) * 10) / 10;
        const humidity = data.main?.humidity ?? 0;
        const condition = data.weather?.[0]?.description ?? 'Clear';
        const windKmh = Math.round((data.wind?.speed ?? 0) * 3.6);
        const placeName = data.name || options.hint || options.location || 'Your Location';

        return {
          connected: true,
          location: placeName,
          latitude: data.coord?.lat,
          longitude: data.coord?.lon,
          message: `Live weather loaded for ${placeName}.`,
          current: { tempC, humidity, condition, windKmh },
          farmingTips: buildFarmingWeatherTips(tempC, condition, windKmh, humidity),
        };
      }
    } catch {
      // Fall through to Open-Meteo
    }
  }

  return fetchOpenMeteoWeather(options);
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(express.json({ limit: '6mb' }));
  app.use(attachAuth);

  // Health & capabilities status
  app.get('/api/health', (_req, res) => {
    const hasGemini = Boolean(
      process.env.GEMINI_API_KEY?.trim() && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY',
    );
    res.json({ ok: true, geminiConfigured: hasGemini, weatherConfigured: true });
  });

  // Public Equipment & Knowledge
  app.get('/api/equipment', (_req, res) => {
    const db = loadDb();
    res.json({ equipment: db.equipment });
  });

  app.get('/api/knowledge', (_req, res) => {
    const db = loadDb();
    res.json({ knowledge: db.knowledge, loanPrograms: db.loanPrograms });
  });

  // Auth routes
  app.get('/api/auth/me', (req: AuthenticatedRequest, res) => {
    res.json({ user: req.authUser ?? null });
  });

  app.get('/api/auth/admin-status', (_req, res) => {
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    const db = loadDb();
    res.json({
      envConfigured: Boolean(envPasscode),
      claimed: Boolean(envPasscode) || Boolean(db.adminPasswordHash),
    });
  });

  app.post('/api/auth/admin-claim', (req, res) => {
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    const db = loadDb();
    if (envPasscode || db.adminPasswordHash) {
      res.status(409).json({ error: 'Admin password has already been configured.' });
      return;
    }
    const { passcode } = req.body as { passcode?: string };
    if (!passcode || typeof passcode !== 'string' || passcode.trim().length < 6) {
      res.status(400).json({ error: 'Choose an admin passcode of at least 6 characters.' });
      return;
    }
    db.adminPasswordHash = hashPassword(passcode.trim());
    saveDb(db);

    const adminUser: UserPublic = {
      id: ADMIN_ID,
      name: 'KrishiConnect Hub Admin',
      phone: 'Admin Console',
      village: 'Central Hub',
      role: 'admin',
    };
    res.json({ user: adminUser, token: signSessionToken(adminUser) });
  });

  app.post('/api/auth/admin-login', (req, res) => {
    const { passcode } = req.body as { passcode?: string };
    if (!passcode || typeof passcode !== 'string') {
      res.status(400).json({ error: 'Admin passcode is required.' });
      return;
    }

    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    const db = loadDb();
    let valid = false;

    if (envPasscode) {
      const a = Buffer.from(passcode.trim(), 'utf8');
      const b = Buffer.from(envPasscode, 'utf8');
      valid = a.length === b.length && crypto.timingSafeEqual(a, b);
    } else if (db.adminPasswordHash) {
      valid = verifyPassword(passcode.trim(), db.adminPasswordHash);
    } else {
      res.status(400).json({ error: 'Admin passcode is not set up yet. Use First-Run Setup first.' });
      return;
    }

    if (!valid) {
      res.status(401).json({ error: 'Incorrect admin passcode.' });
      return;
    }

    const adminUser: UserPublic = {
      id: ADMIN_ID,
      name: 'KrishiConnect Hub Admin',
      phone: 'Admin Console',
      village: 'Central Hub',
      role: 'admin',
    };
    res.json({ user: adminUser, token: signSessionToken(adminUser) });
  });

  app.post('/api/auth/register', (req, res) => {
    const { name, phone, village, password } = req.body as {
      name?: string;
      phone?: string;
      village?: string;
      password?: string;
    };
    if (!name?.trim() || !phone?.trim() || !village?.trim() || !password || password.length < 6) {
      res.status(400).json({
        error: 'Name, phone number, village, and a password of at least 6 characters are required.',
      });
      return;
    }
    const cleanPhone = phone.replace(/\s+/g, '');
    const db = loadDb();
    if (db.users.some((u) => u.phone === cleanPhone)) {
      res.status(409).json({ error: 'A farmer account with this phone number already exists.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const newUser = {
      id: `farmer-${crypto.randomUUID().slice(0, 8)}`,
      name: name.trim(),
      phone: cleanPhone,
      village: village.trim(),
      role: 'farmer' as const,
      isDemo: false,
      authMethod: 'password',
      createdAt: nowIso,
      lastLoginAt: nowIso,
      passwordHash: hashPassword(password),
    };
    db.users.push(newUser);
    saveDb(db);
    const pub = toPublicUser(newUser);
    res.status(201).json({ user: pub, token: signSessionToken(pub) });
  });

  app.post('/api/auth/login', (req, res) => {
    const { phone, password } = req.body as { phone?: string; password?: string };
    if (!phone?.trim() || !password) {
      res.status(400).json({ error: 'Phone number and password are required.' });
      return;
    }
    const cleanPhone = phone.replace(/\s+/g, '');
    const db = loadDb();
    const user = db.users.find((u) => u.phone === cleanPhone);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid phone number or password.' });
      return;
    }
    user.lastLoginAt = new Date().toISOString();
    saveDb(db);
    const pub = toPublicUser(user);
    res.json({ user: pub, token: signSessionToken(pub) });
  });

  app.post('/api/auth/demo-farmer', (_req, res) => {
    const db = loadDb();
    const demoUser = db.users.find((u) => u.isDemo && u.role === 'farmer');
    if (!demoUser) {
      res.status(404).json({ error: 'Demo farmer profile unavailable.' });
      return;
    }
    demoUser.lastLoginAt = new Date().toISOString();
    saveDb(db);
    const pub = toPublicUser(demoUser);
    res.json({ user: pub, token: signSessionToken(pub) });
  });

  // Mobile SMS / Email OTP Authentication (strictly separated Demo vs Production/Twilio Verify)
  app.get('/api/auth/otp/status', (_req, res) => {
    res.json(getOtpProviderStatus());
  });

  app.post('/api/auth/otp/request', async (req, res) => {
    const { channel, identifier, name, village } = req.body as {
      channel?: OtpChannel;
      identifier?: string;
      name?: string;
      village?: string;
    };
    if (channel !== 'sms' && channel !== 'email') {
      res.status(400).json({ error: 'Choose either SMS or Email OTP delivery.' });
      return;
    }
    const normalized = normalizeOtpTarget(channel, typeof identifier === 'string' ? identifier : '');
    if (!normalized) {
      res.status(400).json({
        error:
          channel === 'email'
            ? 'Please enter a valid email address.'
            : 'Please enter a valid 10-digit mobile number (or E.164 format like +919876543210).',
      });
      return;
    }

    const db = loadDb();
    try {
      const result = await issueAndSendOtp({
        channel,
        normalizedTarget: normalized,
        clientIp: req.ip,
        name: typeof name === 'string' ? name : undefined,
        village: typeof village === 'string' ? village : undefined,
      });
      db.otpLogs.unshift({
        id: `otp-${crypto.randomUUID().slice(0, 8)}`,
        channel,
        destination: result.maskedDestination,
        status: 'sent',
        createdAt: new Date().toISOString(),
      });
      if (db.otpLogs.length > 200) db.otpLogs = db.otpLogs.slice(0, 200);
      saveDb(db);
      res.json({ sent: true, ...result });
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Could not send OTP right now.';
      db.otpLogs.unshift({
        id: `otp-${crypto.randomUUID().slice(0, 8)}`,
        channel,
        destination: maskOtpDestination(channel, normalized),
        status: 'failed',
        createdAt: new Date().toISOString(),
      });
      if (db.otpLogs.length > 200) db.otpLogs = db.otpLogs.slice(0, 200);
      saveDb(db);

      if (raw.startsWith('OTP_PROVIDER_MISSING:')) {
        res.status(503).json({ error: raw.slice('OTP_PROVIDER_MISSING:'.length) });
        return;
      }
      if (raw.startsWith('OTP_COOLDOWN:')) {
        res.status(429).json({ error: raw.slice('OTP_COOLDOWN:'.length) });
        return;
      }
      if (raw.startsWith('OTP_RATE_LIMIT:')) {
        res.status(429).json({ error: raw.slice('OTP_RATE_LIMIT:'.length) });
        return;
      }
      res.status(502).json({ error: raw });
    }
  });

  app.post('/api/auth/otp/verify', async (req, res) => {
    const { channel, identifier, otp, name, village } = req.body as {
      channel?: OtpChannel;
      identifier?: string;
      otp?: string;
      name?: string;
      village?: string;
    };
    if (channel !== 'sms' && channel !== 'email') {
      res.status(400).json({ error: 'Invalid OTP channel.' });
      return;
    }
    const normalized = normalizeOtpTarget(channel, typeof identifier === 'string' ? identifier : '');
    if (!normalized) {
      res.status(400).json({ error: 'Invalid mobile number or email address.' });
      return;
    }
    const verifyRes = await consumeAndVerifyOtp(
      channel,
      normalized,
      typeof otp === 'string' ? otp : '',
    );

    const db = loadDb();
    const nowIso = new Date().toISOString();

    if (!verifyRes.ok) {
      db.otpLogs.unshift({
        id: `otp-${crypto.randomUUID().slice(0, 8)}`,
        channel,
        destination: maskOtpDestination(channel, normalized),
        status: 'failed',
        createdAt: nowIso,
      });
      if (db.otpLogs.length > 200) db.otpLogs = db.otpLogs.slice(0, 200);
      saveDb(db);
      res.status(verifyRes.statusCode).json({ error: verifyRes.error });
      return;
    }

    const isDemoOtp = verifyRes.mode === 'demo';
    let user = db.users.find((u) =>
      channel === 'email'
        ? (u.email || '').toLowerCase() === normalized
        : u.phone === normalized || u.phone === normalized.replace(/^\+91/, ''),
    );

    if (!user) {
      const displayName =
        (typeof name === 'string' && name.trim()) ||
        verifyRes.name ||
        (channel === 'email' ? normalized.split('@')[0] : `Farmer ${normalized.slice(-4)}`);
      const userVillage =
        (typeof village === 'string' && village.trim()) || verifyRes.village || 'Karnataka';
      user = {
        id: `farmer-${crypto.randomUUID().slice(0, 8)}`,
        name: displayName.slice(0, 120),
        phone: channel === 'sms' ? normalized : '',
        email: channel === 'email' ? normalized : undefined,
        phoneVerified: channel === 'sms' ? verifyRes.verifiedByProvider : undefined,
        emailVerified: channel === 'email' ? verifyRes.verifiedByProvider : undefined,
        village: userVillage.slice(0, 120),
        role: 'farmer',
        isDemo: isDemoOtp,
        authMethod:
          channel === 'sms'
            ? isDemoOtp
              ? 'otp-sms-demo'
              : 'otp-sms'
            : isDemoOtp
              ? 'otp-email-demo'
              : 'otp-email',
        createdAt: nowIso,
        lastLoginAt: nowIso,
        passwordHash: hashPassword(crypto.randomBytes(24).toString('hex')),
      };
      db.users.push(user);
    } else {
      user.lastLoginAt = nowIso;
      // Only mark phone/email verified after real server-side provider verification succeeds
      if (verifyRes.verifiedByProvider) {
        if (channel === 'sms') user.phoneVerified = true;
        if (channel === 'email') user.emailVerified = true;
      }
    }

    db.otpLogs.unshift({
      id: `otp-${crypto.randomUUID().slice(0, 8)}`,
      channel,
      destination: maskOtpDestination(channel, normalized),
      status: 'verified',
      createdAt: nowIso,
    });
    if (db.otpLogs.length > 200) db.otpLogs = db.otpLogs.slice(0, 200);
    saveDb(db);

    const pub = toPublicUser(user);
    res.json({ user: pub, token: signSessionToken(pub), mode: verifyRes.mode });
  });

  // Lightweight privacy-safe visitor tracking (deduplicated client UUID)
  app.post('/api/analytics/visit', (req, res) => {
    const { visitorId } = req.body as { visitorId?: string };
    if (typeof visitorId !== 'string' || !/^[a-zA-Z0-9_-]{8,80}$/.test(visitorId.trim())) {
      res.status(400).json({ error: 'Invalid visitor identifier.' });
      return;
    }
    const cleanId = visitorId.trim();
    const db = loadDb();
    const nowIso = new Date().toISOString();
    const existing = db.visitors.find((v) => v.id === cleanId);
    if (existing) {
      existing.lastSeenAt = nowIso;
    } else {
      db.visitors.unshift({ id: cleanId, firstSeenAt: nowIso, lastSeenAt: nowIso });
      if (db.visitors.length > 500) {
        db.visitors = db.visitors.slice(0, 500);
      }
    }
    saveDb(db);
    res.json({ ok: true });
  });

  // Bookings (Strict ownership enforcement)
  app.get('/api/bookings', requireFarmerOrAdmin, (req: AuthenticatedRequest, res) => {
    const db = loadDb();
    const user = req.authUser!;
    const bookings =
      user.role === 'admin'
        ? db.bookings
        : db.bookings.filter((b) => b.userId === user.id);
    res.json({ bookings });
  });

  app.post('/api/bookings', requireFarmerOrAdmin, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    if (user.role === 'admin') {
      res.status(403).json({ error: 'Please sign in as a farmer to submit equipment bookings.' });
      return;
    }
    const { equipmentId, village, date, durationHours, notes } = req.body as {
      equipmentId?: string;
      village?: string;
      date?: string;
      durationHours?: number;
      notes?: string;
    };

    if (!equipmentId || !village?.trim() || !date?.trim()) {
      res.status(400).json({ error: 'Equipment, village, and required date are mandatory.' });
      return;
    }
    const hours = Number(durationHours);
    if (!Number.isFinite(hours) || hours < 1 || hours > 72) {
      res.status(400).json({ error: 'Duration must be between 1 and 72 hours.' });
      return;
    }

    const db = loadDb();
    const equip = db.equipment.find((e) => e.id === equipmentId);
    if (!equip) {
      res.status(404).json({ error: 'Selected equipment was not found in the catalog.' });
      return;
    }
    if (!equip.available) {
      res.status(409).json({
        error: `${equip.name} is currently unavailable (${equip.availabilityNote}).`,
      });
      return;
    }

    const fullDays = Math.floor(hours / 8);
    const remHours = hours % 8;
    const estimatedTotal = fullDays * equip.dailyRate + remHours * equip.hourlyRate;
    const now = new Date().toISOString();

    const booking: BookingRecord = {
      id: `KC-BK-${Math.floor(1050 + Math.random() * 8900)}`,
      userId: user.id,
      farmerName: user.name,
      farmerPhone: user.phone,
      equipmentId: equip.id,
      equipmentName: equip.name,
      village: village.trim(),
      date: date.trim(),
      durationHours: hours,
      estimatedTotal,
      notes: (notes ?? '').trim().slice(0, 300),
      status: 'Pending Admin Approval',
      createdAt: now,
      updatedAt: now,
    };

    db.bookings.unshift(booking);
    saveDb(db);
    res.status(201).json({ booking });
  });

  app.patch('/api/bookings/:id/cancel', requireFarmerOrAdmin, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const db = loadDb();
    const booking = db.bookings.find((b) => b.id === req.params.id);
    if (!booking) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }
    if (user.role !== 'admin' && booking.userId !== user.id) {
      res.status(403).json({ error: 'You are not authorized to modify another farmer’s booking.' });
      return;
    }
    if (
      booking.status === 'Completed' ||
      booking.status === 'completed' ||
      booking.status === 'Cancelled' ||
      booking.status === 'cancelled' ||
      booking.status === 'rejected'
    ) {
      res.status(400).json({ error: `Cannot cancel a booking that is already ${booking.status}.` });
      return;
    }
    booking.status = 'Cancelled';
    booking.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json({ booking });
  });

  // Loans & Repayments
  app.get('/api/loans', (req: AuthenticatedRequest, res) => {
    const db = loadDb();
    const user = req.authUser;
    const userLoans = user ? db.farmerLoans.filter((l) => l.userId === user.id) : [];
    res.json({
      loanPrograms: db.loanPrograms,
      userLoans,
    });
  });

  // Reminders (Owner-only)
  app.get('/api/reminders', requireFarmerOrAdmin, (req: AuthenticatedRequest, res) => {
    const db = loadDb();
    const user = req.authUser!;
    const reminders = db.reminders.filter((r) => r.userId === user.id);
    res.json({ reminders });
  });

  app.post('/api/reminders', requireFarmerOrAdmin, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const { loanId, title, dueDate, amount } = req.body as {
      loanId?: string;
      title?: string;
      dueDate?: string;
      amount?: number | null;
    };
    if (!title?.trim() || !dueDate?.trim()) {
      res.status(400).json({ error: 'Reminder title and due date are required.' });
      return;
    }
    const db = loadDb();
    const reminder = {
      id: `rem-${crypto.randomUUID().slice(0, 8)}`,
      userId: user.id,
      loanId: (loanId ?? 'custom').trim(),
      title: title.trim().slice(0, 120),
      dueDate: dueDate.trim(),
      amount: typeof amount === 'number' && Number.isFinite(amount) ? amount : null,
      channelNote: 'Saved to your KrishiConnect account. Enable Browser Alerts or download .ics Calendar for device alerts.',
      createdAt: new Date().toISOString(),
    };
    db.reminders.unshift(reminder);
    saveDb(db);
    res.status(201).json({ reminder });
  });

  app.delete('/api/reminders/:id', requireFarmerOrAdmin, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const db = loadDb();
    const idx = db.reminders.findIndex((r) => r.id === req.params.id && r.userId === user.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Reminder not found.' });
      return;
    }
    db.reminders.splice(idx, 1);
    saveDb(db);
    res.json({ deleted: true });
  });

  // Equipment Availability Alerts (Owner-only)
  app.get('/api/alerts', requireFarmerOrAdmin, (req: AuthenticatedRequest, res) => {
    const db = loadDb();
    const user = req.authUser!;
    res.json({ alerts: db.alerts.filter((a) => a.userId === user.id) });
  });

  app.post('/api/alerts', requireFarmerOrAdmin, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const { equipmentId, village } = req.body as { equipmentId?: string; village?: string };
    const db = loadDb();
    const equip = db.equipment.find((e) => e.id === equipmentId);
    if (!equip) {
      res.status(404).json({ error: 'Equipment not found.' });
      return;
    }
    const existing = db.alerts.find(
      (a) => a.userId === user.id && a.equipmentId === equip.id,
    );
    if (existing) {
      res.json({ alert: existing });
      return;
    }
    const alert = {
      id: `alt-${crypto.randomUUID().slice(0, 8)}`,
      userId: user.id,
      equipmentId: equip.id,
      equipmentName: equip.name,
      village: (village || user.village).trim(),
      createdAt: new Date().toISOString(),
    };
    db.alerts.unshift(alert);
    saveDb(db);
    res.status(201).json({ alert });
  });

  // Real client-IP geolocation fallback (strictly uses forwarded public client IP when available)
  app.get('/api/location/ip', async (req, res) => {
    const xff = typeof req.headers['x-forwarded-for'] === 'string' ? req.headers['x-forwarded-for'] : '';
    const candidateIps = [
      ...xff.split(',').map((s) => s.trim()),
      typeof req.ip === 'string' ? req.ip : '',
    ]
      .map((ip) => ip.replace(/^::ffff:/, '').trim())
      .filter((ip) => ip && !isPrivateOrLocalIp(ip));

    const clientIp = candidateIps[0];
    if (!clientIp) {
      res.json({ detected: false });
      return;
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const geoResp = await fetch(
        `https://get.geojs.io/v1/ip/geo/${encodeURIComponent(clientIp)}.json`,
        { signal: controller.signal },
      );
      clearTimeout(timer);
      if (geoResp.ok) {
        const data = (await geoResp.json()) as {
          latitude?: string | number;
          longitude?: string | number;
          city?: string;
          region?: string;
        };
        const lat = Number(data.latitude);
        const lon = Number(data.longitude);
        if (Number.isFinite(lat) && Number.isFinite(lon) && (lat !== 0 || lon !== 0)) {
          res.json({
            detected: true,
            lat,
            lon,
            placeHint: [data.city, data.region].filter(Boolean).join(', ') || undefined,
            source: 'network',
          });
          return;
        }
      }
    } catch {
      // Fall through to secondary IP provider
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const ipWhoResp = await fetch(`https://ipwho.is/${encodeURIComponent(clientIp)}`, {
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (ipWhoResp.ok) {
        const data = (await ipWhoResp.json()) as {
          success?: boolean;
          latitude?: number;
          longitude?: number;
          city?: string;
          region?: string;
        };
        if (
          data.success !== false &&
          typeof data.latitude === 'number' &&
          typeof data.longitude === 'number' &&
          Number.isFinite(data.latitude) &&
          Number.isFinite(data.longitude)
        ) {
          res.json({
            detected: true,
            lat: data.latitude,
            lon: data.longitude,
            placeHint: [data.city, data.region].filter(Boolean).join(', ') || undefined,
            source: 'network',
          });
          return;
        }
      }
    } catch {
      // Ignore
    }

    res.json({ detected: false });
  });

  // Weather endpoint (supports GPS lat/lon or village/city name)
  app.get('/api/weather', async (req, res) => {
    const location = typeof req.query.location === 'string' ? req.query.location : undefined;
    const hint = typeof req.query.hint === 'string' ? req.query.hint : undefined;
    const rawLat = typeof req.query.lat === 'string' ? Number(req.query.lat) : undefined;
    const rawLon = typeof req.query.lon === 'string' ? Number(req.query.lon) : undefined;
    const validLat =
      typeof rawLat === 'number' && Number.isFinite(rawLat) && rawLat >= -90 && rawLat <= 90
        ? rawLat
        : undefined;
    const validLon =
      typeof rawLon === 'number' && Number.isFinite(rawLon) && rawLon >= -180 && rawLon <= 180
        ? rawLon
        : undefined;

    const weather = await fetchWeatherInfo({
      location: location || 'Mandya,IN',
      lat: validLat,
      lon: validLon,
      hint,
    });
    res.json(weather);
  });

  // Admin Management Routes
  app.get('/api/admin/overview', requireAdmin, (_req, res) => {
    const db = loadDb();
    const todayPrefix = new Date().toISOString().slice(0, 10);
    const activeToday = db.visitors.filter((v) => v.lastSeenAt.startsWith(todayPrefix)).length;

    const recentUsers = db.users
      .filter((u) => u.role === 'farmer')
      .map((u) => ({
        id: u.id,
        name: u.name,
        phone: u.phone,
        email: u.email,
        village: u.village,
        authMethod: u.authMethod || (u.isDemo ? 'demo' : 'password'),
        isDemo: u.isDemo,
        createdAt: u.createdAt || '',
        lastLoginAt: u.lastLoginAt || u.createdAt || '',
      }))
      .sort((a, b) => (b.lastLoginAt || '').localeCompare(a.lastLoginAt || ''))
      .slice(0, 100);

    res.json({
      totalUsers: db.users.filter((u) => u.role === 'farmer').length,
      uniqueVisitors: db.visitors.length,
      activeToday,
      totalBookings: db.bookings.length,
      pendingBookings: db.bookings.filter((b) => b.status === 'Pending Admin Approval').length,
      approvedBookings: db.bookings.filter((b) => b.status === 'Approved').length,
      completedBookings: db.bookings.filter((b) => b.status === 'Completed').length,
      cancelledBookings: db.bookings.filter((b) => b.status === 'Cancelled').length,
      totalAlerts: db.alerts.length,
      totalReminders: db.reminders.length,
      otpStatus: getOtpProviderStatus(),
      recentUsers,
      recentRequests: db.bookings.slice(0, 100),
      recentAlerts: db.alerts.slice(0, 100),
      recentOtpRequests: db.otpLogs.slice(0, 50),
    });
  });

  app.patch('/api/admin/equipment/:id', requireAdmin, (req, res) => {
    const db = loadDb();
    const equip = db.equipment.find((e) => e.id === req.params.id);
    if (!equip) {
      res.status(404).json({ error: 'Equipment not found.' });
      return;
    }
    const { available, availabilityNote, hourlyRate, dailyRate } = req.body as Partial<EquipmentItem>;
    if (typeof available === 'boolean') equip.available = available;
    if (typeof availabilityNote === 'string') equip.availabilityNote = availabilityNote.trim().slice(0, 180);
    if (typeof hourlyRate === 'number' && Number.isFinite(hourlyRate) && hourlyRate > 0) {
      equip.hourlyRate = Math.round(hourlyRate);
    }
    if (typeof dailyRate === 'number' && Number.isFinite(dailyRate) && dailyRate > 0) {
      equip.dailyRate = Math.round(dailyRate);
    }
    saveDb(db);
    res.json({ equipment: equip });
  });

  app.patch('/api/admin/bookings/:id', requireAdmin, (req, res) => {
    const db = loadDb();
    const booking = db.bookings.find((b) => b.id === req.params.id);
    if (!booking) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }
    const { status } = req.body as { status?: BookingRecord['status'] };
    const allowed: BookingRecord['status'][] = [
      'pending',
      'approved',
      'confirmed',
      'rejected',
      'completed',
      'cancelled',
      'Pending Admin Approval',
      'Approved',
      'Completed',
      'Cancelled',
    ];
    if (!status || !allowed.includes(status)) {
      res.status(400).json({ error: 'Invalid booking status.' });
      return;
    }
    booking.status = status;
    booking.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json({ booking });
  });

  app.put('/api/admin/knowledge', requireAdmin, (req, res) => {
    const db = loadDb();
    const { bookingRules, faqs, loanPrograms } = req.body as {
      bookingRules?: string[];
      faqs?: KnowledgeFaq[];
      loanPrograms?: LoanProgram[];
    };
    if (Array.isArray(bookingRules)) {
      db.knowledge.bookingRules = bookingRules
        .filter((r) => typeof r === 'string' && r.trim().length > 0)
        .map((r) => r.trim());
    }
    if (Array.isArray(faqs)) {
      db.knowledge.faqs = faqs
        .filter((f) => f && typeof f.question === 'string' && typeof f.answer === 'string')
        .map((f, idx) => ({
          id: f.id || `faq-${idx + 1}`,
          question: f.question.trim(),
          answer: f.answer.trim(),
        }));
    }
    if (Array.isArray(loanPrograms)) {
      db.loanPrograms = loanPrograms;
    }
    saveDb(db);
    res.json({ knowledge: db.knowledge, loanPrograms: db.loanPrograms });
  });

  // Multilingual Gemini AI Farming Assistant Route
  app.post('/api/chat', async (req: AuthenticatedRequest, res) => {
    const {
      message,
      language,
      farmerHelpMode,
      history,
      imageBase64,
      imageMimeType,
      location,
      lat,
      lon,
    } = req.body as {
      message?: string;
      language?: LanguageCode;
      farmerHelpMode?: boolean;
      history?: Array<{ role: 'user' | 'assistant'; text: string }>;
      imageBase64?: string;
      imageMimeType?: string;
      location?: string;
      lat?: number;
      lon?: number;
    };

    if ((!message || !message.trim()) && !imageBase64) {
      res.status(400).json({ error: 'Please enter a message or attach a crop photograph.' });
      return;
    }

    const validLangs: LanguageCode[] = ['kn', 'en', 'hi', 'te'];
    const selectedLanguage: LanguageCode = validLangs.includes(language as LanguageCode)
      ? (language as LanguageCode)
      : 'en';

    const db = loadDb();
    const user = req.authUser ?? null;
    const userBookings = user
      ? db.bookings.filter((b) => b.userId === user.id)
      : [];
    const userLoans = user
      ? db.farmerLoans.filter((l) => l.userId === user.id)
      : [];
    const userReminders = user
      ? db.reminders.filter((r) => r.userId === user.id)
      : [];
    const userAlerts = user
      ? db.alerts.filter((a) => a.userId === user.id)
      : [];

    const validLat =
      typeof lat === 'number' && Number.isFinite(lat) && lat >= -90 && lat <= 90 ? lat : undefined;
    const validLon =
      typeof lon === 'number' && Number.isFinite(lon) && lon >= -180 && lon <= 180 ? lon : undefined;
    const weather = await fetchWeatherInfo({
      location: (typeof location === 'string' && location.trim()) || user?.village || 'Mandya,IN',
      lat: validLat,
      lon: validLon,
    });
    const weatherSummary =
      weather.connected && weather.current
        ? [
            `Connected for ${weather.location}: ${weather.current.tempC}°C, ${weather.current.condition}, humidity ${weather.current.humidity}%, wind ${weather.current.windKmh} km/h.`,
            weather.forecast && weather.forecast.length > 0
              ? `3-Day Forecast: ${weather.forecast
                  .map(
                    (d) =>
                      `${d.date}: ${d.condition} ${d.tempMinC}-${d.tempMaxC}°C${typeof d.rainProb === 'number' ? ` (rain ${d.rainProb}%)` : ''}`,
                  )
                  .join('; ')}.`
              : '',
            weather.farmingTips && weather.farmingTips.length > 0
              ? `Local Farming Weather Tips: ${weather.farmingTips.join(' ')}`
              : '',
          ]
            .filter(Boolean)
            .join(' ')
        : weather.message;

    try {
      const result = await generateFarmingAssistantReply(
        {
          message: (message ?? 'Please examine this crop photograph.').trim(),
          history: Array.isArray(history) ? history : [],
          imageBase64,
          imageMimeType,
        },
        {
          selectedLanguage,
          farmerHelpMode: Boolean(farmerHelpMode),
          user,
          equipment: db.equipment,
          userBookings,
          loanPrograms: db.loanPrograms,
          userLoans,
          userReminders,
          userAlerts,
          knowledge: db.knowledge,
          weatherSummary,
        },
      );

      res.json(result);
    } catch (err) {
      if (err instanceof GeminiServiceError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      const errMsg = err instanceof Error ? err.message : 'Unable to reach Gemini AI service.';
      const status = errMsg.includes('GEMINI_API_KEY') ? 503 : 500;
      res.status(status).json({ error: errMsg });
    }
  });

  // Location-Based 5-Year Climate & Crop Recommendation Route
  app.post('/api/crop-recommendation', async (req, res) => {
    const body = (req.body ?? {}) as FieldAdvisorInput;
    const validLangs: LanguageCode[] = ['kn', 'en', 'hi', 'te'];
    const language: LanguageCode = validLangs.includes(body.language as LanguageCode)
      ? (body.language as LanguageCode)
      : 'en';

    const hasValidCoords =
      typeof body.lat === 'number' &&
      typeof body.lon === 'number' &&
      Number.isFinite(body.lat) &&
      Number.isFinite(body.lon) &&
      body.lat >= -90 &&
      body.lat <= 90 &&
      body.lon >= -180 &&
      body.lon <= 180;

    const cleanLocationText =
      typeof body.locationText === 'string' ? body.locationText.trim() : '';

    if (!hasValidCoords && !cleanLocationText) {
      res.status(400).json({
        error:
          'Please provide your field location using GPS, map selection, or village/taluk/district name.',
      });
      return;
    }

    try {
      const climate = await fetchFieldClimateAnalysis({
        locationText: cleanLocationText || undefined,
        lat: hasValidCoords ? body.lat : undefined,
        lon: hasValidCoords ? body.lon : undefined,
      });

      const db = loadDb();
      const result = await generateCropRecommendation({
        field: {
          ...body,
          locationText: cleanLocationText || climate.resolvedLocation,
        },
        climate,
        equipment: db.equipment,
        language,
      });

      res.json(result);
    } catch (err) {
      if (err instanceof GeminiServiceError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      const errMsg =
        err instanceof Error ? err.message : 'Unable to generate crop recommendation right now.';
      const status =
        errMsg.includes('GEMINI_API_KEY')
          ? 503
          : errMsg.includes('missing') || errMsg.includes('could not be matched')
            ? 400
            : 500;
      res.status(status).json({ error: errMsg });
    }
  });

  // Vite or static serving
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const hashedAssetsPrefix = `${path.join(distDir, 'assets')}${path.sep}`;
    app.use(
      express.static(distDir, {
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.startsWith(hashedAssetsPrefix)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (path.basename(filePath) === 'index.html') {
            res.setHeader('Cache-Control', 'no-cache');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=3600');
          }
        },
      }),
    );
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      const indexHtml = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`KrishiConnect server listening on http://0.0.0.0:${PORT}`);
  });

  const shutdown = (signal: string): void => {
    console.log(`Received ${signal}, shutting down KrishiConnect server...`);
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => {
      process.exit(1);
    }, 10000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start KrishiConnect server:', err);
  process.exit(1);
});
