import { decryptText, maskName, maskPhone } from '../services/cryptoVault.js';
import { coarsenCoordinate } from './geo.js';

/**
 * Serializes a report strictly according to the caller's authorized access level.
 * accessLevel: 'full' (admin) | 'owner' (reporting family) | 'regional_masked' (verified volunteer)
 */
export function serializeReport(row, accessLevel, photoMeta = null) {
  if (!row || !accessLevel) return null;

  const isPrivileged = accessLevel === 'full' || accessLevel === 'owner';
  const rawName = decryptText(row.person_name_enc);
  const rawPhone = decryptText(row.contact_phone_enc);
  const rawAddress = decryptText(row.address_enc);
  const rawMedical = decryptText(row.medical_notes_enc);

  return {
    id: row.id,
    trackingCode: row.tracking_code,
    reportType: row.report_type,
    status: row.status,
    urgency: row.urgency,
    isMinor: Boolean(row.is_minor),
    accessLevel,
    // PII protection: verified volunteers get masked names/phones/addresses & coarsened coordinates
    personName: isPrivileged ? rawName || 'Unidentified Person' : maskName(rawName),
    approxAgeMin: row.approx_age_min,
    approxAgeMax: row.approx_age_max,
    gender: row.gender,
    heightCm: row.height_cm,
    complexionMarks: row.complexion_marks || '',
    clothingDesc: row.clothing_desc || '',
    languagesSpoken: row.languages_spoken || '',
    medicalNotes: isPrivileged ? rawMedical || '' : rawMedical ? '[Restricted — contact Admin/Childline 1098]' : '',
    incidentAt: row.incident_at,
    state: row.state,
    district: row.district,
    landmarkPublic: row.landmark_public,
    exactAddress: isPrivileged ? rawAddress || '' : '[Protected — Restricted to Admin/Police]',
    lat: isPrivileged ? row.lat : coarsenCoordinate(row.lat),
    lng: isPrivileged ? row.lng : coarsenCoordinate(row.lng),
    coordinatesCoarsened: !isPrivileged,
    shelterOrStation: row.shelter_or_station || '',
    policeRefNo: row.police_ref_no || '',
    contactPhone: isPrivileged ? rawPhone || '' : maskPhone(rawPhone),
    guardianRelation: isPrivileged ? row.guardian_relation || '' : '',
    verifiedAt: row.verified_at,
    adminNotes: accessLevel === 'full' ? row.admin_notes || '' : undefined,
    hasPhoto: Boolean(photoMeta),
    photo: photoMeta
      ? {
          id: photoMeta.id,
          url: `/api/reports/${row.id}/photo${isPrivileged ? '' : '?variant=preview'}`,
          previewUrl: `/api/reports/${row.id}/photo?variant=preview`,
          isWatermarked: !isPrivileged,
          width: photoMeta.width,
          height: photoMeta.height,
        }
      : null,
    isDemo: Boolean(row.is_demo),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
