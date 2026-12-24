import React from 'react';
import { motion, useReducedMotion } from 'motion/react';

/**
 * Minimal AI Leaf Emblem used on the floating launcher and assistant header.
 */
export const AiLeafLogo: React.FC<{
  className?: string;
  animateGlow?: boolean;
}> = ({ className = 'h-6 w-6', animateGlow = false }) => {
  const prefersReduced = useReducedMotion();
  const shouldAnimate = animateGlow && !prefersReduced;

  return (
    <motion.svg
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
      animate={shouldAnimate ? { scale: [1, 1.05, 1] } : undefined}
      transition={shouldAnimate ? { duration: 3.2, repeat: Infinity, ease: 'easeInOut' } : undefined}
    >
      <path
        d="M26.5 5.5C15.5 5.5 8 11.5 7.5 22.5c-.1 1.4.9 2.5 2.3 2.5C20.5 25 26.5 17 26.5 5.5Z"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M7 25.5C11.5 20.5 16.5 15.5 22.5 10.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="22.5" cy="10.5" r="2" fill="currentColor" />
    </motion.svg>
  );
};

/**
 * Header mini growing seedling accent that subtly unfolds on chatbot open.
 */
export const HeaderSeedlingEmblem: React.FC = () => {
  const prefersReduced = useReducedMotion();

  return (
    <div
      aria-hidden="true"
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500/30 to-teal-400/20 ring-1 ring-white/25"
    >
      <svg viewBox="0 0 32 32" fill="none" className="h-6 w-6 text-emerald-100">
        <path
          d="M8 26h16"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeOpacity="0.65"
        />
        <motion.path
          d="M16 26V13"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          initial={prefersReduced ? false : { pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: prefersReduced ? 0 : 0.5, ease: 'easeOut' }}
        />
        <motion.path
          d="M16 17c-4.5 0-7.5-2.5-7.5-6.5 3.8 0 6.8 2.2 7.5 6.5Z"
          fill="currentColor"
          fillOpacity="0.25"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
          initial={prefersReduced ? false : { scale: 0.4, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: prefersReduced ? 0 : 0.4, delay: prefersReduced ? 0 : 0.2 }}
          style={{ originX: '16px', originY: '17px' }}
        />
        <motion.path
          d="M16 14c4.5 0 7.5-2.5 7.5-6.5-3.8 0-6.8 2.2-7.5 6.5Z"
          fill="currentColor"
          fillOpacity="0.35"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
          initial={prefersReduced ? false : { scale: 0.4, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: prefersReduced ? 0 : 0.4, delay: prefersReduced ? 0 : 0.32 }}
          style={{ originX: '16px', originY: '14px' }}
        />
      </svg>
    </div>
  );
};

/**
 * Primary AI Thinking Animation ("Growing Intelligence"):
 * A small seedling gradually sprouting from soil + 3 subtle green dots,
 * shown ONLY while an AI request is actively in flight.
 */
export const SeedlingThinkingLoader: React.FC<{
  label: string;
  darkSurface?: boolean;
}> = ({ label, darkSurface = false }) => {
  const prefersReduced = useReducedMotion();

  return (
    <motion.div
      role="status"
      aria-live="polite"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      className={`inline-flex items-center gap-3 rounded-2xl border px-4 py-2.5 shadow-sm ${
        darkSurface
          ? 'border-emerald-600/50 bg-emerald-900/70 text-emerald-100'
          : 'border-emerald-200 bg-gradient-to-r from-emerald-50/90 via-white to-teal-50/80 text-slate-700'
      }`}
    >
      <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-600/15">
        <svg
          viewBox="0 0 32 32"
          fill="none"
          className={`h-6 w-6 ${darkSurface ? 'text-emerald-300' : 'text-emerald-700'}`}
          aria-hidden="true"
        >
          {/* Soil base */}
          <path
            d="M7 26.5c3-1.2 6-1.5 9-1.5s6 .3 9 1.5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeOpacity="0.55"
          />
          {/* Growing stem */}
          <motion.path
            d="M16 25V12.5"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            animate={
              prefersReduced
                ? { pathLength: 1 }
                : { pathLength: [0.15, 1, 1, 0.15] }
            }
            transition={
              prefersReduced
                ? { duration: 0 }
                : { duration: 2.2, repeat: Infinity, ease: 'easeInOut', times: [0, 0.45, 0.85, 1] }
            }
          />
          {/* Left leaf */}
          <motion.path
            d="M16 17.5c-4.2 0-6.8-2.3-6.8-5.8 3.6 0 6.2 2 6.8 5.8Z"
            fill="currentColor"
            fillOpacity="0.25"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
            animate={
              prefersReduced
                ? { scale: 1, opacity: 1 }
                : { scale: [0.2, 1, 1, 0.2], opacity: [0.2, 1, 1, 0.2] }
            }
            transition={
              prefersReduced
                ? { duration: 0 }
                : { duration: 2.2, repeat: Infinity, ease: 'easeInOut', times: [0, 0.5, 0.85, 1] }
            }
            style={{ originX: '16px', originY: '17.5px' }}
          />
          {/* Right leaf */}
          <motion.path
            d="M16 14c4.2 0 6.8-2.3 6.8-5.8-3.6 0-6.2 2-6.8 5.8Z"
            fill="currentColor"
            fillOpacity="0.38"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
            animate={
              prefersReduced
                ? { scale: 1, opacity: 1 }
                : { scale: [0.2, 1, 1, 0.2], opacity: [0.2, 1, 1, 0.2] }
            }
            transition={
              prefersReduced
                ? { duration: 0 }
                : {
                    duration: 2.2,
                    delay: 0.18,
                    repeat: Infinity,
                    ease: 'easeInOut',
                    times: [0, 0.5, 0.85, 1],
                  }
            }
            style={{ originX: '16px', originY: '14px' }}
          />
        </svg>
      </div>

      <div className="flex items-center gap-2 text-xs sm:text-sm font-medium">
        <span>{label}</span>
        {!prefersReduced && (
          <span className="inline-flex items-center gap-1" aria-hidden="true">
            {[0, 1, 2].map((dot) => (
              <motion.span
                key={dot}
                className={`h-1.5 w-1.5 rounded-full ${
                  darkSurface ? 'bg-emerald-300' : 'bg-emerald-600'
                }`}
                animate={{ opacity: [0.3, 1, 0.3], y: [0, -2, 0] }}
                transition={{
                  duration: 1.05,
                  repeat: Infinity,
                  delay: dot * 0.18,
                  ease: 'easeInOut',
                }}
              />
            ))}
          </span>
        )}
      </div>
    </motion.div>
  );
};

