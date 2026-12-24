import crypto from 'node:crypto';
import { hashPassword, verifyPassword } from './auth.ts';

export type OtpChannel = 'sms' | 'email';
export type OtpEnvironmentMode = 'demo' | 'production';

interface PendingLocalOtpEntry {
  channel: OtpChannel;
  normalizedTarget: string;
  codeHash: string;
  expiresAt: number;
  attemptsLeft: number;
  lastSentAt: number;
  name?: string;
  village?: string;
  isDemo: boolean;
}

interface PendingTwilioVerifyMeta {
  normalizedTarget: string;
  expiresAt: number;
  attemptsLeft: number;
  lastSentAt: number;
  name?: string;
  village?: string;
}

const pendingLocalOtps = new Map<string, PendingLocalOtpEntry>();
const pendingTwilioMeta = new Map<string, PendingTwilioVerifyMeta>();

// Sliding-window rate limit buckets (key -> epoch ms timestamps)
const requestBuckets = new Map<string, number[]>();
const verifyBuckets = new Map<string, number[]>();

const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const RESEND_COOLDOWN_MS = 45 * 1000; // 45 seconds
const MAX_VERIFY_ATTEMPTS = 5;

const RATE_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_REQUESTS_PER_TARGET = 5;
const MAX_REQUESTS_PER_IP = 10;
const MAX_VERIFY_CALLS_PER_TARGET = 10;

function cleanSecretValue(raw?: string): string {
  if (!raw) return '';
  let value = raw.trim();
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1).trim();
  }
  value = value.replace(/^bearer\s+/i, '').trim();
  return value;
}

/**
 * Resolves active OTP environment mode.
 * Production (NODE_ENV === 'production') ALWAYS enforces production mode —
 * demo OTPs can never be enabled or accepted in production.
 */
export function getOtpEnvironmentMode(): OtpEnvironmentMode {
  if (process.env.NODE_ENV === 'production') {
    return 'production';
  }
  const configured = (process.env.OTP_MODE || 'demo').trim().toLowerCase();
  if (configured === 'production' || configured === 'prod' || configured === 'live') {
    return 'production';
  }
  return 'demo';
}

function getTwilioVerifyConfig(): {
  accountSid: string;
  authToken: string;
  verifyServiceSid: string;
  configured: boolean;
} {
  const accountSid = cleanSecretValue(process.env.TWILIO_ACCOUNT_SID);
  const authToken = cleanSecretValue(process.env.TWILIO_AUTH_TOKEN);
  const verifyServiceSid = cleanSecretValue(process.env.TWILIO_VERIFY_SERVICE_SID);
  return {
    accountSid,
    authToken,
    verifyServiceSid,
    configured: Boolean(accountSid && authToken && verifyServiceSid),
  };
}

function checkRateLimit(
  buckets: Map<string, number[]>,
  key: string,
  maxHits: number,
  windowMs: number,
  recordHit: boolean,
): { allowed: true } | { allowed: false; retryAfterSeconds: number } {
  const now = Date.now();
  const cutoff = now - windowMs;
  const recent = (buckets.get(key) || []).filter((ts) => ts > cutoff);
  if (recent.length >= maxHits) {
    const oldest = recent[0];
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    buckets.set(key, recent);
    return { allowed: false, retryAfterSeconds };
  }
  if (recordHit) {
    recent.push(now);
    buckets.set(key, recent);
  }
  // Opportunistic cleanup for stale keys
  if (buckets.size > 500) {
    for (const [k, list] of buckets.entries()) {
      const pruned = list.filter((ts) => ts > cutoff);
      if (pruned.length === 0) buckets.delete(k);
      else buckets.set(k, pruned);
    }
  }
  return { allowed: true };
}

