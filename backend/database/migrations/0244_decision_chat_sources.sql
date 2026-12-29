CREATE TABLE "decision_chat_sources" (
	"decision_id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"team_id" text NOT NULL,
	"channel_id" text NOT NULL,
	"message_id" text NOT NULL,
	"link" text,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "decision_chat_sources_provider" CHECK ("decision_chat_sources"."provider" in ('slack', 'discord')),
	CONSTRAINT "decision_chat_sources_ids_len" CHECK (char_length("decision_chat_sources"."team_id") between 1 and 32 and char_length("decision_chat_sources"."channel_id") between 1 and 32 and char_length("decision_chat_sources"."message_id") between 1 and 32),
	CONSTRAINT "decision_chat_sources_link" CHECK ("decision_chat_sources"."link" is null or (char_length("decision_chat_sources"."link") <= 200 and ("decision_chat_sources"."link" like 'https://discord.com/channels/%' or "decision_chat_sources"."link" ~ '^https://[a-z0-9][a-z0-9-]*\.slack\.com/archives/')))
);
--> statement-breakpoint
ALTER TABLE "decision_chat_sources" ADD CONSTRAINT "decision_chat_sources_decision_id_decisions_id_fk" FOREIGN KEY ("decision_id") REFERENCES "public"."decisions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_chat_sources" ADD CONSTRAINT "decision_chat_sources_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "decision_chat_sources_message_key" ON "decision_chat_sources" USING btree ("workspace_id","provider","team_id","channel_id","message_id");--> statement-breakpoint
ALTER TABLE "decision_chat_sources" ADD CONSTRAINT "decision_chat_sources_decision_id_ws_fk" FOREIGN KEY ("workspace_id", "decision_id") REFERENCES "decisions" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
