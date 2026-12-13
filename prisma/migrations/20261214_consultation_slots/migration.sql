CREATE TABLE IF NOT EXISTS "ConsultationSlot" (
    "id" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConsultationSlot_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "BridalConsultation"
    ADD COLUMN IF NOT EXISTS "slotId" TEXT,
    ADD COLUMN IF NOT EXISTS "meetingUrl" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "ConsultationSlot_startsAt_key" ON "ConsultationSlot"("startsAt");
CREATE UNIQUE INDEX IF NOT EXISTS "BridalConsultation_slotId_key" ON "BridalConsultation"("slotId");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'BridalConsultation_slotId_fkey') THEN
        ALTER TABLE "BridalConsultation"
            ADD CONSTRAINT "BridalConsultation_slotId_fkey"
            FOREIGN KEY ("slotId") REFERENCES "ConsultationSlot"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;
