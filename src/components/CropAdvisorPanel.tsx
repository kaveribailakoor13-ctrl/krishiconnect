import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Droplets,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Ruler,
  Sprout,
  TestTube2,
  X,
} from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { CHATBOT_STRINGS } from '../i18n/chatbotStrings.ts';
import type { FieldAdvisorInput, LanguageCode } from '../types.ts';
import { detectRealLocation } from '../utils/location.ts';
import { FieldMapPicker } from './FieldMapPicker.tsx';

interface CropAdvisorPanelProps {
  language: LanguageCode;
  initialValues?: FieldAdvisorInput | null;
  detectedLocation?: { lat: number; lon: number; label?: string } | null;
  busy: boolean;
  onSubmit: (input: FieldAdvisorInput) => Promise<void> | void;
  onClose: () => void;
}

const SOIL_TYPE_OPTIONS = [
  { value: 'unknown', label: 'Not sure / Unknown' },
  { value: 'Red sandy loam', label: 'Red sandy loam' },
  { value: 'Black cotton / Clay loam', label: 'Black cotton / Clay loam' },
  { value: 'Alluvial / Loamy', label: 'Alluvial / Loamy' },
  { value: 'Clay / Heavy', label: 'Clay / Heavy' },
  { value: 'Laterite', label: 'Laterite' },
  { value: 'Sandy', label: 'Sandy' },
  { value: 'Saline / Alkaline', label: 'Saline / Alkaline' },
];

const WATER_SOURCE_OPTIONS = [
  { value: 'unknown', label: 'Not sure / Unknown' },
  { value: 'Rainfed only', label: 'Rainfed only (No irrigation)' },
  { value: 'Borewell / Tubewell', label: 'Borewell / Tubewell' },
  { value: 'Canal / River', label: 'Canal / River' },
  { value: 'Farm Pond / Tank', label: 'Farm Pond / Tank' },
  { value: 'Mixed', label: 'Mixed sources' },
];

const IRRIGATION_OPTIONS = [
  { value: 'unknown', label: 'Not sure / Unknown' },
  { value: 'None (Rainfed)', label: 'None (Rainfed)' },
  { value: 'Drip', label: 'Drip irrigation' },
  { value: 'Sprinkler', label: 'Sprinkler irrigation' },
  { value: 'Flood / Furrow', label: 'Flood / Furrow' },
  { value: 'Basin', label: 'Basin irrigation' },
];

const MOISTURE_OBS_OPTIONS = [
  { value: 'unknown', label: 'Not checked' },
  { value: 'Dry', label: 'Dry' },
  { value: 'Moist', label: 'Moist' },
  { value: 'Waterlogged', label: 'Waterlogged' },
];

