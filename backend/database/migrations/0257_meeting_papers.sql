CREATE TABLE "meeting_paper_reads" (
	"meeting_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"read_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "meeting_paper_reads_meeting_id_document_id_user_id_pk" PRIMARY KEY("meeting_id","document_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "meeting_papers" (
	"meeting_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"added_by" uuid,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "meeting_papers_meeting_id_document_id_pk" PRIMARY KEY("meeting_id","document_id")
);
--> statement-breakpoint
ALTER TABLE "meeting_paper_reads" ADD CONSTRAINT "meeting_paper_reads_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_paper_reads" ADD CONSTRAINT "meeting_paper_reads_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_paper_reads" ADD CONSTRAINT "meeting_paper_reads_paper_fk" FOREIGN KEY ("meeting_id","document_id") REFERENCES "public"."meeting_papers"("meeting_id","document_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_papers" ADD CONSTRAINT "meeting_papers_meeting_id_meetings_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_papers" ADD CONSTRAINT "meeting_papers_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_papers" ADD CONSTRAINT "meeting_papers_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_papers" ADD CONSTRAINT "meeting_papers_added_by_users_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "meeting_paper_reads_workspace_idx" ON "meeting_paper_reads" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "meeting_paper_reads_user_idx" ON "meeting_paper_reads" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "meeting_papers_workspace_idx" ON "meeting_papers" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "meeting_papers_document_idx" ON "meeting_papers" USING btree ("document_id");--> statement-breakpoint
ALTER TABLE "meeting_papers" ADD CONSTRAINT "meeting_papers_workspace_id_meeting_id_document_id_key" UNIQUE ("workspace_id", "meeting_id", "document_id");--> statement-breakpoint
ALTER TABLE "meeting_papers" ADD CONSTRAINT "meeting_papers_meeting_id_ws_fk" FOREIGN KEY ("workspace_id", "meeting_id") REFERENCES "meetings" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "meeting_papers" ADD CONSTRAINT "meeting_papers_document_id_ws_fk" FOREIGN KEY ("workspace_id", "document_id") REFERENCES "documents" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "meeting_paper_reads" ADD CONSTRAINT "meeting_paper_reads_paper_ws_fk" FOREIGN KEY ("workspace_id", "meeting_id", "document_id") REFERENCES "meeting_papers" ("workspace_id", "meeting_id", "document_id") DEFERRABLE INITIALLY DEFERRED;
