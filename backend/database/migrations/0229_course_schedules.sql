CREATE TABLE "course_schedule_adds" (
	"workspace_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"added_by" uuid,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "course_schedule_adds_workspace_id_course_id_pk" PRIMARY KEY("workspace_id","course_id"),
	CONSTRAINT "course_schedule_adds_version" CHECK ("course_schedule_adds"."version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "course_schedules" (
	"course_id" uuid PRIMARY KEY NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"items" jsonb NOT NULL,
	"published_by" uuid,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "course_schedules_version" CHECK ("course_schedules"."version" >= 1),
	CONSTRAINT "course_schedules_items_count" CHECK (jsonb_typeof("course_schedules"."items") = 'array' and jsonb_array_length("course_schedules"."items") between 1 and 60)
);
--> statement-breakpoint
ALTER TABLE "course_schedule_adds" ADD CONSTRAINT "course_schedule_adds_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_schedule_adds" ADD CONSTRAINT "course_schedule_adds_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_schedule_adds" ADD CONSTRAINT "course_schedule_adds_added_by_users_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_schedules" ADD CONSTRAINT "course_schedules_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_schedules" ADD CONSTRAINT "course_schedules_published_by_users_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "course_schedule_adds_course_idx" ON "course_schedule_adds" USING btree ("course_id");--> statement-breakpoint
CREATE INDEX "course_schedule_adds_added_by_idx" ON "course_schedule_adds" USING btree ("added_by");--> statement-breakpoint
CREATE INDEX "course_schedules_published_by_idx" ON "course_schedules" USING btree ("published_by");