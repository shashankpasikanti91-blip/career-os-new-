import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Pool } from 'pg';

const SQLITE_PATH = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.resolve(process.cwd(), 'data', 'career-os.db');

async function migrate() {
  if (!fs.existsSync(SQLITE_PATH)) {
    throw new Error(`SQLite database file not found: ${SQLITE_PATH}`);
  }

  const databaseUrl = (process.env.DATABASE_URL || '').trim();
  const pool = databaseUrl
    ? new Pool({ connectionString: databaseUrl })
    : new Pool({
        host: process.env.POSTGRES_HOST || '127.0.0.1',
        port: Number(process.env.POSTGRES_PORT || 5432),
        database: process.env.POSTGRES_DB || 'career_os',
        user: process.env.POSTGRES_USER || 'career_os',
        password: process.env.POSTGRES_PASSWORD || '',
      });

  const sdb = new DatabaseSync(SQLITE_PATH);
  const schemaSql = fs.readFileSync(path.resolve(process.cwd(), 'deploy', 'postgres-schema.sql'), 'utf-8');

  const client = await pool.connect();
  try {
    await client.query('SELECT 1');
    await client.query(schemaSql);
    await client.query('BEGIN');

    const migrateTable = async (
      table: string,
      conflictTarget: string,
      boolCols: string[] = [],
      jsonCols: string[] = []
    ) => {
      const tableExists = sdb
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?")
        .get(table) as { name?: string } | undefined;
      if (!tableExists) {
        console.log(`- ${table}: not in SQLite source (skipped)`);
        return;
      }

      const rows = sdb.prepare(`SELECT * FROM ${table}`).all() as Record<string, any>[];
      if (rows.length === 0) {
        console.log(`- ${table}: 0 rows (skipped)`);
        return;
      }

      const cols = Object.keys(rows[0]);
      const conflictCols = new Set(
        conflictTarget
          .split(',')
          .map((c) => c.trim())
          .filter(Boolean)
      );
      const placeholders = cols.map((_, idx) => `$${idx + 1}`).join(', ');
      const updateAssign = cols
        .filter((c) => !conflictCols.has(c) && c !== 'id')
        .map((c) => `${c} = EXCLUDED.${c}`)
        .join(', ');

      const sql = updateAssign
        ? `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders}) ON CONFLICT (${conflictTarget}) DO UPDATE SET ${updateAssign}`
        : `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders}) ON CONFLICT (${conflictTarget}) DO NOTHING`;

      for (const row of rows) {
        const params = cols.map((c) => {
          const val = row[c];
          if (boolCols.includes(c)) return Boolean(val);
          if (jsonCols.includes(c)) {
            if (typeof val === 'string') return val || '{}';
            return JSON.stringify(val ?? {});
          }
          return val ?? null;
        });
        await client.query(sql, params);
      }
      console.log(`- ${table}: migrated ${rows.length} rows`);
    };

    await migrateTable('users', 'id');
    await migrateTable('auth_config', 'user_id');
    await migrateTable('career_profiles', 'user_id', ['verified_by_user'], [
      'preferred_locations_json',
      'preferred_job_titles_json',
      'experiences_json',
      'technical_skills_json',
      'professional_skills_json',
      'education_json',
      'certifications_json',
      'projects_json',
      'achievements_json',
      'employment_types_json',
    ]);
    await migrateTable('profile_versions', 'id', ['verified_by_user'], ['snapshot_json']);
    await migrateTable('automation_settings', 'user_id', [], ['settings_json']);
    await migrateTable('uploaded_resumes', 'id', ['is_primary_base']);
    await migrateTable('jobs', 'user_id, dedupe_key', ['is_open', 'is_expired'], ['remote_eligible_countries_json', 'requirements_json']);
    await migrateTable('job_source_runs', 'id');
    await migrateTable('raw_job_records', 'id', [], ['payload_json']);
    await migrateTable('job_source_observations', 'id');
    await migrateTable('job_merge_candidates', 'id', [], ['match_signals_json']);
    await migrateTable('job_matches', 'job_id', [], [
      'matching_skills_json',
      'missing_skills_json',
      'experience_gaps_json',
      'important_requirements_json',
      'concerns_json',
      'mandatory_checks_json',
      'evidence_quotes_json',
      'screening_report_json',
      'reasons_json',
    ]);
    await migrateTable('shortlist_decisions', 'id');
    await migrateTable('document_versions', 'id', [], ['keywords_used_json']);
    await migrateTable('applications', 'job_id');
    await migrateTable('application_attempts', 'idempotency_key');
    await migrateTable('application_events', 'id', [], ['metadata_json']);
    await migrateTable('email_logs', 'id', ['needs_confirmation'], ['extracted_json']);
    await migrateTable('calendar_events', 'id', [], ['attendees_json']);
    await migrateTable('drive_document_links', 'id');
    await migrateTable('ai_usage_logs', 'id', ['cached']);
    await migrateTable('ai_analysis_cache', 'cache_key');
    await migrateTable('automation_schedules', 'user_id, task_key', ['enabled']);
    await migrateTable('error_logs', 'id', ['retryable', 'resolved'], ['details_json']);
    await migrateTable('encrypted_credentials', 'user_id, provider', ['enabled'], ['masked_values_json']);
    await migrateTable('google_oauth_tokens', 'user_id', ['needs_reauth'], ['granted_scopes_json']);
    await migrateTable('apify_runs', 'id', [], ['input_config_json']);
    await migrateTable('gmail_sync_runs', 'id');
    await migrateTable('workspace_audit_logs', 'id', ['success']);

    for (const seqTable of [
      'career_profiles',
      'profile_versions',
      'automation_settings',
      'uploaded_resumes',
      'jobs',
      'job_source_runs',
      'raw_job_records',
      'job_source_observations',
      'job_merge_candidates',
      'job_matches',
      'shortlist_decisions',
      'document_versions',
      'applications',
      'application_attempts',
      'application_events',
      'email_logs',
      'calendar_events',
      'drive_document_links',
      'ai_usage_logs',
      'automation_schedules',
      'error_logs',
      'encrypted_credentials',
      'apify_runs',
      'gmail_sync_runs',
      'workspace_audit_logs',
    ]) {
      await client.query(
        `SELECT setval(
           pg_get_serial_sequence('${seqTable}', 'id'),
           GREATEST(COALESCE((SELECT MAX(id) FROM ${seqTable}), 1), 1),
           (SELECT COUNT(*) > 0 FROM ${seqTable})
         )`
      );
    }

    await client.query('COMMIT');
    console.log('SQLite -> PostgreSQL migration completed cleanly.');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    await pool.end();
    sdb.close();
  }
}

void migrate().catch((err) => {
  console.error('Migration failed:', err.message);
  process.exit(1);
});
