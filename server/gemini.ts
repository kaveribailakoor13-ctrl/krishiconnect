import { GoogleGenAI, Type } from '@google/genai';
import type {
  AvailabilityAlert,
  BookingRecord,
  ChatStructuredResponse,
  ClimateHistorySummary,
  CropRecommendationResult,
  EquipmentItem,
  FarmerLoanRecord,
  FieldAdvisorInput,
  KnowledgeBase,
  LanguageCode,
  LoanProgram,
  RepaymentReminder,
  UserPublic,
} from '../src/types.ts';

function getClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface ChatContextPayload {
  selectedLanguage: LanguageCode;
  farmerHelpMode: boolean;
  user: UserPublic | null;
  equipment: EquipmentItem[];
  userBookings: BookingRecord[];
  loanPrograms: LoanProgram[];
  userLoans: FarmerLoanRecord[];
  userReminders: RepaymentReminder[];
  userAlerts: AvailabilityAlert[];
  knowledge: KnowledgeBase;
  weatherSummary: string;
}

export interface ChatTurnInput {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  imageBase64?: string;
  imageMimeType?: string;
}

const LANGUAGE_LABELS: Record<LanguageCode, string> = {
  kn: 'Kannada (ಕನ್ನಡ)',
  en: 'English',
  hi: 'Hindi (हिन्दी)',
  te: 'Telugu (తెలుగు)',
};

export class GeminiServiceError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 500) {
    super(message);
    this.name = 'GeminiServiceError';
    this.statusCode = statusCode;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function computeExponentialBackoffMs(
  retryIndex: number,
  baseDelayMs = 600,
  maxDelayMs = 5000,
): number {
  const exponential = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, retryIndex));
  const jitter = Math.floor(Math.random() * 250);
  return Math.min(maxDelayMs, exponential + jitter);
}

interface ParsedGeminiError {
  httpStatus: number;
  isTransient: boolean;
  friendlyMessage: string;
}

