CREATE TABLE "usage_counts" (
	"workspace_id" uuid NOT NULL,
	"day" date NOT NULL,
	"feature" text NOT NULL,
	"count" integer NOT NULL,
	CONSTRAINT "usage_counts_workspace_id_day_feature_pk" PRIMARY KEY("workspace_id","day","feature"),
	CONSTRAINT "usage_counts_count_positive" CHECK ("usage_counts"."count" > 0),
	CONSTRAINT "usage_counts_feature_known" CHECK ("usage_counts"."feature" in ('issue.created', 'issue.moved', 'comment.written', 'document.created', 'document.edited', 'decision.proposed', 'decision.decided', 'meeting.planned', 'meeting.notes_saved', 'motion.moved', 'retro.started', 'checkin.answered', 'handover.opened', 'release.shipped', 'automation.created', 'discussion.started', 'post.created', 'story.posted', 'chat.message_sent', 'rewind.opened'))
);
--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "usage_counts_opt_in" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "usage_counts" ADD CONSTRAINT "usage_counts_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "usage_counts_day_idx" ON "usage_counts" USING btree ("day");