export const CropAdvisorPanel: React.FC<CropAdvisorPanelProps> = ({
  language,
  initialValues,
  detectedLocation,
  busy,
  onSubmit,
  onClose,
}) => {
  const strings = CHATBOT_STRINGS[language];
  const prefersReduced = useReducedMotion();

  const [locationText, setLocationText] = useState(initialValues?.locationText ?? '');
  const [coords, setCoords] = useState<{ lat: number; lon: number } | null>(() =>
    typeof initialValues?.lat === 'number' && typeof initialValues?.lon === 'number'
      ? { lat: initialValues.lat, lon: initialValues.lon }
      : null,
  );
  const [locationSource, setLocationSource] = useState<'gps' | 'map' | 'manual'>(
    initialValues?.locationSource ??
      (typeof initialValues?.lat === 'number' ? 'gps' : 'manual'),
  );
  const [showMap, setShowMap] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);

  const [soilType, setSoilType] = useState(initialValues?.soilType || 'unknown');
  const [showSoilTest, setShowSoilTest] = useState(() =>
    Boolean(
      initialValues?.soilPh ||
        initialValues?.soilNitrogen ||
        initialValues?.soilPhosphorus ||
        initialValues?.soilPotassium ||
        (initialValues?.soilMoistureObservation &&
          initialValues.soilMoistureObservation !== 'unknown'),
    ),
  );
  const [soilPh, setSoilPh] = useState(initialValues?.soilPh ?? '');
  const [soilNitrogen, setSoilNitrogen] = useState(initialValues?.soilNitrogen ?? '');
  const [soilPhosphorus, setSoilPhosphorus] = useState(initialValues?.soilPhosphorus ?? '');
  const [soilPotassium, setSoilPotassium] = useState(initialValues?.soilPotassium ?? '');
  const [soilMoistureObservation, setSoilMoistureObservation] = useState(
    initialValues?.soilMoistureObservation || 'unknown',
  );

  const [waterSource, setWaterSource] = useState(initialValues?.waterSource || 'unknown');
  const [irrigationMethod, setIrrigationMethod] = useState(
    initialValues?.irrigationMethod || 'unknown',
  );
  const [fieldSize, setFieldSize] = useState(initialValues?.fieldSize ?? '');
  const [fieldSizeUnit, setFieldSizeUnit] = useState<'acres' | 'hectares'>(
    initialValues?.fieldSizeUnit ?? 'acres',
  );

  const [formError, setFormError] = useState<string | null>(null);

  const handleUseGps = async () => {
    setFormError(null);
    setGpsStatus(null);
    setGpsLoading(true);

    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      const directPos = await new Promise<{ ok: boolean; lat?: number; lon?: number; code?: number }>(
        (resolve) => {
          navigator.geolocation.getCurrentPosition(
            (pos) => resolve({ ok: true, lat: pos.coords.latitude, lon: pos.coords.longitude }),
            (err) => resolve({ ok: false, code: err.code }),
            { enableHighAccuracy: true, timeout: 9000, maximumAge: 60000 },
          );
        },
      );

      if (directPos.ok && typeof directPos.lat === 'number' && typeof directPos.lon === 'number') {
        const roundedLat = Math.round(directPos.lat * 10000) / 10000;
        const roundedLon = Math.round(directPos.lon * 10000) / 10000;
        setCoords({ lat: roundedLat, lon: roundedLon });
        setLocationSource('gps');
        if (!locationText.trim() && detectedLocation?.label) {
          setLocationText(detectedLocation.label);
        }
        setGpsLoading(false);
        return;
      }

      if (directPos.code === 1) {
        setGpsLoading(false);
        setGpsStatus(strings.gpsPermissionDenied);
        return;
      }
    }

    try {
      const detected = await detectRealLocation();
      const roundedLat = Math.round(detected.lat * 10000) / 10000;
      const roundedLon = Math.round(detected.lon * 10000) / 10000;
      setCoords({ lat: roundedLat, lon: roundedLon });
      setLocationSource(detected.source === 'gps' ? 'gps' : 'manual');
      if (detected.placeHint) {
        setLocationText(detected.placeHint);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setGpsStatus(
        msg === 'PERMISSION_DENIED' ? strings.gpsPermissionDenied : strings.gpsUnavailable,
      );
    } finally {
      setGpsLoading(false);
    }
  };

  const handleUseDetected = () => {
    if (!detectedLocation) return;
    setFormError(null);
    setGpsStatus(null);
    setCoords({
      lat: Math.round(detectedLocation.lat * 10000) / 10000,
      lon: Math.round(detectedLocation.lon * 10000) / 10000,
    });
    setLocationSource('gps');
    if (detectedLocation.label) {
      setLocationText(detectedLocation.label);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedLoc = locationText.trim();
    if (!coords && !trimmedLoc) {
      setFormError(strings.cropAdvisorMissingLoc);
      return;
    }

    setFormError(null);
    await onSubmit({
      locationText: trimmedLoc || undefined,
      lat: coords?.lat,
      lon: coords?.lon,
      locationSource,
      soilType: soilType === 'unknown' ? undefined : soilType,
      soilPh: soilPh.trim() || undefined,
      soilNitrogen: soilNitrogen.trim() || undefined,
      soilPhosphorus: soilPhosphorus.trim() || undefined,
      soilPotassium: soilPotassium.trim() || undefined,
      soilMoistureObservation:
        soilMoistureObservation === 'unknown' ? undefined : soilMoistureObservation,
      waterSource: waterSource === 'unknown' ? undefined : waterSource,
      irrigationMethod: irrigationMethod === 'unknown' ? undefined : irrigationMethod,
      fieldSize: fieldSize.trim() || undefined,
      fieldSizeUnit,
      language,
    });
  };

  return (
    <motion.div
      initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
      transition={{ duration: prefersReduced ? 0.1 : 0.2, ease: 'easeOut' }}
      className="mx-4 mt-3 overflow-hidden rounded-2xl border border-emerald-200 bg-gradient-to-b from-emerald-50/70 via-white to-white shadow-sm sm:mx-6"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-emerald-100 bg-emerald-50/80 px-4 py-3">
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-700 text-white shadow-sm">
            <Sprout className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-emerald-950">{strings.cropAdvisorTitle}</h3>
            <p className="mt-0.5 text-xs text-slate-600">{strings.cropAdvisorSubtitle}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={strings.cropAdvisorCloseBtn}
          className="rounded-lg p-1.5 text-slate-500 hover:bg-emerald-100 hover:text-emerald-900"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Form Body */}
      <form onSubmit={handleSubmit} className="max-h-[60vh] space-y-3.5 overflow-y-auto p-4 text-xs">
        {/* Step 1: Field Location */}
        <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
              <MapPin className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              1. Field Location <span className="text-red-600">*</span>
            </span>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={gpsLoading || busy}
                onClick={() => void handleUseGps()}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50"
              >
                <LocateFixed className="h-3 w-3" aria-hidden="true" />
                {gpsLoading ? strings.locatingLabel : strings.cropAdvisorUseGps}
              </button>

              {detectedLocation && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleUseDetected}
                  className="inline-flex items-center gap-1 rounded-lg border border-teal-300 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-900 hover:bg-teal-100 disabled:opacity-50"
                >
                  <MapPin className="h-3 w-3" aria-hidden="true" />
                  {strings.cropAdvisorUseDetectedPrefix}:{' '}
                  {detectedLocation.label ||
                    `${detectedLocation.lat.toFixed(2)}, ${detectedLocation.lon.toFixed(2)}`}
                </button>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={() => setShowMap((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  showMap
                    ? 'border-emerald-700 bg-emerald-700 text-white'
                    : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <MapIcon className="h-3 w-3" aria-hidden="true" />
                {showMap ? strings.cropAdvisorHideMap : strings.cropAdvisorPickMap}
              </button>
            </div>
          </div>

          <input
            type="text"
            value={locationText}
            onChange={(e) => {
              setLocationText(e.target.value);
              setCoords(null);
              setLocationSource('manual');
              setFormError(null);
            }}
            placeholder={strings.cropAdvisorLocPlaceholder}
            aria-label="Village, taluk, or district name"
            className="h-9 w-full rounded-lg border border-slate-300 px-3 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
          />

          {coords && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-[11px] text-emerald-950">
              <span className="font-mono-tabular">
                Selected coordinates ({locationSource.toUpperCase()}): {coords.lat.toFixed(4)},{' '}
                {coords.lon.toFixed(4)}
              </span>
              <button
                type="button"
                onClick={() => {
                  setCoords(null);
                  setLocationSource('manual');
                }}
                className="font-semibold text-emerald-800 underline hover:text-emerald-950"
              >
                Clear pin
              </button>
            </div>
          )}

          {gpsStatus && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
              {gpsStatus}
            </p>
          )}

          {showMap && (
            <FieldMapPicker
              initialLat={coords?.lat ?? detectedLocation?.lat ?? 12.5218}
              initialLon={coords?.lon ?? detectedLocation?.lon ?? 76.8951}
              onSelectPoint={(lat, lon) => {
                setCoords({ lat, lon });
                setLocationSource('map');
                setFormError(null);
              }}
            />
          )}
        </div>

        {/* Step 2: Soil & Optional Soil Test Details */}
        <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="advisor-soil-type"
                className="mb-1 block font-semibold text-slate-800"
              >
                2. {strings.cropAdvisorSoilLabel}
              </label>
              <select
                id="advisor-soil-type"
                value={soilType}
                onChange={(e) => setSoilType(e.target.value)}
                className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
              >
                {SOIL_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="advisor-field-size"
                className="mb-1 inline-flex items-center gap-1 font-semibold text-slate-800"
              >
                <Ruler className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                {strings.cropAdvisorSizeLabel}
              </label>
              <div className="flex gap-1.5">
                <input
                  id="advisor-field-size"
                  type="number"
                  min="0.1"
                  step="0.1"
                  value={fieldSize}
                  onChange={(e) => setFieldSize(e.target.value)}
                  placeholder="e.g. 3"
                  className="h-9 min-w-0 flex-1 rounded-lg border border-slate-300 px-2.5 font-mono-tabular text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
                <select
                  aria-label="Field size unit"
                  value={fieldSizeUnit}
                  onChange={(e) => setFieldSizeUnit(e.target.value as 'acres' | 'hectares')}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
                >
                  <option value="acres">Acres</option>
                  <option value="hectares">Hectares</option>
                </select>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowSoilTest((v) => !v)}
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800 hover:text-emerald-950"
          >
            <TestTube2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{strings.cropAdvisorSoilTestToggle}</span>
            {showSoilTest ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>

          {showSoilTest && (
            <div className="grid grid-cols-2 gap-2.5 rounded-lg border border-slate-100 bg-slate-50 p-2.5 sm:grid-cols-3">
              <div>
                <label htmlFor="advisor-soil-ph" className="mb-1 block text-[11px] text-slate-600">
                  Soil pH (optional)
                </label>
                <input
                  id="advisor-soil-ph"
                  type="text"
                  value={soilPh}
                  onChange={(e) => setSoilPh(e.target.value)}
                  placeholder="e.g. 6.5"
                  className="h-8 w-full rounded border border-slate-300 bg-white px-2 font-mono-tabular text-xs"
                />
              </div>
              <div>
                <label htmlFor="advisor-soil-n" className="mb-1 block text-[11px] text-slate-600">
                  Nitrogen (N)
                </label>
                <input
                  id="advisor-soil-n"
                  type="text"
                  value={soilNitrogen}
                  onChange={(e) => setSoilNitrogen(e.target.value)}
                  placeholder="Low / Medium / kg/ha"
                  className="h-8 w-full rounded border border-slate-300 bg-white px-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="advisor-soil-p" className="mb-1 block text-[11px] text-slate-600">
                  Phosphorus (P)
                </label>
                <input
                  id="advisor-soil-p"
                  type="text"
                  value={soilPhosphorus}
                  onChange={(e) => setSoilPhosphorus(e.target.value)}
                  placeholder="Low / Medium / kg/ha"
                  className="h-8 w-full rounded border border-slate-300 bg-white px-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="advisor-soil-k" className="mb-1 block text-[11px] text-slate-600">
                  Potassium (K)
                </label>
                <input
                  id="advisor-soil-k"
                  type="text"
                  value={soilPotassium}
                  onChange={(e) => setSoilPotassium(e.target.value)}
                  placeholder="Low / Medium / kg/ha"
                  className="h-8 w-full rounded border border-slate-300 bg-white px-2 text-xs"
                />
              </div>
              <div className="col-span-2 sm:col-span-2">
                <label
                  htmlFor="advisor-soil-moisture"
                  className="mb-1 block text-[11px] text-slate-600"
                >
                  Observed Soil Moisture
                </label>
                <select
                  id="advisor-soil-moisture"
                  value={soilMoistureObservation}
                  onChange={(e) => setSoilMoistureObservation(e.target.value)}
                  className="h-8 w-full rounded border border-slate-300 bg-white px-2 text-xs"
                >
                  {MOISTURE_OBS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>

        {/* Step 3: Water & Irrigation */}
        <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="advisor-water-source"
              className="mb-1 inline-flex items-center gap-1 font-semibold text-slate-800"
            >
              <Droplets className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              3. {strings.cropAdvisorWaterLabel}
            </label>
            <select
              id="advisor-water-source"
              value={waterSource}
              onChange={(e) => setWaterSource(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
            >
              {WATER_SOURCE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="advisor-irrigation-method"
              className="mb-1 block font-semibold text-slate-800"
            >
              {strings.cropAdvisorIrrigationLabel}
            </label>
            <select
              id="advisor-irrigation-method"
              value={irrigationMethod}
              onChange={(e) => setIrrigationMethod(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
            >
              {IRRIGATION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {formError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-900"
          >
            {formError}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {strings.cropAdvisorCloseBtn}
          </button>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-800 disabled:opacity-50"
          >
            <Sprout className="h-3.5 w-3.5" aria-hidden="true" />
            {strings.cropAdvisorRunBtn}
          </button>
        </div>
      </form>
    </motion.div>
  );
};
