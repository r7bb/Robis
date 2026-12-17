CREATE TABLE "space_thread_follows" (
	"workspace_id" uuid NOT NULL,
	"thread_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "space_thread_follows_thread_id_user_id_pk" PRIMARY KEY("thread_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "space_thread_follows" ADD CONSTRAINT "space_thread_follows_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "space_thread_follows" ADD CONSTRAINT "space_thread_follows_thread_id_space_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."space_threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "space_thread_follows" ADD CONSTRAINT "space_thread_follows_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "space_thread_follows_user_idx" ON "space_thread_follows" USING btree ("workspace_id","user_id");