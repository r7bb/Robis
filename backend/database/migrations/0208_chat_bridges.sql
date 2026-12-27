CREATE TABLE "chat_bridges" (
	"workspace_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"verify_key" text NOT NULL,
	"default_project_id" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chat_bridges_workspace_id_provider_pk" PRIMARY KEY("workspace_id","provider"),
	CONSTRAINT "chat_bridges_provider" CHECK ("chat_bridges"."provider" in ('slack', 'discord'))
);
--> statement-breakpoint
CREATE TABLE "chat_feeds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"url" text NOT NULL,
	"events" text[] NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"last_sent_at" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chat_feeds_provider" CHECK ("chat_feeds"."provider" in ('slack', 'discord')),
	CONSTRAINT "chat_feeds_events" CHECK (cardinality("chat_feeds"."events") between 1 and 5)
);
--> statement-breakpoint
CREATE TABLE "chat_identities" (
	"workspace_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"external_id" text NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chat_identities_workspace_id_provider_external_id_pk" PRIMARY KEY("workspace_id","provider","external_id"),
	CONSTRAINT "chat_identities_provider" CHECK ("chat_identities"."provider" in ('slack', 'discord')),
	CONSTRAINT "chat_identities_external_len" CHECK (char_length("chat_identities"."external_id") between 1 and 80)
);
--> statement-breakpoint
CREATE TABLE "chat_link_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"external_id" text NOT NULL,
	"link_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chat_link_requests_provider" CHECK ("chat_link_requests"."provider" in ('slack', 'discord')),
	CONSTRAINT "chat_link_requests_external_len" CHECK (char_length("chat_link_requests"."external_id") between 1 and 80)
);
--> statement-breakpoint
ALTER TABLE "chat_bridges" ADD CONSTRAINT "chat_bridges_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_bridges" ADD CONSTRAINT "chat_bridges_default_project_id_projects_id_fk" FOREIGN KEY ("default_project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_bridges" ADD CONSTRAINT "chat_bridges_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_feeds" ADD CONSTRAINT "chat_feeds_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_feeds" ADD CONSTRAINT "chat_feeds_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_feeds" ADD CONSTRAINT "chat_feeds_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_identities" ADD CONSTRAINT "chat_identities_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_identities" ADD CONSTRAINT "chat_identities_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_link_requests" ADD CONSTRAINT "chat_link_requests_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chat_feeds_workspace_idx" ON "chat_feeds" USING btree ("workspace_id");--> statement-breakpoint
CREATE UNIQUE INDEX "chat_identities_member_key" ON "chat_identities" USING btree ("workspace_id","provider","user_id");--> statement-breakpoint
CREATE INDEX "chat_identities_user_idx" ON "chat_identities" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "chat_link_requests_link_hash_key" ON "chat_link_requests" USING btree ("link_hash");--> statement-breakpoint
CREATE INDEX "chat_link_requests_expires_idx" ON "chat_link_requests" USING btree ("expires_at");