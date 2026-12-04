-- Career OS PostgreSQL 16 Complete Production Schema
-- Matches runtime SQLite schema + multi-user isolation, 360° source lineage, multi-provider AI usage/cache,
-- credential management metadata, reconciliation, and Google Workspace Drive/Docs links.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  role_label TEXT NOT NULL DEFAULT 'Workspace',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS auth_config (
  user_id TEXT PRIMARY KEY DEFAULT 'user-1',
  passcode_hash TEXT NOT NULL DEFAULT '',
  passcode_salt TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS career_profiles (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE DEFAULT 'user-1',
  full_name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  current_location TEXT NOT NULL DEFAULT '',
  preferred_locations_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  preferred_job_titles_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  years_experience NUMERIC(4,1) NOT NULL DEFAULT 0,
  summary TEXT NOT NULL DEFAULT '',
  experiences_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  technical_skills_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  professional_skills_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  education_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  certifications_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  projects_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  achievements_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  portfolio_url TEXT NOT NULL DEFAULT '',
  linkedin_url TEXT NOT NULL DEFAULT '',
  github_url TEXT NOT NULL DEFAULT '',
  current_salary TEXT NOT NULL DEFAULT '',
  expected_salary TEXT NOT NULL DEFAULT '',
  notice_period TEXT NOT NULL DEFAULT '',
  employment_types_json JSONB NOT NULL DEFAULT '["Full-time"]'::jsonb,
  remote_preference TEXT NOT NULL DEFAULT 'REMOTE',
  work_authorization TEXT NOT NULL DEFAULT '',
  base_resume_text TEXT NOT NULL DEFAULT '',
  verified_by_user BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS profile_versions (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'user-1',
  profile_hash TEXT NOT NULL,
  snapshot_json JSONB NOT NULL,
  verified_by_user BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS uploaded_resumes (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'user-1',
  original_filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  extraction_status TEXT NOT NULL DEFAULT 'PENDING',
  extraction_error TEXT NOT NULL DEFAULT '',
  is_primary_base BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS jobs (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'user-1',
  dedupe_key TEXT NOT NULL,
  external_id TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL,
  original_source TEXT NOT NULL DEFAULT '',
  collection_method TEXT NOT NULL DEFAULT 'OFFICIAL_API',
  technical_provider TEXT NOT NULL DEFAULT '',
  freshness_status TEXT NOT NULL DEFAULT 'NEW',
  source_count INTEGER NOT NULL DEFAULT 1,
  jd_content_hash TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  company TEXT NOT NULL,
  company_info TEXT NOT NULL DEFAULT '',
  country_code TEXT NOT NULL DEFAULT '',
  country_name TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  region TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  remote_type TEXT NOT NULL DEFAULT 'REMOTE',
  work_arrangement TEXT NOT NULL DEFAULT 'ONSITE',
  remote_eligible_countries_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  salary_min INTEGER,
  salary_max INTEGER,
  salary_currency TEXT NOT NULL DEFAULT 'SGD',
  salary_text TEXT NOT NULL DEFAULT '',
  experience_level TEXT NOT NULL DEFAULT '',
  employment_type TEXT NOT NULL DEFAULT 'Full-time',
  industry TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL,
  requirements_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  apply_url TEXT NOT NULL DEFAULT '',
  original_url TEXT NOT NULL DEFAULT '',
  submission_method TEXT NOT NULL DEFAULT 'EXTERNAL_PORTAL',
  recruiter_name TEXT NOT NULL DEFAULT '',
  recruiter_email TEXT NOT NULL DEFAULT '',
  posted_at TIMESTAMPTZ,
  is_open BOOLEAN NOT NULL DEFAULT TRUE,
  is_expired BOOLEAN NOT NULL DEFAULT FALSE,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  discovered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_verified_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  gmail_message_id TEXT NOT NULL DEFAULT '',
  gmail_thread_id TEXT NOT NULL DEFAULT '',
  email_sender TEXT NOT NULL DEFAULT '',
  email_subject TEXT NOT NULL DEFAULT '',
  email_received_at TIMESTAMPTZ,
  listing_index INTEGER,
  UNIQUE(user_id, dedupe_key)
);

CREATE INDEX IF NOT EXISTS idx_jobs_user ON jobs(user_id);
CREATE INDEX IF NOT EXISTS idx_jobs_source ON jobs(source);
CREATE INDEX IF NOT EXISTS idx_jobs_country ON jobs(country_code);
CREATE INDEX IF NOT EXISTS idx_jobs_discovered_at ON jobs(discovered_at);

CREATE TABLE IF NOT EXISTS job_source_runs (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'user-1',
  provider_id TEXT NOT NULL,
  original_source TEXT NOT NULL DEFAULT '',
  collection_method TEXT NOT NULL DEFAULT 'OFFICIAL_API',
  target_country TEXT NOT NULL DEFAULT '',
  query_summary TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'OK',
  requests_made INTEGER NOT NULL DEFAULT 1,
  retrieved_count INTEGER NOT NULL DEFAULT 0,
  saved_count INTEGER NOT NULL DEFAULT 0,
  duplicate_count INTEGER NOT NULL DEFAULT 0,
  expired_count INTEGER NOT NULL DEFAULT 0,
  rejected_count INTEGER NOT NULL DEFAULT 0,
  estimated_cost_usd NUMERIC(10,4) NOT NULL DEFAULT 0,
  error_message TEXT NOT NULL DEFAULT '',
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS raw_job_records (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'user-1',
  technical_provider TEXT NOT NULL,
  collection_method TEXT NOT NULL,
  original_source TEXT NOT NULL,
  source_run_id INTEGER,
  external_id TEXT NOT NULL DEFAULT '',
  payload_json JSONB NOT NULL,
  payload_hash TEXT NOT NULL,
  ingested_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS job_source_observations (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'user-1',
  job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  raw_record_id INTEGER,
  source_run_id INTEGER,
  original_source TEXT NOT NULL,
  collection_method TEXT NOT NULL,
  technical_provider TEXT NOT NULL,
  original_url TEXT NOT NULL DEFAULT '',
  apply_url TEXT NOT NULL DEFAULT '',
  search_query TEXT NOT NULL DEFAULT '',
  country_code TEXT NOT NULL DEFAULT '',
  confidence_score NUMERIC(4,2) NOT NULL DEFAULT 1.00,
  merge_reason TEXT NOT NULL DEFAULT '',
  observed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS job_merge_candidates (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'user-1',
  primary_job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  duplicate_job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  confidence_score NUMERIC(4,2) NOT NULL DEFAULT 0.65,
  match_signals_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS job_matches (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'user-1',
  job_id INTEGER NOT NULL UNIQUE REFERENCES jobs(id) ON DELETE CASCADE,
  overall_score INTEGER NOT NULL,
  category TEXT NOT NULL,
  shortlist_tier TEXT NOT NULL DEFAULT 'NOT_SHORTLISTED',
  technical_score INTEGER NOT NULL DEFAULT 0,
  experience_score INTEGER NOT NULL DEFAULT 0,
  title_score INTEGER NOT NULL DEFAULT 0,
  industry_score INTEGER NOT NULL DEFAULT 0,
  location_score INTEGER NOT NULL DEFAULT 0,
  salary_score INTEGER NOT NULL DEFAULT 0,
  education_score INTEGER NOT NULL DEFAULT 0,
  seniority_score INTEGER NOT NULL DEFAULT 0,
  employment_type_score INTEGER NOT NULL DEFAULT 0,
  tools_platforms_score INTEGER NOT NULL DEFAULT 0,
  role_alignment_score INTEGER NOT NULL DEFAULT 0,
  matching_skills_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  missing_skills_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  experience_gaps_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  important_requirements_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  concerns_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  mandatory_checks_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  evidence_quotes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  screening_report_json JSONB,
  recommendation TEXT NOT NULL DEFAULT '',
  reasons_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  ai_provider TEXT NOT NULL DEFAULT 'GEMINI',
  model_used TEXT NOT NULL DEFAULT 'gemini-4-hydrogen',
  prompt_version TEXT NOT NULL DEFAULT 'v2.0',
  scoring_version TEXT NOT NULL DEFAULT '100pt-v2',
  jd_content_hash TEXT NOT NULL DEFAULT '',
  profile_version_id INTEGER,
  evaluated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS shortlist_decisions (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'user-1',
  job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  match_id INTEGER,
  shortlist_tier TEXT NOT NULL,
  decision_status TEXT NOT NULL,
  threshold_used INTEGER NOT NULL DEFAULT 80,
  reason TEXT NOT NULL DEFAULT '',
  decided_by TEXT NOT NULL DEFAULT 'ENGINE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS document_versions (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'user-1',
  application_id INTEGER,
  job_id INTEGER REFERENCES jobs(id) ON DELETE SET NULL,
  doc_type TEXT NOT NULL,
  version_number INTEGER NOT NULL DEFAULT 1,
  template_name TEXT NOT NULL DEFAULT 'Modern Executive',
  title TEXT NOT NULL,
  content_markdown TEXT NOT NULL,
  keywords_used_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  content_hash TEXT NOT NULL DEFAULT '',
  ai_provider TEXT NOT NULL DEFAULT '',
  ai_model TEXT NOT NULL DEFAULT '',
  prompt_version TEXT NOT NULL DEFAULT 'v2.0',
  approval_status TEXT NOT NULL DEFAULT 'DRAFT',
  country_style TEXT NOT NULL DEFAULT 'SG',
  writing_approach TEXT NOT NULL DEFAULT 'STANDARD_PROFESSIONAL',
  parent_version_id INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS applications (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'user-1',
  job_id INTEGER NOT NULL UNIQUE REFERENCES jobs(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'NEW',
  match_score INTEGER,
  tailored_resume_id INTEGER REFERENCES document_versions(id) ON DELETE SET NULL,
  cover_letter_id INTEGER REFERENCES document_versions(id) ON DELETE SET NULL,
  application_email_subject TEXT NOT NULL DEFAULT '',
  application_email_body TEXT NOT NULL DEFAULT '',
  email_message_id TEXT NOT NULL DEFAULT '',
  source_listing_id TEXT NOT NULL DEFAULT '',
  match_report_id INTEGER REFERENCES job_matches(id) ON DELETE SET NULL,
  gmail_message_id TEXT NOT NULL DEFAULT '',
  gmail_thread_id TEXT NOT NULL DEFAULT '',
  calendar_event_id INTEGER,
  portal_confirmation_id TEXT NOT NULL DEFAULT '',
  application_channel TEXT NOT NULL DEFAULT 'UNKNOWN',
  decision_reason TEXT NOT NULL DEFAULT '',
  submission_confirmation TEXT NOT NULL DEFAULT '',
  submission_method TEXT NOT NULL DEFAULT '',
  submission_outcome TEXT NOT NULL DEFAULT 'PREPARED',
  application_destination TEXT NOT NULL DEFAULT '',
  discovery_method TEXT NOT NULL DEFAULT '',
  idempotency_key TEXT NOT NULL DEFAULT '',
  manual_action_reason TEXT NOT NULL DEFAULT '',
  date_discovered TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  date_shortlisted TIMESTAMPTZ,
  date_applied DATE,
  applied_at_iso TIMESTAMPTZ,
  time_zone TEXT NOT NULL DEFAULT 'Asia/Singapore',
  last_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  next_follow_up_date DATE,
  follow_up_count INTEGER NOT NULL DEFAULT 0,
  interview_date TIMESTAMPTZ,
  offer_date DATE,
  notes TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS application_attempts (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'user-1',
  application_id INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL UNIQUE,
  submission_method TEXT NOT NULL,
  submission_outcome TEXT NOT NULL,
  external_reference TEXT NOT NULL DEFAULT '',
  request_summary TEXT NOT NULL DEFAULT '',
  response_summary TEXT NOT NULL DEFAULT '',
  error_message TEXT NOT NULL DEFAULT '',
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS application_events (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'user-1',
  application_id INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT,
  summary TEXT NOT NULL,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS email_logs (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'user-1',
  application_id INTEGER REFERENCES applications(id) ON DELETE SET NULL,
  gmail_message_id TEXT NOT NULL DEFAULT '',
  thread_id TEXT NOT NULL DEFAULT '',
  direction TEXT NOT NULL,
  sender TEXT NOT NULL DEFAULT '',
  recipient TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL,
  snippet TEXT NOT NULL DEFAULT '',
  body_text TEXT NOT NULL DEFAULT '',
  classification TEXT NOT NULL DEFAULT 'OTHER',
  extracted_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  delivery_status TEXT NOT NULL DEFAULT '',
  needs_confirmation BOOLEAN NOT NULL DEFAULT FALSE,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS calendar_events (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'user-1',
  application_id INTEGER REFERENCES applications(id) ON DELETE SET NULL,
  google_event_id TEXT NOT NULL DEFAULT '',
  event_kind TEXT NOT NULL DEFAULT 'INTERVIEW',
  company TEXT NOT NULL,
  job_title TEXT NOT NULL,
  interview_type TEXT NOT NULL DEFAULT 'Video Call',
  start_iso TIMESTAMPTZ NOT NULL,
  end_iso TIMESTAMPTZ NOT NULL,
  time_zone TEXT NOT NULL DEFAULT 'Asia/Singapore',
  meeting_link TEXT NOT NULL DEFAULT '',
  recruiter_email TEXT NOT NULL DEFAULT '',
  attendees_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'CONFIRMED',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS drive_document_links (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'user-1',
  document_version_id INTEGER REFERENCES document_versions(id) ON DELETE SET NULL,
  application_id INTEGER REFERENCES applications(id) ON DELETE SET NULL,
  drive_file_id TEXT NOT NULL DEFAULT '',
  google_doc_id TEXT NOT NULL DEFAULT '',
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT '',
  folder_id TEXT NOT NULL DEFAULT '',
  web_view_link TEXT NOT NULL DEFAULT '',
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_usage_logs (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'user-1',
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  task_type TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  estimated_cost_usd NUMERIC(12,6) NOT NULL DEFAULT 0,
  cached BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'SUCCESS',
  latency_ms INTEGER NOT NULL DEFAULT 0,
  error_message TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_analysis_cache (
  cache_key TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  task_type TEXT NOT NULL,
  response_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS automation_settings (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE DEFAULT 'user-1',
  settings_json JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS automation_schedules (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'user-1',
  task_key TEXT NOT NULL,
  label TEXT NOT NULL,
  interval_minutes INTEGER NOT NULL DEFAULT 1440,
  time_zone TEXT NOT NULL DEFAULT 'Asia/Singapore',
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  last_run_at TIMESTAMPTZ,
  next_run_at TIMESTAMPTZ,
  last_status TEXT NOT NULL DEFAULT 'IDLE',
  last_summary TEXT NOT NULL DEFAULT '',
  retry_count INTEGER NOT NULL DEFAULT 0,
  max_retries INTEGER NOT NULL DEFAULT 3,
  UNIQUE(user_id, task_key)
);

CREATE TABLE IF NOT EXISTS error_logs (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'user-1',
  category TEXT NOT NULL,
  source TEXT NOT NULL,
  message TEXT NOT NULL,
  details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  retryable BOOLEAN NOT NULL DEFAULT TRUE,
  resolved BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS encrypted_credentials (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'user-1',
  provider TEXT NOT NULL,
  encrypted_blob TEXT NOT NULL,
  masked_values_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  last_tested_at TIMESTAMPTZ,
  last_test_status TEXT NOT NULL DEFAULT 'UNVERIFIED',
  last_test_message TEXT NOT NULL DEFAULT '',
  last_used_at TIMESTAMPTZ,
  usage_count INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, provider)
);

CREATE TABLE IF NOT EXISTS apify_runs (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'user-1',
  actor_id TEXT NOT NULL,
  actor_version TEXT NOT NULL DEFAULT '',
  run_id TEXT NOT NULL DEFAULT '',
  dataset_id TEXT NOT NULL DEFAULT '',
  target_country TEXT NOT NULL DEFAULT '',
  source_domain TEXT NOT NULL DEFAULT '',
  input_config_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL,
  items_fetched INTEGER NOT NULL DEFAULT 0,
  valid_jobs INTEGER NOT NULL DEFAULT 0,
  jobs_saved INTEGER NOT NULL DEFAULT 0,
  duplicates_skipped INTEGER NOT NULL DEFAULT 0,
  rejected_records INTEGER NOT NULL DEFAULT 0,
  usage_usd NUMERIC(10,4),
  error_message TEXT NOT NULL DEFAULT '',
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS gmail_sync_runs (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'user-1',
  emails_scanned INTEGER NOT NULL DEFAULT 0,
  alerts_detected INTEGER NOT NULL DEFAULT 0,
  jobs_extracted INTEGER NOT NULL DEFAULT 0,
  jobs_saved INTEGER NOT NULL DEFAULT 0,
  duplicates_ignored INTEGER NOT NULL DEFAULT 0,
  outside_market_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  error_message TEXT NOT NULL DEFAULT '',
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS workspace_audit_logs (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'user-1',
  user_email TEXT NOT NULL DEFAULT '',
  service TEXT NOT NULL,
  action TEXT NOT NULL,
  target_id TEXT NOT NULL DEFAULT '',
  target_label TEXT NOT NULL DEFAULT '',
  success BOOLEAN NOT NULL DEFAULT TRUE,
  response_summary TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS legal_acceptances (
  user_id TEXT PRIMARY KEY,
  terms_version TEXT NOT NULL DEFAULT '2026.1',
  privacy_version TEXT NOT NULL DEFAULT '2026.1',
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS api_key_consents (
  user_id TEXT PRIMARY KEY,
  consent_version TEXT NOT NULL DEFAULT '2026.1',
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS support_tickets (
  id SERIAL PRIMARY KEY,
  ticket_code TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL DEFAULT 'user-1',
  user_email TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL,
  subject TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Submitted',
  delivery_mode TEXT NOT NULL DEFAULT 'LOCAL_ONLY_NOT_SENT_EXTERNALLY',
  delivery_note TEXT NOT NULL DEFAULT '',
  include_diagnostics BOOLEAN NOT NULL DEFAULT FALSE,
  diagnostics_json TEXT NOT NULL DEFAULT '',
  external_reference TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS email_activity_audit (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'user-1',
  application_id INTEGER REFERENCES applications(id) ON DELETE SET NULL,
  job_title TEXT NOT NULL DEFAULT '',
  company TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'OTHER',
  recipient TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '',
  gmail_message_id TEXT NOT NULL DEFAULT '',
  gmail_thread_id TEXT NOT NULL DEFAULT '',
  delivery_status TEXT NOT NULL DEFAULT '',
  triggered_by TEXT NOT NULL DEFAULT 'USER',
  attachment_count INTEGER NOT NULL DEFAULT 0,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS activity_metadata_consent (
  user_id TEXT PRIMARY KEY,
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  consent_version TEXT NOT NULL DEFAULT '2026.1',
  updated_at TIMESTAMPTZ,
  withdrawn_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS activity_share_history (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'user-1',
  action TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS product_analytics_events (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'user-1',
  event_name TEXT NOT NULL,
  feature_key TEXT NOT NULL DEFAULT 'general',
  duration_ms INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'OK',
  error_category TEXT NOT NULL DEFAULT '',
  app_version TEXT NOT NULL DEFAULT '1.2.0',
  transmitted_remotely BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS feedback_submissions (
  id SERIAL PRIMARY KEY,
  reference_code TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL DEFAULT 'user-1',
  anonymous BOOLEAN NOT NULL DEFAULT FALSE,
  contact_name TEXT NOT NULL DEFAULT '',
  contact_email TEXT NOT NULL DEFAULT '',
  allow_follow_up BOOLEAN NOT NULL DEFAULT FALSE,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  details TEXT NOT NULL,
  rating INTEGER,
  delivery_mode TEXT NOT NULL DEFAULT 'LOCAL_ONLY_NOT_SENT_EXTERNALLY',
  delivery_note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS business_enquiries (
  id SERIAL PRIMARY KEY,
  reference_code TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL DEFAULT 'user-1',
  name TEXT NOT NULL,
  organization TEXT NOT NULL DEFAULT '',
  contact_email TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  expected_outcome TEXT NOT NULL DEFAULT '',
  marketing_consent BOOLEAN NOT NULL DEFAULT FALSE,
  delivery_mode TEXT NOT NULL DEFAULT 'LOCAL_ONLY_NOT_SENT_EXTERNALLY',
  delivery_note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
