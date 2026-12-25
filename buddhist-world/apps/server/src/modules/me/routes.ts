import { Router } from "express";
import { checkpointBody, profileBody, getRegion } from "@bw/shared";
import { pool } from "../../db/pool.js";
import { redis } from "../../lib/redis.js";
import { requireAuth } from "../auth/requireAuth.js";
import { isNearCheckpoint } from "./checkpoints.js";
import { prayerProgressBody } from "./prayerProgress.js";
import { meditationProgressBody } from "./meditationProgress.js";

export const meRouter = Router();
meRouter.use(requireAuth);

meRouter.get("/", async (req, res) => {
  const r = await pool.query(
    `SELECT u.id, u.username, p.display_name, c.base_model, c.config AS character_config,
            l.region_id, l.spawn_id, l.x, l.y, l.z, l.yaw
       FROM users u
       JOIN player_profiles p ON p.user_id = u.id
       JOIN player_characters c ON c.user_id = u.id
       JOIN player_locations l ON l.user_id = u.id
      WHERE u.id = $1`, [req.auth!.sub]);
  if (!r.rows[0]) { res.status(404).json({ error: "Không tìm thấy hồ sơ." }); return; }
  res.json(r.rows[0]);
});

/** Chỉ chấp nhận checkpoint nằm trong manifest region – không tin tọa độ tùy ý từ client. */
meRouter.put("/profile", async (req, res) => {
  const p = profileBody.safeParse(req.body);
  if (!p.success) {
    res.status(400).json({ error: "Dữ liệu không hợp lệ", fields: p.error.flatten().fieldErrors });
    return;
  }

  const result = await pool.query(
    `UPDATE player_profiles
        SET display_name = $2, updated_at = now()
      WHERE user_id = $1
      RETURNING display_name`,
    [req.auth!.sub, p.data.displayName],
  );
  if (!result.rows[0]) {
    res.status(404).json({ error: "Không tìm thấy hồ sơ." });
    return;
  }
  res.json({ displayName: result.rows[0].display_name });
});

/** Chỉ chấp nhận checkpoint nằm trong manifest region – không tin tọa độ tùy ý từ client. */
meRouter.put("/checkpoint", async (req, res) => {
  const p = checkpointBody.safeParse(req.body);
  if (!p.success) { res.status(400).json({ error: "Dữ liệu không hợp lệ" }); return; }
  const region = getRegion(p.data.regionId);
  const spawn = region?.spawns.find((s) => s.id === p.data.spawnId);
  if (!region || !spawn) { res.status(400).json({ error: "Region hoặc điểm spawn không tồn tại." }); return; }

  // A valid manifest spawn is not sufficient: the caller must be online and
  // physically near the requested checkpoint according to fresh server presence.
  let presence: Record<string, string>;
  try {
    presence = await redis.hgetall(`presence:${req.auth!.sub}`);
  } catch {
    res.status(503).json({ error: "Không thể xác minh vị trí hiện tại. Vui lòng thử lại." });
    return;
  }
  const position = [Number(presence.x), Number(presence.y), Number(presence.z)] as [number, number, number];
  const heartbeatAt = Number(presence.heartbeatAt);
  const age = Date.now() - heartbeatAt;
  if (!presence.region || !Number.isFinite(heartbeatAt) || age < -5_000 || age > 30_000 ||
      !isNearCheckpoint(position, presence.region, region.id, spawn.position)) {
    res.status(409).json({ error: "Bạn cần ở gần điểm dừng và đang kết nối với thế giới để lưu checkpoint." });
    return;
  }

  await pool.query(
    `INSERT INTO player_locations (user_id, region_id, spawn_id, x, y, z, yaw)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (user_id) DO UPDATE SET
       region_id = EXCLUDED.region_id,
       spawn_id = EXCLUDED.spawn_id,
       x = EXCLUDED.x,
       y = EXCLUDED.y,
       z = EXCLUDED.z,
       yaw = EXCLUDED.yaw,
       updated_at = now()`,
    [req.auth!.sub, region.id, spawn.id, ...spawn.position, spawn.yaw]);
  res.status(204).end();
});


