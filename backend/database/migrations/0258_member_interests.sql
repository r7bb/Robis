CREATE TABLE "member_interest_confirmations" (
	"workspace_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"confirmed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "member_interest_confirmations_workspace_id_user_id_pk" PRIMARY KEY("workspace_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "member_interests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"description" text NOT NULL,
	"since" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "member_interests_kind_known" CHECK ("member_interests"."kind" in ('employment', 'directorship', 'shareholding', 'gift', 'relationship', 'other')),
	CONSTRAINT "member_interests_description_length" CHECK (char_length("member_interests"."description") between 1 and 500)
);
--> statement-breakpoint
ALTER TABLE "member_interest_confirmations" ADD CONSTRAINT "member_interest_confirmations_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_interest_confirmations" ADD CONSTRAINT "member_interest_confirmations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_interests" ADD CONSTRAINT "member_interests_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_interests" ADD CONSTRAINT "member_interests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "member_interest_confirmations_user_idx" ON "member_interest_confirmations" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "member_interests_workspace_user_idx" ON "member_interests" USING btree ("workspace_id","user_id");--> statement-breakpoint
CREATE INDEX "member_interests_user_idx" ON "member_interests" USING btree ("user_id");