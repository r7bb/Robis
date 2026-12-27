CREATE TABLE "mail_suppressions" (
	"address_hash" text PRIMARY KEY NOT NULL,
	"reason" text NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mail_suppressions_reason_known" CHECK ("mail_suppressions"."reason" in ('hard_bounce', 'invalid_email', 'blocked', 'spam')),
	CONSTRAINT "mail_suppressions_hash_shape" CHECK ("mail_suppressions"."address_hash" ~ '^[0-9a-f]{64}$')
);
