ALTER TABLE "attachments" ALTER COLUMN "width" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "attachments" ALTER COLUMN "height" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "attachments" ADD COLUMN "name" text;--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_kind_fields" CHECK (case when "attachments"."content_type" = 'application/pdf'
        then "attachments"."name" is not null and "attachments"."width" is null and "attachments"."height" is null
        else "attachments"."name" is null and "attachments"."width" is not null and "attachments"."height" is not null end);