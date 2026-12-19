-- Per-account meditation timer snapshot; this is private self-reported practice data.
CREATE TABLE player_meditation_progress (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  minutes integer NOT NULL DEFAULT 5 CHECK (minutes IN (1, 3, 5, 10, 15)),
  remaining_ms integer NOT NULL DEFAULT 300000 CHECK (remaining_ms >= 0 AND remaining_ms <= minutes * 60000),
  end_at timestamptz,
  completed boolean NOT NULL DEFAULT false,
  completed_sessions integer NOT NULL DEFAULT 0 CHECK (completed_sessions >= 0),
  last_completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT player_meditation_completed_not_running CHECK (NOT (completed AND end_at IS NOT NULL))
);