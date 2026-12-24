import type { LanguageCode } from '../types.ts';

export interface LanguageStrings {
  code: LanguageCode;
  bcp47: string;
  nativeName: string;
  englishName: string;
  assistantTitle: string;
  assistantSubtitle: string;
  helpModeLabel: string;
  voiceModeLabel: string;
  backToTyping: string;
  clearChat: string;
  autoSpeakLabel: string;
  inputPlaceholder: string;
  send: string;
  listening: string;
  startVoice: string;
  stopVoice: string;
  cancelVoice: string;
  speakReply: string;
  pauseSpeech: string;
  resumeSpeech: string;
  stopSpeech: string;
  uploadPhoto: string;
  removePhoto: string;
  thinking: string;
  speaking: string;
  readyToSpeak: string;
  pushToTalkPrompt: string;
  tapToSpeak: string;
  tapToStop: string;
  suggestedTitle: string;
  suggestions: Array<{ id: string; label: string; prompt: string }>;
  welcomeMessage: string;
  micUnsupported: string;
  micPermissionDenied: string;
  micGenericError: string;
  ttsUnsupported: string;
  ttsLanguageNotice: string;
  confirmBookingBtn: string;
  cancelDraftBtn: string;
  loginRequiredForBooking: string;
  verifiedDbLabel: string;
  generalGuidanceLabel: string;
  mixedGuidanceLabel: string;
  bookThisBtn: string;
  compareBtn: string;
  notifyMeBtn: string;
  saveReminderBtn: string;
  downloadCalendarBtn: string;
  weatherCheckBtn: string;
  autoContinueCycleLabel: string;
  interruptAndSpeak: string;
  replayReply: string;
  holdOrTapHint: string;
  bookingNeedsTapHint: string;
  youSaidLabel: string;
  retryBtn: string;
  useGpsBtn: string;
  locatingLabel: string;
  locationPlaceholder: string;
  updateLocationBtn: string;
  gpsPermissionDenied: string;
  gpsUnsupported: string;
  gpsUnavailable: string;
  cropAdvisorBtn: string;
  cropAdvisorTitle: string;
  cropAdvisorSubtitle: string;
  cropAdvisorAnalyzing: string;
  cropAdvisorMissingLoc: string;
  cropAdvisorRunBtn: string;
  cropAdvisorCloseBtn: string;
  cropAdvisorUseGps: string;
  cropAdvisorPickMap: string;
  cropAdvisorHideMap: string;
  cropAdvisorUseDetectedPrefix: string;
  cropAdvisorLocPlaceholder: string;
  cropAdvisorSoilLabel: string;
  cropAdvisorSoilTestToggle: string;
  cropAdvisorWaterLabel: string;
  cropAdvisorIrrigationLabel: string;
  cropAdvisorSizeLabel: string;
  cropAdvisorRefineBtn: string;
  cropAdvisorStrongLabel: string;
  cropAdvisorModerateLabel: string;
  cropAdvisorUncertainLabel: string;
}