function collectTwilioFormatIssues(
  accountSid: string,
  authToken: string,
  verifyServiceSid: string,
): string[] {
  const issues: string[] = [];
  if (accountSid.startsWith('SK')) {
    issues.push(
      'TWILIO_ACCOUNT_SID starts with "SK" (that is an API Key SID, not your Account SID starting with "AC")',
    );
  } else if (!accountSid.startsWith('AC')) {
    issues.push('TWILIO_ACCOUNT_SID must start with "AC"');
  }
  if (/\s/.test(accountSid)) {
    issues.push('TWILIO_ACCOUNT_SID contains spaces/line breaks');
  }
  if (accountSid.length !== 34) {
    issues.push(`TWILIO_ACCOUNT_SID is ${accountSid.length} characters long (expected 34)`);
  }
  if (!/^[a-zA-Z0-9]+$/.test(accountSid)) {
    issues.push('TWILIO_ACCOUNT_SID contains unexpected characters');
  }

  if (authToken.startsWith('AC')) {
    issues.push('TWILIO_AUTH_TOKEN starts with "AC" (looks like an Account SID was pasted here)');
  }
  if (/\s/.test(authToken)) {
    issues.push('TWILIO_AUTH_TOKEN contains spaces/line breaks');
  }
  if (authToken.length !== 32) {
    issues.push(`TWILIO_AUTH_TOKEN is ${authToken.length} characters long (expected 32)`);
  }

  if (!verifyServiceSid.startsWith('VA')) {
    issues.push('TWILIO_VERIFY_SERVICE_SID must start with "VA"');
  }
  if (/\s/.test(verifyServiceSid)) {
    issues.push('TWILIO_VERIFY_SERVICE_SID contains spaces/line breaks');
  }
  if (verifyServiceSid.length !== 34) {
    issues.push(
      `TWILIO_VERIFY_SERVICE_SID is ${verifyServiceSid.length} characters long (expected 34)`,
    );
  }
  return issues;
}

export interface OtpProviderStatus {
  mode: OtpEnvironmentMode;
  smsConfigured: boolean;
  emailConfigured: boolean;
  smsProvider: string | null;
  emailProvider: string | null;
  missingSmsKeys: string[];
}

export function getOtpProviderStatus(): OtpProviderStatus {
  const mode = getOtpEnvironmentMode();
  const twilio = getTwilioVerifyConfig();
  const resendReady = Boolean(cleanSecretValue(process.env.RESEND_API_KEY));

  if (mode === 'demo') {
    return {
      mode: 'demo',
      smsConfigured: true,
      emailConfigured: true,
      smsProvider: 'Demo Mode (no real SMS sent)',
      emailProvider: 'Demo Mode (no real email sent)',
      missingSmsKeys: [],
    };
  }

  const missingSmsKeys: string[] = [];
  if (!twilio.accountSid) missingSmsKeys.push('TWILIO_ACCOUNT_SID');
  if (!twilio.authToken) missingSmsKeys.push('TWILIO_AUTH_TOKEN');
  if (!twilio.verifyServiceSid) missingSmsKeys.push('TWILIO_VERIFY_SERVICE_SID');

  return {
    mode: 'production',
    smsConfigured: twilio.configured,
    emailConfigured: resendReady,
    smsProvider: twilio.configured ? 'Twilio Verify' : null,
    emailProvider: resendReady ? 'Resend' : null,
    missingSmsKeys,
  };
}

export function normalizeOtpTarget(channel: OtpChannel, raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (channel === 'email') {
    const email = trimmed.toLowerCase();
    if (email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return null;
    }
    return email;
  }

  // Normalize Indian (+91) mobile numbers first, plus valid E.164 international numbers
  const stripped = trimmed.replace(/[\s\-()]/g, '');
  if (/^\+91[6-9]\d{9}$/.test(stripped)) {
    return stripped;
  }
  const pureDigits = stripped.replace(/\D/g, '');
  if (pureDigits.length === 10 && /^[6-9]\d{9}$/.test(pureDigits)) {
    return `+91${pureDigits}`;
  }
  if (pureDigits.length === 11 && /^0[6-9]\d{9}$/.test(pureDigits)) {
    return `+91${pureDigits.slice(1)}`;
  }
  if (pureDigits.length === 12 && /^91[6-9]\d{9}$/.test(pureDigits)) {
    return `+${pureDigits}`;
  }
  if (/^\+[1-9]\d{9,14}$/.test(stripped)) {
    return stripped;
  }
  return null;
}

export function maskOtpDestination(channel: OtpChannel, target: string): string {
  if (channel === 'email') {
    const [local, domain] = target.split('@');
    if (!domain) return '***';
    const prefix = local.slice(0, Math.min(2, local.length));
    return `${prefix}***@${domain}`;
  }
  if (target.length <= 4) return '****';
  return `${target.slice(0, 3)}****${target.slice(-3)}`;
}

