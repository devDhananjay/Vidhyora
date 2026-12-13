ALTER TABLE "ScheduledCampaign"
  ADD COLUMN IF NOT EXISTS "seasonalCollection" JSONB;
