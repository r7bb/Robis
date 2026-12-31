-- Closed session agenda items (organization mode): only members and up read their words.
ALTER TABLE "meeting_agenda_items" ADD COLUMN "closed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- A closed session item is never also on the consent agenda.
ALTER TABLE "meeting_agenda_items" ADD CONSTRAINT "meeting_agenda_items_closed_not_consent" CHECK (not ("meeting_agenda_items"."closed" and "meeting_agenda_items"."consent"));