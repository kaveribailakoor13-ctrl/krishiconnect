import React, { useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import { Cloud, KeyRound, Mail, Phone, ShieldCheck, Sprout, Tractor, UserCheck, X } from 'lucide-react';
import { auth, googleProvider } from '../firebase.ts';
import {
  ensureFirebaseUserProfile,
  savePendingSignupMeta,
} from '../services/firestoreService.ts';
import type { UserPublic } from '../types.ts';
import { api, setAuthToken } from '../utils/api.ts';

function formatFirebaseAuthError(err: unknown, fallback: string): string {
  const code =
    err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
      ? (err as { code: string }).code
      : '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Please sign in instead.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return 'Invalid email or password. Please check your details and try again.';
    case 'auth/weak-password':
      return 'Password is too weak. Please use at least 6 characters.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in Firebase Console (Authentication → Sign-in method → Email/Password).';
    case 'auth/network-request-failed':
      return 'Network error while reaching Firebase Authentication. Check your internet connection.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completing.';
    default: {
      const raw = err instanceof Error ? err.message : fallback;
      try {
        const parsed = JSON.parse(raw) as { error?: string };
        if (parsed && typeof parsed.error === 'string') {
          return parsed.error.toLowerCase().includes('permission')
            ? 'Unable to sync your Firebase profile right now. Please ensure your email is verified and try again.'
            : parsed.error;
        }
      } catch {
        // Keep raw message
      }
      return raw || fallback;
    }
  }
}

interface AuthModalProps {
  isOpen: boolean;
  initialTab?: 'farmer' | 'admin';
  contextMessage?: string | null;
  onClose: () => void;
  onAuthenticated: (user: UserPublic) => void;
}

