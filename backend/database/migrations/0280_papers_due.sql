-- The day a meeting's papers are due, in its own time zone; null for none.
ALTER TABLE "meetings" ADD COLUMN "papers_due_on" date;