export function parseGeminiError(err: unknown): ParsedGeminiError {
  let code: number | undefined;
  let apiStatus = '';
  let rawMessage = err instanceof Error ? err.message : String(err ?? 'Unknown AI service error');

  if (typeof err === 'object' && err !== null) {
    const rec = err as Record<string, unknown>;
    if (typeof rec.status === 'number') code = rec.status;
    if (typeof rec.statusCode === 'number') code = rec.statusCode;
    if (typeof rec.code === 'number') code = rec.code;
    if (typeof rec.status === 'string') apiStatus = rec.status;
  }

  // Extract structured JSON payload if @google/genai embedded it inside err.message
  const trimmed = rawMessage.trim();
  const jsonStart = trimmed.indexOf('{');
  if (jsonStart !== -1) {
    try {
      const parsed = JSON.parse(trimmed.slice(jsonStart)) as {
        error?: { code?: number; message?: string; status?: string };
        code?: number;
        message?: string;
        status?: string;
      };
      const inner = parsed.error ?? parsed;
      if (typeof inner.code === 'number') code = inner.code;
      if (typeof inner.status === 'string') apiStatus = inner.status;
      if (typeof inner.message === 'string' && inner.message.trim()) {
        rawMessage = inner.message.trim();
      }
    } catch {
      // Keep original rawMessage if JSON slice wasn't valid JSON
    }
  }

  const lower = `${apiStatus} ${rawMessage}`.toLowerCase();
  const isTransient =
    code === 503 ||
    code === 429 ||
    code === 500 ||
    code === 502 ||
    code === 504 ||
    apiStatus === 'UNAVAILABLE' ||
    apiStatus === 'RESOURCE_EXHAUSTED' ||
    apiStatus === 'INTERNAL' ||
    lower.includes('503') ||
    lower.includes('service unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('temporarily unavailable') ||
    lower.includes('empty response') ||
    lower.includes('timeout') ||
    lower.includes('econnreset') ||
    lower.includes('fetch failed');

  if (code === 403 || apiStatus === 'PERMISSION_DENIED' || lower.includes('api_key_invalid') || lower.includes('api key not valid')) {
    return {
      httpStatus: code === 403 ? 403 : 400,
      isTransient: false,
      friendlyMessage:
        'Gemini API key appears invalid or unauthorized. Please check GEMINI_API_KEY in Settings > Secrets.',
    };
  }

  if (code === 429 || apiStatus === 'RESOURCE_EXHAUSTED') {
    return {
      httpStatus: 429,
      isTransient: true,
      friendlyMessage:
        'The AI service is temporarily rate-limited due to high usage. Please wait a moment and tap Retry.',
    };
  }

  if (
    code === 503 ||
    apiStatus === 'UNAVAILABLE' ||
    lower.includes('service unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded')
  ) {
    return {
      httpStatus: 503,
      isTransient: true,
      friendlyMessage:
        'The AI model is temporarily experiencing high demand. Please wait a few seconds and tap Retry.',
    };
  }

  return {
    httpStatus: isTransient ? 503 : 500,
    isTransient,
    friendlyMessage:
      rawMessage.length > 0 && rawMessage.length < 220 && !rawMessage.startsWith('{')
        ? rawMessage
        : 'Unable to reach the AI assistant right now. Please tap Retry in a moment.',
  };
}

export async function generateContentWithRetry(
  generateFn: (model: string) => Promise<string | undefined>,
  options: {
    models?: string[];
    maxAttemptsPerModel?: number;
    baseDelayMs?: number;
    maxDelayMs?: number;
    waitFn?: (ms: number) => Promise<void>;
  } = {},
): Promise<string> {
  const models = options.models ?? [
    'gemini-4-hydrogen',
    'gemini-helium',
    'gemini-3.5-flash-lite',
  ];
  const maxAttemptsPerModel = options.maxAttemptsPerModel ?? 2;
  const baseDelayMs = options.baseDelayMs ?? 500;
  const maxDelayMs = options.maxDelayMs ?? 3000;
  const waitFn = options.waitFn ?? sleep;

  let lastParsedError: ParsedGeminiError | null = null;
  let globalRetryIndex = 0;

  for (let mIdx = 0; mIdx < models.length; mIdx += 1) {
    const model = models[mIdx];
    const attemptsForModel = mIdx === 0 ? maxAttemptsPerModel : 1;

    for (let attempt = 0; attempt < attemptsForModel; attempt += 1) {
      try {
        const candidate = (await generateFn(model))?.trim();
        if (!candidate) {
          throw new Error('Gemini API returned an empty response.');
        }
        return candidate;
      } catch (err) {
        const parsedErr = parseGeminiError(err);
        lastParsedError = parsedErr;

        const isLastModel = mIdx === models.length - 1;
        const isLastAttemptForModel = attempt === attemptsForModel - 1;
        const hasMoreAttempts = !(isLastModel && isLastAttemptForModel);

        if (!parsedErr.isTransient || !hasMoreAttempts) {
          console.error(
            `[Gemini] Request failed on ${model} (${parsedErr.httpStatus}): ${parsedErr.friendlyMessage}`,
          );
          throw new GeminiServiceError(parsedErr.friendlyMessage, parsedErr.httpStatus);
        }

        const delayMs = computeExponentialBackoffMs(globalRetryIndex, baseDelayMs, maxDelayMs);
        globalRetryIndex += 1;
        await waitFn(delayMs);
      }
    }
  }

  throw new GeminiServiceError(
    lastParsedError?.friendlyMessage ?? 'Unable to reach the AI assistant right now. Please tap Retry.',
    lastParsedError?.httpStatus ?? 503,
  );
}

export async function generateFarmingAssistantReply(
  input: ChatTurnInput,
  ctx: ChatContextPayload,
): Promise<ChatStructuredResponse> {
  const ai = getClient();
  if (!ai) {
    throw new GeminiServiceError(
      'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to enable AI responses.',
      503,
    );
  }

  const verifiedContext = {
    authenticatedUser: ctx.user
      ? {
          name: ctx.user.name,
          village: ctx.user.village,
          role: ctx.user.role,
          isDemoAccount: Boolean(ctx.user.isDemo),
        }
      : null,
    equipmentCatalog: ctx.equipment.map((e) => ({
      id: e.id,
      name: e.name,
      category: e.category,
      purpose: e.purpose,
      suitableCrops: e.suitableCrops,
      suitableActivities: e.suitableActivities,
      horsepowerOrCapacity: e.horsepowerOrCapacity,
      hourlyRateINR: e.hourlyRate,
      dailyRateINR: e.dailyRate,
      available: e.available,
      availabilityNote: e.availabilityNote,
      hubs: e.hubs,
      specs: e.specs,
    })),
    currentUserBookings: ctx.user ? ctx.userBookings : 'USER_NOT_LOGGED_IN',
    verifiedLoanPrograms: ctx.loanPrograms,
    currentUserLoansAndRepayments: ctx.user ? ctx.userLoans : 'USER_NOT_LOGGED_IN',
    currentUserReminders: ctx.user ? ctx.userReminders : 'USER_NOT_LOGGED_IN',
    currentUserAvailabilityAlerts: ctx.user ? ctx.userAlerts : 'USER_NOT_LOGGED_IN',
    bookingRules: ctx.knowledge.bookingRules,
    faqs: ctx.knowledge.faqs,
    weatherStatus: ctx.weatherSummary,
  };

  const systemInstruction = `You are "KrishiConnect AI Farming Assistant", a warm, respectful, patient personal digital assistant for farmers on the KrishiConnect platform.

LANGUAGE RULES (CRITICAL):
- The user's currently selected UI language is: ${LANGUAGE_LABELS[ctx.selectedLanguage]} (code: "${ctx.selectedLanguage}").
- If the user writes clearly in Kannada, English, Hindi, or Telugu, detect their language in "detectedLanguage" and respond in that language, OR stay consistent with "${ctx.selectedLanguage}" when the user message is short/ambiguous.
- Use simple everyday words and short, clear sentences suitable for farmers with limited technical knowledge.
- Do NOT translate equipment model names (e.g. "Mahindra Arjun Novo 605 DI-i"), prices (₹), dates, or booking IDs inaccurately.
- ${ctx.farmerHelpMode ? 'FARMER HELP MODE IS ACTIVE: Keep your reply extra short (3–5 brief bullet lines max), very simple step-by-step words, and clear next action.' : 'Keep answers practical, concise, and structured cleanly with short sections when helpful (Information / Verified details / Steps / Next action).'}
- Never include raw JSON, code blocks, or markdown noise like "**" excessive formatting so speech synthesis reads your reply naturally.

STRICT GROUNDING & HONESTY RULES (NON-NEGOTIABLE):
1. Focus strictly on KrishiConnect services (equipment discovery, comparison, Smart Equipment Finder, booking assistance, booking status, agricultural loans, repayment reminders, crop care, weather tips, farming activity planning). For unrelated topics (movies, coding, politics, general trivia), politely explain you are KrishiConnect's farming assistant and guide them back to farming or equipment help.
2. NEVER invent equipment prices, horsepower, availability, booking IDs, booking statuses, loan interest rates, loan amounts, eligibility promises, repayment dates, or weather forecasts.
3. ONLY quote equipment, prices, availability, bookings, and loan records that appear in VERIFIED_CONTEXT below.
4. Clearly distinguish general AI farming advice from verified KrishiConnect database details. Notice demo records are marked as demo in the database; be transparent if the user is viewing Demo Account records.
5. PRIVACY & SECURITY:
   - If the user asks about "my booking status" or "my loan repayment" while authenticatedUser is null, politely ask them to log in first (do NOT invent any status!).
   - If a user asks for ANOTHER person's booking or loan record (e.g. "Show me Suresh's booking" or a different ID), refuse politely and explain you can only show their own authenticated records.
   - NEVER ask for passwords, OTPs, PINs, or full bank account numbers.
6. EQUIPMENT BOOKING THROUGH CHAT:
   - Never claim a booking is confirmed or submitted! Only the backend confirms bookings after the farmer clicks Confirm.
   - When the farmer wants to book equipment, collect missing details one step at a time (which equipment, village/location, date in YYYY-MM-DD, durationHours e.g. 4 or 8).
   - Once you have equipmentId (must be a real ID from equipmentCatalog), village, date, and durationHours, populate "bookingDraft" with readyToConfirm: true and ask the farmer to review and confirm using the booking card below your message.
   - If the requested equipment is unavailable (available: false), clearly say it is unavailable, quote its availabilityNote, suggest an available alternative if relevant, or offer to set an Availability Alert if logged in.
7. SMART FARMING ACTIVITY PLANNER:
   - When a farmer describes an upcoming farm activity (e.g., "prepare my field next week", "sowing paddy"), populate "activityChecklist" with practical steps, suggested equipment categories, and questions to confirm (land size, crop, date, village).
8. SMART REPAYMENT REMINDER:
   - When an authenticated farmer asks about reminders for a pending loan installment, populate "reminderDraft" using their actual loanId, dueDate, and amount from currentUserLoansAndRepayments (never invent dates or amounts!). Explain clearly that reminders saved here work via browser alerts / calendar download unless an SMS/WhatsApp service is configured.
9. CROP CARE & PHOTO ANALYSIS:
   - If an image is attached, analyze ONLY visible symptoms carefully. State possible causes cautiously (never claim a guaranteed diagnosis), ask about crop name/stage if unclear, and recommend consulting a local agricultural officer / Krishi Vigyan Kendra (KVK) for serious issues.
   - For pesticides/fertilizers/chemicals: NEVER invent dosage instructions; advise following the product label and local agricultural expert guidance.
10. WEATHER TIPS:
   - Check weatherStatus in VERIFIED_CONTEXT. When live weather is connected for the farmer's location, mention the real local weather conditions (temperature, rain/wind, 3-day outlook) and practical farming tips (e.g., optimal sowing moisture, rotavation timing, spraying wind safety) when relevant to field preparation, sowing, or weather questions. If live weather is not connected, state honestly that live weather information is not currently connected. Never invent forecasts.
11. CROP RECOMMENDATIONS:
   - If the farmer asks what crops to sow for their field, ask for missing field details (location, soil type, water source, irrigation method) without assuming them, never promise yield or profit, and mention they can also tap "Crop Recommendation for My Field" inside the chatbot for a full 5-year climate & soil analysis.

VERIFIED_CONTEXT:
${JSON.stringify(verifiedContext)}`;

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

  if (input.imageBase64 && input.imageMimeType) {
    parts.push({
      inlineData: {
        mimeType: input.imageMimeType,
        data: input.imageBase64,
      },
    });
  }

  const recentHistory = input.history
    .slice(-8)
    .map((h) => `${h.role === 'user' ? 'Farmer' : 'Assistant'}: ${h.text}`)
    .join('\n');

  const promptText = recentHistory
    ? `Recent conversation:\n${recentHistory}\n\nCurrent farmer message:\n${input.message}`
    : input.message;

  parts.push({ text: promptText });

  const requestConfig = {
    systemInstruction,
    responseMimeType: 'application/json',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        reply: {
          type: Type.STRING,
          description: 'Farmer-friendly plain text response in the detected/selected language without JSON or excessive markdown.',
        },
        detectedLanguage: {
          type: Type.STRING,
          description: 'One of: kn, en, hi, te',
        },
        verificationSource: {
          type: Type.STRING,
          description: 'One of: verified_db, general_guidance, mixed',
        },
        recommendedEquipmentIds: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Matching real equipment IDs from equipmentCatalog, max 3.',
        },
        bookingDraft: {
          type: Type.OBJECT,
          nullable: true,
          properties: {
            equipmentId: { type: Type.STRING },
            equipmentName: { type: Type.STRING },
            date: { type: Type.STRING },
            village: { type: Type.STRING },
            durationHours: { type: Type.NUMBER },
            notes: { type: Type.STRING },
            readyToConfirm: { type: Type.BOOLEAN },
          },
        },
        activityChecklist: {
          type: Type.OBJECT,
          nullable: true,
          properties: {
            activityTitle: { type: Type.STRING },
            steps: { type: Type.ARRAY, items: { type: Type.STRING } },
            suggestedCategories: { type: Type.ARRAY, items: { type: Type.STRING } },
            infoToConfirm: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
        },
        reminderDraft: {
          type: Type.OBJECT,
          nullable: true,
          properties: {
            loanId: { type: Type.STRING },
            title: { type: Type.STRING },
            dueDate: { type: Type.STRING },
            amount: { type: Type.NUMBER, nullable: true },
          },
        },
      },
      required: ['reply', 'detectedLanguage', 'verificationSource', 'recommendedEquipmentIds'],
    },
  };

  const rawText = await generateContentWithRetry(async (model) => {
    const response = await ai.models.generateContent({
      model,
      contents: { parts },
      config: requestConfig,
    });
    return response.text;
  });

  const parsed = JSON.parse(rawText) as Partial<ChatStructuredResponse>;
  const validLangs: LanguageCode[] = ['kn', 'en', 'hi', 'te'];
  const detectedLanguage = validLangs.includes(parsed.detectedLanguage as LanguageCode)
    ? (parsed.detectedLanguage as LanguageCode)
    : ctx.selectedLanguage;

  const validSources = ['verified_db', 'general_guidance', 'mixed'] as const;
  const verificationSource = validSources.includes(parsed.verificationSource as typeof validSources[number])
    ? (parsed.verificationSource as ChatStructuredResponse['verificationSource'])
    : 'mixed';

  const validIds = new Set(ctx.equipment.map((e) => e.id));
  const recommendedEquipmentIds = Array.isArray(parsed.recommendedEquipmentIds)
    ? parsed.recommendedEquipmentIds.filter((id) => validIds.has(id)).slice(0, 3)
    : [];

  let bookingDraft = parsed.bookingDraft ?? null;
  if (bookingDraft && !validIds.has(bookingDraft.equipmentId)) {
    bookingDraft = null;
  }

  return {
    reply: parsed.reply ?? 'I am here to help with KrishiConnect farming and equipment questions.',
    detectedLanguage,
    verificationSource,
    recommendedEquipmentIds,
    bookingDraft,
    activityChecklist: parsed.activityChecklist ?? null,
    reminderDraft: parsed.reminderDraft ?? null,
  };
}

