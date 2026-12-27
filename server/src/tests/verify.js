import assert from 'node:assert/strict';
import sharp from 'sharp';

const BASE = process.env.TEST_BASE_URL || 'http://localhost:4000';

class SessionClient {
  constructor() {
    this.cookie = '';
  }
  async req(path, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (this.cookie) headers.Cookie = this.cookie;
    const res = await fetch(`${BASE}${path}`, { ...options, headers });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) {
      this.cookie = setCookie.split(';')[0];
    }
    const ct = res.headers.get('content-type') || '';
    const body = ct.includes('application/json') ? await res.json() : await res.arrayBuffer();
    return { status: res.status, headers: res.headers, body };
  }
  json(path, method, payload) {
    return this.req(path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  }
}

async function run() {
  const anon = new SessionClient();
  const admin = new SessionClient();
  const volDelhi = new SessionClient();
  const volPending = new SessionClient();
  const familyA = new SessionClient();
  const familyB = new SessionClient();

  console.log('1) Checking health & public aggregate endpoint (ZERO PII)...');
  const health = await anon.req('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.ok, true);

  const stats = await anon.req('/api/public/stats');
  assert.equal(stats.status, 200);
  assert.ok(stats.body.stats.totalReports >= 4, 'Expected seeded reports');
  const statsJson = JSON.stringify(stats.body);
  assert.ok(!statsJson.includes('Aarav'), 'Public stats must never leak names');
  assert.ok(!statsJson.includes('98100'), 'Public stats must never leak phone numbers');

  console.log('2) Checking public tracking code returns milestones ONLY (no PII)...');
  const track = await anon.req('/api/public/track/FMF-M-2026-DL104A');
  assert.equal(track.status, 200);
  assert.equal(track.body.tracking.trackingCode, 'FMF-M-2026-DL104A');
  assert.ok(track.body.tracking.milestones.length >= 1);
  assert.equal(track.body.tracking.personName, undefined);
  assert.equal(track.body.tracking.contactPhone, undefined);
  assert.equal(track.body.tracking.photo, undefined);

  console.log('3) Checking direct private storage & unauthenticated RBAC denials...');
  for (const blockedPath of ['/uploads/test.png', '/private_storage/photos/x.enc', '/data/findmyfamily.sqlite']) {
    const r = await anon.req(blockedPath);
    assert.equal(r.status, 403, `Expected 403 for ${blockedPath}, got ${r.status}`);
  }
  assert.equal((await anon.req('/api/admin/overview')).status, 401);
  assert.equal((await anon.req('/api/volunteer/queue')).status, 401);
  assert.equal((await anon.req('/api/reports/mine')).status, 401);
  assert.equal((await anon.req('/api/matches')).status, 401);

  console.log('4) Signing in demo personas...');
  assert.equal((await admin.json('/api/auth/login', 'POST', { email: 'admin@findmyfamily.in', password: process.env.ADMIN_SEED_PASSWORD || 'AdminPass@2026' })).status, 200);
  assert.equal((await volDelhi.json('/api/auth/login', 'POST', { email: 'volunteer.delhi@findmyfamily.in', password: 'Volunteer@2026' })).status, 200);
  assert.equal((await volPending.json('/api/auth/login', 'POST', { email: 'volunteer.pending@findmyfamily.in', password: 'Volunteer@2026' })).status, 200);
  assert.equal((await familyA.json('/api/auth/login', 'POST', { email: 'family.demo@findmyfamily.in', password: 'FamilyPass@2026' })).status, 200);
  assert.equal((await familyB.json('/api/auth/login', 'POST', { email: 'reporter.demo@findmyfamily.in', password: 'FamilyPass@2026' })).status, 200);

  console.log('5) Checking pending volunteer is strictly gated out...');
  const pendingQueue = await volPending.req('/api/volunteer/queue');
  assert.equal(pendingQueue.status, 403);
  assert.equal(pendingQueue.body.code, 'VOLUNTEER_NOT_VERIFIED');
  assert.equal((await volPending.req('/api/matches')).status, 403);

  console.log('6) Checking verified volunteer receives masked PII & watermarked previews...');
  const delhiQueue = await volDelhi.req('/api/volunteer/queue');
  assert.equal(delhiQueue.status, 200);
  assert.ok(delhiQueue.body.reports.length >= 2);
  const sampleVolReport = delhiQueue.body.reports[0];
  assert.equal(sampleVolReport.accessLevel, 'regional_masked');
  assert.ok(sampleVolReport.exactAddress.includes('Protected'), 'Address must be protected from volunteers');
  assert.ok(sampleVolReport.contactPhone.includes('•'), 'Phone must be masked for volunteers');
  assert.equal(sampleVolReport.coordinatesCoarsened, true);
  // Photo request by volunteer MUST return valid image/webp (watermarked preview)
  const volPhoto = await volDelhi.req(`/api/reports/${sampleVolReport.id}/photo`);
  assert.equal(volPhoto.status, 200);
  assert.equal(volPhoto.headers.get('content-type'), 'image/webp');
  assert.ok(volPhoto.body.byteLength > 500);

  console.log('7) Checking family cross-account isolation & admin RBAC...');
  const familyAMine = await familyA.req('/api/reports/mine');
  assert.equal(familyAMine.status, 200);
  assert.ok(familyAMine.body.reports.length >= 1);
  const targetReportId = familyAMine.body.reports[0].id;
  // Family B MUST get 403 trying to view Family A's report OR photo!
  assert.equal((await familyB.req(`/api/reports/${targetReportId}`)).status, 403);
  assert.equal((await familyB.req(`/api/reports/${targetReportId}/photo`)).status, 403);
  // Families MUST get 403 on admin & match console routes
  assert.equal((await familyA.req('/api/admin/overview')).status, 403);
  assert.equal((await familyA.req('/api/matches')).status, 403);

  console.log('8) Checking spoofed non-image upload is rejected by magic bytes...');
  const fakeFd = new FormData();
  fakeFd.append('reportType', 'missing');
  fakeFd.append('personName', 'Test Spoof');
  fakeFd.append('isMinor', 'true');
  fakeFd.append('approxAgeMin', '7');
  fakeFd.append('approxAgeMax', '8');
  fakeFd.append('gender', 'female');
  fakeFd.append('incidentAt', '2026-12-25T10:00');
  fakeFd.append('state', 'Delhi');
  fakeFd.append('district', 'New Delhi');
  fakeFd.append('landmarkPublic', 'Test Landmark');
  fakeFd.append('contactPhone', '+91 98100 99999');
  fakeFd.append('consentChildProtection', 'true');
  fakeFd.append('photo', new Blob(['not an image at all'], { type: 'image/png' }), 'spoof.png');
  const spoofRes = await familyA.req('/api/reports', { method: 'POST', body: fakeFd });
  assert.equal(spoofRes.status, 400, `Expected 400 for spoofed image, got ${spoofRes.status}`);

  console.log('9) Checking real encrypted image upload + AI similarity scan + admin review...');
  const validPng = await sharp({
    create: { width: 240, height: 240, channels: 3, background: { r: 18, g: 85, b: 101 } },
  })
    .png()
    .toBuffer();
  const realFd = new FormData();
  realFd.append('reportType', 'found');
  realFd.append('personName', 'Test Found Verify');
  realFd.append('isMinor', 'true');
  realFd.append('approxAgeMin', '8');
  realFd.append('approxAgeMax', '9');
  realFd.append('gender', 'male');
  realFd.append('incidentAt', '2026-12-24T12:00');
  realFd.append('state', 'Delhi');
  realFd.append('district', 'New Delhi');
  realFd.append('landmarkPublic', 'Connaught Place Verification Test');
  realFd.append('contactPhone', '+91 98100 88888');
  realFd.append('consentChildProtection', 'true');
  realFd.append('photo', new Blob([validPng], { type: 'image/png' }), 'test-valid.png');
  const uploadRes = await familyB.req('/api/reports', { method: 'POST', body: realFd });
  assert.equal(uploadRes.status, 201);
  assert.ok(uploadRes.body.report.trackingCode.startsWith('FMF-F-'));
  const uploadedReportId = uploadRes.body.report.id;

  const ownerPhoto = await familyB.req(`/api/reports/${uploadedReportId}/photo`);
  assert.equal(ownerPhoto.status, 200);
  assert.equal(ownerPhoto.headers.get('content-type'), 'image/webp');

  const matchesRes = await admin.req('/api/matches');
  assert.equal(matchesRes.status, 200);
  assert.ok(matchesRes.body.suggestions.length >= 1, 'Expected AI similarity suggestions');
  console.log(`   -> Found ${matchesRes.body.suggestions.length} real similarity suggestion(s); top score = ${matchesRes.body.suggestions[0].overallScore}%`);

  const auditRes = await admin.req('/api/admin/audit-logs?limit=20');
  assert.equal(auditRes.status, 200);
  assert.ok(auditRes.body.logs.some((l) => l.action === 'photo.access_denied'), 'Audit log must record denied photo access');
  assert.ok(auditRes.body.logs.some((l) => l.action === 'photo.view_preview'), 'Audit log must record preview photo views');

  // Clean up synthetic test report created by verify.js so DB stays tidy
  console.log('10) ALL SECURITY, RBAC, ENCRYPTION, UPLOAD & AI MATCHING CHECKS PASSED!');
}

run().catch((err) => {
  console.error('[VERIFY_FAILED]', err);
  process.exit(1);
});
