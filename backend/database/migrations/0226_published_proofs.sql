CREATE TABLE "published_proofs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"period_from" date NOT NULL,
	"period_to" date NOT NULL,
	"summary" text,
	"signature" text,
	"key_id" text NOT NULL,
	"listed" boolean DEFAULT false NOT NULL,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	"unpublished_at" timestamp with time zone,
	CONSTRAINT "published_proofs_live_has_summary" CHECK (("published_proofs"."unpublished_at" is null) = ("published_proofs"."summary" is not null and "published_proofs"."signature" is not null)),
	CONSTRAINT "published_proofs_summary_length" CHECK (char_length("published_proofs"."summary") <= 8000)
);
--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "proof_pages_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "published_proofs" ADD CONSTRAINT "published_proofs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "published_proofs" ADD CONSTRAINT "published_proofs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "published_proofs_slug_key" ON "published_proofs" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "published_proofs_live_key" ON "published_proofs" USING btree ("workspace_id","user_id") WHERE unpublished_at is null;--> statement-breakpoint
CREATE INDEX "published_proofs_user_idx" ON "published_proofs" USING btree ("user_id");