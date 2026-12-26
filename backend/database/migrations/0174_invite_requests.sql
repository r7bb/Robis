CREATE TABLE "invite_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invite_requests_email_len" CHECK (char_length("invite_requests"."email") between 3 and 254),
	CONSTRAINT "invite_requests_note_len" CHECK ("invite_requests"."note" is null or char_length("invite_requests"."note") <= 280)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "invite_requests_email_key" ON "invite_requests" USING btree ("email");--> statement-breakpoint
CREATE INDEX "invite_requests_created_idx" ON "invite_requests" USING btree ("created_at");