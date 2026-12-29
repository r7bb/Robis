ALTER TABLE "workspaces" ADD COLUMN "public_record_token" text;--> statement-breakpoint
CREATE UNIQUE INDEX "workspaces_public_record_token_key" ON "workspaces" USING btree ("public_record_token");