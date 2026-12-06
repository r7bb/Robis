ALTER TABLE "attachments" DROP CONSTRAINT "attachments_kind_fields";--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_kind_fields" CHECK (case when "attachments"."content_type" like 'image/%'
        then "attachments"."name" is null and "attachments"."width" is not null and "attachments"."height" is not null
        else "attachments"."name" is not null and "attachments"."width" is null and "attachments"."height" is null end);