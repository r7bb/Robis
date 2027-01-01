-- When a meeting's papers were last sent to the people asked; null while never.
ALTER TABLE "meetings" ADD COLUMN "papers_sent_at" timestamp with time zone;