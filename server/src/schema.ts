// Schema is embedded (not read from disk) so serverless bundles always include it.
export const SCHEMA_SQL = `-- ReachOut Student Contact Initiation — schema v1

CREATE TABLE IF NOT EXISTS users (
  id          SERIAL PRIMARY KEY,
  email       TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL DEFAULT '',
  role        TEXT NOT NULL CHECK (role IN ('admin','counselor')),
  active      BOOLEAN NOT NULL DEFAULT TRUE,
  last_login  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS programs (
  id          SERIAL PRIMARY KEY,
  key         TEXT NOT NULL UNIQUE,          -- reachout_proactive | reachout_ai | safety_net | absenteeism
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  enabled     BOOLEAN NOT NULL DEFAULT TRUE,
  config      JSONB NOT NULL DEFAULT '{}',   -- question banks, messages, auto-initiate, cooldown
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS students (
  id            SERIAL PRIMARY KEY,
  first_name    TEXT NOT NULL,
  last_name     TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,         -- Google Workspace identity used by the extension
  district_name TEXT NOT NULL,
  school_name   TEXT NOT NULL,
  timezone      TEXT NOT NULL,                -- IANA, e.g. America/Chicago
  notes         TEXT NOT NULL DEFAULT '',
  active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS student_availability (
  id          SERIAL PRIMARY KEY,
  student_id  INT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),  -- 0 = Sunday
  start_time  TIME NOT NULL,
  end_time    TIME NOT NULL,
  CHECK (end_time > start_time)
);
CREATE INDEX IF NOT EXISTS idx_avail_student ON student_availability(student_id);

CREATE TABLE IF NOT EXISTS student_programs (
  student_id  INT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  program_id  INT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (student_id, program_id)
);

-- Last-known presence (authoritative live state is in memory; this is for history/recovery)
CREATE TABLE IF NOT EXISTS device_presence (
  student_id        INT PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
  last_seen         TIMESTAMPTZ NOT NULL,
  idle_state        TEXT NOT NULL DEFAULT 'active',
  extension_version TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS conversations (
  id            SERIAL PRIMARY KEY,
  student_id    INT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  program_id    INT NOT NULL REFERENCES programs(id),
  initiated_by  INT REFERENCES users(id),     -- NULL = scheduler (automatic)
  status        TEXT NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending','open','live','completed','dismissed','expired','timed_out')),
  state         JSONB NOT NULL DEFAULT '{}',  -- program state machine
  mood_score    SMALLINT,
  flagged       BOOLEAN NOT NULL DEFAULT FALSE,
  flag_reason   TEXT,
  flag_ack_by   INT REFERENCES users(id),
  flag_ack_at   TIMESTAMPTZ,
  token_hash    TEXT,                         -- sha256 of the window's bearer token; issued on delivery
  delivered_at  TIMESTAMPTZ,                  -- when a heartbeat handed it to the extension
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  opened_at     TIMESTAMPTZ,
  closed_at     TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_conv_student ON conversations(student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_conv_flagged ON conversations(flagged) WHERE flagged AND flag_ack_at IS NULL;

CREATE TABLE IF NOT EXISTS messages (
  id              SERIAL PRIMARY KEY,
  conversation_id INT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender          TEXT NOT NULL CHECK (sender IN ('student','system','counselor')),
  sender_user_id  INT REFERENCES users(id),
  body            TEXT NOT NULL,
  meta            JSONB NOT NULL DEFAULT '{}', -- ui directive, question id, face value, etc.
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_msg_conv ON messages(conversation_id, id);

CREATE TABLE IF NOT EXISTS audit_log (
  id          BIGSERIAL PRIMARY KEY,
  actor_id    INT REFERENCES users(id),
  actor_email TEXT,
  entity      TEXT NOT NULL,      -- student | program | user | conversation
  entity_id   INT,
  action      TEXT NOT NULL,      -- create | update | delete | enroll | unenroll | ack_flag | login
  before      JSONB,
  after       JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_log(entity, entity_id, created_at DESC);

-- v0.2: delivery-on-heartbeat (idempotent upgrades for databases created by v0.1)
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ;
ALTER TABLE conversations ALTER COLUMN token_hash DROP NOT NULL;
CREATE INDEX IF NOT EXISTS idx_presence_seen ON device_presence(last_seen);

-- v0.3: testing aid — conversations before this time don't count toward the cooldown
ALTER TABLE student_programs ADD COLUMN IF NOT EXISTS cooldown_reset_at TIMESTAMPTZ;

-- v0.4: conversations end after a period with no interaction
ALTER TABLE conversations DROP CONSTRAINT IF EXISTS conversations_status_check;
ALTER TABLE conversations ADD CONSTRAINT conversations_status_check
  CHECK (status IN ('pending','open','live','completed','dismissed','expired','timed_out'));
`;