/** Self-reported prayer practice belongs only to the authenticated player.
 * It is private account data and must never grant gameplay rewards.
 */
meRouter.get("/prayer-progress", async (req, res) => {
  const result = await pool.query<{
    repetition_count: number; target: number; completed_sessions: number; last_session_at: Date | null;
  }>(
    `SELECT repetition_count, target, completed_sessions, last_session_at
       FROM player_prayer_progress
      WHERE user_id = $1`,
    [req.auth!.sub],
  );
  const row = result.rows[0];
  if (!row) { res.json({ progress: null }); return; }
  res.json({
    progress: {
      count: Number(row.repetition_count),
      target: Number(row.target),
      sessions: Number(row.completed_sessions),
      lastSessionAt: row.last_session_at?.toISOString() ?? null,
    },
  });
});

meRouter.get("/meditation-progress", async (req, res) => {
  const result = await pool.query<{
    minutes: number; remaining_ms: number; end_at: Date | null; completed: boolean;
    completed_sessions: number; last_completed_at: Date | null;
  }>(
    `SELECT minutes, remaining_ms, end_at, completed, completed_sessions, last_completed_at
       FROM player_meditation_progress WHERE user_id = $1`,
    [req.auth!.sub],
  );
  const row = result.rows[0];
  if (!row) { res.json({ progress: null }); return; }
  res.json({ progress: {
    minutes: Number(row.minutes), remainingMs: Number(row.remaining_ms),
    endAt: row.end_at?.getTime() ?? null, completed: row.completed,
    completedSessions: Number(row.completed_sessions),
    lastCompletedAt: row.last_completed_at?.toISOString() ?? null,
  } });
});

meRouter.put("/meditation-progress", async (req, res) => {
  const parsed = meditationProgressBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Tiến độ thiền định không hợp lệ.", fields: parsed.error.flatten().fieldErrors });
    return;
  }
  const value = parsed.data;
  await pool.query(
    `INSERT INTO player_meditation_progress
       (user_id, minutes, remaining_ms, end_at, completed, completed_sessions, last_completed_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, now())
     ON CONFLICT (user_id) DO UPDATE SET
       minutes = EXCLUDED.minutes, remaining_ms = EXCLUDED.remaining_ms,
       end_at = EXCLUDED.end_at, completed = EXCLUDED.completed,
       completed_sessions = EXCLUDED.completed_sessions,
       last_completed_at = EXCLUDED.last_completed_at, updated_at = now()`,
    [req.auth!.sub, value.minutes, value.remainingMs,
      value.endAt === null ? null : new Date(value.endAt), value.completed,
      value.completedSessions, value.lastCompletedAt],
  );
  res.status(204).end();
});
meRouter.put("/prayer-progress", async (req, res) => {
  const parsed = prayerProgressBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Tiến độ niệm Phật không hợp lệ.", fields: parsed.error.flatten().fieldErrors });
    return;
  }
  const progress = parsed.data;
  const saved = await pool.query<{
    repetition_count: number; target: number; completed_sessions: number; last_session_at: Date | null;
  }>(
    `INSERT INTO player_prayer_progress
       (user_id, repetition_count, target, completed_sessions, last_session_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, now())
     ON CONFLICT (user_id) DO UPDATE SET
       repetition_count = EXCLUDED.repetition_count,
       target = EXCLUDED.target,
       completed_sessions = EXCLUDED.completed_sessions,
       last_session_at = EXCLUDED.last_session_at,
       updated_at = now()
     RETURNING repetition_count, target, completed_sessions, last_session_at`,
    [req.auth!.sub, progress.count, progress.target, progress.sessions, progress.lastSessionAt],
  );
  const row = saved.rows[0]!;
  res.json({
    progress: {
      count: Number(row.repetition_count),
      target: Number(row.target),
      sessions: Number(row.completed_sessions),
      lastSessionAt: row.last_session_at?.toISOString() ?? null,
    },
  });
});