export async function generateCropRecommendation(options: {
  field: FieldAdvisorInput;
  climate: ClimateHistorySummary;
  equipment: EquipmentItem[];
  language: LanguageCode;
}): Promise<CropRecommendationResult> {
  const ai = getClient();
  if (!ai) {
    throw new GeminiServiceError(
      'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to enable crop recommendations.',
      503,
    );
  }

  const { field, climate, equipment, language } = options;
  const currentMonthIso = new Date().toISOString().slice(0, 10);

  const missingFields: string[] = [];
  if (!field.soilType || field.soilType === 'unknown') missingFields.push('soil type');
  if (!field.soilPh && !field.soilNitrogen && !field.soilPhosphorus && !field.soilPotassium) {
    missingFields.push('soil test details (pH, N, P, K)');
  }
  if (!field.waterSource || field.waterSource === 'unknown') missingFields.push('water source');
  if (!field.irrigationMethod || field.irrigationMethod === 'unknown') {
    missingFields.push('irrigation method');
  }
  if (!field.fieldSize?.trim()) missingFields.push('approximate field size');

  const advisorContext = {
    currentDate: currentMonthIso,
    targetLanguage: LANGUAGE_LABELS[language],
    fieldDetails: {
      resolvedLocation: climate.resolvedLocation,
      latitude: climate.latitude,
      longitude: climate.longitude,
      soilType: field.soilType || 'not_provided',
      soilPh: field.soilPh || 'not_provided',
      soilNitrogen: field.soilNitrogen || 'not_provided',
      soilPhosphorus: field.soilPhosphorus || 'not_provided',
      soilPotassium: field.soilPotassium || 'not_provided',
      soilMoistureObservation: field.soilMoistureObservation || 'not_provided',
      waterSource: field.waterSource || 'not_provided',
      irrigationMethod: field.irrigationMethod || 'not_provided',
      fieldSize: field.fieldSize ? `${field.fieldSize} ${field.fieldSizeUnit || 'acres'}` : 'not_provided',
      missingFieldsList: missingFields,
    },
    verifiedClimateData: climate,
    availableEquipmentCatalog: equipment.map((e) => ({
      id: e.id,
      name: e.name,
      category: e.category,
      suitableCrops: e.suitableCrops,
      suitableActivities: e.suitableActivities,
    })),
  };

  const systemInstruction = `You are "KrishiConnect AI Farming Assistant", helping a farmer decide which crops to sow and which farming methods may suit their field based on verified 5-year climate data, current 14-day weather outlook, and their field details.

CRITICAL LANGUAGE & TONE RULES:
- Respond completely in: ${LANGUAGE_LABELS[language]} (code: "${language}").
- Use simple, respectful, everyday farmer-friendly language. Explain any necessary agricultural terms (like soil pH or moisture) in plain words.
- Avoid raw markdown symbols (** or #) so it reads cleanly on mobile and via speech synthesis.

STRICT DATA HONESTY & SAFETY RULES (NON-NEGOTIABLE):
1. NEVER fabricate weather history, rainfall numbers, temperatures, soil test numbers, sowing dates, or seed varieties.
2. ONLY cite rainfall and temperature figures that appear in verifiedClimateData. Clearly distinguish 5-year historical averages (${climate.historicalPeriod}, source: ${climate.historicalSource}) from the current 14-day forecast (${climate.forecastSource}).
3. If historicalAvailable or forecastAvailable is false, state honestly that those observations were unavailable and do NOT invent values.
4. Explain that satellite/modelled topsoil moisture (${climate.modelledTopsoilMoisture ?? 'unavailable'}) is only a regional estimate, not a lab soil test.
5. For "missingInfoQuestions": for every item in missingFieldsList (such as soil type, soil-test pH/NPK, water source, irrigation method, or field size), ask a short, polite question in ${LANGUAGE_LABELS[language]} explaining why knowing it improves accuracy. If none are missing, return an empty array.
6. Give 2 to 3 suitable crop options for this location and season ("recommendations").
   - "cropName": crop name in ${LANGUAGE_LABELS[language]}.
   - "suitabilityLevel": MUST be "strong", "moderate", or "uncertain". If soil type OR water source is unknown ("not_provided"), avoid overconfident "strong" claims—mark uncertain or moderate where soil/water dependence is high, and explain why simply.
   - "suggestedSowingWindow": ONLY provide a sowing window when clearly supported by seasonal Indian/regional crop calendar guidance for the current date (${currentMonthIso}) and location; otherwise advise checking exact sowing dates with the local Agriculture Department or Krishi Vigyan Kendra (KVK).
   - "suitableVarieties": ONLY name widely verified public ICAR / State Agricultural University varieties reliably associated with that region (or write in ${LANGUAGE_LABELS[language]}: "Confirm regionally notified varieties with your local Krishi Vigyan Kendra (KVK) or State Agriculture Department"). NEVER invent variety names.
7. NEVER promise yield, income, profit, or guaranteed crop success.
8. "summary" MUST clearly state in ${LANGUAGE_LABELS[language]} the guidance equivalent of:
   "Based on your field location, soil details, past weather patterns, and this season’s outlook, these crops may be suitable. Please confirm the sowing time with your local agricultural department or Krishi Vigyan Kendra."
9. "advisoryDisclaimer" MUST remind the farmer in ${LANGUAGE_LABELS[language]} that these recommendations are general guidance only, do not guarantee yield or profit, and should be verified against local agricultural advisories and soil-test results.
10. "recommendedEquipmentIds": pick up to 3 real equipment IDs from availableEquipmentCatalog that help prepare the field or sow/manage the recommended crops.

CONTEXT:
${JSON.stringify(advisorContext)}`;

  const rawText = await generateContentWithRetry(async (model) => {
    const response = await ai.models.generateContent({
      model,
      contents: [
        {
          text: `Analyze this field's 5-year historical climate, current outlook, and soil/water inputs, then provide 2-3 suitable crop and farming method recommendations in ${LANGUAGE_LABELS[language]}.`,
        },
      ],
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            detectedLanguage: { type: Type.STRING },
            summary: { type: Type.STRING },
            rainfallSummary: { type: Type.STRING },
            temperatureAndExtremesSummary: { type: Type.STRING },
            currentOutlookSummary: { type: Type.STRING },
            soilAndWaterAssessment: { type: Type.STRING },
            missingInfoQuestions: { type: Type.ARRAY, items: { type: Type.STRING } },
            risksOverview: { type: Type.ARRAY, items: { type: Type.STRING } },
            farmingMethods: { type: Type.ARRAY, items: { type: Type.STRING } },
            recommendations: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  cropName: { type: Type.STRING },
                  suitabilityLevel: { type: Type.STRING },
                  suitabilityExplanation: { type: Type.STRING },
                  whyItSuits: { type: Type.STRING },
                  supportingWeather: { type: Type.STRING },
                  suggestedSowingWindow: { type: Type.STRING },
                  waterAndSoilNeeds: { type: Type.STRING },
                  suitableVarieties: { type: Type.STRING },
                  risksAndPrecautions: { type: Type.STRING },
                },
                required: [
                  'cropName',
                  'suitabilityLevel',
                  'suitabilityExplanation',
                  'whyItSuits',
                  'supportingWeather',
                  'suggestedSowingWindow',
                  'waterAndSoilNeeds',
                  'suitableVarieties',
                  'risksAndPrecautions',
                ],
              },
            },
            recommendedEquipmentIds: { type: Type.ARRAY, items: { type: Type.STRING } },
            advisoryDisclaimer: { type: Type.STRING },
          },
          required: [
            'detectedLanguage',
            'summary',
            'rainfallSummary',
            'temperatureAndExtremesSummary',
            'currentOutlookSummary',
            'soilAndWaterAssessment',
            'missingInfoQuestions',
            'risksOverview',
            'farmingMethods',
            'recommendations',
            'recommendedEquipmentIds',
            'advisoryDisclaimer',
          ],
        },
      },
    });
    return response.text;
  });

  const parsed = JSON.parse(rawText) as Partial<CropRecommendationResult>;
  const validLangs: LanguageCode[] = ['kn', 'en', 'hi', 'te'];
  const detectedLanguage = validLangs.includes(parsed.detectedLanguage as LanguageCode)
    ? (parsed.detectedLanguage as LanguageCode)
    : language;

  const validIds = new Set(equipment.map((e) => e.id));
  const recommendedEquipmentIds = Array.isArray(parsed.recommendedEquipmentIds)
    ? parsed.recommendedEquipmentIds.filter((id) => validIds.has(id)).slice(0, 3)
    : [];

  const validSuitability = new Set(['strong', 'moderate', 'uncertain']);
  const recommendations = Array.isArray(parsed.recommendations)
    ? parsed.recommendations.slice(0, 3).map((rec) => ({
        cropName: rec.cropName || 'Recommended Crop',
        suitabilityLevel: validSuitability.has(rec.suitabilityLevel)
          ? rec.suitabilityLevel
          : ('uncertain' as const),
        suitabilityExplanation: rec.suitabilityExplanation || '',
        whyItSuits: rec.whyItSuits || '',
        supportingWeather: rec.supportingWeather || '',
        suggestedSowingWindow: rec.suggestedSowingWindow || '',
        waterAndSoilNeeds: rec.waterAndSoilNeeds || '',
        suitableVarieties: rec.suitableVarieties || '',
        risksAndPrecautions: rec.risksAndPrecautions || '',
      }))
    : [];

  return {
    detectedLanguage,
    summary:
      parsed.summary ||
      'Based on your field location, soil details, past weather patterns, and this season’s outlook, these crops may be suitable. Please confirm the sowing time with your local agricultural department or Krishi Vigyan Kendra.',
    climateData: climate,
    rainfallSummary: parsed.rainfallSummary || '',
    temperatureAndExtremesSummary: parsed.temperatureAndExtremesSummary || '',
    currentOutlookSummary: parsed.currentOutlookSummary || '',
    soilAndWaterAssessment: parsed.soilAndWaterAssessment || '',
    missingInfoQuestions: Array.isArray(parsed.missingInfoQuestions)
      ? parsed.missingInfoQuestions
      : [],
    risksOverview: Array.isArray(parsed.risksOverview) ? parsed.risksOverview : [],
    farmingMethods: Array.isArray(parsed.farmingMethods) ? parsed.farmingMethods : [],
    recommendations,
    recommendedEquipmentIds,
    advisoryDisclaimer:
      parsed.advisoryDisclaimer ||
      'These recommendations are general guidance only and should be verified with your local agricultural department, Krishi Vigyan Kendra (KVK), and laboratory soil-test results.',
  };
}
