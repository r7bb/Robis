ALTER TABLE "agent_handoffs" ADD COLUMN "notes" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "created_by" uuid;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "users_created_by_idx" ON "users" USING btree ("created_by") WHERE created_by is not null;--> statement-breakpoint
ALTER TABLE "agent_handoffs" ADD CONSTRAINT "agent_handoffs_notes" CHECK ("agent_handoffs"."notes" between 0 and 200);--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_created_by_agent" CHECK ("users"."created_by" is null or "users"."kind" = 'agent');