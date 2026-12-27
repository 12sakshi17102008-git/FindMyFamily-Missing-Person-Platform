import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin, Search, Trash2 } from 'lucide-react';
import { api } from '../api/client.js';
import { useI18n } from '../i18n/index.jsx';

const GOOGLE_MAPS_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim() || '';
const DEFAULT_CENTER = { lat: 28.6139, lng: 77.209 }; // New Delhi

// Clean inline SVG marker so Leaflet never breaks looking for bundled PNG icons
const createPinIcon = () =>
  L.divIcon({
    className: 'fmf-map-pin',
    html: `<div style="width:24px;height:24px;border-radius:50% 50% 50% 0;background:#B8422C;border:3px solid #fff;box-shadow:0 3px 8px rgba(0,0,0,0.35);transform:rotate(-45deg);margin:-24px 0 0 -12px;"></div>`,
    iconSize: [24, 24],
    iconAnchor: [12, 24],
  });

let googleScriptPromise = null;
function loadGoogleMaps(apiKey) {
  if (window.google?.maps) return Promise.resolve(window.google.maps);
  if (!googleScriptPromise) {
    googleScriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}`;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve(window.google.maps);
      script.onerror = () => reject(new Error('Google Maps script failed to load'));
      document.head.appendChild(script);
    });
  }
  return googleScriptPromise;
}

export function MapPicker({
  lat,
  lng,
  onChange,
  readOnly = false,
  searchable = true,
  coarsened = false,
  height = 300,
}) {
  const { t } = useI18n();
  const containerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markerRef = useRef(null);
  const [provider, setProvider] = useState(GOOGLE_MAPS_KEY ? 'google' : 'osm');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');

  const hasCoords = Number.isFinite(Number(lat)) && Number.isFinite(Number(lng));
  const centerLat = hasCoords ? Number(lat) : DEFAULT_CENTER.lat;
  const centerLng = hasCoords ? Number(lng) : DEFAULT_CENTER.lng;

  // Initialize either Google Maps (when VITE_GOOGLE_MAPS_API_KEY is set) or Leaflet OSM fallback
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let cancelled = false;
    let leafletMap = null;

    async function init() {
      if (GOOGLE_MAPS_KEY) {
        try {
          const gmaps = await loadGoogleMaps(GOOGLE_MAPS_KEY);
          if (cancelled) return;
          const map = new gmaps.Map(el, {
            center: { lat: centerLat, lng: centerLng },
            zoom: hasCoords ? 13 : 5,
            mapTypeControl: false,
            streetViewControl: false,
          });
          mapInstanceRef.current = { type: 'google', map, gmaps };
          setProvider('google');

          if (hasCoords) {
            markerRef.current = new gmaps.Marker({
              position: { lat: centerLat, lng: centerLng },
              map,
            });
          }

          if (!readOnly) {
            map.addListener('click', (e) => {
              const nextLat = Number(e.latLng.lat().toFixed(5));
              const nextLng = Number(e.latLng.lng().toFixed(5));
              onChange?.({ lat: nextLat, lng: nextLng });
            });
          }
          return;
        } catch {
          if (!cancelled) setProvider('osm');
        }
      }

      if (cancelled) return;
      leafletMap = L.map(el, {
        center: [centerLat, centerLng],
        zoom: hasCoords ? (coarsened ? 11 : 13) : 5,
        scrollWheelZoom: false,
      });
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
        attribution: 'Tiles &copy; Esri',
        maxZoom: 18,
      }).addTo(leafletMap);

      mapInstanceRef.current = { type: 'osm', map: leafletMap };
      setProvider('osm');

      if (hasCoords) {
        if (coarsened) {
          markerRef.current = L.circle([centerLat, centerLng], {
            radius: 1800,
            color: '#0F4C5C',
            fillColor: '#0F4C5C',
            fillOpacity: 0.2,
          }).addTo(leafletMap);
        } else {
          markerRef.current = L.marker([centerLat, centerLng], { icon: createPinIcon() }).addTo(leafletMap);
        }
      }

      if (!readOnly) {
        leafletMap.on('click', (e) => {
          const nextLat = Number(e.latlng.lat.toFixed(5));
          const nextLng = Number(e.latlng.lng.toFixed(5));
          onChange?.({ lat: nextLat, lng: nextLng });
        });
      }
    }

    init();

    return () => {
      cancelled = true;
      if (leafletMap) {
        leafletMap.remove();
      }
      mapInstanceRef.current = null;
      markerRef.current = null;
    };
    // Re-init only when readOnly/coarsened mode changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readOnly, coarsened]);

  // Sync marker position whenever lat/lng props change
  useEffect(() => {
    const inst = mapInstanceRef.current;
    if (!inst) return;

    if (inst.type === 'google') {
      if (markerRef.current) {
        markerRef.current.setMap(null);
        markerRef.current = null;
      }
      if (hasCoords) {
        markerRef.current = new inst.gmaps.Marker({
          position: { lat: centerLat, lng: centerLng },
          map: inst.map,
        });
        inst.map.panTo({ lat: centerLat, lng: centerLng });
        if (inst.map.getZoom() < 11) inst.map.setZoom(13);
      }
    } else if (inst.type === 'osm') {
      if (markerRef.current) {
        inst.map.removeLayer(markerRef.current);
        markerRef.current = null;
      }
      if (hasCoords) {
        if (coarsened) {
          markerRef.current = L.circle([centerLat, centerLng], {
            radius: 1800,
            color: '#0F4C5C',
            fillColor: '#0F4C5C',
            fillOpacity: 0.2,
          }).addTo(inst.map);
        } else {
          markerRef.current = L.marker([centerLat, centerLng], { icon: createPinIcon() }).addTo(inst.map);
        }
        inst.map.setView([centerLat, centerLng], Math.max(inst.map.getZoom(), coarsened ? 11 : 13));
      }
    }
  }, [centerLat, centerLng, hasCoords, coarsened]);

  const handleSearch = async () => {
    if (query.trim().length < 3) return;
    setSearching(true);
    setSearchError('');
    setResults([]);
    try {
      const data = await api.get(`/api/geocode/search?q=${encodeURIComponent(query.trim())}`);
      setResults(data.results || []);
      if ((data.results || []).length === 0) {
        setSearchError('No matching locations found. Try dropping a pin on the map.');
      }
    } catch (err) {
      setSearchError(err.message);
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="map-shell">
      {searchable && !readOnly && (
        <div className="map-bar">
          <input
            type="text"
            className="input"
            style={{ flex: 1, minWidth: 200 }}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleSearch();
              }
            }}
            placeholder={t.map.searchPlaceholder}
          />
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleSearch}
            disabled={searching}
          >
            <Search size={14} /> {t.map.searchBtn}
          </button>
          {hasCoords && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onChange?.({ lat: null, lng: null })}
            >
              <Trash2 size={14} /> {t.map.clearPin}
            </button>
          )}
        </div>
      )}

      {results.length > 0 && (
        <div style={{ background: '#fff', borderBottom: '1px solid var(--border)', padding: '6px 10px' }}>
          {results.map((r, i) => (
            <button
              key={i}
              type="button"
              style={{
                display: 'block',
                width: '100%',
                textAlign: 'left',
                border: 0,
                background: 'transparent',
                padding: '6px 4px',
                cursor: 'pointer',
                fontSize: 13,
                borderBottom: i < results.length - 1 ? '1px solid var(--border)' : 0,
              }}
              onClick={() => {
                onChange?.({ lat: Number(r.lat.toFixed(5)), lng: Number(r.lng.toFixed(5)) });
                setResults([]);
              }}
            >
              <MapPin size={12} style={{ verticalAlign: 'middle', marginRight: 6, color: 'var(--urgent)' }} />
              {r.label}
            </button>
          ))}
        </div>
      )}

      {searchError && (
        <div style={{ padding: '6px 12px', fontSize: 12.5, color: 'var(--urgent)', background: 'var(--urgent-soft)' }}>
          {searchError}
        </div>
      )}

      <div ref={containerRef} className="map-canvas" style={{ height }} />

      <div className="map-footer">
        <span>
          <MapPin size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
          {hasCoords
            ? `${t.map.selectedCoords} ${centerLat.toFixed(4)}, ${centerLng.toFixed(4)}`
            : t.map.noPin}
          {coarsened ? ` — ${t.map.coarsenedNote}` : !readOnly ? ` — ${t.map.clickHint}` : ''}
        </span>
        <span style={{ fontWeight: 600, color: provider === 'google' ? 'var(--safe)' : 'var(--ink-muted)' }}>
          {provider === 'google' ? t.map.providerGoogle : t.map.providerOsm}
        </span>
      </div>
    </div>
  );
}
