CREATE TABLE "meeting_proxies" (
	"workspace_id" uuid NOT NULL,
	"meeting_id" uuid NOT NULL,
	"seat_id" uuid NOT NULL,
	"appointed_by" uuid NOT NULL,
	"proxy_user_id" uuid NOT NULL,
	"instructions" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "meeting_proxies_meeting_id_seat_id_pk" PRIMARY KEY("meeting_id","seat_id"),
	CONSTRAINT "meeting_proxies_instructions_length" CHECK ("meeting_proxies"."instructions" is null or char_length("meeting_proxies"."instructions") between 1 and 500),
	CONSTRAINT "meeting_proxies_not_self" CHECK ("meeting_proxies"."appointed_by" <> "meeting_proxies"."proxy_user_id")
);
--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "allow_proxies" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "meeting_proxies" ADD CONSTRAINT "meeting_proxies_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_proxies" ADD CONSTRAINT "meeting_proxies_meeting_id_meetings_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_proxies" ADD CONSTRAINT "meeting_proxies_seat_id_seats_id_fk" FOREIGN KEY ("seat_id") REFERENCES "public"."seats"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_proxies" ADD CONSTRAINT "meeting_proxies_appointed_by_users_id_fk" FOREIGN KEY ("appointed_by") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_proxies" ADD CONSTRAINT "meeting_proxies_proxy_user_id_users_id_fk" FOREIGN KEY ("proxy_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "meeting_proxies_workspace_idx" ON "meeting_proxies" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "meeting_proxies_seat_idx" ON "meeting_proxies" USING btree ("seat_id");--> statement-breakpoint
CREATE INDEX "meeting_proxies_appointed_by_idx" ON "meeting_proxies" USING btree ("appointed_by");--> statement-breakpoint
CREATE INDEX "meeting_proxies_proxy_user_idx" ON "meeting_proxies" USING btree ("proxy_user_id");--> statement-breakpoint
ALTER TABLE "meeting_proxies" ADD CONSTRAINT "meeting_proxies_meeting_id_ws_fk" FOREIGN KEY ("workspace_id", "meeting_id") REFERENCES "meetings" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "meeting_proxies" ADD CONSTRAINT "meeting_proxies_seat_id_ws_fk" FOREIGN KEY ("workspace_id", "seat_id") REFERENCES "seats" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;