interface OtpStatus {
  mode: 'demo' | 'production';
  smsConfigured: boolean;
  emailConfigured: boolean;
  smsProvider: string | null;
  emailProvider: string | null;
  missingSmsKeys?: string[];
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  initialTab = 'farmer',
  contextMessage = null,
  onClose,
  onAuthenticated,
}) => {
  const [tab, setTab] = useState<'farmer' | 'admin'>(initialTab);
  const [farmerMode, setFarmerMode] = useState<'otp' | 'login' | 'register'>('otp');
  const [authMethodProvider, setAuthMethodProvider] = useState<'firebase' | 'local'>('firebase');
  const [accountRole, setAccountRole] = useState<'farmer' | 'equipment_owner'>('farmer');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [village, setVillage] = useState('');
  const [password, setPassword] = useState('');
  const [pendingVerifyUser, setPendingVerifyUser] = useState<FirebaseUser | null>(null);

  // OTP state
  const [otpChannel, setOtpChannel] = useState<'sms' | 'email'>('sms');
  const [otpIdentifier, setOtpIdentifier] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [maskedDestination, setMaskedDestination] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [otpStatus, setOtpStatus] = useState<OtpStatus | null>(null);
  const [demoOtpPreview, setDemoOtpPreview] = useState<string | null>(null);

  const [adminStatus, setAdminStatus] = useState<{ envConfigured: boolean; claimed: boolean } | null>(
    null,
  );
  const [adminPasscode, setAdminPasscode] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    setTab(initialTab);
    setError(null);
    setInfoMsg(null);
    setPendingVerifyUser(null);
  }, [initialTab, isOpen]);

  useEffect(() => {
    if (!isOpen || tab !== 'admin') return;
    api
      .getAdminStatus()
      .then(setAdminStatus)
      .catch(() => setAdminStatus(null));
  }, [isOpen, tab]);

  useEffect(() => {
    if (!isOpen || tab !== 'farmer') return;
    api
      .getOtpStatus()
      .then(setOtpStatus)
      .catch(() => setOtpStatus(null));
  }, [isOpen, tab]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  if (!isOpen) return null;

  const resetOtpStep = () => {
    setOtpSent(false);
    setOtpCode('');
    setMaskedDestination('');
    setDemoOtpPreview(null);
    setInfoMsg(null);
    setError(null);
  };

  const handleRequestOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const res = await api.requestOtp({
        channel: otpChannel,
        identifier: otpIdentifier.trim(),
        name: name.trim() || undefined,
        village: village.trim() || undefined,
      });
      setOtpSent(true);
      setMaskedDestination(res.maskedDestination);
      setResendCooldown(res.cooldownSeconds || 45);
      if (res.mode === 'demo' && res.demoCode) {
        setDemoOtpPreview(res.demoCode);
        setInfoMsg(
          `DEMO MODE: Test OTP generated for ${res.maskedDestination}. No real SMS or email was sent. Expires in ${Math.round(res.expiresInSeconds / 60)} minutes.`,
        );
      } else {
        setDemoOtpPreview(null);
        setInfoMsg(
          `A 6-digit verification code was sent to ${res.maskedDestination}. It expires in ${Math.round(res.expiresInSeconds / 60)} minutes.`,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send OTP right now.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const res = await api.verifyOtp({
        channel: otpChannel,
        identifier: otpIdentifier.trim(),
        otp: otpCode.trim(),
        name: name.trim() || undefined,
        village: village.trim() || undefined,
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OTP verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleFarmerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      if (authMethodProvider === 'local') {
        const res =
          farmerMode === 'login'
            ? await api.loginFarmer({ phone, password })
            : await api.registerFarmer({ name, phone, village, password });
        setAuthToken(res.token);
        onAuthenticated(res.user);
        onClose();
        return;
      }

      const cleanEmail = email.trim().toLowerCase();
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        setError('Please enter a valid email address.');
        return;
      }
      if (password.length < 6) {
        setError('Password must be at least 6 characters long.');
        return;
      }

      if (farmerMode === 'register') {
        const cleanName = name.trim();
        const cleanVillage = village.trim();
        if (!cleanName) {
          setError('Please enter your full name.');
          return;
        }
        if (!cleanVillage) {
          setError('Please enter your village or taluk.');
          return;
        }
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        savePendingSignupMeta(cred.user.uid, {
          displayName: cleanName,
          village: cleanVillage,
          phone: phone.trim(),
          role: accountRole,
        });
        await updateProfile(cred.user, { displayName: cleanName }).catch(() => undefined);
        await sendEmailVerification(cred.user).catch(() => undefined);
        setAuthToken(null);
        setPendingVerifyUser(cred.user);
        setInfoMsg(
          `Account created! We sent a verification link to ${cleanEmail}. Verify your email, then click "I've Verified My Email" below to submit your registration for Admin approval.`,
        );
        return;
      }

      // Firebase Email/Password Login
      const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
      setAuthToken(null);
      if (!cred.user.emailVerified) {
        setPendingVerifyUser(cred.user);
        setInfoMsg(
          `Please verify ${cleanEmail} using the link in your inbox before accessing KrishiConnect services.`,
        );
        return;
      }
      const profile = await ensureFirebaseUserProfile(cred.user);
      onAuthenticated(profile);
      onClose();
    } catch (err) {
      setError(
        authMethodProvider === 'firebase'
          ? formatFirebaseAuthError(err, 'Authentication failed.')
          : err instanceof Error
            ? err.message
            : 'Authentication failed.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCheckEmailVerified = async () => {
    const target = pendingVerifyUser ?? auth.currentUser;
    if (!target) return;
    setError(null);
    setLoading(true);
    try {
      await target.reload();
      await target.getIdToken(true);
      const refreshed = auth.currentUser ?? target;
      if (!refreshed.emailVerified) {
        setError(
          'Your email is not verified yet. Please click the verification link in your inbox (check spam too) and try again.',
        );
        return;
      }
      setAuthToken(null);
      const profile = await ensureFirebaseUserProfile(refreshed);
      setPendingVerifyUser(null);
      onAuthenticated(profile);
      onClose();
    } catch (err) {
      setError(formatFirebaseAuthError(err, 'Could not verify email status right now.'));
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    const target = pendingVerifyUser ?? auth.currentUser;
    if (!target) return;
    setError(null);
    setLoading(true);
    try {
      await sendEmailVerification(target);
      setInfoMsg(`Verification email resent to ${target.email}. Please check your inbox and spam folder.`);
    } catch (err) {
      setError(formatFirebaseAuthError(err, 'Could not resend verification email.'));
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Enter your registered email address first, then click Forgot password.');
      return;
    }
    setError(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      setInfoMsg(`Password reset instructions sent to ${cleanEmail}.`);
    } catch (err) {
      setError(formatFirebaseAuthError(err, 'Could not send password reset email.'));
    } finally {
      setLoading(false);
    }
  };

  const handleDemoFarmer = async () => {
    setError(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const res = await api.loginDemoFarmer();
      setAuthToken(res.token);
      onAuthenticated(res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign into demo farmer account.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      setAuthToken(null);
      const profile = await ensureFirebaseUserProfile(result.user);
      onAuthenticated(profile);
      onClose();
    } catch (err) {
      setError(formatFirebaseAuthError(err, 'Google sign-in failed.'));
    } finally {
      setLoading(false);
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const needsClaim = adminStatus && !adminStatus.claimed;
      const res = needsClaim
        ? await api.claimAdmin(adminPasscode)
        : await api.adminLogin(adminPasscode);
      setAuthToken(res.token);
      onAuthenticated(res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleFirebaseAdminEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, adminEmail.trim().toLowerCase(), adminPassword);
      setAuthToken(null);
      const profile = await ensureFirebaseUserProfile(cred.user);
      if (profile.role !== 'admin') {
        setError('This Firebase account does not have administrator privileges.');
        return;
      }
      onAuthenticated(profile);
      onClose();
    } catch (err) {
      setError(formatFirebaseAuthError(err, 'Firebase admin sign-in failed.'));
    } finally {
      setLoading(false);
    }
  };

  const channelConfigured =
    otpChannel === 'sms' ? otpStatus?.smsConfigured : otpStatus?.emailConfigured;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2">
            <Sprout className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            <h2 id="auth-modal-title" className="text-lg font-semibold text-slate-900">
              KrishiConnect Account
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-emerald-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-6 pt-4">
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setTab('farmer');
                setError(null);
                setInfoMsg(null);
              }}
              className={`rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                tab === 'farmer'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Farmer / User
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('admin');
                setError(null);
                setInfoMsg(null);
              }}
              className={`rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                tab === 'admin'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Hub Admin
            </button>
          </div>
        </div>

        <div className="p-6">
          {contextMessage && tab === 'farmer' && (
            <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-950">
              {contextMessage}
            </div>
          )}
          {error && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {error}
            </div>
          )}
          {infoMsg && (
            <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
              {infoMsg}
            </div>
          )}

          {tab === 'farmer' ? (
            <div className="space-y-4">
              {/* Mode selector */}
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1 text-xs font-medium">
                {(
                  [
                    ['otp', 'OTP Login'],
                    ['login', 'Password'],
                    ['register', 'Register'],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => {
                      setFarmerMode(mode);
                      setError(null);
                      setInfoMsg(null);
                    }}
                    className={`rounded-md px-2 py-1.5 transition-colors whitespace-nowrap ${
                      farmerMode === mode
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {farmerMode === 'otp' ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={otpSent}
                      onClick={() => {
                        setOtpChannel('sms');
                        setOtpIdentifier('');
                        setError(null);
                      }}
                      className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                        otpChannel === 'sms'
                          ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      } disabled:opacity-60`}
                    >
                      <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                      Mobile SMS
                    </button>
                    <button
                      type="button"
                      disabled={otpSent}
                      onClick={() => {
                        setOtpChannel('email');
                        setOtpIdentifier('');
                        setError(null);
                      }}
                      className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                        otpChannel === 'email'
                          ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      } disabled:opacity-60`}
                    >
                      <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                      Email OTP
                    </button>
                  </div>

                  {otpStatus?.mode === 'demo' && (
                    <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2.5 text-xs leading-relaxed text-sky-900">
                      <span className="font-semibold">DEMO / DEVELOPMENT MODE:</span> Safe test OTP
                      flow for demonstrations. No real SMS or email is sent, and demo codes are
                      never accepted in production.
                    </div>
                  )}

                  {otpStatus?.mode === 'production' && !channelConfigured && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-900">
                      {otpChannel === 'sms'
                        ? `Production SMS OTP uses Twilio Verify. Configure ${
                            otpStatus.missingSmsKeys?.length
                              ? otpStatus.missingSmsKeys.join(', ')
                              : 'TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_VERIFY_SERVICE_SID'
                          } in server environment secrets.`
                        : 'Production Email OTP requires RESEND_API_KEY and OTP_FROM_EMAIL in server environment secrets.'}
                    </div>
                  )}

                  {!otpSent ? (
                    <form onSubmit={handleRequestOtp} className="space-y-3">
                      <div>
                        <label className="block text-sm font-medium text-slate-700">
                          {otpChannel === 'sms' ? 'Indian Mobile Number (+91)' : 'Email Address'}
                        </label>
                        {otpChannel === 'sms' ? (
                          <div className="mt-1 flex items-center rounded-lg border border-slate-300 bg-white focus-within:border-emerald-700">
                            <span className="select-none border-r border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-700 rounded-l-lg">
                              +91
                            </span>
                            <input
                              type="tel"
                              required
                              inputMode="numeric"
                              value={otpIdentifier}
                              onChange={(e) => setOtpIdentifier(e.target.value)}
                              placeholder="10-digit mobile (e.g. 9845012345)"
                              className="w-full rounded-r-lg px-3 py-2 text-sm focus:outline-none"
                            />
                          </div>
                        ) : (
                          <input
                            type="email"
                            required
                            value={otpIdentifier}
                            onChange={(e) => setOtpIdentifier(e.target.value)}
                            placeholder="e.g. farmer@gmail.com"
                            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                          />
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-xs font-medium text-slate-600">
                            Full Name (optional)
                          </label>
                          <input
                            type="text"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="For new users"
                            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-emerald-700 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600">
                            Village / Taluk (optional)
                          </label>
                          <input
                            type="text"
                            value={village}
                            onChange={(e) => setVillage(e.target.value)}
                            placeholder="e.g. Mandya"
                            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-emerald-700 focus:outline-none"
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={loading || !otpIdentifier.trim()}
                        className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                      >
                        <KeyRound className="h-4 w-4" aria-hidden="true" />
                        {loading ? 'Sending OTP...' : `Send ${otpChannel === 'sms' ? 'SMS' : 'Email'} OTP`}
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleVerifyOtp} className="space-y-3">
                      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                        {demoOtpPreview ? (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span>
                              Demo test code for{' '}
                              <span className="font-semibold text-slate-900">
                                {maskedDestination}
                              </span>
                              :{' '}
                              <span className="font-mono text-sm font-bold tracking-wider text-sky-800">
                                {demoOtpPreview}
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={() => setOtpCode(demoOtpPreview)}
                              className="font-semibold text-emerald-700 hover:underline"
                            >
                              Fill code
                            </button>
                          </div>
                        ) : (
                          <>
                            Enter the 6-digit code sent to{' '}
                            <span className="font-semibold text-slate-900">{maskedDestination}</span>
                          </>
                        )}
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-slate-700">
                          6-Digit OTP Code
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          required
                          maxLength={6}
                          pattern="[0-9]{6}"
                          value={otpCode}
                          onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder="000000"
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-center font-mono text-lg font-semibold tracking-[0.4em] focus:border-emerald-700 focus:outline-none"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={loading || otpCode.length !== 6}
                        className="w-full rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                      >
                        {loading ? 'Verifying...' : 'Verify OTP & Sign In'}
                      </button>

                      <div className="flex items-center justify-between text-xs">
                        <button
                          type="button"
                          onClick={resetOtpStep}
                          className="font-medium text-slate-600 hover:text-slate-900 hover:underline"
                        >
                          Change {otpChannel === 'sms' ? 'number' : 'email'}
                        </button>
                        <button
                          type="button"
                          disabled={loading || resendCooldown > 0}
                          onClick={() => void handleRequestOtp()}
                          className="font-semibold text-emerald-700 hover:underline disabled:text-slate-400"
                        >
                          {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend OTP'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              ) : pendingVerifyUser ? (
                <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-sm text-emerald-950">
                  <div className="font-semibold">Verify Your Email Address</div>
                  <p className="text-xs leading-relaxed text-emerald-900">
                    A verification link has been sent to{' '}
                    <span className="font-semibold">{pendingVerifyUser.email}</span>. Once you click
                    the link in your email, return here to complete your registration. New accounts
                    enter <span className="font-semibold">Pending Admin Approval</span> before booking
                    or listing equipment.
                  </p>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleCheckEmailVerified}
                    className="w-full rounded-lg bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                  >
                    {loading ? 'Checking...' : "I've Verified My Email — Continue"}
                  </button>
                  <div className="flex items-center justify-between text-xs">
                    <button
                      type="button"
                      disabled={loading}
                      onClick={handleResendVerification}
                      className="font-semibold text-emerald-800 hover:underline disabled:opacity-50"
                    >
                      Resend verification email
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingVerifyUser(null);
                        setError(null);
                        setInfoMsg(null);
                      }}
                      className="text-slate-600 hover:underline"
                    >
                      Use another account
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleFarmerSubmit} className="space-y-3">
                  <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs">
                    <span className="font-medium text-slate-600">
                      {authMethodProvider === 'firebase'
                        ? 'Firebase Cloud (Email & Password)'
                        : 'Local Mobile Account'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMethodProvider((p) => (p === 'firebase' ? 'local' : 'firebase'));
                        setError(null);
                        setInfoMsg(null);
                      }}
                      className="font-semibold text-emerald-700 hover:underline"
                    >
                      {authMethodProvider === 'firebase' ? 'Use Mobile Phone' : 'Use Email (Cloud)'}
                    </button>
                  </div>

                  {farmerMode === 'register' && (
                    <>
                      {authMethodProvider === 'firebase' && (
                        <div>
                          <label className="block text-xs font-medium text-slate-700">
                            Account Type
                          </label>
                          <div className="mt-1 grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => setAccountRole('farmer')}
                              className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                                accountRole === 'farmer'
                                  ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              <Sprout className="h-3.5 w-3.5" aria-hidden="true" />
                              Farmer
                            </button>
                            <button
                              type="button"
                              onClick={() => setAccountRole('equipment_owner')}
                              className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                                accountRole === 'equipment_owner'
                                  ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              <Tractor className="h-3.5 w-3.5" aria-hidden="true" />
                              Equipment Owner
                            </button>
                          </div>
                        </div>
                      )}

                      <div>
                        <label className="block text-sm font-medium text-slate-700">Full Name</label>
                        <input
                          type="text"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="e.g. Basavaraj Patil"
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-slate-700">
                          Village / Taluk
                        </label>
                        <input
                          type="text"
                          required
                          value={village}
                          onChange={(e) => setVillage(e.target.value)}
                          placeholder="e.g. Mandya"
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                        />
                      </div>
                    </>
                  )}

                  {authMethodProvider === 'firebase' ? (
                    <>
                      <div>
                        <label className="block text-sm font-medium text-slate-700">
                          Email Address
                        </label>
                        <input
                          type="email"
                          required
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="farmer@example.com"
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                        />
                      </div>
                      {farmerMode === 'register' && (
                        <div>
                          <label className="block text-sm font-medium text-slate-700">
                            Mobile Number (optional)
                          </label>
                          <input
                            type="tel"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="10-digit mobile number"
                            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                          />
                        </div>
                      )}
                    </>
                  ) : (
                    <div>
                      <label className="block text-sm font-medium text-slate-700">Mobile Number</label>
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="10-digit mobile number"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                      />
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between">
                      <label className="block text-sm font-medium text-slate-700">Password</label>
                      {authMethodProvider === 'firebase' && farmerMode === 'login' && (
                        <button
                          type="button"
                          onClick={handleForgotPassword}
                          className="text-xs font-medium text-emerald-700 hover:underline"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <input
                      type="password"
                      required
                      autoComplete={farmerMode === 'register' ? 'new-password' : 'current-password'}
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                    />
                  </div>

                  {authMethodProvider === 'firebase' && farmerMode === 'register' && (
                    <p className="text-xs leading-relaxed text-slate-500">
                      New accounts are created with <span className="font-medium">Pending Approval</span> status until verified by the KrishiConnect Hub Admin.
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-lg border border-slate-900 bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                  >
                    {loading
                      ? 'Please wait...'
                      : farmerMode === 'login'
                        ? authMethodProvider === 'firebase'
                          ? 'Sign In with Email'
                          : 'Sign In'
                        : authMethodProvider === 'firebase'
                          ? `Register as ${accountRole === 'equipment_owner' ? 'Equipment Owner' : 'Farmer'}`
                          : 'Create Farmer Account'}
                  </button>
                </form>
              )}

              <div className="relative flex items-center py-1">
                <div className="grow border-t border-slate-200" />
                <span className="mx-3 text-xs font-medium text-slate-500">or quick access</span>
                <div className="grow border-t border-slate-200" />
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleSignIn}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 shadow-sm hover:bg-slate-50 disabled:opacity-60"
              >
                <Cloud className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                Continue with Google (Firebase Cloud)
              </button>

              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3.5">
                <p className="text-xs font-semibold text-emerald-950">Quick Demo Farmer Preview</p>
                <p className="mt-0.5 text-xs text-emerald-800">
                  Preview bookings, repayment schedules, and reminders as Ramesh Gowda (Mandya).
                </p>
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleDemoFarmer}
                  className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-lg border border-emerald-700 bg-white px-4 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-60"
                >
                  <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Continue as Demo Farmer
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <form onSubmit={handleAdminSubmit} className="space-y-4">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
                  <div className="flex items-center gap-2 font-semibold text-slate-900">
                    <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                    {adminStatus && !adminStatus.claimed
                      ? 'First-Run Admin Setup'
                      : 'Hub Administrator Sign In'}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    {adminStatus && !adminStatus.claimed
                      ? 'No admin passcode is configured yet. Set the initial Hub Admin passcode below (stored securely on the server) to manage equipment, bookings, users, and AI knowledge.'
                      : 'Enter your Hub Administrator passcode (configured via ADMIN_PASSCODE in Settings > Secrets) for local hub overview & OTP logs.'}
                  </p>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    {adminStatus && !adminStatus.claimed ? 'Create Admin Passcode' : 'Admin Passcode'}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={adminPasscode}
                    onChange={(e) => setAdminPasscode(e.target.value)}
                    placeholder="Enter admin passcode"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  {adminStatus && !adminStatus.claimed
                    ? 'Claim Admin Access & Sign In'
                    : 'Sign In with Hub Passcode'}
                </button>
              </form>

              <div className="relative flex items-center py-0.5">
                <div className="grow border-t border-slate-200" />
                <span className="mx-3 text-xs font-medium text-slate-500">or Firebase Cloud Admin</span>
                <div className="grow border-t border-slate-200" />
              </div>

              <form onSubmit={handleFirebaseAdminEmailLogin} className="space-y-2.5">
                <input
                  type="email"
                  required
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  placeholder="Admin email address"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-emerald-700 focus:outline-none"
                />
                <input
                  type="password"
                  required
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="Admin password"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-emerald-700 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-lg border border-slate-900 bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  Sign In as Firebase Admin
                </button>
              </form>

              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleSignIn}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-60"
              >
                <Cloud className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                Sign In with Admin Google Account
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
