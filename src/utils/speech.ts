import type { LanguageCode } from '../types.ts';

export const BCP47_MAP: Record<LanguageCode, string> = {
  kn: 'kn-IN',
  en: 'en-IN',
  hi: 'hi-IN',
  te: 'te-IN',
};

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}

export interface SpeechRecognitionEventLike {
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

export function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
}

export function cleanTextForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, '')
    .replace(/\{[\s\S]*?\}/g, '')
    .replace(/[*#_`~>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function findBestVoiceForLanguage(lang: LanguageCode): {
  voice: SpeechSynthesisVoice | null;
  exactMatch: boolean;
} {
  if (!isSpeechSynthesisSupported()) {
    return { voice: null, exactMatch: false };
  }
  const target = BCP47_MAP[lang].toLowerCase();
  const shortCode = lang.toLowerCase();
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) {
    return { voice: null, exactMatch: false };
  }

  const exact = voices.find((v) => v.lang.toLowerCase() === target);
  if (exact) return { voice: exact, exactMatch: true };

  const prefix = voices.find((v) => v.lang.toLowerCase().startsWith(shortCode));
  if (prefix) return { voice: prefix, exactMatch: true };

  const indianEnglish = voices.find((v) => v.lang.toLowerCase().includes('in'));
  return { voice: indianEnglish || voices[0] || null, exactMatch: false };
}

export function downloadCalendarReminderIcs(
  title: string,
  dueDate: string,
  amount: number | null,
): void {
  const cleanDate = dueDate.replace(/-/g, '');
  if (!/^\d{8}$/.test(cleanDate)) return;

  const amountText = amount !== null ? `Amount: INR ${amount}. ` : '';
  const safeTitle = title.replace(/[\r\n]/g, ' ');
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//KrishiConnect//Repayment Reminder//EN',
    'BEGIN:VEVENT',
    `UID:kc-${cleanDate}-${Date.now()}@krishiconnect.local`,
    `DTSTAMP:${cleanDate}T090000Z`,
    `DTSTART;VALUE=DATE:${cleanDate}`,
    `SUMMARY:KrishiConnect Reminder: ${safeTitle}`,
    `DESCRIPTION:${amountText}Please verify exact payment status with your lending bank branch.`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `krishiconnect-reminder-${dueDate}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