async function sendEmailOtpViaResend(to: string, code: string): Promise<void> {
  const apiKey = cleanSecretValue(process.env.RESEND_API_KEY);
  if (!apiKey) {
    throw new Error('OTP_PROVIDER_MISSING:Email OTP requires RESEND_API_KEY in server secrets.');
  }
  const from =
    cleanSecretValue(process.env.OTP_FROM_EMAIL) || 'KrishiConnect <onboarding@resend.dev>';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject: 'Your KrishiConnect Verification OTP',
        text: `Your KrishiConnect verification code is ${code}. It expires in 5 minutes. Do not share this code with anyone.`,
      }),
    });
    if (!resp.ok) {
      const bodyText = await resp.text().catch(() => '');
      let apiMsg = bodyText.slice(0, 140);
      try {
        const parsed = JSON.parse(bodyText) as { message?: string };
        if (parsed.message) apiMsg = parsed.message;
      } catch {
        // Keep truncated raw text
      }
      const isInvalidKey = /api key is invalid|invalid.*api.*key/i.test(apiMsg);
      let hint = '';
      if (isInvalidKey) {
        const issues: string[] = [];
        if (!apiKey.startsWith('re_')) issues.push('Resend API keys must start with "re_"');
        if (/\s/.test(apiKey)) issues.push('it contains spaces/line breaks');
        if (apiKey.length < 20) issues.push(`it is only ${apiKey.length} characters long`);
        const reason = issues.length > 0 ? ` Detected issue: ${issues.join(', ')}.` : '';
        hint = `${reason} Go to resend.com → API Keys → Create API Key, copy the full "re_..." key, and save it as RESEND_API_KEY in Settings > Secrets.`;
      }
      throw new Error(`Email OTP delivery failed (${resp.status}): ${apiMsg}${hint}`);
    }
  } finally {
    clearTimeout(timer);
  }
}