export const CHATBOT_STRINGS: Record<LanguageCode, LanguageStrings> = {
  en: {
    code: 'en',
    bcp47: 'en-IN',
    nativeName: 'English',
    englishName: 'English',
    assistantTitle: 'KrishiConnect AI Farming Assistant',
    assistantSubtitle: 'Equipment booking, smart finder, loans, crop care & voice help',
    helpModeLabel: 'Farmer Help Mode',
    voiceModeLabel: 'Voice Mode',
    backToTyping: 'Switch to Typing',
    clearChat: 'Clear Chat',
    autoSpeakLabel: 'Auto-read short replies',
    inputPlaceholder: 'Ask about tractors, prices, loans, crop care, or your booking...',
    send: 'Send',
    listening: 'Listening... speak now',
    startVoice: 'Voice Input',
    stopVoice: 'Stop',
    cancelVoice: 'Cancel',
    speakReply: 'Listen',
    pauseSpeech: 'Pause',
    resumeSpeech: 'Resume',
    stopSpeech: 'Stop',
    uploadPhoto: 'Crop Photo',
    removePhoto: 'Remove',
    thinking: 'Checking verified records...',
    speaking: 'Speaking response...',
    readyToSpeak: 'Push-to-Talk Ready',
    pushToTalkPrompt: 'Press the microphone button, speak your farming question, then review or send.',
    tapToSpeak: 'Tap & Speak',
    tapToStop: 'Tap to Finish',
    suggestedTitle: 'How can I help your farm today?',
    suggestions: [
      { id: 'find-eq', label: 'Find farming equipment', prompt: 'Show me available farming equipment and how to choose one.' },
      { id: 'book-tractor', label: 'Book a tractor', prompt: 'I want to book a tractor for field work.' },
      { id: 'check-price', label: 'Check equipment rental prices', prompt: 'What are the hourly and daily rental prices for equipment?' },
      { id: 'smart-finder', label: 'Find suitable machine for my farm', prompt: 'I have 3 acres of land and need to prepare my field for sowing. What machine fits?' },
      { id: 'loan-info', label: 'Agricultural loan information', prompt: 'Tell me about available agricultural loan options and required documents.' },
      { id: 'booking-status', label: 'Check my booking status', prompt: 'Where is my equipment booking? Please check my booking status.' },
      { id: 'next-repay', label: 'Check my next loan repayment', prompt: 'When is my next loan repayment date and can I set a reminder?' },
      { id: 'crop-care', label: 'Ask a farming question', prompt: 'I need advice on crop care, irrigation, and soil preparation.' },
    ],
    welcomeMessage:
      'Namaste! I am the KrishiConnect AI Farming Assistant. I can help you find and book equipment, check your bookings, understand agricultural loans and repayments, plan farm work, or check crop photos. You can type or press the microphone button to speak.',
    micUnsupported: 'Voice recognition is not supported in this browser. You can continue using text input.',
    micPermissionDenied: 'Microphone permission was denied. Please allow microphone access in your browser or use text input.',
    micGenericError: 'Could not recognize speech clearly. Please try again or type your question.',
    ttsUnsupported: 'Voice playback is not supported in this browser. Text responses remain available.',
    ttsLanguageNotice: 'A dedicated voice for this language is not installed on this device; reading with the nearest available voice.',
    confirmBookingBtn: 'Confirm & Submit Booking',
    cancelDraftBtn: 'Cancel Booking Draft',
    loginRequiredForBooking: 'Please sign in as a farmer before submitting a booking request.',
    verifiedDbLabel: 'Verified KrishiConnect Data',
    generalGuidanceLabel: 'General AI Farming Guidance',
    mixedGuidanceLabel: 'Verified Data + AI Guidance',
    bookThisBtn: 'Book This',
    compareBtn: 'Compare',
    notifyMeBtn: 'Alert When Available',
    saveReminderBtn: 'Save Repayment Reminder',
    downloadCalendarBtn: 'Add to Phone Calendar (.ics)',
    weatherCheckBtn: 'Check Weather Tips',
    autoContinueCycleLabel: 'Auto-listen after assistant replies',
    interruptAndSpeak: 'Interrupt & Speak',
    replayReply: 'Replay',
    holdOrTapHint: 'Tap mic (or hold Space) to speak, tap again when done.',
    bookingNeedsTapHint: 'Voice cycle paused—please review and confirm or cancel below.',
    youSaidLabel: 'You said',
    retryBtn: 'Retry',
    useGpsBtn: 'Use My GPS',
    locatingLabel: 'Detecting location...',
    locationPlaceholder: 'Enter village or town...',
    updateLocationBtn: 'Update',
    gpsPermissionDenied: 'Location permission was denied. Enter your village or district name instead.',
    gpsUnsupported: 'GPS location is not supported in this browser. Enter your village name instead.',
    gpsUnavailable: 'Could not detect location automatically. Enter your village or district name below.',
    cropAdvisorBtn: 'Crop Recommendation for My Field',
    cropAdvisorTitle: 'Crop & Climate Advisor for Your Field',
    cropAdvisorSubtitle: 'Uses 5-year weather history, upcoming outlook, and your field soil & water details.',
    cropAdvisorAnalyzing: 'Analyzing 5-year weather history and field conditions...',
    cropAdvisorMissingLoc: 'Please share your field location using GPS, map pin, or village/district name.',
    cropAdvisorRunBtn: 'Get Crop Recommendation',
    cropAdvisorCloseBtn: 'Close Advisor',
    cropAdvisorUseGps: 'Use GPS',
    cropAdvisorPickMap: 'Pick on Map',
    cropAdvisorHideMap: 'Hide Map',
    cropAdvisorUseDetectedPrefix: 'Use detected',
    cropAdvisorLocPlaceholder: 'Enter village, taluk, or district...',
    cropAdvisorSoilLabel: 'Soil Type (if known)',
    cropAdvisorSoilTestToggle: 'Add soil-test values (pH, N, P, K, moisture)',
    cropAdvisorWaterLabel: 'Water Source',
    cropAdvisorIrrigationLabel: 'Irrigation Method',
    cropAdvisorSizeLabel: 'Field Size (approx.)',
    cropAdvisorRefineBtn: 'Answer Missing Info / Update Field Details',
    cropAdvisorStrongLabel: 'Strong Option',
    cropAdvisorModerateLabel: 'Moderate Option',
    cropAdvisorUncertainLabel: 'Uncertain — Needs Verification',
  },
  kn: {
    code: 'kn',
    bcp47: 'kn-IN',
    nativeName: 'ಕನ್ನಡ',
    englishName: 'Kannada',
    assistantTitle: 'ಕೃಷಿಕನೆಕ್ಟ್ AI ಕೃಷಿ ಸಹಾಯಕ',
    assistantSubtitle: 'ಉಪಕರಣ ಬುಕಿಂಗ್, ಸ್ಮಾರ್ಟ್ ಆಯ್ಕೆ, ಸಾಲ ಮಾಹಿತಿ ಮತ್ತು ಧ್ವನಿ ಸಹಾಯ',
    helpModeLabel: 'ರೈತ ಸರಳ ಮೋಡ್',
    voiceModeLabel: 'ಧ್ವನಿ ಮೋಡ್',
    backToTyping: 'ಟೈಪಿಂಗ್‌ಗೆ ಹಿಂತಿರುಗಿ',
    clearChat: 'ಚಾಟ್ ಅಳಿಸಿ',
    autoSpeakLabel: 'ಚಿಕ್ಕ ಉತ್ತರಗಳನ್ನು ಓದಿ',
    inputPlaceholder: 'ಟ್ರ್ಯಾಕ್ಟರ್, ಬಾಡಿಗೆ ದರ, ಸಾಲ, ಬೆಳೆ ಆರೈಕೆ ಅಥವಾ ಬುಕಿಂಗ್ ಬಗ್ಗೆ ಕೇಳಿ...',
    send: 'ಕಳುಹಿಸಿ',
    listening: 'ಕೇಳಿಸಿಕೊಳ್ಳುತ್ತಿದೆ... ಈಗ ಮಾತನಾಡಿ',
    startVoice: 'ಧ್ವನಿ ಇನ್‌ಪುಟ್',
    stopVoice: 'ನಿಲ್ಲಿಸಿ',
    cancelVoice: 'ರದ್ದುಮಾಡಿ',
    speakReply: 'ಕೇಳಿ',
    pauseSpeech: 'ವಿರಾಮ',
    resumeSpeech: 'ಮುಂದುವರಿಸಿ',
    stopSpeech: 'ನಿಲ್ಲಿಸಿ',
    uploadPhoto: 'ಬೆಳೆ ಫೋಟೋ',
    removePhoto: 'ತೆಗೆಯಿರಿ',
    thinking: 'ಮಾಹಿತಿ ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ...',
    speaking: 'ಉತ್ತರ ಓದಲಾಗುತ್ತಿದೆ...',
    readyToSpeak: 'ಮಾತನಾಡಲು ಸಿದ್ಧ',
    pushToTalkPrompt: 'ಮೈಕ್ ಬಟನ್ ಒತ್ತಿ, ನಿಮ್ಮ ಕೃಷಿ ಪ್ರಶ್ನೆಯನ್ನು ಮಾತನಾಡಿ, ನಂತರ ಪರಿಶೀಲಿಸಿ ಕಳುಹಿಸಿ.',
    tapToSpeak: 'ಒತ್ತಿ ಮಾತನಾಡಿ',
    tapToStop: 'ನಿಲ್ಲಿಸಲು ಒತ್ತಿ',
    suggestedTitle: 'ಇಂದು ನಿಮ್ಮ ಕೃಷಿಗೆ ನಾನು ಹೇಗೆ ಸಹಾಯ ಮಾಡಲಿ?',
    suggestions: [
      { id: 'find-eq', label: 'ಕೃಷಿ ಉಪಕರಣಗಳನ್ನು ಹುಡುಕಿ', prompt: 'ಲಭ್ಯವಿರುವ ಕೃಷಿ ಉಪಕರಣಗಳು ಮತ್ತು ಅವುಗಳ ಉಪಯೋಗ ತಿಳಿಸಿ.' },
      { id: 'book-tractor', label: 'ಟ್ರ್ಯಾಕ್ಟರ್ ಬುಕ್ ಮಾಡಿ', prompt: 'ನಾನು ಹೊಲದ ಕೆಲಸಕ್ಕೆ ಟ್ರ್ಯಾಕ್ಟರ್ ಬುಕ್ ಮಾಡಲು ಬಯಸುತ್ತೇನೆ.' },
      { id: 'check-price', label: 'ಉಪಕರಣ ಬಾಡಿಗೆ ದರ ನೋಡಿ', prompt: 'ಉಪಕರಣಗಳ ಗಂಟೆಯ ಮತ್ತು ದಿನದ ಬಾಡಿಗೆ ದರ ಎಷ್ಟು?' },
      { id: 'smart-finder', label: 'ನನ್ನ ಹೊಲಕ್ಕೆ ಸೂಕ್ತ ಯಂತ್ರ ಹುಡುಕಿ', prompt: 'ನನ್ನ ಬಳಿ 3 ಎಕರೆ ಜಮೀನಿದೆ, ಬಿತ್ತನೆಗೆ ಹೊಲ ಸಿದ್ಧಪಡಿಸಬೇಕು. ಯಾವ ಯಂತ್ರ ಸೂಕ್ತ?' },
      { id: 'loan-info', label: 'ಕೃಷಿ ಸಾಲದ ಮಾಹಿತಿ', prompt: 'ಕೃಷಿ ಸಾಲದ ಮಾಹಿತಿ ಮತ್ತು ಬೇಕಾದ ದಾಖಲೆಗಳ ಬಗ್ಗೆ ತಿಳಿಸಿ.' },
      { id: 'booking-status', label: 'ನನ್ನ ಬುಕಿಂಗ್ ಸ್ಥಿತಿ ನೋಡಿ', prompt: 'ನನ್ನ ಉಪಕರಣ ಬುಕಿಂಗ್ ಸ್ಥಿತಿ ಏನಾಗಿದೆ?' },
      { id: 'next-repay', label: 'ಮುಂದಿನ ಸಾಲ ಮರುಪಾವತಿ ನೋಡಿ', prompt: 'ನನ್ನ ಮುಂದಿನ ಸಾಲ ಮರುಪಾವತಿ ದಿನಾಂಕ ಯಾವಾಗ? ನೆನಪಿಸುವಿಕೆ ಹಾಕಬಹುದೇ?' },
      { id: 'crop-care', label: 'ಬೆಳೆ ಅಥವಾ ಕೃಷಿ ಪ್ರಶ್ನೆ ಕೇಳಿ', prompt: 'ಬೆಳೆ ಆರೈಕೆ, ನೀರಾವರಿ ಮತ್ತು ಮಣ್ಣು ಸಿದ್ಧತೆ ಬಗ್ಗೆ ಸಲಹೆ ನೀಡಿ.' },
    ],
    welcomeMessage:
      'ನಮಸ್ಕಾರ! ನಾನು ಕೃಷಿಕನೆಕ್ಟ್ AI ಕೃಷಿ ಸಹಾಯಕ. ಕೃಷಿ ಉಪಕರಣಗಳನ್ನು ಹುಡುಕಲು, ಬುಕ್ ಮಾಡಲು, ನಿಮ್ಮ ಬುಕಿಂಗ್ ಸ್ಥಿತಿ ನೋಡಲು, ಸಾಲ ಮತ್ತು ಮರುಪಾವತಿ ತಿಳಿಯಲು ಹಾಗೂ ಬೆಳೆ ಫೋಟೋ ಪರಿಶೀಲಿಸಲು ನಾನು ಸಹಾಯ ಮಾಡುತ್ತೇನೆ. ಟೈಪ್ ಮಾಡಿ ಅಥವಾ ಮೈಕ್ ಒತ್ತಿ ಮಾತನಾಡಿ.',
    micUnsupported: 'ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಧ್ವನಿ ಗುರುತಿಸುವಿಕೆ ಲಭ್ಯವಿಲ್ಲ. ದಯವಿಟ್ಟು ಟೈಪ್ ಮಾಡಿ ಮುಂದುವರಿಯಿರಿ.',
    micPermissionDenied: 'ಮೈಕ್ರೋಫೋನ್ ಅನುಮತಿ ನಿರಾಕರಿಸಲಾಗಿದೆ. ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಅನುಮತಿ ನೀಡಿ ಅಥವಾ ಟೈಪ್ ಮಾಡಿ.',
    micGenericError: 'ಧ್ವನಿ ಸ್ಪಷ್ಟವಾಗಿ ಕೇಳಿಸಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ ಅಥವಾ ಟೈಪ್ ಮಾಡಿ.',
    ttsUnsupported: 'ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಧ್ವನಿ ಓದುವ ಸೌಲಭ್ಯ ಲಭ್ಯವಿಲ್ಲ. ಪಠ್ಯ ಉತ್ತರವನ್ನು ಓದಬಹುದು.',
    ttsLanguageNotice: 'ಈ ಸಾಧನದಲ್ಲಿ ಕನ್ನಡ ಧ್ವನಿ ಲಭ್ಯವಿಲ್ಲದಿರಬಹುದು; ಲಭ್ಯವಿರುವ ಸಮೀಪದ ಧ್ವನಿಯಲ್ಲಿ ಓದಲಾಗುತ್ತಿದೆ.',
    confirmBookingBtn: 'ಖಚಿತಪಡಿಸಿ ಮತ್ತು ಬುಕಿಂಗ್ ಕಳುಹಿಸಿ',
    cancelDraftBtn: 'ಬುಕಿಂಗ್ ರದ್ದುಮಾಡಿ',
    loginRequiredForBooking: 'ಬುಕಿಂಗ್ ಕಳುಹಿಸುವ ಮೊದಲು ದಯವಿಟ್ಟು ರೈತ ಖಾತೆಗೆ ಲಾಗಿನ್ ಆಗಿ.',
    verifiedDbLabel: 'ಪರಿಶೀಲಿಸಿದ ಕೃಷಿಕನೆಕ್ಟ್ ಮಾಹಿತಿ',
    generalGuidanceLabel: 'ಸಾಮಾನ್ಯ AI ಕೃಷಿ ಮಾರ್ಗದರ್ಶನ',
    mixedGuidanceLabel: 'ಪರಿಶೀಲಿಸಿದ ಮಾಹಿತಿ + ಕೃಷಿ ಸಲಹೆ',
    bookThisBtn: 'ಬುಕ್ ಮಾಡಿ',
    compareBtn: 'ಹೋಲಿಸಿ',
    notifyMeBtn: 'ಲಭ್ಯವಾದಾಗ ತಿಳಿಸಿ',
    saveReminderBtn: 'ಮರುಪಾವತಿ ನೆನಪಿಸುವಿಕೆ ಉಳಿಸಿ',
    downloadCalendarBtn: 'ಫೋನ್ ಕ್ಯಾಲೆಂಡರ್‌ಗೆ ಸೇರಿಸಿ (.ics)',
    weatherCheckBtn: 'ಹವಾಮಾನ ಸಲಹೆ ನೋಡಿ',
    autoContinueCycleLabel: 'ಉತ್ತರದ ನಂತರ ತಾನೇ ಕೇಳಲು ಸಿದ್ಧವಾಗಿರಿ',
    interruptAndSpeak: 'ನಿಲ್ಲಿಸಿ ಮಾತನಾಡಿ',
    replayReply: 'ಮತ್ತೆ ಕೇಳಿ',
    holdOrTapHint: 'ಮಾತನಾಡಲು ಮೈಕ್ ಒತ್ತಿ (ಅಥವಾ Space ಹಿಡಿಯಿರಿ), ಮುಗಿದಾಗ ಮತ್ತೆ ಒತ್ತಿ.',
    bookingNeedsTapHint: 'ದಯವಿಟ್ಟು ಕೆಳಗಿನ ಬುಕಿಂಗ್ ವಿವರ ಪರಿಶೀಲಿಸಿ ಖಚಿತಪಡಿಸಿ ಅಥವಾ ರದ್ದುಮಾಡಿ.',
    youSaidLabel: 'ನೀವು ಹೇಳಿದ್ದು',
    retryBtn: 'ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ',
    useGpsBtn: 'ನನ್ನ GPS ಬಳಸಿ',
    locatingLabel: 'ಸ್ಥಳ ಹುಡುಕುತ್ತಿದೆ...',
    locationPlaceholder: 'ಗ್ರಾಮ ಅಥವಾ ಊರಿನ ಹೆಸರು ನಮೂದಿಸಿ...',
    updateLocationBtn: 'ಬದಲಿಸಿ',
    gpsPermissionDenied: 'ಸ್ಥಳ ಅನುಮತಿ ನಿರಾಕರಿಸಲಾಗಿದೆ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಗ್ರಾಮ ಅಥವಾ ತಾಲೂಕು ಹೆಸರನ್ನು ನಮೂದಿಸಿ.',
    gpsUnsupported: 'ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ GPS ಲಭ್ಯವಿಲ್ಲ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಗ್ರಾಮದ ಹೆಸರನ್ನು ನಮೂದಿಸಿ.',
    gpsUnavailable: 'ಸ್ಥಳವನ್ನು ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಪತ್ತೆಹಚ್ಚಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಗ್ರಾಮ ಅಥವಾ ತಾಲೂಕು ಹೆಸರನ್ನು ನಮೂದಿಸಿ.',
    cropAdvisorBtn: 'ನನ್ನ ಹೊಲಕ್ಕೆ ಬೆಳೆ ಶಿಫಾರಸು',
    cropAdvisorTitle: 'ನಿಮ್ಮ ಹೊಲಕ್ಕೆ ಬೆಳೆ ಮತ್ತು ಹವಾಮಾನ ಸಲಹೆಗಾರ',
    cropAdvisorSubtitle: 'ಕಳೆದ 5 ವರ್ಷಗಳ ಮಳೆ-ಹವಾಮಾನ, ಮುಂದಿನ ಮುನ್ಸೂಚನೆ ಮತ್ತು ಮಣ್ಣು-ನೀರಿನ ಮಾಹಿತಿ ಆಧರಿಸಿ.',
    cropAdvisorAnalyzing: '5 ವರ್ಷಗಳ ಹವಾಮಾನ ಮತ್ತು ಹೊಲದ ಮಾಹಿತಿಯನ್ನು ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ...',
    cropAdvisorMissingLoc: 'ದಯವಿಟ್ಟು GPS, ನಕ್ಷೆ, ಅಥವಾ ಗ್ರಾಮ/ತಾಲೂಕು/ಜಿಲ್ಲೆಯ ಹೆಸರನ್ನು ನೀಡಿ.',
    cropAdvisorRunBtn: 'ಬೆಳೆ ಸಲಹೆ ಪಡೆಯಿರಿ',
    cropAdvisorCloseBtn: 'ಮುಚ್ಚಿ',
    cropAdvisorUseGps: 'GPS ಬಳಸಿ',
    cropAdvisorPickMap: 'ನಕ್ಷೆಯಲ್ಲಿ ಆರಿಸಿ',
    cropAdvisorHideMap: 'ನಕ್ಷೆ ಮುಚ್ಚಿ',
    cropAdvisorUseDetectedPrefix: 'ಪತ್ತೆಯಾದ ಸ್ಥಳ ಬಳಸಿ',
    cropAdvisorLocPlaceholder: 'ಗ್ರಾಮ, ತಾಲೂಕು ಅಥವಾ ಜಿಲ್ಲೆ ನಮೂದಿಸಿ...',
    cropAdvisorSoilLabel: 'ಮಣ್ಣಿನ ವಿಧ (ತಿಳಿದಿದ್ದರೆ)',
    cropAdvisorSoilTestToggle: 'ಮಣ್ಣು ಪರೀಕ್ಷೆ ವಿವರ ಸೇರಿಸಿ (pH, N, P, K, ತೇವಾಂಶ)',
    cropAdvisorWaterLabel: 'ನೀರಿನ ಮೂಲ',
    cropAdvisorIrrigationLabel: 'ನೀರಾವರಿ ವಿಧಾನ',
    cropAdvisorSizeLabel: 'ಹೊಲದ ವಿಸ್ತೀರ್ಣ (ಅಂದಾಜು)',
    cropAdvisorRefineBtn: 'ಬಾಕಿ ಮಾಹಿತಿ ಸೇರಿಸಿ / ಬದಲಿಸಿ',
    cropAdvisorStrongLabel: 'ಉತ್ತಮ ಆಯ್ಕೆ',
    cropAdvisorModerateLabel: 'ಮಧ್ಯಮ ಆಯ್ಕೆ',
    cropAdvisorUncertainLabel: 'ಖಚಿತತೆ ಕಡಿಮೆ — ಪರಿಶೀಲಿಸಿ',
  },
  hi: {
    code: 'hi',
    bcp47: 'hi-IN',
    nativeName: 'हिन्दी',
    englishName: 'Hindi',
    assistantTitle: 'कृषिकनेक्ट AI कृषि सहायक',
    assistantSubtitle: 'उपकरण बुकिंग, स्मार्ट चयन, कृषि ऋण, फसल देखभाल और आवाज़ सहायता',
    helpModeLabel: 'किसान सरल मोड',
    voiceModeLabel: 'आवाज़ मोड',
    backToTyping: 'टाइपिंग पर वापस जाएं',
    clearChat: 'चैट साफ़ करें',
    autoSpeakLabel: 'छोटे उत्तर अपने आप बोलें',
    inputPlaceholder: 'ट्रैक्टर, किराया दर, ऋण, फसल देखभाल या अपनी बुकिंग के बारे में पूछें...',
    send: 'भेजें',
    listening: 'सुन रहा हूँ... अब बोलें',
    startVoice: 'आवाज़ से पूछें',
    stopVoice: 'रोकें',
    cancelVoice: 'रद्द करें',
    speakReply: 'सुनें',
    pauseSpeech: 'रोकें',
    resumeSpeech: 'जारी रखें',
    stopSpeech: 'बंद करें',
    uploadPhoto: 'फसल फ़ोटो',
    removePhoto: 'हटाएं',
    thinking: 'सत्यापित जानकारी जाँच रहा हूँ...',
    speaking: 'उत्तर पढ़ा जा रहा है...',
    readyToSpeak: 'बोलने के लिए तैयार',
    pushToTalkPrompt: 'माइक बटन दबाएं, अपना कृषि प्रश्न बोलें, फिर जाँच कर भेजें।',
    tapToSpeak: 'दबाकर बोलें',
    tapToStop: 'पूरा होने पर दबाएं',
    suggestedTitle: 'आज मैं आपकी खेती में कैसे मदद कर सकता हूँ?',
    suggestions: [
      { id: 'find-eq', label: 'कृषि उपकरण खोजें', prompt: 'उपलब्ध कृषि उपकरण और उनके उपयोग दिखाएं।' },
      { id: 'book-tractor', label: 'ट्रैक्टर बुक करें', prompt: 'मुझे खेत के काम के लिए ट्रैक्टर बुक करना है।' },
      { id: 'check-price', label: 'उपकरण किराया दर देखें', prompt: 'उपकरणों का प्रति घंटा और प्रति दिन किराया कितना है?' },
      { id: 'smart-finder', label: 'मेरे खेत के लिए सही मशीन खोजें', prompt: 'मेरे पास 3 एकड़ जमीन है और बुवाई के लिए खेत तैयार करना है। कौन सी मशीन सही रहेगी?' },
      { id: 'loan-info', label: 'कृषि ऋण की जानकारी', prompt: 'कृषि ऋण के विकल्प और जरूरी दस्तावेजों की जानकारी दें।' },
      { id: 'booking-status', label: 'मेरी बुकिंग स्थिति देखें', prompt: 'मेरी उपकरण बुकिंग की स्थिति क्या है?' },
      { id: 'next-repay', label: 'अगली ऋण किस्त देखें', prompt: 'मेरी अगली ऋण किस्त की तारीख क्या है और क्या मैं रिमाइंडर सेट कर सकता हूँ?' },
      { id: 'crop-care', label: 'खेती से जुड़ा सवाल पूछें', prompt: 'फसल देखभाल, सिंचाई और मिट्टी की तैयारी पर सलाह दें।' },
    ],
    welcomeMessage:
      'नमस्ते! मैं कृषिकनेक्ट AI कृषि सहायक हूँ। मैं आपको कृषि उपकरण खोजने व बुक करने, बुकिंग स्थिति देखने, कृषि ऋण व किस्त की जानकारी लेने, और फसल की फ़ोटो जांचने में मदद कर सकता हूँ। आप टाइप करें या माइक बटन दबाकर बोलें।',
    micUnsupported: 'इस ब्राउज़र में आवाज़ पहचान उपलब्ध नहीं है। आप टाइप करके बात जारी रख सकते हैं।',
    micPermissionDenied: 'माइक्रोफ़ोन की अनुमति नहीं मिली। कृपया ब्राउज़र में अनुमति दें या टाइप करें।',
    micGenericError: 'आवाज़ साफ़ समझ नहीं आई। कृपया फिर से प्रयास करें या टाइप करें।',
    ttsUnsupported: 'इस ब्राउज़र में आवाज़ सुनाने की सुविधा उपलब्ध नहीं है। आप लिखित उत्तर पढ़ सकते हैं।',
    ttsLanguageNotice: 'इस डिवाइस पर इस भाषा की अलग आवाज़ नहीं मिली; उपलब्ध आवाज़ से पढ़ा जा रहा है।',
    confirmBookingBtn: 'पुष्टि करें और बुकिंग भेजें',
    cancelDraftBtn: 'बुकिंग रद्द करें',
    loginRequiredForBooking: 'बुकिंग भेजने से पहले कृपया किसान खाते से लॉगिन करें।',
    verifiedDbLabel: 'सत्यापित कृषिकनेक्ट डेटा',
    generalGuidanceLabel: 'सामान्य AI कृषि मार्गदर्शन',
    mixedGuidanceLabel: 'सत्यापित डेटा + कृषि सलाह',
    bookThisBtn: 'बुक करें',
    compareBtn: 'तुलना करें',
    notifyMeBtn: 'उपलब्ध होने पर बताएं',
    saveReminderBtn: 'किस्त रिमाइंडर सेव करें',
    downloadCalendarBtn: 'फ़ोन कैलेंडर में जोड़ें (.ics)',
    weatherCheckBtn: 'मौसम सलाह देखें',
    autoContinueCycleLabel: 'जवाब के बाद अपने आप सुनने के लिए तैयार रहें',
    interruptAndSpeak: 'रोकें और बोलें',
    replayReply: 'फिर सुनें',
    holdOrTapHint: 'बोलने के लिए माइक दबाएं (या Space दबाए रखें), पूरा होने पर फिर दबाएं।',
    bookingNeedsTapHint: 'कृपया नीचे बुकिंग विवरण जाँचकर पुष्टि करें या रद्द करें।',
    youSaidLabel: 'आपने कहा',
    retryBtn: 'फिर से प्रयास करें',
    useGpsBtn: 'मेरा GPS उपयोग करें',
    locatingLabel: 'स्थान पता कर रहा है...',
    locationPlaceholder: 'गाँव या शहर लिखें...',
    updateLocationBtn: 'अपडेट करें',
    gpsPermissionDenied: 'लोकेशन की अनुमति नहीं मिली। कृपया अपने गाँव या जिले का नाम लिखें।',
    gpsUnsupported: 'इस ब्राउज़र में GPS उपलब्ध नहीं है। कृपया अपने गाँव का नाम लिखें।',
    gpsUnavailable: 'स्थान अपने आप पता नहीं चल सका। कृपया नीचे अपने गाँव या जिले का नाम लिखें।',
    cropAdvisorBtn: 'मेरे खेत के लिए फसल सलाह',
    cropAdvisorTitle: 'खेत के लिए जलवायु और फसल सलाहकार',
    cropAdvisorSubtitle: 'पिछले 5 वर्षों के मौसम रिकॉर्ड, ताज़ा पूर्वानुमान और मिट्टी-पानी की जानकारी पर आधारित।',
    cropAdvisorAnalyzing: 'पिछले 5 वर्षों के मौसम और खेत की स्थिति की जाँच हो रही है...',
    cropAdvisorMissingLoc: 'कृपया GPS, मानचित्र पिन या गाँव/तहसील/जिले का नाम दर्ज करें।',
    cropAdvisorRunBtn: 'फसल सुझाव देखें',
    cropAdvisorCloseBtn: 'बंद करें',
    cropAdvisorUseGps: 'GPS चुनें',
    cropAdvisorPickMap: 'मानचित्र से चुनें',
    cropAdvisorHideMap: 'मानचित्र छुपाएं',
    cropAdvisorUseDetectedPrefix: 'पता चला स्थान चुनें',
    cropAdvisorLocPlaceholder: 'गाँव, तहसील या जिला लिखें...',
    cropAdvisorSoilLabel: 'मिट्टी का प्रकार (यदि ज्ञात हो)',
    cropAdvisorSoilTestToggle: 'मिट्टी जांच विवरण जोड़ें (pH, N, P, K, नमी)',
    cropAdvisorWaterLabel: 'पानी का स्रोत',
    cropAdvisorIrrigationLabel: 'सिंचाई का तरीका',
    cropAdvisorSizeLabel: 'खेत का आकार (लगभग)',
    cropAdvisorRefineBtn: 'छूटी हुई जानकारी जोड़ें / बदलें',
    cropAdvisorStrongLabel: 'मजबूत विकल्प',
    cropAdvisorModerateLabel: 'मध्यम विकल्प',
    cropAdvisorUncertainLabel: 'अनिश्चित — जांच आवश्यक',
  },
  te: {
    code: 'te',
    bcp47: 'te-IN',
    nativeName: 'తెలుగు',
    englishName: 'Telugu',
    assistantTitle: 'కృషికనెక్ట్ AI వ్యవసాయ సహాయకుడు',
    assistantSubtitle: 'పరికరాల బుకింగ్, స్మార్ట్ ఎంపిక, రుణ సమాచారం మరియు వాయిస్ సహాయం',
    helpModeLabel: 'రైతు సులభ మోడ్',
    voiceModeLabel: 'వాయిస్ మోడ్',
    backToTyping: 'టైపింగ్‌కు వెళ్ళండి',
    clearChat: 'చాట్ క్లియర్ చేయండి',
    autoSpeakLabel: 'చిన్న సమాధానాలు చదవండి',
    inputPlaceholder: 'ట్రాక్టర్, అద్దె ధరలు, రుణం, పంట సంరక్షణ లేదా బుకింగ్ గురించి అడగండి...',
    send: 'పంపండి',
    listening: 'వింటున్నాను... ఇప్పుడు మాట్లాడండి',
    startVoice: 'వాయిస్ ఇన్‌పుట్',
    stopVoice: 'ఆపండి',
    cancelVoice: 'రద్దు చేయండి',
    speakReply: 'వినండి',
    pauseSpeech: 'పాజ్',
    resumeSpeech: 'కొనసాగించు',
    stopSpeech: 'ఆపండి',
    uploadPhoto: 'పంట ఫోటో',
    removePhoto: 'తొలగించు',
    thinking: 'ధృవీకరించిన సమాచారాన్ని తనిఖీ చేస్తోంది...',
    speaking: 'సమాధానం చదువుతోంది...',
    readyToSpeak: 'మాట్లాడటానికి సిద్ధం',
    pushToTalkPrompt: 'మైక్ బటన్ నొక్కి, మీ వ్యవసాయ ప్రశ్న మాట్లాడి, ఆపై సరిచూసి పంపండి.',
    tapToSpeak: 'నొక్కి మాట్లాడండి',
    tapToStop: 'పూర్తయ్యాక నొక్కండి',
    suggestedTitle: 'ఈరోజు మీ వ్యవసాయానికి నేను ఎలా సహాయపడగలను?',
    suggestions: [
      { id: 'find-eq', label: 'వ్యవసాయ పరికరాలు వెతకండి', prompt: 'అందుబాటులో ఉన్న వ్యవసాయ పరికరాలు మరియు వాటి ఉపయోగాలు చూపండి.' },
      { id: 'book-tractor', label: 'ట్రాక్టర్ బుక్ చేయండి', prompt: 'నా పొలం పనికి ట్రాక్టర్ బుక్ చేయాలనుకుంటున్నాను.' },
      { id: 'check-price', label: 'పరికరాల అద్దె ధరలు చూడండి', prompt: 'పరికరాల గంట మరియు రోజు అద్దె ధరలు ఎంత?' },
      { id: 'smart-finder', label: 'నా పొలానికి తగిన యంత్రం కనుగొనండి', prompt: 'నాకు 3 ఎకరాల భూమి ఉంది, విత్తనాలు వేయడానికి పొలం సిద్ధం చేయాలి. ఏ యంత్రం సరిపోతుంది?' },
      { id: 'loan-info', label: 'వ్యవసాయ రుణ సమాచారం', prompt: 'వ్యవసాయ రుణ వివరాలు మరియు కావాల్సిన పత్రాల గురించి చెప్పండి.' },
      { id: 'booking-status', label: 'నా బుకింగ్ స్థితి చూడండి', prompt: 'నా పరికరాల బుకింగ్ స్థితి ఏమిటి?' },
      { id: 'next-repay', label: 'తదుపరి రుణ వాయిదా చూడండి', prompt: 'నా తదుపరి రుణ వాయిదా తేదీ ఎప్పుడు? రిమైండర్ పెట్టవచ్చా?' },
      { id: 'crop-care', label: 'వ్యవసాయ ప్రశ్న అడగండి', prompt: 'పంట సంరక్షణ, నీటిపారుదల మరియు నేల తయారీపై సలహా ఇవ్వండి.' },
    ],
    welcomeMessage:
      'నమస్కారం! నేను కృషికనెక్ట్ AI వ్యవసాయ సహాయకుడిని. పరికరాలు వెతకడానికి, బుక్ చేయడానికి, మీ బుకింగ్ స్థితి చూడటానికి, వ్యవసాయ రుణాలు మరియు పంట ఫోటోల పరిశీలనకు నేను సహాయం చేస్తాను. టైప్ చేయండి లేదా మైక్ నొక్కి మాట్లాడండి.',
    micUnsupported: 'ఈ బ్రౌజర్‌లో వాయిస్ గుర్తింపు అందుబాటులో లేదు. మీరు టైప్ చేసి కొనసాగవచ్చు.',
    micPermissionDenied: 'మైక్రోఫోన్ అనుమతి నిరాకరించబడింది. దయచేసి బ్రౌజర్‌లో అనుమతి ఇవ్వండి లేదా టైప్ చేయండి.',
    micGenericError: 'మాట స్పష్టంగా వినపడలేదు. దయచేసి మళ్ళీ ప్రయత్నించండి లేదా టైప్ చేయండి.',
    ttsUnsupported: 'ఈ బ్రౌజర్‌లో వాయిస్ ప్లేబ్యాక్ అందుబాటులో లేదు. టెక్స్ట్ సమాధానాలను చదవవచ్చు.',
    ttsLanguageNotice: 'ఈ పరికరంలో ఈ భాషకు ప్రత్యేక వాయిస్ లేదు; అందుబాటులో ఉన్న సమీప వాయిస్‌తో చదువుతోంది.',
    confirmBookingBtn: 'నిర్ధారించి బుకింగ్ పంపండి',
    cancelDraftBtn: 'బుకింగ్ రద్దు చేయండి',
    loginRequiredForBooking: 'బుకింగ్ పంపే ముందు దయచేసి రైతు ఖాతాలో లాగిన్ అవ్వండి.',
    verifiedDbLabel: 'ధృవీకరించిన కృషికనెక్ట్ సమాచారం',
    generalGuidanceLabel: 'సాధారణ AI వ్యవసాయ సలహా',
    mixedGuidanceLabel: 'ధృవీకరించిన సమాచారం + సలహా',
    bookThisBtn: 'బుక్ చేయండి',
    compareBtn: 'పోల్చండి',
    notifyMeBtn: 'అందుబాటులో ఉన్నప్పుడు తెలపండి',
    saveReminderBtn: 'వాయిదా రిమైండర్ సేవ్ చేయండి',
    downloadCalendarBtn: 'ఫోన్ క్యాలెండర్‌లో చేర్చండి (.ics)',
    weatherCheckBtn: 'వాతావరణ సలహాలు చూడండి',
    autoContinueCycleLabel: 'సమాధానం తర్వాత తదుపరి మాట కోసం సిద్ధంగా ఉండండి',
    interruptAndSpeak: 'ఆపి మాట్లాడండి',
    replayReply: 'మళ్ళీ వినండి',
    holdOrTapHint: 'మాట్లాడటానికి మైక్ నొక్కండి (లేదా Space నొక్కి ఉంచండి), పూర్తయ్యాక మళ్ళీ నొక్కండి.',
    bookingNeedsTapHint: 'దయచేసి క్రింది బుకింగ్ వివరాలను సరిచూసి నిర్ధారించండి లేదా రద్దు చేయండి.',
    youSaidLabel: 'మీరు చెప్పింది',
    retryBtn: 'మళ్ళీ ప్రయత్నించండి',
    useGpsBtn: 'నా GPS వాడండి',
    locatingLabel: 'స్థానాన్ని గుర్తిస్తోంది...',
    locationPlaceholder: 'గ్రామం లేదా పట్టణం పేరు నమోదు చేయండి...',
    updateLocationBtn: 'మార్చండి',
    gpsPermissionDenied: 'లొకేషన్ అనుమతి నిరాకరించబడింది. దయచేసి మీ గ్రామం లేదా జిల్లా పేరు నమోదు చేయండి.',
    gpsUnsupported: 'ఈ బ్రౌజర్‌లో GPS అందుబాటులో లేదు. దయచేసి మీ గ్రామం పేరు నమోదు చేయండి.',
    gpsUnavailable: 'స్థానాన్ని స్వయంచాలకంగా గుర్తించలేకపోయాము. దయచేసి క్రింద మీ గ్రామం లేదా జిల్లా పేరు నమోదు చేయండి.',
    cropAdvisorBtn: 'నా పొలానికి పంట సిఫార్సు',
    cropAdvisorTitle: 'మీ పొలానికి వాతావరణ & పంట సలహాదారు',
    cropAdvisorSubtitle: 'గత 5 సంవత్సరాల వాతావరణ చరిత్ర, రాబోయే అంచనా మరియు నేల-నీటి వివరాల ఆధారంగా.',
    cropAdvisorAnalyzing: 'గత 5 సంవత్సరాల వాతావరణం మరియు పొలం వివరాలను పరిశీలిస్తోంది...',
    cropAdvisorMissingLoc: 'దయచేసి GPS, మ్యాప్ లేదా గ్రామం/మండలం/జిల్లా పేరు నమోదు చేయండి.',
    cropAdvisorRunBtn: 'పంట సలహా పొందండి',
    cropAdvisorCloseBtn: 'మూసివేయండి',
    cropAdvisorUseGps: 'GPS వాడండి',
    cropAdvisorPickMap: 'మ్యాప్‌లో ఎంచుకోండి',
    cropAdvisorHideMap: 'మ్యాప్ దాచండి',
    cropAdvisorUseDetectedPrefix: 'గుర్తించిన స్థానం వాడండి',
    cropAdvisorLocPlaceholder: 'గ్రామం, మండలం లేదా జిల్లా పేరు...',
    cropAdvisorSoilLabel: 'నేల రకం (తెలిస్తే)',
    cropAdvisorSoilTestToggle: 'నేల పరీక్ష వివరాలు జోడించండి (pH, N, P, K, తేమ)',
    cropAdvisorWaterLabel: 'నీటి వనరు',
    cropAdvisorIrrigationLabel: 'నీటిపారుదల పద్ధతి',
    cropAdvisorSizeLabel: 'పొలం విస్తీర్ణం (సుమారు)',
    cropAdvisorRefineBtn: 'లేని వివరాలు జోడించండి / మార్చండి',
    cropAdvisorStrongLabel: 'బలమైన ఎంపిక',
    cropAdvisorModerateLabel: 'మధ్యస్థ ఎంపిక',
    cropAdvisorUncertainLabel: 'అనిశ్చితం — నిర్ధారణ అవసరం',
  },
};

export function detectScriptLanguage(text: string): LanguageCode | null {
  if (!text) return null;
  if (/[\u0C80-\u0CFF]/.test(text)) return 'kn';
  if (/[\u0900-\u097F]/.test(text)) return 'hi';
  if (/[\u0C00-\u0C7F]/.test(text)) return 'te';
  if (/[a-zA-Z]{3,}/.test(text)) return 'en';
  return null;
}
