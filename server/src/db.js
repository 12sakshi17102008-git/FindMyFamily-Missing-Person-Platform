import Database from 'better-sqlite3';
import { config } from './config.js';

export const db = new Database(config.databasePath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

export function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('family', 'volunteer', 'admin')),
      verification_status TEXT NOT NULL DEFAULT 'verified' CHECK (verification_status IN ('pending', 'verified', 'suspended')),
      organization TEXT,
      assigned_state TEXT,
      assigned_district TEXT,
      preferred_lang TEXT NOT NULL DEFAULT 'en' CHECK (preferred_lang IN ('en', 'hi')),
      consent_accepted_at TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      tracking_code TEXT NOT NULL UNIQUE,
      report_type TEXT NOT NULL CHECK (report_type IN ('missing', 'found')),
      status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN (
        'submitted',
        'under_review',
        'verified_active',
        'match_in_review',
        'needs_info',
        'reunified',
        'closed',
        'rejected'
      )),
      urgency TEXT NOT NULL DEFAULT 'standard' CHECK (urgency IN ('standard', 'urgent', 'critical_minor')),
      reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      is_minor INTEGER NOT NULL DEFAULT 1,
      person_name_enc TEXT,
      approx_age_min INTEGER NOT NULL,
      approx_age_max INTEGER NOT NULL,
      gender TEXT NOT NULL CHECK (gender IN ('female', 'male', 'other', 'unknown')),
      height_cm INTEGER,
      complexion_marks TEXT,
      clothing_desc TEXT,
      languages_spoken TEXT,
      medical_notes_enc TEXT,
      incident_at TEXT NOT NULL,
      state TEXT NOT NULL,
      district TEXT NOT NULL,
      landmark_public TEXT NOT NULL,
      address_enc TEXT,
      lat REAL,
      lng REAL,
      shelter_or_station TEXT,
      police_ref_no TEXT,
      contact_phone_enc TEXT,
      guardian_relation TEXT,
      consent_child_protection INTEGER NOT NULL DEFAULT 1,
      verified_by TEXT REFERENCES users(id),
      verified_at TEXT,
      admin_notes TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_reports_type_status ON reports(report_type, status);
    CREATE INDEX IF NOT EXISTS idx_reports_reporter ON reports(reporter_id);
    CREATE INDEX IF NOT EXISTS idx_reports_region ON reports(state, district);
    CREATE INDEX IF NOT EXISTS idx_reports_tracking ON reports(tracking_code);

    CREATE TABLE IF NOT EXISTS report_photos (
      id TEXT PRIMARY KEY,
      report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
      storage_key_orig TEXT NOT NULL,
      storage_key_preview TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      byte_size INTEGER NOT NULL,
      width INTEGER,
      height INTEGER,
      sha256_hash TEXT NOT NULL,
      phash TEXT NOT NULL,
      dhash TEXT NOT NULL,
      color_sig_json TEXT NOT NULL,
      edge_sig_json TEXT NOT NULL,
      uploaded_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_photos_report ON report_photos(report_id);

    CREATE TABLE IF NOT EXISTS report_events (
      id TEXT PRIMARY KEY,
      report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
      actor_id TEXT REFERENCES users(id),
      actor_role TEXT NOT NULL,
      event_type TEXT NOT NULL,
      public_summary_en TEXT NOT NULL,
      public_summary_hi TEXT NOT NULL,
      internal_note TEXT,
      is_public_milestone INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_events_report ON report_events(report_id, created_at);

    CREATE TABLE IF NOT EXISTS match_suggestions (
      id TEXT PRIMARY KEY,
      missing_report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
      found_report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
      overall_score REAL NOT NULL,
      visual_score REAL NOT NULL,
      hash_score REAL NOT NULL,
      color_score REAL NOT NULL,
      edge_score REAL NOT NULL,
      meta_score REAL NOT NULL,
      distance_km REAL,
      factors_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending_review' CHECK (status IN (
        'pending_review',
        'escalated_to_police',
        'escalated_to_family',
        'confirmed_reunification',
        'dismissed'
      )),
      reviewed_by TEXT REFERENCES users(id),
      reviewed_at TEXT,
      review_notes TEXT,
      engine_version TEXT NOT NULL DEFAULT 'local-v1',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(missing_report_id, found_report_id)
    );

    CREATE INDEX IF NOT EXISTS idx_matches_score ON match_suggestions(overall_score DESC);
    CREATE INDEX IF NOT EXISTS idx_matches_status ON match_suggestions(status);

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      report_id TEXT REFERENCES reports(id) ON DELETE SET NULL,
      type TEXT NOT NULL,
      title_en TEXT NOT NULL,
      title_hi TEXT NOT NULL,
      body_en TEXT NOT NULL,
      body_hi TEXT NOT NULL,
      email_status TEXT NOT NULL DEFAULT 'not_configured',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read, created_at DESC);

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT,
      actor_role TEXT,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT,
      metadata_json TEXT,
      ip_address TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_logs(action);
  `);
}

initSchema();
