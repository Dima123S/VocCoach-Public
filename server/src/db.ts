import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import { BOOTSTRAP_ADMIN_EMAILS, normalizeRoleEmail } from "./roles.js";
import { COURSES, insertStarterVocab, parseCourseCode, repairPolishDefinitions } from "./vocab.js";
import { migrateLegacyExamples } from "./wordContexts.js";

type QueryResult<T> = { rows: T[] };

type QueryFn = <T = Record<string, unknown>>(
  text: string,
  params?: unknown[],
) => Promise<QueryResult<T>>;

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let queryImpl: QueryFn | null = null;
let pgliteDb: PGlite | null = null;

function removeStalePgliteLock(dataDir: string) {
  const lock = path.join(dataDir, "postmaster.pid");
  if (fs.existsSync(lock)) {
    fs.unlinkSync(lock);
  }
}

function quarantinePgliteData(dataDir: string): string {
  if (!fs.existsSync(dataDir)) return dataDir;
  const entries = fs.readdirSync(dataDir);
  if (entries.length === 0) return dataDir;
  const backup = `${dataDir}.corrupt-${Date.now()}`;
  try {
    fs.renameSync(dataDir, backup);
    fs.mkdirSync(dataDir, { recursive: true });
    console.warn(`PGlite data quarantined to ${backup}`);
    return dataDir;
  } catch (error) {
    const alternate = path.join(path.dirname(dataDir), `vocabulary-${Date.now()}`);
    fs.mkdirSync(alternate, { recursive: true });
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`Could not quarantine ${dataDir} (${message}); using ${alternate}`);
    return alternate;
  }
}

async function openPglite(dataDir: string) {
  removeStalePgliteLock(dataDir);
  const db = new PGlite(dataDir);
  await db.waitReady;
  return db;
}

