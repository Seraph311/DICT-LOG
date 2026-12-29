ALTER TABLE visitor_logs
  ADD COLUMN time_in timestamptz,
  ADD COLUMN time_out timestamptz,
  ADD COLUMN time_out_by text CHECK (time_out_by IN ('visitor', 'staff')),
  ADD COLUMN survey_completed boolean NOT NULL DEFAULT false,
  ADD COLUMN close_reason varchar(200),
  ADD CONSTRAINT visitor_logs_time_order CHECK (time_out >= time_in);
