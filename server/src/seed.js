import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import sharp from 'sharp';
import { db } from './db.js';
import { config } from './config.js';
import { encryptText } from './services/cryptoVault.js';
import { processAndStorePhoto } from './services/imageProcessor.js';
import { runGlobalSimilarityScan } from './services/similarity.js';
import { createNotification } from './services/notifications.js';

/**
 * Generates a dignified synthetic abstract silhouette card (NOT a real child photo)
 * rendered with distinct top/torso colors & shapes so our perceptual/color/edge
 * similarity engine demonstrates real image-byte matching on seeded demo records.
 */
async function createSyntheticSilhouettePng({ bgHex, garmentHex, accentHex, hairHex, badgeText }) {
  const svg = `
    <svg width="480" height="480" xmlns="http://www.w3.org/2000/svg">
      <rect width="480" height="480" fill="${bgHex}" />
      <circle cx="240" cy="148" r="64" fill="#D9B99B" />
      <path d="M174 148 Q174 78 240 78 Q306 78 306 148 Q296 112 240 112 Q184 112 174 148 Z" fill="${hairHex}" />
      <path d="M126 392 C126 286, 174 242, 240 242 C306 242, 354 286, 354 392 L354 480 L126 480 Z" fill="${garmentHex}" />
      <path d="M196 246 L240 296 L284 246 Z" fill="${accentHex}" />
      <rect x="28" y="24" rx="14" width="212" height="34" fill="rgba(21,34,41,0.72)" />
      <text x="44" y="47" font-family="sans-serif" font-size="14" font-weight="700" fill="#FFFFFF">${badgeText}</text>
      <text x="240" y="454" text-anchor="middle" font-family="sans-serif" font-size="13" fill="rgba(21,34,41,0.68)">SYNTHETIC DEMO RECORD • NOT A REAL PHOTO</text>
    </svg>
  `;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

export async function runSeedIfEmpty({ force = false } = {}) {
  if (!config.enableDemoSeed && !force) return { seeded: false, reason: 'disabled' };

  const existingAdmin = db.prepare('SELECT id FROM users WHERE email = ?').get('admin@findmyfamily.in');
  if (existingAdmin && !force) return { seeded: false, reason: 'already_seeded' };

  console.log('[SEED] Populating synthetic FindMyFamily demo dataset...');

  const adminId = crypto.randomUUID();
  const volDelhiId = crypto.randomUUID();
  const volPendingId = crypto.randomUUID();
  const familyId = crypto.randomUUID();
  const family2Id = crypto.randomUUID();

  const now = new Date().toISOString();
  const adminPass = process.env.ADMIN_SEED_PASSWORD || 'AdminPass@2026';

  const insertUser = db.prepare(`
    INSERT OR IGNORE INTO users (
      id, full_name, email, phone, password_hash, role, verification_status,
      organization, assigned_state, assigned_district, preferred_lang, consent_accepted_at, is_demo
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  insertUser.run(
    adminId,
    'Platform Verification Officer (Demo)',
    'admin@findmyfamily.in',
    '+91 98100 00001',
    await bcrypt.hash(adminPass, 10),
    'admin',
    'verified',
    'FindMyFamily Central Verification Desk',
    null,
    null,
    'en',
    now
  );

  insertUser.run(
    volDelhiId,
    'Meera Deshmukh (Demo Volunteer)',
    'volunteer.delhi@findmyfamily.in',
    '+91 98100 00002',
    await bcrypt.hash('Volunteer@2026', 10),
    'volunteer',
    'verified',
    'Delhi Civic Sahayata Desk (Demo NGO)',
    'Delhi',
    'New Delhi',
    'hi',
    now
  );

  insertUser.run(
    volPendingId,
    'Rohan Kulkarni (Pending Demo)',
    'volunteer.pending@findmyfamily.in',
    '+91 98100 00003',
    await bcrypt.hash('Volunteer@2026', 10),
    'volunteer',
    'pending',
    'Pune Community Help Desk (Demo)',
    'Maharashtra',
    'Pune',
    'en',
    now
  );

  insertUser.run(
    familyId,
    'Anjali Sharma (Demo Family)',
    'family.demo@findmyfamily.in',
    '+91 98100 00004',
    await bcrypt.hash('FamilyPass@2026', 10),
    'family',
    'verified',
    null,
    null,
    null,
    'en',
    now
  );

  insertUser.run(
    family2Id,
    'Harish Verma (Demo Reporter)',
    'reporter.demo@findmyfamily.in',
    '+91 98100 00005',
    await bcrypt.hash('FamilyPass@2026', 10),
    'family',
    'verified',
    null,
    null,
    null,
    'hi',
    now
  );

  const insertReport = db.prepare(`
    INSERT OR IGNORE INTO reports (
      id, tracking_code, report_type, status, urgency, reporter_id, is_minor,
      person_name_enc, approx_age_min, approx_age_max, gender, height_cm,
      complexion_marks, clothing_desc, languages_spoken, medical_notes_enc,
      incident_at, state, district, landmark_public, address_enc, lat, lng,
      shelter_or_station, police_ref_no, contact_phone_enc, guardian_relation,
      verified_by, verified_at, admin_notes, is_demo
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  const insertPhoto = db.prepare(`
    INSERT INTO report_photos (
      id, report_id, storage_key_orig, storage_key_preview, mime_type,
      byte_size, width, height, sha256_hash, phash, dhash, color_sig_json,
      edge_sig_json, uploaded_by
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertEvent = db.prepare(`
    INSERT INTO report_events (
      id, report_id, actor_id, actor_role, event_type,
      public_summary_en, public_summary_hi, internal_note, is_public_milestone
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // Pair 1 (Strong visual & geo match demo — Delhi)
  const missing1Id = crypto.randomUUID();
  const found1Id = crypto.randomUUID();
  // Pair 2 (Moderate/Different clothing demo — Jaipur / Rajasthan)
  const missing2Id = crypto.randomUUID();
  // Pair 3 (Reunified success story demo — Mumbai / Maharashtra)
  const reunifiedId = crypto.randomUUID();
  // Pair 4 (Pending verification queue — Lucknow / Uttar Pradesh)
  const found2Id = crypto.randomUUID();

  insertReport.run(
    missing1Id,
    'FMF-M-2026-DL104A',
    'missing',
    'verified_active',
    'critical_minor',
    familyId,
    1,
    encryptText('Aarav Sharma (Synthetic Demo)'),
    8,
    9,
    'male',
    128,
    'Small mole near left eyebrow; wearing blue cotton wristband',
    'Teal school sweater, dark grey trousers, white sneakers',
    'Hindi, English',
    encryptText('Needs asthma inhaler if distressed (synthetic demo note)'),
    '2026-12-20T16:30:00Z',
    'Delhi',
    'New Delhi',
    'Near Rajiv Chowk Metro Gate 4',
    encryptText('House 42, Sector B (Synthetic Demo Address), New Delhi'),
    28.6328,
    77.2197,
    '',
    'DL-GD-2026-4410 (Demo)',
    encryptText('+91 98100 11104'),
    'Mother',
    adminId,
    now,
    'Verified synthetic demo record for platform walkthrough.'
  );

  insertReport.run(
    found1Id,
    'FMF-F-2026-DL209B',
    'found',
    'verified_active',
    'critical_minor',
    volDelhiId,
    1,
    encryptText('Unidentified Child — Demo Intake #209'),
    7,
    9,
    'male',
    126,
    'Blue wristband on right wrist, calm and safe with help desk',
    'Teal knitted sweater, grey pants',
    'Hindi',
    encryptText('No injuries reported; provided water and meal.'),
    '2026-12-21T09:15:00Z',
    'Delhi',
    'Central Delhi',
    'Near New Delhi Railway Station Ajmeri Gate Help Desk',
    encryptText('Protected Child Welfare Desk Unit 3 (Synthetic Demo)'),
    28.6419,
    77.2215,
    'Demo Child Protection Help Desk (Protected)',
    'DL-CWC-2026-019 (Demo)',
    encryptText('+91 1098'),
    'Help Desk Intake Officer',
    adminId,
    now,
    'Safe custody confirmed with synthetic help desk; awaiting human review.'
  );

  insertReport.run(
    missing2Id,
    'FMF-M-2026-RJ305C',
    'missing',
    'submitted',
    'urgent',
    familyId,
    0,
    encryptText('Prakash Verma (Synthetic Demo Elder)'),
    68,
    72,
    'male',
    166,
    'Silver spectacles, walking cane with brass handle',
    'Cream kurta, olive shawl, brown sandals',
    'Hindi, Rajasthani',
    encryptText('Mild memory loss — approaches kindly when addressed softly.'),
    '2026-12-22T07:00:00Z',
    'Rajasthan',
    'Jaipur',
    'Near Bapu Bazaar East Gate',
    encryptText('14 Johari Enclave (Synthetic Demo), Jaipur'),
    26.9196,
    75.8265,
    '',
    'RJ-FIR-2026-112 (Demo)',
    encryptText('+91 98100 22205'),
    'Daughter',
    null,
    null,
    'Awaiting initial admin verification.'
  );

  insertReport.run(
    found2Id,
    'FMF-F-2026-UP418D',
    'found',
    'under_review',
    'standard',
    family2Id,
    0,
    encryptText('Unidentified Senior — Demo Intake #418'),
    66,
    72,
    'male',
    164,
    'Uses eyeglasses; speaks politely in Hindi',
    'Light cream kurta and shawl',
    'Hindi',
    encryptText('Currently resting at community shelter.'),
    '2026-12-23T18:20:00Z',
    'Uttar Pradesh',
    'Lucknow',
    'Near Charbagh Bus Stand Assistance Counter',
    encryptText('Demo Night Shelter #2 (Synthetic)'),
    26.8318,
    80.9194,
    'Charbagh Sahayata Shelter (Demo)',
    '',
    encryptText('+91 98100 33306'),
    'Good Samaritan Reporter',
    null,
    null,
    'Under regional verification review.'
  );

  insertReport.run(
    reunifiedId,
    'FMF-M-2026-MH102R',
    'missing',
    'reunified',
    'standard',
    family2Id,
    1,
    encryptText('Kavya Iyer (Synthetic Demo — Reunified)'),
    11,
    12,
    'female',
    140,
    'Red school ribbon',
    'Mustard dress, canvas backpack',
    'Marathi, Hindi, English',
    null,
    '2026-12-10T14:00:00Z',
    'Maharashtra',
    'Mumbai',
    'Near Dadar West Plaza',
    encryptText('Synthetic Demo Address, Mumbai'),
    19.0178,
    72.8478,
    '',
    'MH-GD-2026-089 (Demo)',
    encryptText('+91 98100 44407'),
    'Father',
    adminId,
    now,
    'Successfully reunified through official CWC verification (synthetic demo).'
  );

  // Attach synthetic silhouette images (processed via REAL EXIF strip + AES-256-GCM vault + descriptor extraction)
  const photoConfigs = [
    {
      reportId: missing1Id,
      userId: familyId,
      buf: await createSyntheticSilhouettePng({
        bgHex: '#EAE6DC',
        garmentHex: '#0F4C5C',
        accentHex: '#F2E8D5',
        hairHex: '#252B31',
        badgeText: 'DEMO MISSING #104',
      }),
    },
    {
      reportId: found1Id,
      userId: volDelhiId,
      buf: await createSyntheticSilhouettePng({
        bgHex: '#E6E2D7',
        garmentHex: '#125565',
        accentHex: '#ECE0CA',
        hairHex: '#2B3036',
        badgeText: 'DEMO FOUND #209',
      }),
    },
    {
      reportId: missing2Id,
      userId: familyId,
      buf: await createSyntheticSilhouettePng({
        bgHex: '#F2EEE5',
        garmentHex: '#C7BDA8',
        accentHex: '#5A6E58',
        hairHex: '#9BA3AA',
        badgeText: 'DEMO MISSING #305',
      }),
    },
    {
      reportId: found2Id,
      userId: family2Id,
      buf: await createSyntheticSilhouettePng({
        bgHex: '#EDE9DF',
        garmentHex: '#CFC4AE',
        accentHex: '#637660',
        hairHex: '#A2AAB0',
        badgeText: 'DEMO FOUND #418',
      }),
    },
  ];

  for (const pc of photoConfigs) {
    const processed = await processAndStorePhoto(pc.buf, 'image/png');
    insertPhoto.run(
      processed.id,
      pc.reportId,
      processed.storageKeyOrig,
      processed.storageKeyPreview,
      processed.mimeType,
      processed.byteSize,
      processed.width,
      processed.height,
      processed.sha256Hash,
      processed.phash,
      processed.dhash,
      processed.colorSigJson,
      processed.edgeSigJson,
      pc.userId
    );
  }

  // Timeline milestones
  const addMilestone = (rId, en, hi, internal, isPublic = 1, role = 'admin', type = 'status_change') => {
    insertEvent.run(crypto.randomUUID(), rId, adminId, role, type, en, hi, internal, isPublic);
  };

  addMilestone(
    missing1Id,
    'Missing person report received and encrypted.',
    'लापता व्यक्ति की रिपोर्ट प्राप्त और एन्क्रिप्ट की गई।',
    'Initial filing encrypted with AES-256-GCM.',
    1,
    'family',
    'report_submitted'
  );
  addMilestone(
    missing1Id,
    'Report verified by central help desk and marked active.',
    'केंद्रीय हेल्प डेस्क द्वारा रिपोर्ट सत्यापित और सक्रिय की गई।',
    'Police GD reference logged (demo).',
    1,
    'admin',
    'status_change'
  );

  addMilestone(
    found1Id,
    'Found person report logged by verified regional help desk.',
    'सत्यापित क्षेत्रीय हेल्प डेस्क द्वारा मिले व्यक्ति की रिपोर्ट दर्ज की गई।',
    'Child placed in protected custody.',
    1,
    'volunteer',
    'report_submitted'
  );
  addMilestone(
    found1Id,
    'Report verified and eligible for advisory similarity screening.',
    'रिपोर्ट सत्यापित और संभावित मिलान समीक्षा हेतु योग्य।',
    'Protected preview generated.',
    1,
    'admin',
    'status_change'
  );

  addMilestone(
    missing2Id,
    'Report received and queued for administrator verification.',
    'रिपोर्ट प्राप्त हुई और व्यवस्थापक सत्यापन के लिए कतार में है।',
    'Synthetic elder demo case.',
    1,
    'family',
    'report_submitted'
  );

  addMilestone(
    found2Id,
    'Found person report placed under regional verification review.',
    'मिले व्यक्ति की रिपोर्ट क्षेत्रीय सत्यापन समीक्षा में रखी गई है।',
    'Shelter check-in pending confirmation.',
    1,
    'admin',
    'status_change'
  );

  addMilestone(
    reunifiedId,
    'Case verified and successfully reunified with authorized guardians.',
    'अधिकृत अभिभावकों के साथ सफलतापूर्वक पुनर्मिलन पूर्ण हुआ।',
    'Synthetic demo reunification record.',
    1,
    'admin',
    'reunified'
  );

  // Run the REAL similarity matching engine on seeded photos & metadata
  const scanSummary = runGlobalSimilarityScan(42);

  // Seed initial notifications
  await createNotification({
    userId: familyId,
    reportId: missing1Id,
    type: 'status_update',
    titleEn: 'Report verified — FMF-M-2026-DL104A',
    titleHi: 'रिपोर्ट सत्यापित — FMF-M-2026-DL104A',
    bodyEn: 'Your report (FMF-M-2026-DL104A) has been verified by the central help desk and marked active for regional coordination.',
    bodyHi: 'आपकी रिपोर्ट (FMF-M-2026-DL104A) केंद्रीय हेल्प डेस्क द्वारा सत्यापित और सक्रिय कर दी गई है।',
  });

  await createNotification({
    userId: adminId,
    type: 'admin_queue',
    titleEn: `Demo dataset ready — ${scanSummary.suggestionsUpserted} advisory match candidate(s)`,
    titleHi: `डेमो डेटा तैयार — ${scanSummary.suggestionsUpserted} संभावित मिलान सुझाव`,
    bodyEn: 'Review pending reports, volunteer approvals, and AI-assisted similarity suggestions in the Admin Dashboard.',
    bodyHi: 'एडमिन डैशबोर्ड में लंबित रिपोर्ट, स्वयंसेवक अनुमोदन और AI-सहायता प्राप्त समानता सुझाव देखें।',
  });

  console.log('[SEED] Completed. Advisory matches generated:', scanSummary.suggestionsUpserted);
  return { seeded: true, ...scanSummary };
}

// Allow direct CLI invocation: `node src/seed.js`
if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  runSeedIfEmpty({ force: false })
    .then((res) => {
      console.log(res);
      process.exit(0);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
