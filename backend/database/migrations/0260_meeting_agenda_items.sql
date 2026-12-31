CREATE TABLE "meeting_agenda_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"meeting_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"title" text NOT NULL,
	"purpose" text DEFAULT 'discussion' NOT NULL,
	"minutes" smallint,
	"presenter_id" uuid,
	"document_id" uuid,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "meeting_agenda_items_title_length" CHECK (char_length("meeting_agenda_items"."title") between 1 and 200),
	CONSTRAINT "meeting_agenda_items_minutes" CHECK ("meeting_agenda_items"."minutes" between 1 and 240),
	CONSTRAINT "meeting_agenda_items_notes_length" CHECK (char_length("meeting_agenda_items"."notes") between 1 and 1000),
	CONSTRAINT "meeting_agenda_items_purpose_known" CHECK ("meeting_agenda_items"."purpose" in ('decision', 'discussion', 'information'))
);
--> statement-breakpoint
ALTER TABLE "meeting_agenda_items" ADD CONSTRAINT "meeting_agenda_items_meeting_id_meetings_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_agenda_items" ADD CONSTRAINT "meeting_agenda_items_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_agenda_items" ADD CONSTRAINT "meeting_agenda_items_presenter_id_users_id_fk" FOREIGN KEY ("presenter_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_agenda_items" ADD CONSTRAINT "meeting_agenda_items_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "meeting_agenda_items_position_key" ON "meeting_agenda_items" USING btree ("meeting_id","position");--> statement-breakpoint
CREATE INDEX "meeting_agenda_items_workspace_idx" ON "meeting_agenda_items" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "meeting_agenda_items_presenter_idx" ON "meeting_agenda_items" USING btree ("presenter_id");--> statement-breakpoint
CREATE INDEX "meeting_agenda_items_document_idx" ON "meeting_agenda_items" USING btree ("document_id");--> statement-breakpoint
ALTER TABLE "meeting_agenda_items" ADD CONSTRAINT "meeting_agenda_items_meeting_id_ws_fk" FOREIGN KEY ("workspace_id", "meeting_id") REFERENCES "meetings" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "meeting_agenda_items" ADD CONSTRAINT "meeting_agenda_items_document_id_ws_fk" FOREIGN KEY ("workspace_id", "document_id") REFERENCES "documents" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
