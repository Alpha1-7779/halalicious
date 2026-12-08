ALTER TABLE "orders" ADD COLUMN "customer_name" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "customer_email" text;--> statement-breakpoint
CREATE INDEX "orders_customer_email_idx" ON "orders" USING btree ("customer_email");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_customer_email_lowercase" CHECK ("orders"."customer_email" IS NULL OR "orders"."customer_email" = lower("orders"."customer_email"));