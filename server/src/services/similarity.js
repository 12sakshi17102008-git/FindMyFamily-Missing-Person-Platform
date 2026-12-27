import crypto from 'node:crypto';
import { db } from '../db.js';
import { config } from '../config.js';
import { haversineKm } from '../utils/geo.js';

function hammingSimilarity(hexA, hexB) {
  if (!hexA || !hexB || hexA.length !== hexB.length) return 0;
  let dist = 0;
  const a = BigInt('0x' + hexA);
  const b = BigInt('0x' + hexB);
  let xor = a ^ b;
  while (xor > 0n) {
    dist += Number(xor & 1n);
    xor >>= 1n;
  }
  const maxBits = hexA.length * 4;
  return Math.max(0, 1 - dist / maxBits);
}

function cosineSimilarity(vecA, vecB) {
  if (!Array.isArray(vecA) || !Array.isArray(vecB) || vecA.length !== vecB.length || vecA.length === 0) {
    return 0;
  }
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < vecA.length; i++) {
    dot += vecA[i] * vecB[i];
    na += vecA[i] * vecA[i];
    nb += vecB[i] * vecB[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  if (!denom) return 0;
  return Math.max(0, Math.min(1, dot / denom));
}

function safeParseArray(json) {
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function computeMetadataCompatibility(missing, found) {
  const factors = [];
  let score = 0;
  let maxScore = 0;

  // 1. Age band overlap (max 35 pts)
  maxScore += 35;
  const overlapMin = Math.max(missing.approx_age_min, found.approx_age_min - 2);
  const overlapMax = Math.min(missing.approx_age_max, found.approx_age_max + 2);
  if (overlapMax >= overlapMin) {
    score += 35;
    factors.push({ key: 'age_overlap', labelEn: 'Age range aligns (within ±2 yrs)', labelHi: 'आयु सीमा मेल खाती है (±2 वर्ष)', weight: 'positive' });
  } else {
    const gap = Math.min(
      Math.abs(missing.approx_age_min - found.approx_age_max),
      Math.abs(found.approx_age_min - missing.approx_age_max)
    );
    if (gap <= 4) {
      score += 18;
      factors.push({ key: 'age_close', labelEn: `Approximate age within ${gap} yrs`, labelHi: `अनुमानित आयु में ${gap} वर्ष का अंतर`, weight: 'neutral' });
    } else {
      factors.push({ key: 'age_diff', labelEn: `Age estimate differs by ~${gap} yrs`, labelHi: `अनुमानित आयु में ~${gap} वर्ष का अंतर`, weight: 'caution' });
    }
  }

  // 2. Gender compatibility (max 25 pts)
  maxScore += 25;
  if (missing.gender === 'unknown' || found.gender === 'unknown') {
    score += 14;
    factors.push({ key: 'gender_unknown', labelEn: 'Gender unspecified on one report', labelHi: 'एक रिपोर्ट में लिंग निर्दिष्ट नहीं', weight: 'neutral' });
  } else if (missing.gender === found.gender) {
    score += 25;
    factors.push({ key: 'gender_match', labelEn: 'Reported gender matches', labelHi: 'रिपोर्ट किया गया लिंग समान', weight: 'positive' });
  } else {
    factors.push({ key: 'gender_mismatch', labelEn: 'Reported gender differs', labelHi: 'रिपोर्ट किया गया लिंग भिन्न', weight: 'caution' });
  }

  // 3. Geographic proximity (max 25 pts)
  maxScore += 25;
  const distanceKm = haversineKm(missing.lat, missing.lng, found.lat, found.lng);
  if (distanceKm !== null) {
    if (distanceKm <= 15) {
      score += 25;
      factors.push({ key: 'geo_very_close', labelEn: `Located ~${distanceKm} km apart`, labelHi: `लगभग ${distanceKm} किमी की दूरी`, weight: 'positive' });
    } else if (distanceKm <= 75) {
      score += 19;
      factors.push({ key: 'geo_regional', labelEn: `Same region (~${distanceKm} km apart)`, labelHi: `एक ही क्षेत्र (~${distanceKm} किमी दूर)`, weight: 'positive' });
    } else if (distanceKm <= 300) {
      score += 11;
      factors.push({ key: 'geo_corridor', labelEn: `Transit corridor distance (~${distanceKm} km)`, labelHi: `यात्रा मार्ग दूरी (~${distanceKm} किमी)`, weight: 'neutral' });
    } else {
      score += 4;
      factors.push({ key: 'geo_far', labelEn: `Far distance (~${distanceKm} km apart)`, labelHi: `अधिक दूरी (~${distanceKm} किमी)`, weight: 'caution' });
    }
  } else if (missing.state.toLowerCase() === found.state.toLowerCase()) {
    score += missing.district.toLowerCase() === found.district.toLowerCase() ? 22 : 14;
    factors.push({
      key: 'state_match',
      labelEn: `Same state (${missing.state})`,
      labelHi: `समान राज्य (${missing.state})`,
      weight: 'positive',
    });
  }

  // 4. Temporal plausibility (max 15 pts)
  maxScore += 15;
  const missingDate = new Date(missing.incident_at).getTime();
  const foundDate = new Date(found.incident_at).getTime();
  if (Number.isFinite(missingDate) && Number.isFinite(foundDate)) {
    const diffDays = (foundDate - missingDate) / (1000 * 60 * 60 * 24);
    if (diffDays >= -1 && diffDays <= 45) {
      score += 15;
      factors.push({
        key: 'date_plausible',
        labelEn: `Found ${Math.max(0, Math.round(diffDays))} day(s) after last seen`,
        labelHi: `अंतिम बार दिखने के ${Math.max(0, Math.round(diffDays))} दिन बाद मिला`,
        weight: 'positive',
      });
    } else if (diffDays > 45 && diffDays <= 365) {
      score += 9;
      factors.push({ key: 'date_later', labelEn: `Found ~${Math.round(diffDays)} days later`, labelHi: `~${Math.round(diffDays)} दिन बाद मिला`, weight: 'neutral' });
    } else {
      factors.push({ key: 'date_outside', labelEn: 'Found date precedes missing date', labelHi: 'मिलने की तिथि लापता तिथि से पहले', weight: 'caution' });
    }
  }

  return {
    metaScore: Math.round((score / maxScore) * 1000) / 10,
    distanceKm,
    factors,
  };
}

function comparePair(missing, found, missingPhoto, foundPhoto) {
  const { metaScore, distanceKm, factors } = computeMetadataCompatibility(missing, found);

  let hashScore = 0;
  let colorScore = 0;
  let edgeScore = 0;
  let visualScore = 0;
  let overallScore = metaScore * 0.65;

  if (missingPhoto && foundPhoto) {
    const dhashSim = hammingSimilarity(missingPhoto.dhash, foundPhoto.dhash);
    const phashSim = hammingSimilarity(missingPhoto.phash, foundPhoto.phash);
    hashScore = Math.round(((dhashSim * 0.45 + phashSim * 0.55) * 100) * 10) / 10;

    const colorA = safeParseArray(missingPhoto.color_sig_json);
    const colorB = safeParseArray(foundPhoto.color_sig_json);
    colorScore = Math.round(cosineSimilarity(colorA, colorB) * 1000) / 10;

    const edgeA = safeParseArray(missingPhoto.edge_sig_json);
    const edgeB = safeParseArray(foundPhoto.edge_sig_json);
    edgeScore = Math.round(cosineSimilarity(edgeA, edgeB) * 1000) / 10;

    visualScore = Math.round((hashScore * 0.4 + colorScore * 0.38 + edgeScore * 0.22) * 10) / 10;
    overallScore = Math.round((visualScore * 0.6 + metaScore * 0.4) * 10) / 10;

    factors.unshift({
      key: 'visual_descriptor',
      labelEn: `Image descriptor similarity ${visualScore}% (hash + color + edge)`,
      labelHi: `छवि समानता स्कोर ${visualScore}% (हैश + रंग + किनारा)`,
      weight: visualScore >= 68 ? 'positive' : 'neutral',
    });
  } else {
    factors.unshift({
      key: 'no_photo_pair',
      labelEn: 'Metadata-only comparison (one or both reports lack a photo)',
      labelHi: 'केवल विवरण आधारित तुलना (एक या दोनों रिपोर्ट में फोटो नहीं है)',
      weight: 'neutral',
    });
  }

  return {
    overallScore: Math.min(99.5, Math.round(overallScore * 10) / 10),
    visualScore,
    hashScore,
    colorScore,
    edgeScore,
    metaScore,
    distanceKm,
    factors,
  };
}

const getLatestPhoto = db.prepare(`
  SELECT id, phash, dhash, color_sig_json, edge_sig_json
  FROM report_photos WHERE report_id = ? ORDER BY created_at DESC LIMIT 1
`);

const upsertMatch = db.prepare(`
  INSERT INTO match_suggestions (
    id, missing_report_id, found_report_id, overall_score, visual_score,
    hash_score, color_score, edge_score, meta_score, distance_km, factors_json,
    status, engine_version, updated_at
  )
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_review', ?, datetime('now'))
  ON CONFLICT(missing_report_id, found_report_id) DO UPDATE SET
    overall_score = excluded.overall_score,
    visual_score = excluded.visual_score,
    hash_score = excluded.hash_score,
    color_score = excluded.color_score,
    edge_score = excluded.edge_score,
    meta_score = excluded.meta_score,
    distance_km = excluded.distance_km,
    factors_json = excluded.factors_json,
    engine_version = excluded.engine_version,
    updated_at = datetime('now')
`);

const ACTIVE_STATUSES = `('submitted', 'under_review', 'verified_active', 'match_in_review', 'needs_info')`;

export function getAiEngineStatus() {
  return {
    localEngine: 'active',
    version: 'local-perceptual-v1',
    methods: ['dHash (64-bit)', 'pHash (DCT 64-bit)', 'Spatial RGB Bands', 'Sobel Edge Histogram', 'Geo/Age/Date'],
    externalAiConfigured: Boolean(config.externalAiEndpoint && config.externalAiApiKey),
    advisoryOnly: true,
  };
}

/**
 * Runs AI-assisted similarity scan for a single report against all active opposite-type reports.
 * Never confirms identity or automatically notifies families with raw photos.
 */
export function runSimilarityScanForReport(reportId, minThreshold = 42) {
  const target = db.prepare('SELECT * FROM reports WHERE id = ?').get(reportId);
  if (!target) return [];

  const oppositeType = target.report_type === 'missing' ? 'found' : 'missing';
  const candidates = db
    .prepare(`SELECT * FROM reports WHERE report_type = ? AND status IN ${ACTIVE_STATUSES}`)
    .all(oppositeType);

  const targetPhoto = getLatestPhoto.get(target.id);
  const created = [];

  const tx = db.transaction(() => {
    for (const candidate of candidates) {
      const candidatePhoto = getLatestPhoto.get(candidate.id);
      const missing = target.report_type === 'missing' ? target : candidate;
      const found = target.report_type === 'found' ? target : candidate;
      const missingPhoto = target.report_type === 'missing' ? targetPhoto : candidatePhoto;
      const foundPhoto = target.report_type === 'found' ? targetPhoto : candidatePhoto;

      const result = comparePair(missing, found, missingPhoto, foundPhoto);
      if (result.overallScore >= minThreshold) {
        upsertMatch.run(
          crypto.randomUUID(),
          missing.id,
          found.id,
          result.overallScore,
          result.visualScore,
          result.hashScore,
          result.colorScore,
          result.edgeScore,
          result.metaScore,
          result.distanceKm,
          JSON.stringify(result.factors),
          'local-perceptual-v1'
        );
        created.push({
          missingReportId: missing.id,
          foundReportId: found.id,
          overallScore: result.overallScore,
          visualScore: result.visualScore,
        });
      }
    }
  });

  tx();
  return created.sort((a, b) => b.overallScore - a.overallScore);
}

/**
 * Full platform cross-scan across all active missing & found reports.
 */
export function runGlobalSimilarityScan(minThreshold = 42) {
  const missingList = db
    .prepare(`SELECT id FROM reports WHERE report_type = 'missing' AND status IN ${ACTIVE_STATUSES}`)
    .all();
  let totalPairs = 0;
  for (const row of missingList) {
    totalPairs += runSimilarityScanForReport(row.id, minThreshold).length;
  }
  return { scannedMissing: missingList.length, suggestionsUpserted: totalPairs };
}