/**
 * Animated microphone waveform shown ONLY while voice recognition is actively listening.
 * Scales smoothly with real audioLevel (0..1) when mic analyser is active.
 */
export const VoiceListeningWave: React.FC<{
  audioLevel: number;
  barCount?: number;
  variant?: 'light' | 'dark';
}> = ({ audioLevel, barCount = 7, variant = 'light' }) => {
  const prefersReduced = useReducedMotion();
  const clamped = Math.max(0.15, Math.min(1, audioLevel));
  const weights = [0.45, 0.72, 0.95, 1, 0.9, 0.68, 0.48];

  return (
    <div className="inline-flex h-6 items-center gap-1" aria-hidden="true">
      {Array.from({ length: barCount }).map((_, idx) => {
        const weight = weights[idx % weights.length];
        const targetHeight = prefersReduced
          ? 12
          : Math.round(6 + clamped * weight * 16);

        return (
          <motion.span
            key={idx}
            className={`w-1 rounded-full ${
              variant === 'dark' ? 'bg-red-300' : 'bg-red-500'
            }`}
            animate={
              prefersReduced
                ? { height: 10 }
                : { height: [Math.max(5, targetHeight * 0.55), targetHeight, Math.max(5, targetHeight * 0.6)] }
            }
            transition={
              prefersReduced
                ? { duration: 0 }
                : {
                    duration: 0.45,
                    repeat: Infinity,
                    repeatType: 'reverse',
                    delay: idx * 0.06,
                    ease: 'easeInOut',
                  }
            }
          />
        );
      })}
    </div>
  );
};

/**
 * Distinct calm emerald waveform displayed while the AI assistant is speaking aloud.
 */
export const AssistantSpeakingWave: React.FC<{
  paused?: boolean;
  darkSurface?: boolean;
}> = ({ paused = false, darkSurface = false }) => {
  const prefersReduced = useReducedMotion();
  const bars = [8, 15, 11, 18, 12];

  return (
    <div className="inline-flex h-5 items-center gap-0.5" aria-hidden="true">
      {bars.map((peak, idx) => (
        <motion.span
          key={idx}
          className={`w-1 rounded-full ${
            darkSurface ? 'bg-teal-300' : 'bg-emerald-600'
          }`}
          animate={
            paused || prefersReduced
              ? { height: 6 }
              : { height: [5, peak, 6] }
          }
          transition={
            paused || prefersReduced
              ? { duration: 0.15 }
              : {
                  duration: 0.75,
                  repeat: Infinity,
                  delay: idx * 0.11,
                  ease: 'easeInOut',
                }
          }
        />
      ))}
    </div>
  );
};

/**
 * Growing Plant Success Animation:
 * Shown ONLY when a booking has genuine backend-confirmed status ("Approved").
 */
export const GrowingPlantSuccess: React.FC<{
  className?: string;
}> = ({ className = 'h-9 w-9' }) => {
  const prefersReduced = useReducedMotion();

  return (
    <motion.div
      initial={prefersReduced ? { opacity: 0 } : { scale: 0.7, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ duration: prefersReduced ? 0.15 : 0.35, ease: 'easeOut' }}
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 ring-2 ring-emerald-300/80 ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 32 32" fill="none" className="h-6 w-6">
        <path
          d="M8 26.5h16"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeOpacity="0.5"
        />
        <motion.path
          d="M16 26V12"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          initial={prefersReduced ? false : { pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: prefersReduced ? 0 : 0.45, ease: 'easeOut' }}
        />
        <motion.path
          d="M16 18.5c-4.5 0-7.2-2.4-7.2-6 3.8 0 6.5 2.1 7.2 6Z"
          fill="currentColor"
          fillOpacity="0.25"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
          initial={prefersReduced ? false : { scale: 0.2, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: prefersReduced ? 0 : 0.35, delay: prefersReduced ? 0 : 0.22 }}
          style={{ originX: '16px', originY: '18.5px' }}
        />
        <motion.path
          d="M16 14.5c4.5 0 7.2-2.4 7.2-6-3.8 0-6.5 2.1-7.2 6Z"
          fill="currentColor"
          fillOpacity="0.38"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
          initial={prefersReduced ? false : { scale: 0.2, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: prefersReduced ? 0 : 0.35, delay: prefersReduced ? 0 : 0.35 }}
          style={{ originX: '16px', originY: '14.5px' }}
        />
      </svg>
    </motion.div>
  );
};
