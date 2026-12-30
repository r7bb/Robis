CREATE TABLE "meeting_check_ins" (
	"meeting_id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"code_hash" text NOT NULL,
	"opened_by" uuid,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"closed_at" timestamp with time zone,
	CONSTRAINT "meeting_check_ins_expiry" CHECK ("meeting_check_ins"."expires_at" > "meeting_check_ins"."opened_at"),
	CONSTRAINT "meeting_check_ins_hash_length" CHECK (char_length("meeting_check_ins"."code_hash") = 43)
);
--> statement-breakpoint
ALTER TABLE "meeting_check_ins" ADD CONSTRAINT "meeting_check_ins_meeting_id_meetings_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_check_ins" ADD CONSTRAINT "meeting_check_ins_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_check_ins" ADD CONSTRAINT "meeting_check_ins_opened_by_users_id_fk" FOREIGN KEY ("opened_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "meeting_check_ins_workspace_idx" ON "meeting_check_ins" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "meeting_check_ins_opened_by_idx" ON "meeting_check_ins" USING btree ("opened_by");--> statement-breakpoint
ALTER TABLE "meeting_check_ins" ADD CONSTRAINT "meeting_check_ins_meeting_id_ws_fk" FOREIGN KEY ("workspace_id", "meeting_id") REFERENCES "meetings" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
