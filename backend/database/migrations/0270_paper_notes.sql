CREATE TABLE "meeting_paper_notes" (
	"meeting_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"body" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "meeting_paper_notes_meeting_id_document_id_user_id_pk" PRIMARY KEY("meeting_id","document_id","user_id"),
	CONSTRAINT "meeting_paper_notes_body_length" CHECK (char_length("meeting_paper_notes"."body") between 1 and 4000)
);
--> statement-breakpoint
ALTER TABLE "meeting_paper_notes" ADD CONSTRAINT "meeting_paper_notes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_paper_notes" ADD CONSTRAINT "meeting_paper_notes_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_paper_notes" ADD CONSTRAINT "meeting_paper_notes_paper_fk" FOREIGN KEY ("meeting_id","document_id") REFERENCES "public"."meeting_papers"("meeting_id","document_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "meeting_paper_notes_workspace_user_idx" ON "meeting_paper_notes" USING btree ("workspace_id","user_id");--> statement-breakpoint
CREATE INDEX "meeting_paper_notes_user_idx" ON "meeting_paper_notes" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "meeting_paper_notes" ADD CONSTRAINT "meeting_paper_notes_paper_ws_fk" FOREIGN KEY ("workspace_id", "meeting_id", "document_id") REFERENCES "meeting_papers" ("workspace_id", "meeting_id", "document_id") DEFERRABLE INITIALLY DEFERRED;
