import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Calendar,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudSun,
  HelpCircle,
  LocateFixed,
  MapPin,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  Send,
  Sprout,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { CHATBOT_STRINGS, detectScriptLanguage } from '../i18n/chatbotStrings.ts';
import {
  formatBookingStatusLabel,
  isConfirmedBookingStatus,
  type BookingDraft,
  type BookingRecord,
  type ChatMessage,
  type EquipmentItem,
  type FieldAdvisorInput,
  type LanguageCode,
  type ReminderDraft,
  type UserPublic,
  type WeatherResponse,
} from '../types.ts';
import { auth } from '../firebase.ts';
import {
  saveAlertToFirestore,
  saveBookingToFirestore,
  saveReminderToFirestore,
} from '../services/firestoreService.ts';
import { api } from '../utils/api.ts';
import {
  detectRealLocation,
  loadPersistedLocation,
  savePersistedLocation,
} from '../utils/location.ts';
import {
  BCP47_MAP,
  cleanTextForSpeech,
  downloadCalendarReminderIcs,
  findBestVoiceForLanguage,
  getSpeechRecognitionCtor,
  isSpeechSynthesisSupported,
  type SpeechRecognitionLike,
} from '../utils/speech.ts';
import { CropAdvisorPanel } from './CropAdvisorPanel.tsx';
import { CropRecommendationView } from './CropRecommendationView.tsx';
import {
  AssistantSpeakingWave,
  GrowingPlantSuccess,
  HeaderSeedlingEmblem,
  SeedlingThinkingLoader,
  VoiceListeningWave,
} from './GrowingAnimations.tsx';

interface ChatbotAssistantProps {
  isOpen: boolean;
  user: UserPublic | null;
  equipment: EquipmentItem[];
  bookings?: BookingRecord[];
  comparedEquipmentIds?: string[];
  language: LanguageCode;
  onChangeLanguage: (lang: LanguageCode) => void;
  onClose: () => void;
  onOpenAuth: () => void;
  onOpenCompare: (item: EquipmentItem) => void;
  onOpenDirectBooking: (item: EquipmentItem) => void;
  onRefreshUserData: () => Promise<void>;
  initialPrompt?: string | null;
  onClearInitialPrompt?: () => void;
  locationName?: string;
  geoCoords?: { lat: number; lon: number } | null;
  liveWeather?: WeatherResponse | null;
  locatingGps?: boolean;
  onDetectGps?: () => Promise<WeatherResponse | null>;
  onSetManualLocation?: (place: string) => Promise<WeatherResponse | null>;
  onCoordinatesChange?: (coords: {
    lat: number;
    lon: number;
    label?: string;
    source?: 'gps' | 'network';
  }) => void;
}

