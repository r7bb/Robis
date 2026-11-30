ALTER TABLE "workspaces" ADD COLUMN "changelog_token" text;--> statement-breakpoint
CREATE UNIQUE INDEX "workspaces_changelog_token_key" ON "workspaces" USING btree ("changelog_token");