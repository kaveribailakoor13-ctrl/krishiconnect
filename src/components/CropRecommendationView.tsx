import React from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  CloudRain,
  Droplets,
  HelpCircle,
  Info,
  ShieldAlert,
  Sprout,
  ThermometerSun,
} from 'lucide-react';
import { CHATBOT_STRINGS } from '../i18n/chatbotStrings.ts';
import type { CropRecommendationResult, LanguageCode } from '../types.ts';

interface CropRecommendationViewProps {
  result: CropRecommendationResult;
  language: LanguageCode;
  onRefine: () => void;
}

export const CropRecommendationView: React.FC<CropRecommendationViewProps> = ({
  result,
  language,
  onRefine,
}) => {
  const strings = CHATBOT_STRINGS[language];
  const { climateData } = result;

  const badgeForSuitability = (level: 'strong' | 'moderate' | 'uncertain') => {
    if (level === 'strong') {
      return {
        label: strings.cropAdvisorStrongLabel,
        classes: 'border-emerald-300 bg-emerald-100 text-emerald-900',
        cardBorder: 'border-emerald-200 bg-white',
      };
    }
    if (level === 'moderate') {
      return {
        label: strings.cropAdvisorModerateLabel,
        classes: 'border-amber-300 bg-amber-100 text-amber-900',
        cardBorder: 'border-amber-200 bg-white',
      };
    }
    return {
      label: strings.cropAdvisorUncertainLabel,
      classes: 'border-slate-300 bg-slate-100 text-slate-800',
      cardBorder: 'border-slate-200 bg-slate-50/70',
    };
  };

  return (
    <div className="mt-2.5 w-full max-w-[96%] space-y-3 text-xs text-slate-800">
      {/* 1. Climate & Weather Data Breakdown (Historical vs Forecast clearly separated) */}
      <div className="rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50/60 via-white to-teal-50/40 p-3.5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-100 pb-2">
          <div className="flex items-center gap-1.5 font-bold text-emerald-950">
            <CloudRain className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            <span>Climate & Seasonal Analysis — {climateData.resolvedLocation}</span>
          </div>
          <span className="font-mono-tabular text-[11px] text-slate-500">
            {climateData.latitude.toFixed(3)}, {climateData.longitude.toFixed(3)}
          </span>
        </div>

        {/* Explicit Period & Data Sources */}
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="rounded-lg border border-slate-200 bg-white p-2.5">
            <div className="text-[11px] font-bold uppercase tracking-wide text-emerald-800">
              5-Year Historical Record
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              Period: <span className="font-medium text-slate-700">{climateData.historicalPeriod}</span>
            </div>
            <div className="text-[11px] text-slate-500">
              Source: <span className="font-medium text-slate-700">{climateData.historicalSource}</span>
            </div>

            {climateData.historicalAvailable ? (
              <div className="mt-2 space-y-1 text-slate-700">
                {climateData.meanAnnualRainfallMm !== null && (
                  <div>
                    Mean Annual Rainfall:{' '}
                    <span className="font-mono-tabular font-semibold text-slate-900">
                      {climateData.meanAnnualRainfallMm} mm/yr
                    </span>
                  </div>
                )}
                {climateData.annualRainfallMm.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {climateData.annualRainfallMm.map((yr) => (
                      <span
                        key={yr.year}
                        className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono-tabular text-[10px]"
                      >
                        {yr.year}: {yr.totalMm}mm
                      </span>
                    ))}
                  </div>
                )}
                {climateData.seasonalHistoricalAvgRainfallMm !== null && (
                  <div>
                    Upcoming {climateData.seasonalWindowLabel} 5-yr Avg:{' '}
                    <span className="font-mono-tabular font-semibold text-slate-900">
                      {climateData.seasonalHistoricalAvgRainfallMm} mm
                    </span>
                    {climateData.seasonalHistoricalMeanMinC !== null &&
                      climateData.seasonalHistoricalMeanMaxC !== null && (
                        <>
                          {' '}
                          ·{' '}
                          <span className="font-mono-tabular">
                            {climateData.seasonalHistoricalMeanMinC}°–
                            {climateData.seasonalHistoricalMeanMaxC}°C
                          </span>
                        </>
                      )}
                  </div>
                )}
                <div className="font-mono-tabular text-[11px] text-slate-600">
                  5-yr Extremes: {climateData.extremeHotDays5Yr ?? 'N/A'} hot days (≥38°C) ·{' '}
                  {climateData.heavyRainDays5Yr ?? 'N/A'} heavy rain days (≥50mm)
                </div>
              </div>
            ) : (
              <p className="mt-1.5 text-[11px] font-medium text-amber-800">
                5-year historical data unavailable right now.
              </p>
            )}
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-2.5">
            <div className="text-[11px] font-bold uppercase tracking-wide text-teal-800">
              Current & {climateData.forecastDays}-Day Forecast
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              Source: <span className="font-medium text-slate-700">{climateData.forecastSource}</span>
            </div>

            {climateData.forecastAvailable ? (
              <div className="mt-2 space-y-1 text-slate-700">
                {climateData.currentTempC !== null && (
                  <div>
                    Now:{' '}
                    <span className="font-mono-tabular font-semibold text-slate-900">
                      {climateData.currentTempC}°C
                    </span>
                    {climateData.currentHumidityPct !== null && (
                      <> · Humidity {climateData.currentHumidityPct}%</>
                    )}
                    {climateData.currentWindKmh !== null && (
                      <> · Wind {climateData.currentWindKmh} km/h</>
                    )}
                  </div>
                )}
                {climateData.forecastTotalRainMm !== null && (
                  <div>
                    Next {climateData.forecastDays}d Expected Rain:{' '}
                    <span className="font-mono-tabular font-semibold text-slate-900">
                      {climateData.forecastTotalRainMm} mm
                    </span>
                    {climateData.forecastMaxRainProbPct !== null && (
                      <> (max {climateData.forecastMaxRainProbPct}% daily chance)</>
                    )}
                  </div>
                )}
                {climateData.forecastMinTempC !== null &&
                  climateData.forecastMaxTempC !== null && (
                    <div>
                      Forecast Temp Range:{' '}
                      <span className="font-mono-tabular font-semibold text-slate-900">
                        {climateData.forecastMinTempC}°–{climateData.forecastMaxTempC}°C
                      </span>
                    </div>
                  )}
                {climateData.modelledTopsoilMoisture !== null && (
                  <div className="text-[11px] text-slate-600">
                    Modelled Topsoil (0–7cm est., not a lab test):{' '}
                    <span className="font-mono-tabular font-medium">
                      {climateData.modelledTopsoilMoisture} m³/m³
                    </span>
                    {climateData.modelledSoilTempC !== null && (
                      <> · {climateData.modelledSoilTempC}°C</>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <p className="mt-1.5 text-[11px] font-medium text-amber-800">
                Short-term forecast unavailable right now.
              </p>
            )}
          </div>
        </div>

        {/* Plain-Language Climate & Soil Summaries */}
        <div className="mt-2.5 space-y-1.5 text-slate-700">
          <p>
            <span className="font-semibold text-slate-900">Rainfall Pattern: </span>
            {result.rainfallSummary}
          </p>
          <p>
            <span className="font-semibold text-slate-900">Temperature & Extremes: </span>
            {result.temperatureAndExtremesSummary}
          </p>
          <p>
            <span className="font-semibold text-slate-900">Upcoming Outlook: </span>
            {result.currentOutlookSummary}
          </p>
          <p>
            <span className="font-semibold text-slate-900">Soil & Water Suitability: </span>
            {result.soilAndWaterAssessment}
          </p>
        </div>

        {climateData.dataLimitations.length > 0 && (
          <div className="mt-2.5 rounded-lg border border-amber-200 bg-amber-50/80 p-2 text-[11px] text-amber-900">
            <div className="flex items-center gap-1 font-semibold">
              <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Data Notes & Limitations</span>
            </div>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {climateData.dataLimitations.map((lim, i) => (
                <li key={i}>{lim}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* 2. Missing Information Prompt (if any field details are missing) */}
      {result.missingInfoQuestions.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50/90 p-3">
          <div className="flex items-center gap-1.5 font-bold text-amber-950">
            <HelpCircle className="h-4 w-4 text-amber-700" aria-hidden="true" />
            <span>Missing Field Information</span>
          </div>
          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-amber-900">
            {result.missingInfoQuestions.map((q, i) => (
              <li key={i}>{q}</li>
            ))}
          </ul>
          <button
            type="button"
            onClick={onRefine}
            className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100"
          >
            <Sprout className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            {strings.cropAdvisorRefineBtn}
          </button>
        </div>
      )}

      {/* 3. Recommended Crop Cards (2–3 options) */}
      {result.recommendations.length > 0 && (
        <div className="space-y-2.5">
          {result.recommendations.map((crop, idx) => {
            const badge = badgeForSuitability(crop.suitabilityLevel);
            return (
              <div
                key={`${crop.cropName}-${idx}`}
                className={`rounded-xl border p-3.5 shadow-sm ${badge.cardBorder}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                    <h4 className="text-sm font-bold text-slate-950">{crop.cropName}</h4>
                  </div>
                  <span
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${badge.classes}`}
                  >
                    {badge.label}
                  </span>
                </div>

                <p className="mt-1 text-[11px] font-medium text-slate-600">
                  {crop.suitabilityExplanation}
                </p>

                <dl className="mt-2.5 space-y-1.5 border-t border-slate-100 pt-2 text-xs text-slate-700">
                  <div>
                    <dt className="inline font-semibold text-slate-900">Why it suits your field: </dt>
                    <dd className="inline">{crop.whyItSuits}</dd>
                  </div>
                  <div>
                    <dt className="inline-flex items-center gap-1 font-semibold text-slate-900">
                      <ThermometerSun className="h-3 w-3 text-amber-600" aria-hidden="true" />
                      Weather Support:{' '}
                    </dt>
                    <dd className="inline">{crop.supportingWeather}</dd>
                  </div>
                  <div>
                    <dt className="inline-flex items-center gap-1 font-semibold text-slate-900">
                      <CalendarDays className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                      Suggested Sowing Window:{' '}
                    </dt>
                    <dd className="inline">{crop.suggestedSowingWindow}</dd>
                  </div>
                  <div>
                    <dt className="inline-flex items-center gap-1 font-semibold text-slate-900">
                      <Droplets className="h-3 w-3 text-teal-700" aria-hidden="true" />
                      Water & Soil Needs:{' '}
                    </dt>
                    <dd className="inline">{crop.waterAndSoilNeeds}</dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold text-slate-900">Suitable Varieties: </dt>
                    <dd className="inline">{crop.suitableVarieties}</dd>
                  </div>
                  <div className="rounded-lg border border-amber-200/80 bg-amber-50/60 p-2 text-amber-950">
                    <dt className="inline-flex items-center gap-1 font-semibold">
                      <AlertTriangle className="h-3 w-3 text-amber-700" aria-hidden="true" />
                      Risks & Precautions:{' '}
                    </dt>
                    <dd className="inline">{crop.risksAndPrecautions}</dd>
                  </div>
                </dl>
              </div>
            );
          })}
        </div>
      )}

      {/* 4. Climate Risks & Suitable Farming Methods */}
      {(result.risksOverview.length > 0 || result.farmingMethods.length > 0) && (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {result.risksOverview.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-white p-3">
              <div className="font-bold text-slate-900">Climate & Weather Risks</div>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-700">
                {result.risksOverview.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </div>
          )}
          {result.farmingMethods.length > 0 && (
            <div className="rounded-xl border border-emerald-200 bg-white p-3">
              <div className="font-bold text-slate-900">Recommended Farming Methods</div>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-700">
                {result.farmingMethods.map((m, i) => (
                  <li key={i}>{m}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* 5. Advisory Disclaimer */}
      <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
        <p>{result.advisoryDisclaimer}</p>
      </div>
    </div>
  );
};
