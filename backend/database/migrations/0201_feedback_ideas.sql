CREATE TABLE "idea_pages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"token" text NOT NULL,
	"vote_salt" text NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "idea_votes" (
	"idea_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"voter_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "idea_votes_idea_id_voter_hash_pk" PRIMARY KEY("idea_id","voter_hash")
);
--> statement-breakpoint
CREATE TABLE "ideas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"title" text NOT NULL,
	"details" text DEFAULT '' NOT NULL,
	"email" text,
	"state" text DEFAULT 'unreviewed' NOT NULL,
	"issue_id" uuid,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ideas_state_known" CHECK ("ideas"."state" in ('unreviewed', 'public', 'hidden')),
	CONSTRAINT "ideas_title_length" CHECK (char_length("ideas"."title") between 1 and 120),
	CONSTRAINT "ideas_details_length" CHECK (char_length("ideas"."details") <= 2000),
	CONSTRAINT "ideas_email_length" CHECK (char_length("ideas"."email") <= 254)
);
--> statement-breakpoint
ALTER TABLE "idea_pages" ADD CONSTRAINT "idea_pages_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idea_pages" ADD CONSTRAINT "idea_pages_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idea_pages" ADD CONSTRAINT "idea_pages_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idea_votes" ADD CONSTRAINT "idea_votes_idea_id_ideas_id_fk" FOREIGN KEY ("idea_id") REFERENCES "public"."ideas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idea_votes" ADD CONSTRAINT "idea_votes_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ideas" ADD CONSTRAINT "ideas_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ideas" ADD CONSTRAINT "ideas_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ideas" ADD CONSTRAINT "ideas_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "idea_pages_project_key" ON "idea_pages" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "idea_pages_token_key" ON "idea_pages" USING btree ("token");--> statement-breakpoint
CREATE INDEX "idea_pages_workspace_idx" ON "idea_pages" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "ideas_project_idx" ON "ideas" USING btree ("project_id","state","created_at");--> statement-breakpoint
CREATE INDEX "ideas_issue_idx" ON "ideas" USING btree ("issue_id") WHERE "ideas"."issue_id" is not null;--> statement-breakpoint
CREATE INDEX "ideas_workspace_email_idx" ON "ideas" USING btree ("workspace_id",lower("email")) WHERE "ideas"."email" is not null;