async function migrate(query: QueryFn) {
  await query(`
    CREATE TABLE IF NOT EXISTS profiles (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      level TEXT NOT NULL DEFAULT 'B2',
      avatar TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS words (
      id SERIAL PRIMARY KEY,
      profile_id INTEGER,
      word TEXT NOT NULL,
      translation TEXT NOT NULL DEFAULT '',
      definition TEXT NOT NULL DEFAULT '',
      example TEXT NOT NULL DEFAULT '',
      level TEXT NOT NULL DEFAULT 'B2',
      topic TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'New',
      due_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS courses (
      code TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      native_name TEXT NOT NULL,
      flag TEXT NOT NULL,
      tagline TEXT NOT NULL DEFAULT ''
    )
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS profile_courses (
      profile_id INTEGER NOT NULL,
      course_code TEXT NOT NULL,
      started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (profile_id, course_code)
    )
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS user_id INTEGER");
  await query("ALTER TABLE words ADD COLUMN IF NOT EXISTS profile_id INTEGER");
  await query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS avatar TEXT NOT NULL DEFAULT ''");
  await query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS course_code TEXT NOT NULL DEFAULT 'en'");
  await query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS native_lang TEXT NOT NULL DEFAULT 'ru'");
  await query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS streak_count INTEGER NOT NULL DEFAULT 0");
  await query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS last_practice_on DATE");
  await query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS practice_on DATE");
  await query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS practice_count INTEGER NOT NULL DEFAULT 0");
  await query("ALTER TABLE profiles ADD COLUMN IF NOT EXISTS daily_goal INTEGER NOT NULL DEFAULT 10");
  await query("ALTER TABLE words ADD COLUMN IF NOT EXISTS course_code TEXT NOT NULL DEFAULT 'en'");
  await query("ALTER TABLE words ADD COLUMN IF NOT EXISTS ipa TEXT NOT NULL DEFAULT ''");
  await query("ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL");
  await query("ALTER TABLE users ADD COLUMN IF NOT EXISTS google_id TEXT");
  await query("ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user'");
  await query("ALTER TABLE users ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT false");
  await query("ALTER TABLE users ADD COLUMN IF NOT EXISTS is_teacher BOOLEAN NOT NULL DEFAULT false");
  await query("UPDATE users SET is_admin = true WHERE role = 'admin' AND is_admin = false");
  await query("UPDATE users SET is_teacher = true WHERE role = 'teacher' AND is_teacher = false");
  await query("ALTER TABLE users ADD COLUMN IF NOT EXISTS signup_source TEXT NOT NULL DEFAULT ''");
  await query("ALTER TABLE users ADD COLUMN IF NOT EXISTS signup_medium TEXT NOT NULL DEFAULT ''");
  await query("ALTER TABLE users ADD COLUMN IF NOT EXISTS signup_campaign TEXT NOT NULL DEFAULT ''");
  await query(`
    CREATE TABLE IF NOT EXISTS product_events (
      id BIGSERIAL PRIMARY KEY,
      user_id INTEGER,
      profile_id INTEGER,
      name TEXT NOT NULL,
      props JSONB NOT NULL DEFAULT '{}',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await query(
    "CREATE INDEX IF NOT EXISTS product_events_name_created_idx ON product_events (name, created_at DESC)",
  );
  await query("CREATE INDEX IF NOT EXISTS product_events_user_id_idx ON product_events (user_id)");
  await query("CREATE UNIQUE INDEX IF NOT EXISTS users_google_id_idx ON users (google_id) WHERE google_id IS NOT NULL");
  for (const email of BOOTSTRAP_ADMIN_EMAILS) {
    const normalized = normalizeRoleEmail(email);
    await query(
      "UPDATE users SET is_admin = true, role = 'admin' WHERE lower(trim(email)) = $1",
      [normalized],
    );
  }
  await query(`
    CREATE TABLE IF NOT EXISTS admin_grants (
      email TEXT PRIMARY KEY,
      granted_by INTEGER,
      granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS teacher_student_links (
      teacher_user_id INTEGER NOT NULL,
      student_user_id INTEGER NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (teacher_user_id, student_user_id)
    )
  `);
  await query(
    "CREATE INDEX IF NOT EXISTS teacher_student_links_student_idx ON teacher_student_links (student_user_id)",
  );
  await query(`
    CREATE TABLE IF NOT EXISTS teacher_student_invites (
      teacher_user_id INTEGER NOT NULL,
      email TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (teacher_user_id, email)
    )
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS shares (
      token TEXT PRIMARY KEY,
      profile_id INTEGER NOT NULL,
      course_code TEXT NOT NULL DEFAULT 'en',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await query("CREATE UNIQUE INDEX IF NOT EXISTS shares_profile_course_idx ON shares (profile_id, course_code)");
  await query(`
    CREATE TABLE IF NOT EXISTS word_contexts (
      id SERIAL PRIMARY KEY,
      word_id INTEGER NOT NULL REFERENCES words(id) ON DELETE CASCADE,
      sentence TEXT NOT NULL DEFAULT '',
      target_form TEXT NOT NULL DEFAULT '',
      translation TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'user',
      last_shown_at TIMESTAMPTZ,
      recalled_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await query(
    "CREATE INDEX IF NOT EXISTS word_contexts_word_id_idx ON word_contexts (word_id)",
  );

  await query(`
    CREATE TABLE IF NOT EXISTS mistakes (
      id SERIAL PRIMARY KEY,
      profile_id INTEGER NOT NULL,
      course_code TEXT NOT NULL DEFAULT 'en',
      word_id INTEGER NOT NULL,
      expected TEXT NOT NULL DEFAULT '',
      given_answer TEXT NOT NULL DEFAULT '',
      exercise_type TEXT NOT NULL DEFAULT 'flashcard',
      prompt TEXT NOT NULL DEFAULT '',
      rating TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await query(`
    UPDATE words
    SET profile_id = (SELECT id FROM profiles ORDER BY id ASC LIMIT 1)
    WHERE profile_id IS NULL
  `);
  await query(`
    UPDATE words
    SET course_code = 'en'
    WHERE course_code IS NULL OR course_code = ''
  `);

  for (const course of COURSES) {
    await query(
      `INSERT INTO courses (code, name, native_name, flag, tagline)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (code) DO UPDATE SET
         name = EXCLUDED.name,
         native_name = EXCLUDED.native_name,
         flag = EXCLUDED.flag,
         tagline = EXCLUDED.tagline`,
      [course.code, course.name, course.nativeName, course.flag, course.tagline],
    );
  }

  const profiles = await query<{ id: number; course_code: string }>(
    "SELECT id, course_code FROM profiles",
  );
  for (const profile of profiles.rows) {
    const courseCode = parseCourseCode(profile.course_code);
    await query(
      `INSERT INTO profile_courses (profile_id, course_code)
       SELECT $1, $2
       WHERE NOT EXISTS (
         SELECT 1 FROM profile_courses WHERE profile_id = $1 AND course_code = $2
       )`,
      [profile.id, courseCode],
    );
    const existing = await query<{ n: string | number }>(
      "SELECT COUNT(*)::int AS n FROM words WHERE profile_id = $1 AND course_code = $2",
      [profile.id, courseCode],
    );
    if (Number(existing.rows[0]?.n ?? 0) === 0) {
      await insertStarterVocab(query, profile.id, courseCode);
    }
  }

  await repairPolishDefinitions(query);
  await migrateLegacyExamples(query);
}

export async function initDb() {
  const databaseUrl = process.env.DATABASE_URL;

  if (databaseUrl) {
    const local = /localhost|127\.0\.0\.1/.test(databaseUrl);
    const pool = new pg.Pool({
      connectionString: databaseUrl,
      ssl: local ? undefined : { rejectUnauthorized: false },
    });
    queryImpl = (text, params) => pool.query(text, params);
    await migrate(queryImpl);
    return { engine: "postgresql" as const };
  }

  if (pgliteDb && queryImpl) {
    return { engine: "pglite" as const };
  }

  let dataDir = path.join(__dirname, "..", "data", "vocabulary");
  fs.mkdirSync(dataDir, { recursive: true });

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      pgliteDb = await openPglite(dataDir);
      break;
    } catch (error) {
      lastError = error;
      pgliteDb = null;
      if (attempt === 0) {
        dataDir = quarantinePgliteData(dataDir);
        fs.mkdirSync(dataDir, { recursive: true });
        continue;
      }
      throw error;
    }
  }
  if (!pgliteDb) {
    throw lastError instanceof Error ? lastError : new Error("PGlite failed to start");
  }

  queryImpl = async (text, params) => {
    const result = await pgliteDb!.query(text, params);
    return { rows: result.rows as Record<string, unknown>[] };
  };
  await migrate(queryImpl);
  return { engine: "pglite" as const };
}

export function query<T = Record<string, unknown>>(text: string, params: unknown[] = []) {
  if (!queryImpl) {
    throw new Error("Database is not initialised");
  }
  return queryImpl<T>(text, params);
}
