CREATE TABLE "document_author_counts" (
	"workspace_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"day" date NOT NULL,
	"inserted" integer DEFAULT 0 NOT NULL,
	"removed" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "document_author_counts_document_id_user_id_day_pk" PRIMARY KEY("document_id","user_id","day"),
	CONSTRAINT "document_author_counts_amounts" CHECK ("document_author_counts"."inserted" >= 0 and "document_author_counts"."removed" >= 0)
);
--> statement-breakpoint
ALTER TABLE "document_updates" ADD COLUMN "author_id" uuid;--> statement-breakpoint
ALTER TABLE "document_author_counts" ADD CONSTRAINT "document_author_counts_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_author_counts" ADD CONSTRAINT "document_author_counts_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_author_counts" ADD CONSTRAINT "document_author_counts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "document_author_counts_person_idx" ON "document_author_counts" USING btree ("workspace_id","user_id","day");--> statement-breakpoint
ALTER TABLE "document_updates" ADD CONSTRAINT "document_updates_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;