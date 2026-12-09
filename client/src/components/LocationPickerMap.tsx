import React, { useEffect, useRef } from 'react';
import L from 'leaflet';

interface LocationPickerMapProps {
  latitude: number | null;
  longitude: number | null;
  onChange?: (lat: number, lng: number) => void;
  readonly?: boolean;
  heightClass?: string;
  secondaryMarker?: { lat: number; lng: number; label: string } | null;
  primaryLabel?: string;
}

const DEFAULT_CENTER: [number, number] = [37.4275, -122.1701];

function cleanEnv(val: string | undefined): string {
  return (val || '')
    .trim()
    .replace(/[,;]+$/, '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .trim();
}

function getMapTilerKey(): string {
  return cleanEnv(
    (import.meta.env as unknown as Record<string, string | undefined>).VITE_MAPTILER_API_KEY
  );
}

export const LocationPickerMap: React.FC<LocationPickerMapProps> = ({
  latitude,
  longitude,
  onChange,
  readonly = false,
  heightClass = 'h-72',
  secondaryMarker = null,
  primaryLabel = 'Selected Location',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.CircleMarker | null>(null);
  const secondaryRef = useRef<L.CircleMarker | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialCenter: [number, number] =
      latitude !== null && longitude !== null ? [latitude, longitude] : DEFAULT_CENTER;

    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom: 15,
      zoomControl: true,
    });

    const mapTilerKey = getMapTilerKey();
    if (mapTilerKey) {
      L.tileLayer(
        `https://api.maptiler.com/maps/streets-v2/{z}/{x}/{y}.png?key=${encodeURIComponent(mapTilerKey)}`,
        {
          tileSize: 512,
          zoomOffset: -1,
          minZoom: 1,
          maxZoom: 20,
          attribution:
            '<a href="https://www.maptiler.com/copyright/" target="_blank" rel="noopener noreferrer">&copy; MapTiler</a> ' +
            '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">&copy; OpenStreetMap contributors</a>',
          crossOrigin: true,
        }
      ).addTo(map);
    }

    if (!readonly && onChange) {
      map.on('click', (e: L.LeafletMouseEvent) => {
        const lat = Math.round(e.latlng.lat * 1000000) / 1000000;
        const lng = Math.round(e.latlng.lng * 1000000) / 1000000;
        onChange(lat, lng);
      });
    }

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      secondaryRef.current = null;
    };
  }, [readonly]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (markerRef.current) {
      markerRef.current.remove();
      markerRef.current = null;
    }
    if (secondaryRef.current) {
      secondaryRef.current.remove();
      secondaryRef.current = null;
    }

    const points: [number, number][] = [];

    if (latitude !== null && longitude !== null) {
      const m = L.circleMarker([latitude, longitude], {
        radius: 9,
        color: '#176B4D',
        weight: 3,
        fillColor: '#C6F36B',
        fillOpacity: 0.95,
      })
        .addTo(map)
        .bindPopup(primaryLabel);
      markerRef.current = m;
      points.push([latitude, longitude]);
    }

    if (secondaryMarker) {
      const s = L.circleMarker([secondaryMarker.lat, secondaryMarker.lng], {
        radius: 9,
        color: '#202522',
        weight: 3,
        fillColor: '#DDF3E8',
        fillOpacity: 0.95,
      })
        .addTo(map)
        .bindPopup(secondaryMarker.label);
      secondaryRef.current = s;
      points.push([secondaryMarker.lat, secondaryMarker.lng]);
    }

    if (points.length === 2) {
      const bounds = L.latLngBounds(points);
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 16 });
    } else if (points.length === 1) {
      map.setView(points[0], Math.max(map.getZoom(), 15));
    }
  }, [latitude, longitude, secondaryMarker, primaryLabel]);

  const hasMapTilerKey = Boolean(getMapTilerKey());

  return (
    <div className="relative rounded-2xl overflow-hidden border border-[#E8EBE7] bg-white">
      <div ref={containerRef} className={`w-full ${heightClass}`} />
      {!hasMapTilerKey && (
        <div className="pointer-events-none absolute top-3 right-3 z-[400] bg-amber-50/95 border border-amber-200 rounded-xl px-3 py-1.5 text-xs font-medium text-amber-900 shadow-subtle">
          Set <code className="font-mono">VITE_MAPTILER_API_KEY</code> in <code className="font-mono">.env</code> to load MapTiler street tiles
        </div>
      )}
      {!readonly && (
        <div className="absolute bottom-3 left-3 z-[400] bg-white/95 backdrop-blur-sm border border-[#E8EBE7] rounded-xl px-3 py-1.5 text-xs font-medium text-[#202522] shadow-subtle">
          Click anywhere on the map to pin coordinates
        </div>
      )}
    </div>
  );
};
