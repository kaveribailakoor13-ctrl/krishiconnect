import React, { useState } from 'react';
import { LocateFixed, MapPin, Minus, Plus } from 'lucide-react';

interface FieldMapPickerProps {
  initialLat?: number;
  initialLon?: number;
  onSelectPoint: (lat: number, lon: number) => void;
}

function latLonToTileCoords(lat: number, lon: number, zoom: number): { x: number; y: number } {
  const n = Math.pow(2, zoom);
  const clampedLat = Math.max(-85, Math.min(85, lat));
  const latRad = (clampedLat * Math.PI) / 180;
  const x = ((lon + 180) / 360) * n;
  const y =
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  return { x, y };
}

function tileCoordsToLatLon(x: number, y: number, zoom: number): { lat: number; lon: number } {
  const n = Math.pow(2, zoom);
  const lon = (x / n) * 360 - 180;
  const latRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n)));
  const lat = (latRad * 180) / Math.PI;
  return {
    lat: Math.round(lat * 10000) / 10000,
    lon: Math.round(lon * 10000) / 10000,
  };
}

export const FieldMapPicker: React.FC<FieldMapPickerProps> = ({
  initialLat = 12.5218,
  initialLon = 76.8951,
  onSelectPoint,
}) => {
  const [center, setCenter] = useState<{ lat: number; lon: number }>({
    lat: initialLat,
    lon: initialLon,
  });
  const [zoom, setZoom] = useState(11);
  const [tileError, setTileError] = useState(false);

  const centerTile = latLonToTileCoords(center.lat, center.lon, zoom);
  const baseTileX = Math.floor(centerTile.x);
  const baseTileY = Math.floor(centerTile.y);
  const fracX = centerTile.x - baseTileX;
  const fracY = centerTile.y - baseTileY;
  const maxTileIdx = Math.pow(2, zoom);

  // 3x3 tile grid centered around baseTileX, baseTileY
  const offsets = [-1, 0, 1];

  const handleMapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickNormX = (e.clientX - rect.left) / rect.width;
    const clickNormY = (e.clientY - rect.top) / rect.height;

    // Container displays 3x3 tiles (~3 tiles across, centered on centerTile)
    // Center of container corresponds to centerTile.x, centerTile.y
    const tilesAcross = 3;
    const targetTileX = centerTile.x + (clickNormX - 0.5) * tilesAcross;
    const targetTileY = centerTile.y + (clickNormY - 0.5) * tilesAcross;

    const picked = tileCoordsToLatLon(targetTileX, targetTileY, zoom);
    setCenter(picked);
    onSelectPoint(picked.lat, picked.lon);
  };

  const panBy = (dLatSign: number, dLonSign: number) => {
    const step = 180 / Math.pow(2, zoom + 1);
    const next = {
      lat: Math.round(Math.max(-80, Math.min(80, center.lat + dLatSign * step)) * 10000) / 10000,
      lon: Math.round(Math.max(-179, Math.min(179, center.lon + dLonSign * step)) * 10000) / 10000,
    };
    setCenter(next);
    onSelectPoint(next.lat, next.lon);
  };

  return (
    <div className="space-y-2 rounded-xl border border-emerald-200 bg-white p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
        <span className="inline-flex items-center gap-1 font-medium text-emerald-900">
          <MapPin className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
          Tap anywhere on the map to pin your field
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(6, z - 1))}
            aria-label="Zoom out map"
            className="rounded border border-slate-300 bg-slate-50 p-1 hover:bg-slate-100"
          >
            <Minus className="h-3 w-3" />
          </button>
          <span className="px-1 font-mono-tabular">Z{zoom}</span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(15, z + 1))}
            aria-label="Zoom in map"
            className="rounded border border-slate-300 bg-slate-50 p-1 hover:bg-slate-100"
          >
            <Plus className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Interactive 3x3 OpenStreetMap slippy tile viewport */}
      <div
        role="button"
        tabIndex={0}
        aria-label="Interactive field location map. Click to place pin."
        onClick={handleMapClick}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            panBy(1, 0);
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            panBy(-1, 0);
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            panBy(0, -1);
          } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            panBy(0, 1);
          }
        }}
        className="relative h-48 w-full cursor-crosshair overflow-hidden rounded-lg border border-slate-300 bg-emerald-50 select-none"
      >
        {!tileError ? (
          <div
            className="pointer-events-none absolute grid grid-cols-3 grid-rows-3"
            style={{
              width: '100%',
              height: '100%',
              transform: `translate(${(0.5 - fracX) * 33.333}%, ${(0.5 - fracY) * 33.333}%)`,
            }}
          >
            {offsets.map((dy) =>
              offsets.map((dx) => {
                const tx = ((baseTileX + dx) % maxTileIdx + maxTileIdx) % maxTileIdx;
                const ty = Math.max(0, Math.min(maxTileIdx - 1, baseTileY + dy));
                return (
                  <img
                    key={`${zoom}-${tx}-${ty}`}
                    src={`https://tile.openstreetmap.org/${zoom}/${tx}/${ty}.png`}
                    alt=""
                    onError={() => setTileError(true)}
                    className="h-full w-full object-cover"
                    draggable={false}
                  />
                );
              }),
            )}
          </div>
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-emerald-50 to-teal-50 p-3 text-center text-xs text-slate-600">
            <LocateFixed className="mb-1 h-5 w-5 text-emerald-700" />
            <span>Map tiles unavailable offline — use pan buttons or enter village name.</span>
          </div>
        )}

        {/* Center Pin Overlay */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="flex flex-col items-center">
            <div className="rounded-full bg-emerald-700 p-1.5 text-white shadow-lg ring-2 ring-white">
              <MapPin className="h-4 w-4" />
            </div>
            <span className="mt-0.5 rounded bg-slate-900/75 px-1.5 py-0.5 font-mono-tabular text-[10px] text-white">
              {center.lat.toFixed(4)}, {center.lon.toFixed(4)}
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => panBy(0, -1)}
            className="rounded border border-slate-200 px-2 py-0.5 hover:bg-slate-50"
          >
            ← West
          </button>
          <button
            type="button"
            onClick={() => panBy(1, 0)}
            className="rounded border border-slate-200 px-2 py-0.5 hover:bg-slate-50"
          >
            ↑ North
          </button>
          <button
            type="button"
            onClick={() => panBy(-1, 0)}
            className="rounded border border-slate-200 px-2 py-0.5 hover:bg-slate-50"
          >
            ↓ South
          </button>
          <button
            type="button"
            onClick={() => panBy(0, 1)}
            className="rounded border border-slate-200 px-2 py-0.5 hover:bg-slate-50"
          >
            East →
          </button>
        </div>
        <span className="font-mono-tabular">© OpenStreetMap</span>
      </div>
    </div>
  );
};