export const ChatbotAssistant: React.FC<ChatbotAssistantProps> = ({
  isOpen,
  user,
  equipment,
  bookings,
  comparedEquipmentIds,
  language,
  onChangeLanguage,
  onClose,
  onOpenAuth,
  onOpenCompare,
  onOpenDirectBooking,
  onRefreshUserData,
  initialPrompt,
  onClearInitialPrompt,
  locationName,
  geoCoords,
  liveWeather,
  locatingGps,
  onDetectGps,
  onSetManualLocation,
  onCoordinatesChange,
}) => {
  const strings = CHATBOT_STRINGS[language];
  const prefersReduced = useReducedMotion();

  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome-msg',
      role: 'assistant',
      text: CHATBOT_STRINGS[language].welcomeMessage,
      language,
      timestamp: new Date().toISOString(),
      verificationSource: 'general_guidance',
    },
  ]);

  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [farmerHelpMode, setFarmerHelpMode] = useState(false);
  const [voiceConversationMode, setVoiceConversationMode] = useState(false);
  const isVoiceConversationActive = voiceConversationMode;
  const [autoContinueVoiceCycle, setAutoContinueVoiceCycle] = useState(true);
  const [autoSpeakShortReplies, setAutoSpeakShortReplies] = useState(false);
  const [expandedChatEquipId, setExpandedChatEquipId] = useState<string | null>(null);

  // Voice Recognition (STT) states
  const [isListening, setIsListening] = useState(false);
  const [micAudioLevel, setMicAudioLevel] = useState(0.22);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceCyclePausedNotice, setVoiceCyclePausedNotice] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioRafRef = useRef<number | null>(null);

  // Speech Synthesis (TTS) states
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [isSpeechPaused, setIsSpeechPaused] = useState(false);
  const [ttsNotice, setTtsNotice] = useState<string | null>(null);

  // Refs to prevent stale closures across Web Speech callbacks
  const voiceModeRef = useRef(voiceConversationMode);
  const autoContinueRef = useRef(autoContinueVoiceCycle);
  const loadingRef = useRef(loading);
  const isListeningRef = useRef(isListening);
  const speakingRef = useRef<string | null>(speakingMessageId);
  const manualCycleStopRef = useRef(false);
  const autoListenTimerRef = useRef<number | null>(null);
  const pressStartRef = useRef<number | null>(null);
  const ignoreNextClickRef = useRef(false);
  const spaceHoldActiveRef = useRef(false);

  // Crop Care Photo Upload
  const [attachedImage, setAttachedImage] = useState<{
    previewUrl: string;
    base64: string;
    mimeType: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Weather Tips & Persistent Real-Time Location state
  const [weatherInfo, setWeatherInfo] = useState<WeatherResponse | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [manualPlaceInput, setManualPlaceInput] = useState('');
  const [persistentCoords, setPersistentCoords] = useState<{ lat: number; lon: number } | null>(
    () => {
      if (geoCoords) return geoCoords;
      const saved = loadPersistedLocation();
      return saved ? { lat: saved.lat, lon: saved.lon } : null;
    },
  );
  const [persistentLocationLabel, setPersistentLocationLabel] = useState<string | undefined>(
    () => locationName || loadPersistedLocation()?.label,
  );

  // Action feedback & Crop Advisor states
  const [bookingBusyId, setBookingBusyId] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [cropAdvisorOpen, setCropAdvisorOpen] = useState(false);
  const [cropAdvisorDraft, setCropAdvisorDraft] = useState<FieldAdvisorInput | null>(null);
  const [advisorLoading, setAdvisorLoading] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const voiceEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (geoCoords) {
      setPersistentCoords(geoCoords);
    }
  }, [geoCoords]);

  useEffect(() => {
    if (locationName) {
      setPersistentLocationLabel(locationName);
    }
  }, [locationName]);

  // Prioritize navigator.geolocation.getCurrentPosition when assistant opens so AI always has real-time coordinates
  useEffect(() => {
    if (!isOpen || typeof navigator === 'undefined' || !navigator.geolocation) return;
    let cancelled = false;

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (cancelled) return;
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        setPersistentCoords({ lat, lon });
        const existingLabel = locationName || persistentLocationLabel;
        savePersistedLocation({
          lat,
          lon,
          source: 'gps',
          label: existingLabel,
          updatedAt: new Date().toISOString(),
        });
        onCoordinatesChange?.({ lat, lon, label: existingLabel, source: 'gps' });
      },
      () => {
        // Silently retain existing persisted/network coordinates if browser GPS is unavailable
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 120000 },
    );

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    voiceModeRef.current = voiceConversationMode;
  }, [voiceConversationMode]);

  useEffect(() => {
    autoContinueRef.current = autoContinueVoiceCycle;
  }, [autoContinueVoiceCycle]);

  useEffect(() => {
    loadingRef.current = loading;
  }, [loading]);

  useEffect(() => {
    isListeningRef.current = isListening;
  }, [isListening]);

  useEffect(() => {
    speakingRef.current = speakingMessageId;
  }, [speakingMessageId]);

  const clearAutoListenTimer = () => {
    if (autoListenTimerRef.current !== null) {
      window.clearTimeout(autoListenTimerRef.current);
      autoListenTimerRef.current = null;
    }
  };

  const cleanupMicMonitor = () => {
    if (audioRafRef.current !== null) {
      window.cancelAnimationFrame(audioRafRef.current);
      audioRafRef.current = null;
    }
    if (audioStreamRef.current) {
      audioStreamRef.current.getTracks().forEach((track) => track.stop());
      audioStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    setMicAudioLevel(0.22);
  };

  const startMicMonitor = async () => {
    if (
      prefersReduced ||
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      return;
    }
    cleanupMicMonitor();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!isListeningRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      audioStreamRef.current = stream;
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      source.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (!isListeningRef.current || !audioCtxRef.current) return;
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i += 1) {
          const normalized = (data[i] - 128) / 128;
          sum += normalized * normalized;
        }
        const rms = Math.sqrt(sum / data.length);
        setMicAudioLevel(Math.min(1, Math.max(0.18, rms * 4.2)));
        audioRafRef.current = window.requestAnimationFrame(tick);
      };
      audioRafRef.current = window.requestAnimationFrame(tick);
    } catch {
      // Non-blocking: speech recognition continues even if simultaneous audio metering is unavailable
    }
  };

  // Keep welcome message synchronized if conversation hasn't started yet
  useEffect(() => {
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].id === 'welcome-msg') {
        return [{ ...prev[0], text: CHATBOT_STRINGS[language].welcomeMessage, language }];
      }
      return prev;
    });
  }, [language]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    voiceEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading, inputText]);

  // Handle initialPrompt passed from Equipment Cards ("Ask AI")
  useEffect(() => {
    if (isOpen && initialPrompt) {
      setInputText(initialPrompt);
      onClearInitialPrompt?.();
    }
  }, [isOpen, initialPrompt, onClearInitialPrompt]);

  // Stop speech & mic cleanly when drawer closes or voice mode exits
  useEffect(() => {
    if (!isOpen || !voiceConversationMode) {
      clearAutoListenTimer();
      manualCycleStopRef.current = true;
    }
    if (!isOpen) {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
      }
      cleanupMicMonitor();
      setIsListening(false);
      if (isSpeechSynthesisSupported()) {
        window.speechSynthesis.cancel();
      }
      setSpeakingMessageId(null);
      setIsSpeechPaused(false);
    }
  }, [isOpen, voiceConversationMode]);

  useEffect(() => {
    return () => {
      clearAutoListenTimer();
      cleanupMicMonitor();
    };
  }, []);

  const stopSpeaking = () => {
    clearAutoListenTimer();
    if (isSpeechSynthesisSupported()) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMessageId(null);
    setIsSpeechPaused(false);
  };

  const speakText = (
    messageId: string,
    rawText: string,
    lang: LanguageCode,
    options: { autoContinueAfterSpeech?: boolean } = {},
  ) => {
    if (!isSpeechSynthesisSupported()) {
      setTtsNotice(CHATBOT_STRINGS[lang].ttsUnsupported);
      return;
    }
    stopSpeaking();
    const clean = cleanTextForSpeech(rawText);
    if (!clean) return;

    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.lang = BCP47_MAP[lang];
    const { voice, exactMatch } = findBestVoiceForLanguage(lang);
    if (voice) {
      utterance.voice = voice;
    }
    if (!exactMatch && lang !== 'en') {
      setTtsNotice(CHATBOT_STRINGS[lang].ttsLanguageNotice);
    } else {
      setTtsNotice(null);
    }

    utterance.onend = () => {
      setSpeakingMessageId(null);
      setIsSpeechPaused(false);
      if (
        options.autoContinueAfterSpeech &&
        voiceModeRef.current &&
        autoContinueRef.current &&
        !manualCycleStopRef.current &&
        !loadingRef.current &&
        !isListeningRef.current
      ) {
        clearAutoListenTimer();
        autoListenTimerRef.current = window.setTimeout(() => {
          if (
            voiceModeRef.current &&
            autoContinueRef.current &&
            !manualCycleStopRef.current &&
            !loadingRef.current &&
            !isListeningRef.current
          ) {
            startVoiceInput(true);
          }
        }, 420);
      }
    };
    utterance.onerror = () => {
      setSpeakingMessageId(null);
      setIsSpeechPaused(false);
    };

    setSpeakingMessageId(messageId);
    setIsSpeechPaused(false);
    window.speechSynthesis.speak(utterance);
  };

  const togglePauseSpeech = () => {
    if (!isSpeechSynthesisSupported() || !speakingMessageId) return;
    if (isSpeechPaused) {
      window.speechSynthesis.resume();
      setIsSpeechPaused(false);
    } else {
      window.speechSynthesis.pause();
      setIsSpeechPaused(true);
    }
  };

  const startVoiceInput = (autoSendInVoiceMode = false) => {
    clearAutoListenTimer();
    manualCycleStopRef.current = false;
    setVoiceError(null);
    setVoiceCyclePausedNotice(null);
    stopSpeaking();

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceError(strings.micUnsupported);
      return;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }

    try {
      const recognition = new Ctor();
      recognition.lang = BCP47_MAP[language];
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      let latestTranscript = '';
      let hadError = false;

      recognition.onresult = (event) => {
        let combined = '';
        for (let i = 0; i < event.results.length; i += 1) {
          combined += event.results[i][0].transcript;
        }
        latestTranscript = combined.trim();
        setInputText(latestTranscript);
        setMicAudioLevel((prev) => Math.max(prev, 0.78));
      };

      recognition.onerror = (ev) => {
        hadError = true;
        cleanupMicMonitor();
        setIsListening(false);
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          manualCycleStopRef.current = true;
          setVoiceError(strings.micPermissionDenied);
        } else if (ev.error === 'no-speech') {
          if (!autoSendInVoiceMode) {
            setVoiceError(strings.micGenericError);
          }
        } else if (ev.error !== 'aborted') {
          setVoiceError(strings.micGenericError);
        }
      };

      recognition.onend = () => {
        cleanupMicMonitor();
        setIsListening(false);
        recognitionRef.current = null;
        // In Voice Conversation Mode, recognized speech sends the query to the assistant;
        // bookings and loans ALWAYS still require an explicit tap on the confirmation card.
        if (
          autoSendInVoiceMode &&
          !hadError &&
          !manualCycleStopRef.current &&
          latestTranscript.trim()
        ) {
          const textToSend = latestTranscript.trim();
          setInputText('');
          void handleSendMessage(textToSend);
        }
      };

      recognitionRef.current = recognition;
      setIsListening(true);
      isListeningRef.current = true;
      recognition.start();
      void startMicMonitor();
    } catch {
      cleanupMicMonitor();
      setIsListening(false);
      setVoiceError(strings.micGenericError);
    }
  };

  const stopVoiceInput = () => {
    clearAutoListenTimer();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        cleanupMicMonitor();
        setIsListening(false);
      }
    }
  };

  const cancelVoiceInput = () => {
    clearAutoListenTimer();
    manualCycleStopRef.current = true;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
    }
    cleanupMicMonitor();
    setIsListening(false);
    setInputText('');
  };

  // Spacebar Push-to-Talk support while Voice Conversation Mode is active
  useEffect(() => {
    if (!isOpen || !voiceConversationMode) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON' || tag === 'SELECT') return;
      e.preventDefault();
      spaceHoldActiveRef.current = true;
      if (!isListeningRef.current && !loadingRef.current) {
        startVoiceInput(true);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || !spaceHoldActiveRef.current) return;
      e.preventDefault();
      spaceHoldActiveRef.current = false;
      if (isListeningRef.current) {
        stopVoiceInput();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  });

  const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      setActionNotice('Please choose a crop photograph smaller than 4 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = dataUrl.indexOf(',');
      if (commaIdx > -1) {
        const meta = dataUrl.slice(0, commaIdx);
        const base64 = dataUrl.slice(commaIdx + 1);
        const mimeMatch = meta.match(/data:(.*?);base64/);
        setAttachedImage({
          previewUrl: dataUrl,
          base64,
          mimeType: mimeMatch?.[1] || file.type || 'image/jpeg',
        });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSendMessage = async (overrideText?: string) => {
    const textToSend = (overrideText ?? inputText).trim();
    if ((!textToSend && !attachedImage) || loading) return;

    setActionNotice(null);
    setVoiceError(null);
    stopSpeaking();

    const detected = detectScriptLanguage(textToSend);
    const activeLang = detected ?? language;
    if (detected && detected !== language) {
      onChangeLanguage(detected);
    }

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: textToSend || 'Please inspect this crop photograph.',
      language: activeLang,
      timestamp: new Date().toISOString(),
      imagePreviewUrl: attachedImage?.previewUrl,
    };

    const currentImage = attachedImage;
    setMessages((prev) => [...prev, userMsg]);
    if (!overrideText) setInputText('');
    setAttachedImage(null);
    setLoading(true);

    try {
      const historyPayload = messages
        .filter((m) => m.id !== 'welcome-msg' && !m.error)
        .slice(-8)
        .map((m) => ({ role: m.role, text: m.text }));

      const activeCoords = geoCoords ?? persistentCoords;
      const activeLocation =
        weatherInfo?.location || locationName || persistentLocationLabel || user?.village;

      const res = await api.sendChat({
        message: userMsg.text,
        language: activeLang,
        farmerHelpMode,
        history: historyPayload,
        imageBase64: currentImage?.base64,
        imageMimeType: currentImage?.mimeType,
        location: activeLocation,
        lat: activeCoords?.lat,
        lon: activeCoords?.lon,
      });

      const responseLang = res.detectedLanguage || activeLang;
      if (responseLang !== language) {
        onChangeLanguage(responseLang);
      }

      const eqMap = new Map(equipment.map((e) => [e.id, e]));
      const recommendedEquipment = res.recommendedEquipmentIds
        .map((id) => eqMap.get(id))
        .filter((e): e is EquipmentItem => Boolean(e));

      const botMsgId = `a-${Date.now()}`;
      const botMsg: ChatMessage = {
        id: botMsgId,
        role: 'assistant',
        text: res.reply,
        language: responseLang,
        timestamp: new Date().toISOString(),
        verificationSource: res.verificationSource,
        recommendedEquipment,
        bookingDraft: res.bookingDraft,
        activityChecklist: res.activityChecklist,
        reminderDraft: res.reminderDraft,
      };

      setMessages((prev) => [...prev, botMsg]);

      const shouldAutoRead =
        voiceModeRef.current || (autoSpeakShortReplies && res.reply.length <= 260);
      const hasBookingPendingConfirm = Boolean(res.bookingDraft?.readyToConfirm);
      if (hasBookingPendingConfirm && voiceModeRef.current) {
        setVoiceCyclePausedNotice(CHATBOT_STRINGS[responseLang].bookingNeedsTapHint);
      } else {
        setVoiceCyclePausedNotice(null);
      }

      if (shouldAutoRead) {
        speakText(botMsgId, res.reply, responseLang, {
          autoContinueAfterSpeech: voiceModeRef.current && !hasBookingPendingConfirm,
        });
      }
    } catch (err) {
      const errText =
        err instanceof Error ? err.message : 'Unable to reach KrishiConnect AI Assistant.';
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          text: errText,
          language: activeLang,
          timestamp: new Date().toISOString(),
          error: errText,
          retryPrompt: userMsg.text,
          retryImage: currentImage ?? undefined,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleRetryMessage = async (errorMsg: ChatMessage) => {
    if (loading || !errorMsg.retryPrompt) return;

    const retryLang = errorMsg.language || language;
    const historyPayload = messages
      .filter((m) => m.id !== 'welcome-msg' && m.id !== errorMsg.id && !m.error)
      .slice(-9, -1)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => prev.filter((m) => m.id !== errorMsg.id));
    setActionNotice(null);
    setVoiceError(null);
    stopSpeaking();
    setLoading(true);

    try {
      const activeCoords = geoCoords ?? persistentCoords;
      const activeLocation =
        weatherInfo?.location || locationName || persistentLocationLabel || user?.village;

      const res = await api.sendChat({
        message: errorMsg.retryPrompt,
        language: retryLang,
        farmerHelpMode,
        history: historyPayload,
        imageBase64: errorMsg.retryImage?.base64,
        imageMimeType: errorMsg.retryImage?.mimeType,
        location: activeLocation,
        lat: activeCoords?.lat,
        lon: activeCoords?.lon,
      });

      const responseLang = res.detectedLanguage || retryLang;
      if (responseLang !== language) {
        onChangeLanguage(responseLang);
      }

      const eqMap = new Map(equipment.map((e) => [e.id, e]));
      const recommendedEquipment = res.recommendedEquipmentIds
        .map((id) => eqMap.get(id))
        .filter((e): e is EquipmentItem => Boolean(e));

      const botMsgId = `a-${Date.now()}`;
      const botMsg: ChatMessage = {
        id: botMsgId,
        role: 'assistant',
        text: res.reply,
        language: responseLang,
        timestamp: new Date().toISOString(),
        verificationSource: res.verificationSource,
        recommendedEquipment,
        bookingDraft: res.bookingDraft,
        activityChecklist: res.activityChecklist,
        reminderDraft: res.reminderDraft,
      };

      setMessages((prev) => [...prev, botMsg]);

      const shouldAutoRead =
        voiceModeRef.current || (autoSpeakShortReplies && res.reply.length <= 260);
      const hasBookingPendingConfirm = Boolean(res.bookingDraft?.readyToConfirm);
      if (hasBookingPendingConfirm && voiceModeRef.current) {
        setVoiceCyclePausedNotice(CHATBOT_STRINGS[responseLang].bookingNeedsTapHint);
      } else {
        setVoiceCyclePausedNotice(null);
      }

      if (shouldAutoRead) {
        speakText(botMsgId, res.reply, responseLang, {
          autoContinueAfterSpeech: voiceModeRef.current && !hasBookingPendingConfirm,
        });
      }
    } catch (err) {
      const errText =
        err instanceof Error ? err.message : 'Unable to reach KrishiConnect AI Assistant.';
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          text: errText,
          language: retryLang,
          timestamp: new Date().toISOString(),
          error: errText,
          retryPrompt: errorMsg.retryPrompt,
          retryImage: errorMsg.retryImage,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmBookingDraft = async (msgId: string, draft: BookingDraft) => {
    if (!user) {
      setActionNotice(strings.loginRequiredForBooking);
      onOpenAuth();
      return;
    }
    if (user.role === 'admin') {
      setActionNotice('Please sign in with a farmer account to submit equipment bookings.');
      return;
    }
    if (user.authProvider === 'firebase') {
      if (!auth.currentUser?.emailVerified) {
        setActionNotice('Please verify your email address before confirming a booking.');
        return;
      }
      if (user.accountStatus !== 'approved') {
        setActionNotice('Your account is awaiting Admin approval before you can submit equipment bookings.');
        return;
      }
    }
    setBookingBusyId(msgId);
    setActionNotice(null);
    try {
      let booking: BookingRecord;
      if (user.authProvider === 'firebase' && auth.currentUser) {
        const equip = equipment.find((e) => e.id === draft.equipmentId);
        const hours = draft.durationHours || 4;
        const fullDays = Math.floor(hours / 8);
        const remHours = hours % 8;
        const estimatedTotal = equip
          ? fullDays * equip.dailyRate + remHours * equip.hourlyRate
          : 0;
        const uniqueId = `KC-BK-${Date.now().toString(36).slice(-4).toUpperCase()}${Math.floor(100 + Math.random() * 900)}`;
        booking = await saveBookingToFirestore(auth.currentUser, {
          id: uniqueId,
          farmerName: user.name,
          equipmentId: draft.equipmentId,
          equipmentName: draft.equipmentName,
          village: draft.village || user.village,
          date: draft.date,
          durationHours: hours,
          estimatedTotal,
          notes: draft.notes,
        });
      } else {
        const res = await api.createBooking({
          equipmentId: draft.equipmentId,
          village: draft.village || user.village,
          date: draft.date,
          durationHours: draft.durationHours || 4,
          notes: draft.notes,
        });
        booking = res.booking;
        await onRefreshUserData();
      }
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? { ...m, bookingDraft: null, bookingResult: booking }
            : m,
        ),
      );
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Booking submission failed.';
      let friendly = raw;
      try {
        const parsed = JSON.parse(raw) as { error?: string };
        if (parsed && typeof parsed.error === 'string') {
          friendly = parsed.error.includes('permission')
            ? 'Unable to save booking to Firebase Firestore due to permissions. Please ensure you are signed in with a verified farmer account.'
            : parsed.error;
        }
      } catch {
        // Keep original message
      }
      setActionNotice(friendly);
    } finally {
      setBookingBusyId(null);
    }
  };

  const handleCancelBookingDraft = (msgId: string) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, bookingDraft: null } : m)),
    );
    setActionNotice('Booking draft cancelled. Nothing was submitted.');
  };

  const handleSaveReminderDraft = async (draft: ReminderDraft) => {
    if (!user) {
      onOpenAuth();
      return;
    }
    try {
      if (user.authProvider === 'firebase' && auth.currentUser) {
        await saveReminderToFirestore(auth.currentUser, {
          id: `rem-${Date.now()}`,
          loanId: draft.loanId,
          title: draft.title,
          dueDate: draft.dueDate,
          amount: draft.amount,
        });
      } else {
        await api.createReminder(draft);
        await onRefreshUserData();
      }
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        await Notification.requestPermission().catch(() => undefined);
      }
      setActionNotice(
        `Repayment reminder saved for ${draft.dueDate}. Use the Calendar (.ics) download for phone alerts.`,
      );
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : 'Could not save reminder.');
    }
  };

  const handleCreateAvailabilityAlert = async (item: EquipmentItem) => {
    if (!user) {
      onOpenAuth();
      return;
    }
    try {
      if (user.authProvider === 'firebase' && auth.currentUser) {
        await saveAlertToFirestore(auth.currentUser, {
          id: `alt-${item.id}-${Date.now()}`,
          equipmentId: item.id,
          equipmentName: item.name,
          village: user.village,
        });
      } else {
        await api.createAlert({ equipmentId: item.id, village: user.village });
        await onRefreshUserData();
      }
      setActionNotice(`Availability alert saved for ${item.name}.`);
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : 'Could not save alert.');
    }
  };

  const handleCheckWeather = async () => {
    setWeatherLoading(true);
    const activeCoords = geoCoords ?? persistentCoords;
    const activeLocation = locationName || persistentLocationLabel || user?.village || 'Mandya,IN';
    try {
      const w = await api.getWeather(
        activeCoords
          ? { lat: activeCoords.lat, lon: activeCoords.lon, location: activeLocation }
          : { location: activeLocation },
      );
      setWeatherInfo(w);
    } catch {
      setWeatherInfo(
        liveWeather ?? {
          connected: false,
          location: activeLocation,
          message: 'Could not reach weather endpoint.',
        },
      );
    } finally {
      setWeatherLoading(false);
    }
  };

  const handleChatbotGpsDetect = async () => {
    setActionNotice(null);
    setWeatherLoading(true);

    // Prioritize browser navigator.geolocation.getCurrentPosition first
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      const directPos = await new Promise<{ ok: boolean; lat?: number; lon?: number }>((resolve) => {
        navigator.geolocation.getCurrentPosition(
          (pos) => resolve({ ok: true, lat: pos.coords.latitude, lon: pos.coords.longitude }),
          () => resolve({ ok: false }),
          { enableHighAccuracy: true, timeout: 9000, maximumAge: 60000 },
        );
      });

      if (directPos.ok && typeof directPos.lat === 'number' && typeof directPos.lon === 'number') {
        try {
          const w = await api.getWeather({ lat: directPos.lat, lon: directPos.lon });
          setWeatherInfo(w);
          setPersistentCoords({ lat: directPos.lat, lon: directPos.lon });
          setPersistentLocationLabel(w.location);
          savePersistedLocation({
            lat: directPos.lat,
            lon: directPos.lon,
            source: 'gps',
            label: w.location,
            updatedAt: new Date().toISOString(),
          });
          onCoordinatesChange?.({
            lat: directPos.lat,
            lon: directPos.lon,
            label: w.location,
            source: 'gps',
          });
          setWeatherLoading(false);
          return;
        } catch {
          // Fall through to onDetectGps / detectRealLocation
        }
      }
    }

    if (onDetectGps) {
      const wx = await onDetectGps();
      setWeatherLoading(false);
      if (wx) {
        setWeatherInfo(wx);
        if (typeof wx.latitude === 'number' && typeof wx.longitude === 'number') {
          setPersistentCoords({ lat: wx.latitude, lon: wx.longitude });
        }
        if (wx.location) {
          setPersistentLocationLabel(wx.location);
        }
      } else {
        setActionNotice(strings.gpsUnavailable);
      }
      return;
    }

    try {
      const detected = await detectRealLocation();
      const w = await api.getWeather({
        lat: detected.lat,
        lon: detected.lon,
        hint: detected.placeHint,
      });
      setWeatherInfo(w);
      setPersistentCoords({ lat: detected.lat, lon: detected.lon });
      setPersistentLocationLabel(w.location || detected.placeHint);
      savePersistedLocation({
        lat: detected.lat,
        lon: detected.lon,
        source: detected.source,
        label: w.location || detected.placeHint,
        updatedAt: new Date().toISOString(),
      });
      onCoordinatesChange?.({
        lat: detected.lat,
        lon: detected.lon,
        label: w.location || detected.placeHint,
        source: detected.source,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setActionNotice(
        msg === 'PERMISSION_DENIED' ? strings.gpsPermissionDenied : strings.gpsUnavailable,
      );
    } finally {
      setWeatherLoading(false);
    }
  };

  const handleChatbotManualLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = manualPlaceInput.trim();
    if (!clean) return;
    setWeatherLoading(true);
    try {
      const wx = onSetManualLocation
        ? await onSetManualLocation(clean)
        : await api.getWeather({ location: clean });
      if (wx) setWeatherInfo(wx);
      setManualPlaceInput('');
    } finally {
      setWeatherLoading(false);
    }
  };

  const handleRunCropAdvisor = async (input: FieldAdvisorInput) => {
    if (loading) return;
    setActionNotice(null);
    setVoiceError(null);
    stopSpeaking();
    setCropAdvisorDraft(input);
    setCropAdvisorOpen(false);

    const summaryParts = [
      input.locationText ||
        (typeof input.lat === 'number' && typeof input.lon === 'number'
          ? `Coordinates ${input.lat.toFixed(4)}, ${input.lon.toFixed(4)}`
          : ''),
      input.soilType ? `Soil: ${input.soilType}` : null,
      input.waterSource ? `Water: ${input.waterSource}` : null,
      input.irrigationMethod ? `Irrigation: ${input.irrigationMethod}` : null,
      input.fieldSize ? `Size: ${input.fieldSize} ${input.fieldSizeUnit || 'acres'}` : null,
    ].filter(Boolean);

    const userMsg: ChatMessage = {
      id: `u-crop-${Date.now()}`,
      role: 'user',
      text: `${strings.cropAdvisorBtn}: ${summaryParts.join(' · ')}`,
      language,
      timestamp: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setAdvisorLoading(true);
    setLoading(true);

    try {
      const res = await api.getCropRecommendation({
        ...input,
        language,
      });

      const responseLang = res.detectedLanguage || language;
      if (responseLang !== language) {
        onChangeLanguage(responseLang);
      }

      const eqMap = new Map(equipment.map((e) => [e.id, e]));
      const recommendedEquipment = (res.recommendedEquipmentIds || [])
        .map((id) => eqMap.get(id))
        .filter((e): e is EquipmentItem => Boolean(e));

      const botMsgId = `a-crop-${Date.now()}`;
      const speechAndSummaryText = `${res.summary}\n\n${res.advisoryDisclaimer}`;
      const botMsg: ChatMessage = {
        id: botMsgId,
        role: 'assistant',
        text: speechAndSummaryText,
        language: responseLang,
        timestamp: new Date().toISOString(),
        verificationSource: 'mixed',
        cropRecommendation: res,
        recommendedEquipment,
      };

      setMessages((prev) => [...prev, botMsg]);

      if (autoSpeakShortReplies) {
        speakText(botMsgId, res.summary, responseLang);
      }
    } catch (err) {
      const errText =
        err instanceof Error
          ? err.message
          : 'Could not generate crop and climate recommendation right now.';
      setMessages((prev) => [
        ...prev,
        {
          id: `err-crop-${Date.now()}`,
          role: 'assistant',
          text: errText,
          language,
          timestamp: new Date().toISOString(),
          error: errText,
        },
      ]);
      setCropAdvisorOpen(true);
    } finally {
      setAdvisorLoading(false);
      setLoading(false);
    }
  };

  const handleClearChat = () => {
    stopSpeaking();
    cancelVoiceInput();
    setWeatherInfo(null);
    setActionNotice(null);
    setCropAdvisorOpen(false);
    setMessages([
      {
        id: 'welcome-msg',
        role: 'assistant',
        text: strings.welcomeMessage,
        language,
        timestamp: new Date().toISOString(),
        verificationSource: 'general_guidance',
      },
    ]);
  };

  const isFreshConversation = messages.length <= 1;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="chatbot-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReduced ? 0.1 : 0.22, ease: 'easeOut' }}
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label={strings.assistantTitle}
        >
          <motion.div
            key="chatbot-drawer"
            initial={
              prefersReduced
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.96, y: 14 }
            }
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              prefersReduced
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.96, y: 14 }
            }
            transition={{ duration: prefersReduced ? 0.12 : 0.26, ease: [0.22, 1, 0.36, 1] }}
            className="flex h-full w-full max-w-2xl flex-col overflow-hidden bg-gradient-to-b from-white via-white to-emerald-50/35 shadow-2xl border-l border-emerald-200/80 sm:rounded-l-2xl"
          >
            {/* Top Assistant Header */}
            <div className="border-b border-emerald-900/20 bg-gradient-to-r from-emerald-800 via-emerald-700 to-teal-700 px-4 py-3.5 text-white sm:px-6">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <HeaderSeedlingEmblem />
                  <div>
                    <h2 className="text-lg font-bold leading-snug">{strings.assistantTitle}</h2>
                    <p className="mt-0.5 text-xs text-emerald-100">{strings.assistantSubtitle}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close AI Assistant"
                  className="rounded-lg p-2 text-emerald-100 transition-colors hover:bg-emerald-700 hover:text-white focus-visible:outline-2 focus-visible:outline-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

          {/* Language Selector & Modes */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 rounded-lg bg-emerald-900/60 p-1" role="group" aria-label="Language selector">
              {(['kn', 'en', 'hi', 'te'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => onChangeLanguage(code)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    language === code
                      ? 'bg-white text-emerald-900'
                      : 'text-emerald-100 hover:bg-emerald-700/70'
                  }`}
                >
                  {CHATBOT_STRINGS[code].nativeName}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setFarmerHelpMode((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  farmerHelpMode
                    ? 'bg-amber-300 text-slate-900'
                    : 'bg-emerald-900/60 text-emerald-100 hover:bg-emerald-700'
                }`}
              >
                <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                {strings.helpModeLabel}
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={voiceConversationMode}
                aria-label="Voice Conversation Mode"
                onClick={() => {
                  setVoiceConversationMode((v) => !v);
                  stopSpeaking();
                }}
                className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  voiceConversationMode
                    ? 'bg-white text-emerald-950 shadow-sm'
                    : 'bg-emerald-900/60 text-emerald-100 hover:bg-emerald-700'
                }`}
              >
                <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{strings.voiceModeLabel}</span>
                <span
                  aria-hidden="true"
                  className={`inline-flex h-4 w-7 items-center rounded-full p-0.5 transition-colors ${
                    voiceConversationMode ? 'bg-emerald-700 justify-end' : 'bg-emerald-950/60 justify-start'
                  }`}
                >
                  <span className="h-3 w-3 rounded-full bg-white" />
                </span>
              </button>

              <button
                type="button"
                onClick={handleClearChat}
                title={strings.clearChat}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-900/60 px-2.5 py-1.5 text-xs font-medium text-emerald-100 hover:bg-emerald-700 whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                {strings.clearChat}
              </button>
            </div>
          </div>

          {/* Secondary Utility Strip: Auto-speak + Active Location + Weather check */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-emerald-700/70 pt-2 text-xs text-emerald-100">
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={autoSpeakShortReplies}
                onChange={(e) => setAutoSpeakShortReplies(e.target.checked)}
                className="rounded border-emerald-300"
              />
              <span>{strings.autoSpeakLabel}</span>
            </label>

            <div className="flex flex-wrap items-center gap-2">
              {(persistentLocationLabel || locationName || persistentCoords) && (
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-900/40 px-2 py-1 text-[11px] text-emerald-100">
                  <MapPin className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                  <span>
                    {weatherInfo?.location ||
                      locationName ||
                      persistentLocationLabel ||
                      `${persistentCoords?.lat.toFixed(2)}, ${persistentCoords?.lon.toFixed(2)}`}
                  </span>
                </span>
              )}

              <button
                type="button"
                onClick={() => {
                  if (voiceConversationMode) {
                    cancelVoiceInput();
                    stopSpeaking();
                    setVoiceConversationMode(false);
                  }
                  setCropAdvisorOpen((v) => !v);
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-semibold transition-colors ${
                  cropAdvisorOpen
                    ? 'bg-amber-300 text-slate-950'
                    : 'bg-white text-emerald-950 hover:bg-emerald-50'
                }`}
              >
                <Sprout className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                <span>{strings.cropAdvisorBtn}</span>
              </button>

              <button
                type="button"
                onClick={handleCheckWeather}
                disabled={weatherLoading}
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-900/50 px-2.5 py-1 font-medium text-white hover:bg-emerald-700"
              >
                <CloudSun className="h-3.5 w-3.5" aria-hidden="true" />
                {weatherLoading ? '...' : strings.weatherCheckBtn}
              </button>
            </div>
          </div>
        </div>

        {/* Notices / Weather / Speech Status */}
        {(weatherInfo || ttsNotice || voiceError || actionNotice) && (
          <div className="space-y-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs">
            {weatherInfo && (
              <div className="rounded-lg border border-slate-200 bg-white p-3 text-slate-700 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 font-semibold text-slate-900">
                      <MapPin className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                      <span>Weather ({weatherInfo.location})</span>
                    </div>
                    {weatherInfo.connected && weatherInfo.current ? (
                      <div className="space-y-1">
                        <p className="font-medium text-slate-800">
                          {weatherInfo.current.tempC}°C · {weatherInfo.current.condition} · Humidity{' '}
                          {weatherInfo.current.humidity}% · Wind {weatherInfo.current.windKmh} km/h
                        </p>
                        {weatherInfo.farmingTips && weatherInfo.farmingTips.length > 0 && (
                          <ul className="space-y-0.5 text-[11px] text-slate-600">
                            {weatherInfo.farmingTips.map((tip, i) => (
                              <li key={i}>• {tip}</li>
                            ))}
                          </ul>
                        )}
                        {weatherInfo.forecast && weatherInfo.forecast.length > 0 && (
                          <p className="font-mono-tabular text-[11px] text-slate-500">
                            3-Day Forecast:{' '}
                            {weatherInfo.forecast
                              .map(
                                (d) =>
                                  `${d.date.slice(5)}: ${d.tempMinC}°–${d.tempMaxC}°C (${d.condition}${typeof d.rainProb === 'number' ? `, ${d.rainProb}% rain` : ''})`,
                              )
                              .join(' · ')}
                          </p>
                        )}
                      </div>
                    ) : (
                      <p>{weatherInfo.message}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setWeatherInfo(null)}
                    className="text-slate-400 hover:text-slate-700"
                    aria-label="Dismiss weather notice"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2">
                  <button
                    type="button"
                    disabled={weatherLoading || locatingGps}
                    onClick={() => void handleChatbotGpsDetect()}
                    className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50"
                  >
                    <LocateFixed className="h-3 w-3" aria-hidden="true" />
                    {weatherLoading || locatingGps ? strings.locatingLabel : strings.useGpsBtn}
                  </button>
                  <form onSubmit={handleChatbotManualLocation} className="flex flex-1 items-center gap-1 min-w-[170px]">
                    <input
                      type="text"
                      value={manualPlaceInput}
                      onChange={(e) => setManualPlaceInput(e.target.value)}
                      placeholder={strings.locationPlaceholder}
                      className="h-7 min-w-0 flex-1 rounded-md border border-slate-300 px-2 text-[11px] focus:border-emerald-700 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={weatherLoading || !manualPlaceInput.trim()}
                      className="h-7 rounded-md border border-slate-300 bg-slate-50 px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                    >
                      {strings.updateLocationBtn}
                    </button>
                  </form>
                </div>
              </div>
            )}
            {voiceError && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
                {voiceError}
              </div>
            )}
            {ttsNotice && (
              <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-600">
                {ttsNotice}
              </div>
            )}
            {actionNotice && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-900">
                {actionNotice}
              </div>
            )}
          </div>
        )}

        {/* Collapsible Field Crop & Climate Advisor Form */}
        <AnimatePresence>
          {cropAdvisorOpen && !voiceConversationMode && (
            <CropAdvisorPanel
              language={language}
              initialValues={cropAdvisorDraft}
              detectedLocation={
                (geoCoords ?? persistentCoords)
                  ? {
                      lat: (geoCoords ?? persistentCoords)!.lat,
                      lon: (geoCoords ?? persistentCoords)!.lon,
                      label: weatherInfo?.location || locationName || persistentLocationLabel,
                    }
                  : null
              }
              busy={loading}
              onSubmit={handleRunCropAdvisor}
              onClose={() => setCropAdvisorOpen(false)}
            />
          )}
        </AnimatePresence>

        {/* Voice Conversation Mode Panel (Visually Distinct Voice Stage) */}
        {voiceConversationMode ? (
          <div
            data-testid="voice-conversation-stage"
            className="flex flex-1 flex-col justify-between overflow-hidden bg-gradient-to-b from-emerald-950 via-emerald-900 to-slate-900 text-white"
          >
            {/* Live Cycle Status & Dialogue History */}
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 sm:px-6">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-700/80 bg-emerald-950/70 px-4 py-2.5">
                <div className="flex items-center gap-2.5 text-xs font-bold uppercase tracking-wide text-emerald-200">
                  {isListening && (
                    <>
                      <span
                        aria-hidden="true"
                        className="inline-block h-2.5 w-2.5 rounded-full bg-red-400 animate-ping"
                      />
                      <VoiceListeningWave audioLevel={micAudioLevel} barCount={7} variant="dark" />
                    </>
                  )}
                  {!isListening && speakingMessageId && (
                    <AssistantSpeakingWave paused={isSpeechPaused} darkSurface />
                  )}
                  <span>
                    {isListening
                      ? strings.listening
                      : loading
                        ? strings.thinking
                        : speakingMessageId
                          ? isSpeechPaused
                            ? strings.pauseSpeech
                            : strings.speaking
                          : strings.readyToSpeak}
                  </span>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-emerald-100">
                  <input
                    type="checkbox"
                    checked={autoContinueVoiceCycle}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setAutoContinueVoiceCycle(next);
                      if (!next) {
                        clearAutoListenTimer();
                        manualCycleStopRef.current = true;
                      } else {
                        manualCycleStopRef.current = false;
                      }
                    }}
                    className="rounded border-emerald-500 text-emerald-600"
                  />
                  <span>{strings.autoContinueCycleLabel}</span>
                </label>
              </div>

              {voiceCyclePausedNotice && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900">
                  {voiceCyclePausedNotice}
                </div>
              )}

              {/* Scrollable Recent Verbal Dialogue Turns */}
              <div className="space-y-3">
                <AnimatePresence initial={false}>
                  {messages.slice(-4).map((msg) => {
                    const isUser = msg.role === 'user';
                    const liveBookingStatus = msg.bookingResult
                      ? (bookings?.find((b) => b.id === msg.bookingResult!.id)?.status ??
                        msg.bookingResult.status)
                      : null;
                    const isBookingApproved = liveBookingStatus
                      ? isConfirmedBookingStatus(liveBookingStatus)
                      : false;

                    return (
                      <motion.div
                        key={msg.id}
                        initial={
                          prefersReduced
                            ? { opacity: 0 }
                            : isUser
                              ? { opacity: 0, x: 14 }
                              : { opacity: 0, y: 6 }
                        }
                        animate={{ opacity: 1, x: 0, y: 0 }}
                        transition={{ duration: prefersReduced ? 0.1 : 0.22, ease: 'easeOut' }}
                        className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[92%] rounded-xl px-4 py-3 ${
                            isUser
                              ? 'bg-emerald-700 text-white shadow-sm'
                              : msg.error
                                ? 'border border-red-200 bg-red-50 text-red-900'
                                : 'border border-slate-200 bg-white text-slate-900 shadow-sm'
                          }`}
                        >
                          <p
                            className={`whitespace-pre-line ${
                              farmerHelpMode
                                ? 'text-lg leading-relaxed font-medium'
                                : 'text-[15px] leading-relaxed'
                            }`}
                          >
                            {msg.text}
                          </p>
                          {!isUser && msg.error && msg.retryPrompt && (
                            <div className="mt-2.5 border-t border-red-200/80 pt-2">
                              <button
                                type="button"
                                disabled={loading}
                                onClick={() => handleRetryMessage(msg)}
                                className="inline-flex items-center gap-1.5 rounded-md border border-red-300 bg-white px-3 py-1 text-xs font-semibold text-red-800 hover:bg-red-100 disabled:opacity-50"
                              >
                                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                {strings.retryBtn}
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Crop Recommendation Card inside Voice Mode */}
                        {msg.cropRecommendation && (
                          <CropRecommendationView
                            result={msg.cropRecommendation}
                            language={language}
                            onRefine={() => {
                              cancelVoiceInput();
                              stopSpeaking();
                              setVoiceConversationMode(false);
                              setCropAdvisorOpen(true);
                            }}
                          />
                        )}

                        {/* Render Confirmation & Recommendation Cards in Voice Mode too */}
                        {msg.recommendedEquipment && msg.recommendedEquipment.length > 0 && (
                          <div className="mt-2 w-full max-w-[92%] space-y-2">
                            {msg.recommendedEquipment.map((item) => {
                              const isCompared = Boolean(comparedEquipmentIds?.includes(item.id));
                              return (
                                <motion.div
                                  key={item.id}
                                  initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  transition={{ duration: 0.2 }}
                                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md ${
                                    isCompared
                                      ? 'border-emerald-400 bg-emerald-50 ring-2 ring-emerald-400/35'
                                      : 'border-slate-200 bg-white'
                                  }`}
                                >
                                  <div>
                                    <div className="font-semibold text-slate-900">{item.name}</div>
                                    <div className="font-mono-tabular text-slate-600">
                                      ₹{item.hourlyRate}/hr · ₹{item.dailyRate}/day ·{' '}
                                      {item.available ? 'Available' : 'Unavailable'}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => onOpenCompare(item)}
                                      className={`rounded-md border px-2.5 py-1 font-semibold ${
                                        isCompared
                                          ? 'border-emerald-700 bg-emerald-100 text-emerald-900'
                                          : 'border-slate-300 text-slate-700'
                                      }`}
                                    >
                                      {strings.compareBtn}
                                    </button>
                                    {item.available ? (
                                      <button
                                        type="button"
                                        onClick={() => onOpenDirectBooking(item)}
                                        className="rounded-md bg-emerald-700 px-2.5 py-1 font-semibold text-white"
                                      >
                                        {strings.bookThisBtn}
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => handleCreateAvailabilityAlert(item)}
                                        className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 font-semibold text-amber-900"
                                      >
                                        {strings.notifyMeBtn}
                                      </button>
                                    )}
                                  </div>
                                </motion.div>
                              );
                            })}
                          </div>
                        )}

                        {msg.bookingDraft && msg.bookingDraft.readyToConfirm && (
                          <div className="mt-2 w-full max-w-[92%] rounded-xl border border-emerald-300 bg-white p-4 shadow-sm">
                            <h4 className="text-sm font-bold text-emerald-950">
                              {msg.bookingDraft.equipmentName} · {msg.bookingDraft.date} · {msg.bookingDraft.village}
                            </h4>
                            <p className="mt-1 text-xs text-slate-600">
                              Duration: {msg.bookingDraft.durationHours} hrs · Submits as Pending Admin Approval
                            </p>
                            <div className="mt-3 flex flex-wrap gap-2">
                              <button
                                type="button"
                                disabled={bookingBusyId === msg.id}
                                onClick={() => handleConfirmBookingDraft(msg.id, msg.bookingDraft!)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                              >
                                <CheckCircle2 className="h-4 w-4" />
                                {bookingBusyId === msg.id ? 'Submitting...' : strings.confirmBookingBtn}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCancelBookingDraft(msg.id)}
                                className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
                              >
                                {strings.cancelDraftBtn}
                              </button>
                            </div>
                          </div>
                        )}

                        {msg.bookingResult && (
                          <div
                            className={`mt-2 flex w-full max-w-[92%] items-center gap-2.5 rounded-xl border p-3.5 text-xs ${
                              isBookingApproved
                                ? 'border-emerald-400 bg-emerald-50 text-emerald-950'
                                : 'border-amber-200 bg-amber-50/90 text-slate-800'
                            }`}
                          >
                            {isBookingApproved && <GrowingPlantSuccess className="h-8 w-8" />}
                            <div>
                              <span
                                className={`font-bold ${
                                  isBookingApproved ? 'text-emerald-900' : 'text-amber-900'
                                }`}
                              >
                                {isBookingApproved
                                  ? `Booking Approved — ${msg.bookingResult.id}`
                                  : `Booking Submitted — ${msg.bookingResult.id}`}
                              </span>{' '}
                              ({liveBookingStatus ? formatBookingStatusLabel(liveBookingStatus) : ''})
                            </div>
                          </div>
                        )}

                        {msg.reminderDraft && (
                          <div className="mt-2 flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => handleSaveReminderDraft(msg.reminderDraft!)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white"
                            >
                              <Bell className="h-3.5 w-3.5" /> {strings.saveReminderBtn}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                downloadCalendarReminderIcs(
                                  msg.reminderDraft!.title,
                                  msg.reminderDraft!.dueDate,
                                  msg.reminderDraft!.amount,
                                )
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
                            >
                              <Calendar className="h-3.5 w-3.5" /> {strings.downloadCalendarBtn}
                            </button>
                          </div>
                        )}
                      </motion.div>
                    );
                  })}
                </AnimatePresence>

                {/* Live Interim Recognized Speech Bubble */}
                {(isListening || inputText) && (
                  <div className="flex justify-end">
                    <div className="max-w-[92%] rounded-xl border border-emerald-300 bg-white px-4 py-2.5 text-sm text-slate-800">
                      <span className="font-semibold text-emerald-800">{strings.youSaidLabel}: </span>
                      <span>{inputText || '...'}</span>
                    </div>
                  </div>
                )}

                <AnimatePresence>
                  {loading && (
                    <SeedlingThinkingLoader
                      label={advisorLoading ? strings.cropAdvisorAnalyzing : strings.thinking}
                      darkSurface
                    />
                  )}
                </AnimatePresence>

                <div ref={voiceEndRef} />
              </div>
            </div>

            {/* Push-to-Talk Control Deck */}
            <div className="border-t border-emerald-800/80 bg-emerald-950/85 px-4 py-5 text-center sm:px-6">
              <p className="mb-4 text-xs text-emerald-200">{strings.holdOrTapHint}</p>

              <div className="flex flex-col items-center gap-4">
                <div className="relative flex items-center justify-center">
                  {(isListening || isVoiceConversationActive) && (
                    <>
                      <span
                        aria-hidden="true"
                        data-testid="mic-pulse-ring-outer"
                        className={`pointer-events-none absolute h-32 w-32 rounded-full animate-ping ${
                          isListening ? 'bg-red-500/35' : 'bg-emerald-400/25'
                        }`}
                      />
                      <span
                        aria-hidden="true"
                        data-testid="mic-pulse-ring-inner"
                        className={`pointer-events-none absolute h-28 w-28 rounded-full border-2 animate-pulse ${
                          isListening
                            ? 'border-red-300/80 bg-red-500/25'
                            : 'border-emerald-300/70 bg-emerald-500/20'
                        }`}
                      />
                    </>
                  )}
                  <button
                    type="button"
                    disabled={loading}
                    aria-label={isListening ? strings.tapToStop : strings.tapToSpeak}
                    onPointerDown={() => {
                      if (loading) return;
                      pressStartRef.current = Date.now();
                      if (speakingMessageId || !isListening) {
                        // Start listening (or barge-in over assistant TTS)
                        ignoreNextClickRef.current = true;
                        startVoiceInput(true);
                      } else {
                        ignoreNextClickRef.current = false;
                      }
                    }}
                    onPointerUp={() => {
                      const startedAt = pressStartRef.current;
                      pressStartRef.current = null;
                      if (!isListeningRef.current || startedAt === null) return;
                      // Hold-to-talk release (> 450ms) stops & sends immediately
                      if (Date.now() - startedAt > 450) {
                        ignoreNextClickRef.current = true;
                        stopVoiceInput();
                      }
                    }}
                    onClick={() => {
                      if (ignoreNextClickRef.current) {
                        ignoreNextClickRef.current = false;
                        return;
                      }
                      if (isListeningRef.current) {
                        stopVoiceInput();
                      } else if (!loading) {
                        startVoiceInput(true);
                      }
                    }}
                    className={`relative z-10 flex h-24 w-24 flex-col items-center justify-center rounded-full border-4 transition-transform active:scale-95 disabled:opacity-50 ${
                      isListening
                        ? 'border-red-200 bg-red-600 text-white shadow-xl'
                        : speakingMessageId
                          ? 'border-amber-200 bg-emerald-700 text-white shadow-xl'
                          : 'border-emerald-300 bg-emerald-600 text-white shadow-xl hover:bg-emerald-500'
                    }`}
                  >
                    <span
                      data-testid="voice-mic-icon-container"
                      className={`inline-flex items-center justify-center rounded-full p-1.5 ${
                        isListening || isVoiceConversationActive ? 'animate-pulse' : ''
                      }`}
                    >
                      {isListening ? <MicOff className="h-8 w-8" /> : <Mic className="h-8 w-8" />}
                    </span>
                    <span className="mt-0.5 px-1 text-[11px] font-semibold leading-tight">
                      {isListening
                        ? strings.tapToStop
                        : speakingMessageId
                          ? strings.interruptAndSpeak
                          : strings.tapToSpeak}
                    </span>
                  </button>
                </div>

                {isListening && (
                  <div className="flex items-center justify-center gap-2.5 rounded-full border border-red-400/40 bg-red-950/50 px-3.5 py-1.5">
                    <VoiceListeningWave audioLevel={micAudioLevel} barCount={9} variant="dark" />
                    <span className="text-xs font-semibold text-red-100">{strings.listening}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-center gap-2">
                  {isListening && (
                    <button
                      type="button"
                      onClick={cancelVoiceInput}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-800 hover:bg-red-100"
                    >
                      <X className="h-3.5 w-3.5" /> {strings.cancelVoice}
                    </button>
                  )}

                  {speakingMessageId && (
                    <>
                      <div className="inline-flex items-center gap-2 rounded-lg border border-teal-400/40 bg-teal-950/60 px-3 py-1.5">
                        <AssistantSpeakingWave paused={isSpeechPaused} darkSurface />
                        <span className="text-xs font-medium text-teal-100">
                          {isSpeechPaused ? strings.pauseSpeech : strings.speaking}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={togglePauseSpeech}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-900"
                      >
                        {isSpeechPaused ? (
                          <>
                            <Play className="h-3.5 w-3.5" /> {strings.resumeSpeech}
                          </>
                        ) : (
                          <>
                            <Pause className="h-3.5 w-3.5" /> {strings.pauseSpeech}
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          manualCycleStopRef.current = true;
                          stopSpeaking();
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                      >
                        <Square className="h-3.5 w-3.5" /> {strings.stopSpeech}
                      </button>
                    </>
                  )}

                  {!speakingMessageId && !isListening && messages.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const lastBot = [...messages]
                          .reverse()
                          .find((m) => m.role === 'assistant' && !m.error);
                        if (lastBot) {
                          speakText(lastBot.id, lastBot.text, lastBot.language, {
                            autoContinueAfterSpeech: false,
                          });
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <Volume2 className="h-3.5 w-3.5 text-emerald-700" /> {strings.replayReply}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      cancelVoiceInput();
                      stopSpeaking();
                      setVoiceConversationMode(false);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                  >
                    {strings.backToTyping}
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* Standard Chat Message Area */
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 sm:px-6">
            <AnimatePresence initial={false}>
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                const isCurrentlySpeaking = speakingMessageId === msg.id;
                const liveBookingStatus = msg.bookingResult
                  ? (bookings?.find((b) => b.id === msg.bookingResult!.id)?.status ??
                    msg.bookingResult.status)
                  : null;
                const isBookingApproved = liveBookingStatus
                  ? isConfirmedBookingStatus(liveBookingStatus)
                  : false;

                return (
                  <motion.div
                    key={msg.id}
                    initial={
                      prefersReduced
                        ? { opacity: 0 }
                        : isUser
                          ? { opacity: 0, x: 14 }
                          : { opacity: 0, y: 6 }
                    }
                    animate={{ opacity: 1, x: 0, y: 0 }}
                    transition={{ duration: prefersReduced ? 0.1 : 0.22, ease: 'easeOut' }}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[92%] rounded-2xl px-4 py-3 ${
                        isUser
                          ? 'bg-gradient-to-br from-emerald-700 to-teal-700 text-white shadow-sm'
                          : msg.error
                            ? 'border border-red-200 bg-red-50 text-red-900'
                            : 'border border-emerald-100 bg-white text-slate-900 shadow-sm'
                      }`}
                    >
                      {!isUser && msg.verificationSource && !msg.error && (
                        <div className="mb-1.5 text-[11px] font-medium text-emerald-800">
                          {msg.verificationSource === 'verified_db'
                            ? strings.verifiedDbLabel
                            : msg.verificationSource === 'mixed'
                              ? strings.mixedGuidanceLabel
                              : strings.generalGuidanceLabel}
                        </div>
                      )}

                      {msg.imagePreviewUrl && (
                        <img
                          src={msg.imagePreviewUrl}
                          alt="Uploaded crop photograph"
                          referrerPolicy="no-referrer"
                          className="mb-2 max-h-48 rounded-lg border border-emerald-600/30 object-cover"
                        />
                      )}

                      <p
                        className={`whitespace-pre-line ${
                          farmerHelpMode ? 'text-base leading-relaxed font-medium' : 'text-[15px] leading-relaxed'
                        }`}
                      >
                        {msg.text}
                      </p>

                      {/* Retry Control for Failed Messages */}
                      {!isUser && msg.error && msg.retryPrompt && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-red-200/80 pt-2">
                          <button
                            type="button"
                            disabled={loading}
                            onClick={() => handleRetryMessage(msg)}
                            className="inline-flex items-center gap-1.5 rounded-md border border-red-300 bg-white px-3 py-1 text-xs font-semibold text-red-800 hover:bg-red-100 disabled:opacity-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            {strings.retryBtn}
                          </button>
                        </div>
                      )}

                      {/* Speech Controls for Assistant Messages */}
                      {!isUser && !msg.error && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-slate-200/80 pt-2">
                          {!isCurrentlySpeaking ? (
                            <button
                              type="button"
                              onClick={() => speakText(msg.id, msg.text, msg.language)}
                              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                            >
                              <Volume2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                              {strings.speakReply}
                            </button>
                          ) : (
                            <>
                              <AssistantSpeakingWave paused={isSpeechPaused} />
                              <button
                                type="button"
                                onClick={togglePauseSpeech}
                                className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900"
                              >
                                {isSpeechPaused ? (
                                  <>
                                    <Play className="h-3.5 w-3.5" /> {strings.resumeSpeech}
                                  </>
                                ) : (
                                  <>
                                    <Pause className="h-3.5 w-3.5" /> {strings.pauseSpeech}
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={stopSpeaking}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700"
                              >
                                <Square className="h-3.5 w-3.5" /> {strings.stopSpeech}
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Climate & Crop Recommendation Cards */}
                    {msg.cropRecommendation && (
                      <CropRecommendationView
                        result={msg.cropRecommendation}
                        language={language}
                        onRefine={() => setCropAdvisorOpen(true)}
                      />
                    )}

                    {/* Recommended Equipment Cards */}
                    {msg.recommendedEquipment && msg.recommendedEquipment.length > 0 && (
                      <div className="mt-2.5 w-full max-w-[92%] space-y-2">
                        {msg.recommendedEquipment.map((item) => {
                          const isCompared = Boolean(comparedEquipmentIds?.includes(item.id));
                          const cardKey = `${msg.id}-${item.id}`;
                          const isExpanded = expandedChatEquipId === cardKey;

                          return (
                            <motion.div
                              key={item.id}
                              initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.2, ease: 'easeOut' }}
                              className={`rounded-xl border p-3.5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md ${
                                isCompared
                                  ? 'border-emerald-500 bg-emerald-50/40 ring-2 ring-emerald-500/30'
                                  : 'border-slate-200 bg-white'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="min-w-0 flex-1">
                                  <div className="font-semibold text-slate-900">{item.name}</div>
                                  <div className="mt-0.5 text-xs text-slate-600">
                                    {item.horsepowerOrCapacity} ·{' '}
                                    <span className="font-mono-tabular font-semibold text-slate-900">
                                      ₹{item.hourlyRate}/hr
                                    </span>{' '}
                                    ·{' '}
                                    <span className="font-mono-tabular font-semibold text-slate-900">
                                      ₹{item.dailyRate}/day
                                    </span>
                                  </div>
                                  <div
                                    className={`mt-1 text-xs font-medium ${
                                      item.available ? 'text-emerald-700' : 'text-amber-700'
                                    }`}
                                  >
                                    {item.available ? 'Available' : 'Unavailable'} — {item.availabilityNote}
                                  </div>
                                </div>
                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedChatEquipId(isExpanded ? null : cardKey)
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                                  >
                                    {isExpanded ? (
                                      <>
                                        Specs <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                                      </>
                                    ) : (
                                      <>
                                        Specs <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                                      </>
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onOpenCompare(item)}
                                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                                      isCompared
                                        ? 'border-emerald-700 bg-emerald-100 text-emerald-900'
                                        : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                                    }`}
                                  >
                                    {strings.compareBtn}
                                  </button>
                                  {item.available ? (
                                    <button
                                      type="button"
                                      onClick={() => onOpenDirectBooking(item)}
                                      className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                                    >
                                      {strings.bookThisBtn}
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => handleCreateAvailabilityAlert(item)}
                                      className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                                    >
                                      {strings.notifyMeBtn}
                                    </button>
                                  )}
                                </div>
                              </div>

                              <AnimatePresence initial={false}>
                                {isExpanded && (
                                  <motion.div
                                    initial={{ opacity: 0, height: 0 }}
                                    animate={{ opacity: 1, height: 'auto' }}
                                    exit={{ opacity: 0, height: 0 }}
                                    transition={{ duration: prefersReduced ? 0.1 : 0.2, ease: 'easeOut' }}
                                    className="overflow-hidden"
                                  >
                                    <div className="mt-2.5 space-y-1 border-t border-slate-100 pt-2 text-xs text-slate-600">
                                      <div>
                                        <span className="font-semibold text-slate-800">Suitable Crops: </span>
                                        {item.suitableCrops.join(', ')}
                                      </div>
                                      <div>
                                        <span className="font-semibold text-slate-800">Specs: </span>
                                        {item.specs.join(' · ')}
                                      </div>
                                    </div>
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </motion.div>
                          );
                        })}
                      </div>
                    )}

                    {/* Conversational Booking Review & Confirmation Card */}
                    {msg.bookingDraft && msg.bookingDraft.readyToConfirm && (
                      <div className="mt-2.5 w-full max-w-[92%] rounded-xl border border-emerald-300 bg-emerald-50/70 p-4">
                        <h4 className="text-sm font-bold text-emerald-950">
                          Review Booking Request (Confirmation Required)
                        </h4>
                        <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-slate-700">
                          <div>
                            <dt className="text-slate-500">Equipment</dt>
                            <dd className="font-semibold text-slate-900">{msg.bookingDraft.equipmentName}</dd>
                          </div>
                          <div>
                            <dt className="text-slate-500">Date</dt>
                            <dd className="font-mono-tabular font-semibold text-slate-900">{msg.bookingDraft.date}</dd>
                          </div>
                          <div>
                            <dt className="text-slate-500">Village</dt>
                            <dd className="font-semibold text-slate-900">{msg.bookingDraft.village}</dd>
                          </div>
                          <div>
                            <dt className="text-slate-500">Duration</dt>
                            <dd className="font-mono-tabular font-semibold text-slate-900">
                              {msg.bookingDraft.durationHours} hours
                            </dd>
                          </div>
                        </dl>
                        <p className="mt-2 text-xs text-slate-600">
                          Submitted requests enter "Pending Admin Approval" until confirmed by a hub coordinator.
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={bookingBusyId === msg.id}
                            onClick={() => handleConfirmBookingDraft(msg.id, msg.bookingDraft!)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            {bookingBusyId === msg.id ? 'Submitting...' : strings.confirmBookingBtn}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCancelBookingDraft(msg.id)}
                            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            {strings.cancelDraftBtn}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Confirmed Backend Booking Receipt (Success animation ONLY when Approved) */}
                    {msg.bookingResult && (
                      <div
                        className={`mt-2.5 flex w-full max-w-[92%] items-start gap-3 rounded-xl border p-4 ${
                          isBookingApproved
                            ? 'border-emerald-400 bg-emerald-50/70'
                            : 'border-amber-200 bg-amber-50/50'
                        }`}
                      >
                        {isBookingApproved && <GrowingPlantSuccess className="h-9 w-9" />}
                        <div className="min-w-0 flex-1">
                          <div
                            className={`flex items-center gap-2 text-sm font-bold ${
                              isBookingApproved ? 'text-emerald-900' : 'text-amber-900'
                            }`}
                          >
                            {!isBookingApproved && <CheckCircle2 className="h-4 w-4 text-amber-700" />}
                            {isBookingApproved
                              ? `Booking Approved — ${msg.bookingResult.id}`
                              : `Booking Submitted — ${msg.bookingResult.id}`}
                          </div>
                          <p className="mt-1 text-xs text-slate-700">
                            {msg.bookingResult.equipmentName} · {msg.bookingResult.date} · {msg.bookingResult.village} · Status:{' '}
                            <span
                              className={`font-semibold ${
                                isBookingApproved ? 'text-emerald-800' : 'text-amber-700'
                              }`}
                            >
                              {liveBookingStatus ? formatBookingStatusLabel(liveBookingStatus) : ''}
                            </span>{' '}
                            · Estimated:{' '}
                            <span className="font-mono-tabular font-semibold">₹{msg.bookingResult.estimatedTotal}</span>
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Smart Farming Activity Planner Card */}
                    {msg.activityChecklist && (
                      <div className="mt-2.5 w-full max-w-[92%] rounded-xl border border-slate-200 bg-white p-4">
                        <h4 className="text-sm font-bold text-slate-900">
                          Activity Plan: {msg.activityChecklist.activityTitle}
                        </h4>
                        <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-slate-700">
                          {msg.activityChecklist.steps.map((s, idx) => (
                            <li key={idx}>{s}</li>
                          ))}
                        </ul>
                        {msg.activityChecklist.suggestedCategories.length > 0 && (
                          <p className="mt-2 text-xs text-slate-600">
                            <span className="font-semibold text-slate-900">Suggested categories: </span>
                            {msg.activityChecklist.suggestedCategories.join(' · ')}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Smart Repayment Reminder Draft Card */}
                    {msg.reminderDraft && (
                      <div className="mt-2.5 w-full max-w-[92%] rounded-xl border border-emerald-200 bg-white p-4">
                        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                          <Bell className="h-4 w-4 text-emerald-700" />
                          {msg.reminderDraft.title}
                        </div>
                        <p className="mt-1 text-xs text-slate-600 font-mono-tabular">
                          Due: {msg.reminderDraft.dueDate}
                          {msg.reminderDraft.amount !== null ? ` · ₹${msg.reminderDraft.amount}` : ''}
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => handleSaveReminderDraft(msg.reminderDraft!)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                          >
                            <Bell className="h-3.5 w-3.5" /> {strings.saveReminderBtn}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              downloadCalendarReminderIcs(
                                msg.reminderDraft!.title,
                                msg.reminderDraft!.dueDate,
                                msg.reminderDraft!.amount,
                              )
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Calendar className="h-3.5 w-3.5" /> {strings.downloadCalendarBtn}
                          </button>
                        </div>
                      </div>
                    )}
                  </motion.div>
                );
              })}
            </AnimatePresence>

            <AnimatePresence>
              {loading && (
                <SeedlingThinkingLoader
                  label={advisorLoading ? strings.cropAdvisorAnalyzing : strings.thinking}
                />
              )}
            </AnimatePresence>

            {/* Suggested Question Buttons (Staggered Entrance) */}
            {(isFreshConversation || farmerHelpMode) && (
              <div className="pt-2">
                <p className="mb-2 text-xs font-semibold text-slate-500">
                  {strings.suggestedTitle}
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <motion.button
                    type="button"
                    initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: prefersReduced ? 0.1 : 0.22,
                      ease: 'easeOut',
                    }}
                    onClick={() => setCropAdvisorOpen(true)}
                    className={`sm:col-span-2 flex items-center justify-between gap-2 rounded-xl border border-emerald-400 bg-gradient-to-r from-emerald-50 via-white to-teal-50 text-left font-semibold text-emerald-950 shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:border-emerald-500 hover:shadow ${
                      farmerHelpMode ? 'px-4 py-3 text-sm' : 'px-3.5 py-2.5 text-xs'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Sprout className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                      <span>{strings.cropAdvisorBtn}</span>
                    </span>
                    <span className="text-[11px] font-medium text-emerald-700">
                      5-yr Climate + Soil
                    </span>
                  </motion.button>

                  {strings.suggestions.map((s, idx) => (
                    <motion.button
                      key={s.id}
                      type="button"
                      initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: prefersReduced ? 0.1 : 0.22,
                        delay: prefersReduced ? 0 : (idx + 1) * 0.04,
                        ease: 'easeOut',
                      }}
                      onClick={() => handleSendMessage(s.prompt)}
                      className={`rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50/70 to-white text-left font-medium text-emerald-950 transition-all duration-150 hover:-translate-y-0.5 hover:border-emerald-300 hover:bg-emerald-50 hover:shadow-sm ${
                        farmerHelpMode ? 'px-4 py-3 text-sm' : 'px-3 py-2 text-xs'
                      }`}
                    >
                      {s.label}
                    </motion.button>
                  ))}
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        )}

        {/* Chat Input Footer */}
        {!voiceConversationMode && (
          <div className="border-t border-slate-200 bg-white p-3.5 sm:px-6">
            {attachedImage && (
              <div className="mb-2.5 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 p-2">
                <div className="flex items-center gap-2.5">
                  <img
                    src={attachedImage.previewUrl}
                    alt="Selected crop photo"
                    className="h-12 w-12 rounded-md object-cover"
                  />
                  <span className="text-xs font-medium text-emerald-950">
                    Crop photo ready for visual inspection
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setAttachedImage(null)}
                  className="rounded-md px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-white"
                >
                  {strings.removePhoto}
                </button>
              </div>
            )}

            {isListening && (
              <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900">
                <div className="flex items-center gap-2.5">
                  <VoiceListeningWave audioLevel={micAudioLevel} barCount={7} variant="light" />
                  <span className="font-semibold">{strings.listening}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={stopVoiceInput}
                    className="rounded bg-red-600 px-2.5 py-1 font-semibold text-white"
                  >
                    {strings.stopVoice}
                  </button>
                  <button
                    type="button"
                    onClick={cancelVoiceInput}
                    className="rounded border border-red-300 bg-white px-2.5 py-1 font-semibold text-red-800"
                  >
                    {strings.cancelVoice}
                  </button>
                </div>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendMessage();
              }}
              className="flex items-center gap-2"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleImagePick}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title={strings.uploadPhoto}
                aria-label={strings.uploadPhoto}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-100"
              >
                <Camera className="h-5 w-5" />
              </button>

              <div className="relative flex shrink-0 items-center justify-center">
                {(isListening || isVoiceConversationActive) && (
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-0 rounded-lg animate-ping ${
                      isListening ? 'bg-red-500/40' : 'bg-emerald-500/35'
                    }`}
                  />
                )}
                <button
                  type="button"
                  onClick={() => (isListening ? stopVoiceInput() : startVoiceInput(false))}
                  title={strings.startVoice}
                  aria-label={strings.startVoice}
                  className={`relative z-10 flex h-11 w-11 items-center justify-center rounded-lg border transition-colors ${
                    isListening
                      ? 'border-red-300 bg-red-600 text-white'
                      : 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  }`}
                >
                  <span
                    data-testid="inline-mic-icon-container"
                    className={`inline-flex items-center justify-center ${
                      isListening || isVoiceConversationActive ? 'animate-pulse' : ''
                    }`}
                  >
                    {isListening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
                  </span>
                </button>
              </div>

              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder={strings.inputPlaceholder}
                className={`h-11 min-w-0 flex-1 rounded-lg border border-slate-300 px-3.5 focus:border-emerald-700 focus:outline-none ${
                  farmerHelpMode ? 'text-base' : 'text-sm'
                }`}
              />

              <button
                type="submit"
                disabled={loading || (!inputText.trim() && !attachedImage)}
                className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                <span className="hidden sm:inline">{strings.send}</span>
              </button>
            </form>
          </div>
        )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
