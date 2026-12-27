-- Inherit the connection's tenant policies and deletion lifecycle.
ALTER TABLE cloud_connections
  ADD COLUMN sync_failures integer NOT NULL DEFAULT 0 CHECK (sync_failures >= 0),
  ADD COLUMN sync_history jsonb NOT NULL DEFAULT '[]'
    CHECK (jsonb_typeof(sync_history) = 'array' AND jsonb_array_length(sync_history) <= 12);
