CREATE TABLE "board_skill_ratings" (
	"skill_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"level" smallint NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "board_skill_ratings_skill_id_user_id_pk" PRIMARY KEY("skill_id","user_id"),
	CONSTRAINT "board_skill_ratings_level_range" CHECK ("board_skill_ratings"."level" between 0 and 2)
);
--> statement-breakpoint
CREATE TABLE "board_skills" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	CONSTRAINT "board_skills_name_length" CHECK (char_length("board_skills"."name") between 1 and 80),
	CONSTRAINT "board_skills_description_length" CHECK ("board_skills"."description" is null or char_length("board_skills"."description") between 1 and 200)
);
--> statement-breakpoint
ALTER TABLE "board_skill_ratings" ADD CONSTRAINT "board_skill_ratings_skill_id_board_skills_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."board_skills"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_skill_ratings" ADD CONSTRAINT "board_skill_ratings_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_skill_ratings" ADD CONSTRAINT "board_skill_ratings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_skills" ADD CONSTRAINT "board_skills_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_skills" ADD CONSTRAINT "board_skills_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "board_skill_ratings_workspace_idx" ON "board_skill_ratings" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "board_skill_ratings_user_idx" ON "board_skill_ratings" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "board_skills_name_key" ON "board_skills" USING btree ("workspace_id",lower("name"));--> statement-breakpoint
CREATE INDEX "board_skills_created_by_idx" ON "board_skills" USING btree ("created_by");--> statement-breakpoint
ALTER TABLE "board_skills" ADD CONSTRAINT "board_skills_workspace_id_id_key" UNIQUE ("workspace_id", "id");--> statement-breakpoint
ALTER TABLE "board_skill_ratings" ADD CONSTRAINT "board_skill_ratings_skill_id_ws_fk" FOREIGN KEY ("workspace_id", "skill_id") REFERENCES "board_skills" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
