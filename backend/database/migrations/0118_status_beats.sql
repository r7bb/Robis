CREATE TABLE "status_beats" (
	"component" text NOT NULL,
	"minute" timestamp with time zone NOT NULL,
	CONSTRAINT "status_beats_component_minute_pk" PRIMARY KEY("component","minute"),
	CONSTRAINT "status_beats_component" CHECK ("status_beats"."component" in ('api', 'realtime', 'worker'))
);
--> statement-breakpoint
CREATE INDEX "status_beats_minute" ON "status_beats" USING btree ("minute");