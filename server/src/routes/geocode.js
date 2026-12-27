import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { config } from '../config.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

const geocodeLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Forward geocoding proxy (India-biased).
 * Uses Google Geocoding API when GOOGLE_MAPS_SERVER_API_KEY is configured;
 * otherwise falls back gracefully to OpenStreetMap Nominatim.
 */
router.get('/search', requireAuth, geocodeLimiter, async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 3 || q.length > 140) {
    return res.status(400).json({ error: 'Enter at least 3 characters to search a location.' });
  }

  try {
    if (config.googleMapsServerKey) {
      const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
      url.searchParams.set('address', q);
      url.searchParams.set('components', 'country:IN');
      url.searchParams.set('key', config.googleMapsServerKey);
      const resp = await fetch(url, { signal: AbortSignal.timeout(6000) });
      const data = await resp.json();
      if (data.status === 'OK' && Array.isArray(data.results)) {
        return res.json({
          provider: 'google',
          results: data.results.slice(0, 5).map((r) => ({
            label: r.formatted_address,
            lat: r.geometry.location.lat,
            lng: r.geometry.location.lng,
          })),
        });
      }
    }

    // OpenStreetMap Nominatim fallback
    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.searchParams.set('q', q);
    url.searchParams.set('countrycodes', 'in');
    url.searchParams.set('format', 'json');
    url.searchParams.set('limit', '5');
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'FindMyFamily-Assistance-Platform/1.0 (civic-safety-app)' },
      signal: AbortSignal.timeout(6000),
    });
    if (!resp.ok) {
      return res.status(502).json({ error: 'Geocoding service temporarily unavailable.' });
    }
    const items = await resp.json();
    return res.json({
      provider: 'nominatim',
      results: (Array.isArray(items) ? items : []).map((item) => ({
        label: item.display_name,
        lat: Number(item.lat),
        lng: Number(item.lon),
      })),
    });
  } catch {
    return res.status(502).json({ error: 'Location search timed out. You can still drop a pin directly on the map.' });
  }
});

export default router;
