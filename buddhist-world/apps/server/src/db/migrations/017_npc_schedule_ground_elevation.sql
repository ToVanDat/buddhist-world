-- Correct the authored monk guide schedule to follow the elevation-aware temple navmesh.
-- NpcActors subtracts the 1.2 m avatar ground offset before placing the model root.
-- The old schedule used a flat Y=1.2 across raised approaches (0.5–0.8 m), sinking the model below those floors.
-- This is forward-only and narrowly targets the original authored schedule; it does not reset NPC data.

UPDATE world_npcs AS npc
SET schedule = (
  SELECT jsonb_agg(
    CASE entry.value->>'id'
      WHEN 'morning-prayer' THEN
        jsonb_set(entry.value, '{position,1}', '1.7'::jsonb)
      WHEN 'day-guide' THEN
        jsonb_set(
          jsonb_set(entry.value, '{position,1}', '2.0'::jsonb),
          '{path}',
          (
            SELECT jsonb_agg(
              jsonb_set(
                point.value,
                '{1}',
                to_jsonb(
                  CASE concat(point.value->>0, ',', point.value->>2)
                    WHEN '0,-20' THEN 2.0
                    WHEN '0,-14' THEN 1.8
                    WHEN '0,-8' THEN 1.2
                    WHEN '0,-2' THEN 1.2
                    WHEN '0,4' THEN 1.2
                    WHEN '0,10' THEN 1.39
                    WHEN '0,16' THEN 1.96
                    ELSE (point.value->>1)::numeric
                  END
                )
              )
              ORDER BY point.ordinality
            )
            FROM jsonb_array_elements(entry.value->'path') WITH ORDINALITY AS point(value, ordinality)
          )
        )
      WHEN 'evening-walk' THEN
        jsonb_set(
          jsonb_set(entry.value, '{position,1}', '1.2'::jsonb),
          '{path}',
          (
            SELECT jsonb_agg(
              jsonb_set(point.value, '{1}', '1.2'::jsonb)
              ORDER BY point.ordinality
            )
            FROM jsonb_array_elements(entry.value->'path') WITH ORDINALITY AS point(value, ordinality)
          )
        )
      WHEN 'night-rest' THEN
        jsonb_set(entry.value, '{position,1}', '1.7'::jsonb)
      ELSE entry.value
    END
    ORDER BY entry.ordinality
  )
  FROM jsonb_array_elements(npc.schedule) WITH ORDINALITY AS entry(value, ordinality)
)
WHERE npc.id = 'monk_guide'
  AND npc.schedule @> '[
    {"id":"morning-prayer","position":[0,1.2,-27]},
    {"id":"day-guide","position":[0,1.2,-20]},
    {"id":"evening-walk","position":[0,1.2,0]},
    {"id":"night-rest","position":[0,1.2,-27]}
  ]'::jsonb;
