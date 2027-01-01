-- The version of a paper's words when the papers were sent or people were told it changed; null for papers added after.
ALTER TABLE "meeting_papers" ADD COLUMN "sent_text_hash" text;