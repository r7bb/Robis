-- The version of a paper's words each read was marked for; null for reads before it.
ALTER TABLE "meeting_paper_reads" ADD COLUMN "text_hash" text;