async function startTwilioVerification(toE164: string): Promise<void> {
  const { accountSid, authToken, verifyServiceSid, configured } = getTwilioVerifyConfig();
  if (!configured) {
    const missing: string[] = [];
    if (!accountSid) missing.push('TWILIO_ACCOUNT_SID');
    if (!authToken) missing.push('TWILIO_AUTH_TOKEN');
    if (!verifyServiceSid) missing.push('TWILIO_VERIFY_SERVICE_SID');
    throw new Error(
      `OTP_PROVIDER_MISSING:Production SMS OTP uses Twilio Verify and requires ${missing.join(', ')} in server secrets.`,
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const params = new URLSearchParams({
      To: toE164,
      Channel: 'sms',
    });
    const authHeader = Buffer.from(`${accountSid}:${authToken}`, 'utf8').toString('base64');
    const resp = await fetch(
      `https://verify.twilio.com/v2/Services/${encodeURIComponent(verifyServiceSid)}/Verifications`,
      {
        method: 'POST',
        signal: controller.signal,
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      },
    );

    const bodyText = await resp.text().catch(() => '');
    let parsed: { status?: string; code?: number; message?: string } = {};
    try {
      parsed = JSON.parse(bodyText) as typeof parsed;
    } catch {
      // keep empty parsed object
    }

    if (!resp.ok) {
      const apiMsg = parsed.message || bodyText.slice(0, 140) || 'Twilio Verify request failed.';
      const twilioCode = typeof parsed.code === 'number' ? parsed.code : undefined;

      if (resp.status === 429 || twilioCode === 20429 || twilioCode === 60203) {
        throw new Error(
          `OTP_RATE_LIMIT:Too many SMS verification requests. Please wait a few minutes and try again.`,
        );
      }

      let hint = '';
      if (resp.status === 401 || twilioCode === 20003) {
        const issues = collectTwilioFormatIssues(accountSid, authToken, verifyServiceSid);
        const reason = issues.length > 0 ? ` Detected issue: ${issues.join('; ')}.` : '';
        hint = `${reason} Go to console.twilio.com → Account Info & Verify → Services to copy TWILIO_ACCOUNT_SID ("AC..."), TWILIO_AUTH_TOKEN, and TWILIO_VERIFY_SERVICE_SID ("VA...").`;
      } else if (twilioCode === 20404) {
        hint =
          ' Verify Service SID not found. Double-check TWILIO_VERIFY_SERVICE_SID ("VA...") in Settings > Secrets.';
      } else if (twilioCode === 60200 || twilioCode === 21211) {
        hint = ' Enter a valid E.164 mobile number including country code (e.g. +919845012345).';
      } else if (twilioCode === 21408) {
        hint =
          ' Enable SMS Geo Permissions for India (+91) in Twilio Console → Verify → Settings → Geo Permissions.';
      } else if (twilioCode === 21608) {
        hint =
          ' On a Twilio trial account, verify the recipient phone number in Twilio Console → Phone Numbers → Verified Caller IDs.';
      }

      throw new Error(
        `Twilio Verify SMS delivery failed (${resp.status})${twilioCode ? ` [code ${twilioCode}]` : ''}: ${apiMsg}${hint}`,
      );
    }

    if (parsed.status !== 'pending' && parsed.status !== 'approved') {
      throw new Error('Twilio Verify did not accept the SMS verification request.');
    }
  } finally {
    clearTimeout(timer);
  }
}

async function checkTwilioVerification(
  toE164: string,
  code: string,
): Promise<{ ok: true } | { ok: false; error: string; statusCode: number }> {
  const { accountSid, authToken, verifyServiceSid, configured } = getTwilioVerifyConfig();
  if (!configured) {
    return {
      ok: false,
      statusCode: 503,
      error: 'Twilio Verify is not configured on the server.',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const params = new URLSearchParams({
      To: toE164,
      Code: code,
    });
    const authHeader = Buffer.from(`${accountSid}:${authToken}`, 'utf8').toString('base64');
    const resp = await fetch(
      `https://verify.twilio.com/v2/Services/${encodeURIComponent(verifyServiceSid)}/VerificationCheck`,
      {
        method: 'POST',
        signal: controller.signal,
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      },
    );

    const bodyText = await resp.text().catch(() => '');
    let parsed: { status?: string; code?: number; message?: string; valid?: boolean } = {};
    try {
      parsed = JSON.parse(bodyText) as typeof parsed;
    } catch {
      // keep empty
    }

    if (!resp.ok) {
      const twilioCode = typeof parsed.code === 'number' ? parsed.code : undefined;
      if (resp.status === 404 || twilioCode === 20404) {
        return {
          ok: false,
          statusCode: 400,
          error: 'This OTP has expired or was not found. Please request a new OTP.',
        };
      }
      if (resp.status === 429 || twilioCode === 20429 || twilioCode === 60203) {
        return {
          ok: false,
          statusCode: 429,
          error: 'Too many invalid attempts. Please request a new OTP later.',
        };
      }
      if (resp.status === 401 || twilioCode === 20003) {
        return {
          ok: false,
          statusCode: 502,
          error:
            'Twilio Verify authentication failed. Check TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_VERIFY_SERVICE_SID in Settings > Secrets.',
        };
      }
      return {
        ok: false,
        statusCode: 502,
        error: parsed.message || 'Unable to verify OTP with Twilio Verify right now.',
      };
    }

    if (parsed.status === 'approved' && parsed.valid !== false) {
      return { ok: true };
    }
    return { ok: false, statusCode: 401, error: 'Incorrect OTP code.' };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return {
        ok: false,
        statusCode: 504,
        error: 'OTP verification timed out. Please try again.',
      };
    }
    return {
      ok: false,
      statusCode: 502,
      error: 'Could not reach Twilio Verify service. Please try again.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function issueAndSendOtp(input: {
  channel: OtpChannel;
  normalizedTarget: string;
  clientIp?: string;
  name?: string;
  village?: string;
}): Promise<{
  mode: OtpEnvironmentMode;
  expiresInSeconds: number;
  cooldownSeconds: number;
  maskedDestination: string;
  demoCode?: string;
}> {
  const mode = getOtpEnvironmentMode();
  const key = `${input.channel}:${input.normalizedTarget}`;
  const now = Date.now();

  // Per-target resend cooldown
  const existingLocal = pendingLocalOtps.get(key);
  const existingTwilio = pendingTwilioMeta.get(key);
  const lastSentAt = Math.max(existingLocal?.lastSentAt ?? 0, existingTwilio?.lastSentAt ?? 0);
  if (lastSentAt > 0 && now - lastSentAt < RESEND_COOLDOWN_MS) {
    const waitSec = Math.ceil((RESEND_COOLDOWN_MS - (now - lastSentAt)) / 1000);
    throw new Error(`OTP_COOLDOWN:Please wait ${waitSec} seconds before requesting another OTP.`);
  }

  // Sliding-window rate limiting (per destination & per IP)
  const targetLimit = checkRateLimit(
    requestBuckets,
    `target:${key}`,
    MAX_REQUESTS_PER_TARGET,
    RATE_WINDOW_MS,
    false,
  );
  if (!targetLimit.allowed) {
    throw new Error(
      `OTP_RATE_LIMIT:Too many OTP requests for this ${input.channel === 'sms' ? 'number' : 'email'}. Try again in ${Math.ceil(targetLimit.retryAfterSeconds / 60)} minute(s).`,
    );
  }

  const ipKey = `ip:${(input.clientIp || 'unknown').trim()}`;
  const ipLimit = checkRateLimit(
    requestBuckets,
    ipKey,
    MAX_REQUESTS_PER_IP,
    RATE_WINDOW_MS,
    false,
  );
  if (!ipLimit.allowed) {
    throw new Error(
      `OTP_RATE_LIMIT:Too many OTP requests from this network. Try again in ${Math.ceil(ipLimit.retryAfterSeconds / 60)} minute(s).`,
    );
  }

  // Record rate-limit hit before external call to prevent request floods
  checkRateLimit(requestBuckets, `target:${key}`, MAX_REQUESTS_PER_TARGET, RATE_WINDOW_MS, true);
  checkRateLimit(requestBuckets, ipKey, MAX_REQUESTS_PER_IP, RATE_WINDOW_MS, true);

  // ---- DEMO / DEVELOPMENT MODE (never reachable when NODE_ENV === 'production') ----
  if (mode === 'demo' && process.env.NODE_ENV !== 'production') {
    const demoCode = String(crypto.randomInt(100000, 1000000));
    pendingTwilioMeta.delete(key);
    pendingLocalOtps.set(key, {
      channel: input.channel,
      normalizedTarget: input.normalizedTarget,
      codeHash: hashPassword(demoCode),
      expiresAt: now + OTP_TTL_MS,
      attemptsLeft: MAX_VERIFY_ATTEMPTS,
      lastSentAt: now,
      name: input.name?.trim().slice(0, 120),
      village: input.village?.trim().slice(0, 120),
      isDemo: true,
    });
    cleanupExpiredEntries(now);
    return {
      mode: 'demo',
      expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
      cooldownSeconds: Math.floor(RESEND_COOLDOWN_MS / 1000),
      maskedDestination: maskOtpDestination(input.channel, input.normalizedTarget),
      demoCode,
    };
  }

  // ---- PRODUCTION MODE ----
  if (input.channel === 'sms') {
    await startTwilioVerification(input.normalizedTarget);
    pendingLocalOtps.delete(key);
    pendingTwilioMeta.set(key, {
      normalizedTarget: input.normalizedTarget,
      expiresAt: now + OTP_TTL_MS,
      attemptsLeft: MAX_VERIFY_ATTEMPTS,
      lastSentAt: now,
      name: input.name?.trim().slice(0, 120),
      village: input.village?.trim().slice(0, 120),
    });
    cleanupExpiredEntries(now);
    return {
      mode: 'production',
      expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
      cooldownSeconds: Math.floor(RESEND_COOLDOWN_MS / 1000),
      maskedDestination: maskOtpDestination(input.channel, input.normalizedTarget),
    };
  }

  // Email OTP in production mode via Resend
  const code = String(crypto.randomInt(100000, 1000000));
  await sendEmailOtpViaResend(input.normalizedTarget, code);
  pendingLocalOtps.set(key, {
    channel: input.channel,
    normalizedTarget: input.normalizedTarget,
    codeHash: hashPassword(code),
    expiresAt: now + OTP_TTL_MS,
    attemptsLeft: MAX_VERIFY_ATTEMPTS,
    lastSentAt: now,
    name: input.name?.trim().slice(0, 120),
    village: input.village?.trim().slice(0, 120),
    isDemo: false,
  });
  cleanupExpiredEntries(now);
  return {
    mode: 'production',
    expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
    cooldownSeconds: Math.floor(RESEND_COOLDOWN_MS / 1000),
    maskedDestination: maskOtpDestination(input.channel, input.normalizedTarget),
  };
}

function cleanupExpiredEntries(now: number): void {
  for (const [k, entry] of pendingLocalOtps.entries()) {
    if (entry.expiresAt < now) pendingLocalOtps.delete(k);
  }
  for (const [k, meta] of pendingTwilioMeta.entries()) {
    if (meta.expiresAt < now) pendingTwilioMeta.delete(k);
  }
}

export async function consumeAndVerifyOtp(
  channel: OtpChannel,
  normalizedTarget: string,
  submittedCode: string,
): Promise<
  | { ok: true; mode: OtpEnvironmentMode; name?: string; village?: string; verifiedByProvider: boolean }
  | { ok: false; error: string; statusCode: number }
> {
  const mode = getOtpEnvironmentMode();
  const key = `${channel}:${normalizedTarget}`;
  const cleanCode = submittedCode.trim();

  // Rate limit verify calls per destination
  const verifyRate = checkRateLimit(
    verifyBuckets,
    `verify:${key}`,
    MAX_VERIFY_CALLS_PER_TARGET,
    RATE_WINDOW_MS,
    true,
  );
  if (!verifyRate.allowed) {
    return {
      ok: false,
      statusCode: 429,
      error: `Too many verification attempts. Please wait ${Math.ceil(verifyRate.retryAfterSeconds / 60)} minute(s) and request a new OTP.`,
    };
  }

  if (!/^\d{6}$/.test(cleanCode)) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Enter a valid 6-digit OTP code.',
    };
  }

  // ---- PRODUCTION SMS: Twilio Verify (server-side check, NEVER accepts demo entries) ----
  if (mode === 'production' && channel === 'sms') {
    const meta = pendingTwilioMeta.get(key);
    if (!meta) {
      return {
        ok: false,
        statusCode: 400,
        error: 'No active OTP found. Please request a new OTP.',
      };
    }
    if (Date.now() > meta.expiresAt) {
      pendingTwilioMeta.delete(key);
      return {
        ok: false,
        statusCode: 400,
        error: 'This OTP has expired. Please request a new OTP.',
      };
    }
    if (meta.attemptsLeft <= 0) {
      pendingTwilioMeta.delete(key);
      return {
        ok: false,
        statusCode: 429,
        error: 'Too many invalid attempts. Please request a new OTP.',
      };
    }

    const check = await checkTwilioVerification(normalizedTarget, cleanCode);
    if (!check.ok) {
      if (check.statusCode === 401) {
        meta.attemptsLeft -= 1;
        if (meta.attemptsLeft <= 0) {
          pendingTwilioMeta.delete(key);
          return {
            ok: false,
            statusCode: 429,
            error: 'Too many invalid attempts. Please request a new OTP.',
          };
        }
        return {
          ok: false,
          statusCode: 401,
          error: `Incorrect OTP. ${meta.attemptsLeft} attempt(s) remaining.`,
        };
      }
      if (check.statusCode === 400 || check.statusCode === 429) {
        pendingTwilioMeta.delete(key);
      }
      return check;
    }

    pendingTwilioMeta.delete(key);
    return {
      ok: true,
      mode: 'production',
      name: meta.name,
      village: meta.village,
      verifiedByProvider: true,
    };
  }

  // ---- LOCAL OTP (Demo mode OR Production Resend Email OTP) ----
  const entry = pendingLocalOtps.get(key);
  if (!entry) {
    return {
      ok: false,
      statusCode: 400,
      error: 'No active OTP found. Please request a new OTP.',
    };
  }

  // Extra hard guard: demo OTP entries can NEVER be accepted in production
  if (entry.isDemo && (mode === 'production' || process.env.NODE_ENV === 'production')) {
    pendingLocalOtps.delete(key);
    return {
      ok: false,
      statusCode: 403,
      error: 'Demo OTPs are disabled in production. Please use real verification.',
    };
  }

  if (Date.now() > entry.expiresAt) {
    pendingLocalOtps.delete(key);
    return {
      ok: false,
      statusCode: 400,
      error: 'This OTP has expired. Please request a new OTP.',
    };
  }
  if (entry.attemptsLeft <= 0) {
    pendingLocalOtps.delete(key);
    return {
      ok: false,
      statusCode: 429,
      error: 'Too many invalid attempts. Please request a new OTP.',
    };
  }

  const valid = verifyPassword(cleanCode, entry.codeHash);
  if (!valid) {
    entry.attemptsLeft -= 1;
    if (entry.attemptsLeft <= 0) {
      pendingLocalOtps.delete(key);
      return {
        ok: false,
        statusCode: 429,
        error: 'Too many invalid attempts. Please request a new OTP.',
      };
    }
    return {
      ok: false,
      statusCode: 401,
      error: `Incorrect OTP. ${entry.attemptsLeft} attempt(s) remaining.`,
    };
  }

  pendingLocalOtps.delete(key);
  return {
    ok: true,
    mode: entry.isDemo ? 'demo' : 'production',
    name: entry.name,
    village: entry.village,
    verifiedByProvider: !entry.isDemo,
  };
}
