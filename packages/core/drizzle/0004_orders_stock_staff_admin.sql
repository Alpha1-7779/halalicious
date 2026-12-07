CREATE TYPE "public"."action_token_action" AS ENUM('confirm', 'decline');--> statement-breakpoint
CREATE TYPE "public"."actor_type" AS ENUM('customer', 'staff', 'system', 'token', 'integration');--> statement-breakpoint
CREATE TYPE "public"."banner_audience" AS ENUM('everyone', 'locations', 'signed_in');--> statement-breakpoint
CREATE TYPE "public"."banner_status" AS ENUM('draft', 'live', 'paused');--> statement-breakpoint
CREATE TYPE "public"."item_availability" AS ENUM('ok', 'changed', 'unavailable');--> statement-breakpoint
CREATE TYPE "public"."order_source" AS ENUM('web', 'phone', 'whatsapp', 'walk_in', 'pos', 'api');--> statement-breakpoint
CREATE TYPE "public"."order_status" AS ENUM('pending', 'confirmed', 'ready', 'picked_up', 'declined', 'expired', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."outbox_channel" AS ENUM('email', 'telegram');--> statement-breakpoint
CREATE TYPE "public"."outbox_status" AS ENUM('pending', 'sent', 'failed');--> statement-breakpoint
CREATE TYPE "public"."payment_method" AS ENUM('toast', 'odoo', 'cash', 'card', 'venmo', 'zelle', 'other');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('unpaid', 'paid_at_pickup', 'paid_online', 'refunded');--> statement-breakpoint
CREATE TYPE "public"."staff_role" AS ENUM('owner', 'manager', 'staff');--> statement-breakpoint
CREATE TYPE "public"."stock_reason" AS ENUM('set', 'hold', 'release', 'deduct', 'transfer', 'override', 'adjust', 'waste', 'actual_weight');--> statement-breakpoint
CREATE TYPE "public"."stock_scope" AS ENUM('global', 'location');--> statement-breakpoint
CREATE TABLE "action_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"action" "action_token_action" NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "action_tokens_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "banners" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"headline" text NOT NULL,
	"body" text,
	"image_id" uuid,
	"cta_label" text,
	"cta_target" jsonb,
	"placements" text[] NOT NULL,
	"audience" "banner_audience" DEFAULT 'everyone' NOT NULL,
	"location_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"starts_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ends_at" timestamp with time zone,
	"priority" integer DEFAULT 0 NOT NULL,
	"theme" text DEFAULT 'saffron' NOT NULL,
	"status" "banner_status" DEFAULT 'draft' NOT NULL,
	"created_by_staff_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "banners_window" CHECK ("banners"."ends_at" IS NULL OR "banners"."ends_at" > "banners"."starts_at"),
	CONSTRAINT "banners_has_placement" CHECK (cardinality("banners"."placements") > 0)
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"phone" text NOT NULL,
	"email" text,
	"user_id" text,
	"preferred_location_id" text,
	"preferred_cuts" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"marketing_opt_in" boolean DEFAULT false NOT NULL,
	"blocked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customers_phone_unique" UNIQUE("phone"),
	CONSTRAINT "customers_phone_e164" CHECK ("customers"."phone" ~ '^\+[1-9][0-9]{7,14}$'),
	CONSTRAINT "customers_email_lowercase" CHECK ("customers"."email" IS NULL OR "customers"."email" = lower("customers"."email"))
);
--> statement-breakpoint
CREATE TABLE "images" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"variants" jsonb NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"alt" text DEFAULT '' NOT NULL,
	"purpose" text NOT NULL,
	"uploaded_by_staff_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "integrations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"key_hash" text NOT NULL,
	"scopes" text[] DEFAULT '{}'::text[] NOT NULL,
	"active" boolean DEFAULT false NOT NULL,
	"last_used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "integrations_key_hash_unique" UNIQUE("key_hash")
);
--> statement-breakpoint
CREATE TABLE "location_prices" (
	"location_id" text NOT NULL,
	"product_id" uuid NOT NULL,
	"price_cents" integer,
	"special_price_cents" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "location_prices_location_id_product_id_pk" PRIMARY KEY("location_id","product_id"),
	CONSTRAINT "location_prices_price_nonneg" CHECK ("location_prices"."price_cents" IS NULL OR "location_prices"."price_cents" >= 0),
	CONSTRAINT "location_prices_special_below_price" CHECK ("location_prices"."special_price_cents" IS NULL OR ("location_prices"."price_cents" IS NOT NULL AND "location_prices"."special_price_cents" >= 0 AND "location_prices"."special_price_cents" < "location_prices"."price_cents"))
);
--> statement-breakpoint
CREATE TABLE "order_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"type" text NOT NULL,
	"actor_type" "actor_type" NOT NULL,
	"actor_id" text,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "order_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"name_snapshot" text NOT NULL,
	"unit" "product_unit" NOT NULL,
	"qty" numeric(8, 2) NOT NULL,
	"unit_price_cents" integer,
	"line_est_cents" integer,
	"options" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"availability" "item_availability" DEFAULT 'ok' NOT NULL,
	"fulfilled_from_location_id" text,
	"stock_override" boolean DEFAULT false NOT NULL,
	"stock_note" text,
	"actual_weight_lb" numeric(8, 2),
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "order_items_qty_positive" CHECK ("order_items"."qty" > 0 AND "order_items"."qty" <> 'NaN'),
	CONSTRAINT "order_items_actual_weight_positive" CHECK ("order_items"."actual_weight_lb" IS NULL OR ("order_items"."actual_weight_lb" > 0 AND "order_items"."actual_weight_lb" <> 'NaN')),
	CONSTRAINT "order_items_prices_nonneg" CHECK (("order_items"."unit_price_cents" IS NULL OR "order_items"."unit_price_cents" >= 0) AND ("order_items"."line_est_cents" IS NULL OR "order_items"."line_est_cents" >= 0)),
	CONSTRAINT "order_items_estimate_needs_price" CHECK ("order_items"."line_est_cents" IS NULL OR "order_items"."unit_price_cents" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "order_number_counters" (
	"year" integer PRIMARY KEY NOT NULL,
	"last_value" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "order_number_counters_nonneg" CHECK ("order_number_counters"."last_value" >= 0)
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"number" text NOT NULL,
	"public_token_hash" text NOT NULL,
	"customer_id" uuid,
	"location_id" text NOT NULL,
	"location_name" text NOT NULL,
	"location_address" text NOT NULL,
	"requested_slot_at" timestamp with time zone,
	"pickup_at" timestamp with time zone,
	"status" "order_status" DEFAULT 'pending' NOT NULL,
	"source" "order_source" DEFAULT 'web' NOT NULL,
	"payment_status" "payment_status" DEFAULT 'unpaid' NOT NULL,
	"payment_method" "payment_method",
	"est_total_cents" integer DEFAULT 0 NOT NULL,
	"has_ask_for_price" boolean DEFAULT false NOT NULL,
	"customer_note" text,
	"owner_note" text,
	"status_reason" text,
	"idempotency_key" text,
	"created_by_staff_id" uuid,
	"integration_id" uuid,
	"external_ref" text,
	"confirmed_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_number_unique" UNIQUE("number"),
	CONSTRAINT "orders_public_token_hash_unique" UNIQUE("public_token_hash"),
	CONSTRAINT "orders_idempotency_key_unique" UNIQUE("idempotency_key"),
	CONSTRAINT "orders_integration_external_ref" UNIQUE("integration_id","external_ref"),
	CONSTRAINT "orders_number_format" CHECK ("orders"."number" ~ '^[0-9]{2}-[0-9]{4,}$'),
	CONSTRAINT "orders_est_total_nonneg" CHECK ("orders"."est_total_cents" >= 0),
	CONSTRAINT "orders_slot_unless_walk_in" CHECK ("orders"."source" = 'walk_in' OR "orders"."requested_slot_at" IS NOT NULL),
	CONSTRAINT "orders_customer_unless_walk_in" CHECK ("orders"."source" = 'walk_in' OR "orders"."customer_id" IS NOT NULL),
	CONSTRAINT "orders_external_ref_needs_integration" CHECK ("orders"."external_ref" IS NULL OR "orders"."integration_id" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_type" text NOT NULL,
	"channel" "outbox_channel" NOT NULL,
	"recipient" text NOT NULL,
	"payload" jsonb NOT NULL,
	"status" "outbox_status" DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_error" text,
	"order_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	CONSTRAINT "outbox_attempts_nonneg" CHECK ("outbox"."attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"status" text NOT NULL,
	"provider_ref" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payments_amount_nonneg" CHECK ("payments"."amount_cents" >= 0)
);
--> statement-breakpoint
CREATE TABLE "settings_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"old_value" jsonb,
	"new_value" jsonb NOT NULL,
	"staff_id" uuid,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "staff" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"role" "staff_role" NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"last_sign_in_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_email_unique" UNIQUE("email"),
	CONSTRAINT "staff_email_lowercase" CHECK ("staff"."email" = lower("staff"."email"))
);
--> statement-breakpoint
CREATE TABLE "staff_locations" (
	"staff_id" uuid NOT NULL,
	"location_id" text NOT NULL,
	CONSTRAINT "staff_locations_staff_id_location_id_pk" PRIMARY KEY("staff_id","location_id")
);
--> statement-breakpoint
CREATE TABLE "stock_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"week_start" date NOT NULL,
	"scope" "stock_scope" NOT NULL,
	"location_id" text,
	"count" numeric(10, 2) NOT NULL,
	"weight_per_count_lb" numeric(8, 2),
	"cost_per_lb_cents" integer,
	"sold_out" boolean DEFAULT false NOT NULL,
	"created_by_staff_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_entries_product_week_location" UNIQUE NULLS NOT DISTINCT("product_id","week_start","location_id"),
	CONSTRAINT "stock_entries_scope_location" CHECK (("stock_entries"."scope" = 'location') = ("stock_entries"."location_id" IS NOT NULL)),
	CONSTRAINT "stock_entries_count_nonneg" CHECK ("stock_entries"."count" >= 0 AND "stock_entries"."count" <> 'NaN'),
	CONSTRAINT "stock_entries_weight_positive" CHECK ("stock_entries"."weight_per_count_lb" IS NULL OR ("stock_entries"."weight_per_count_lb" > 0 AND "stock_entries"."weight_per_count_lb" <> 'NaN')),
	CONSTRAINT "stock_entries_cost_nonneg" CHECK ("stock_entries"."cost_per_lb_cents" IS NULL OR "stock_entries"."cost_per_lb_cents" >= 0)
);
--> statement-breakpoint
CREATE TABLE "stock_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entry_id" uuid NOT NULL,
	"order_item_id" uuid,
	"qty" numeric(10, 2) NOT NULL,
	"reason" "stock_reason" NOT NULL,
	"staff_id" uuid,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_movements_qty_not_nan" CHECK ("stock_movements"."qty" <> 'NaN')
);
--> statement-breakpoint
ALTER TABLE "action_tokens" ADD CONSTRAINT "action_tokens_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "banners" ADD CONSTRAINT "banners_image_id_images_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."images"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "banners" ADD CONSTRAINT "banners_created_by_staff_id_staff_id_fk" FOREIGN KEY ("created_by_staff_id") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_preferred_location_id_locations_id_fk" FOREIGN KEY ("preferred_location_id") REFERENCES "public"."locations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "images" ADD CONSTRAINT "images_uploaded_by_staff_id_staff_id_fk" FOREIGN KEY ("uploaded_by_staff_id") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "location_prices" ADD CONSTRAINT "location_prices_location_id_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "location_prices" ADD CONSTRAINT "location_prices_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_fulfilled_from_location_id_locations_id_fk" FOREIGN KEY ("fulfilled_from_location_id") REFERENCES "public"."locations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_location_id_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_created_by_staff_id_staff_id_fk" FOREIGN KEY ("created_by_staff_id") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_integration_id_integrations_id_fk" FOREIGN KEY ("integration_id") REFERENCES "public"."integrations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outbox" ADD CONSTRAINT "outbox_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settings_history" ADD CONSTRAINT "settings_history_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_locations" ADD CONSTRAINT "staff_locations_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_locations" ADD CONSTRAINT "staff_locations_location_id_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_entries" ADD CONSTRAINT "stock_entries_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_entries" ADD CONSTRAINT "stock_entries_location_id_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_entries" ADD CONSTRAINT "stock_entries_created_by_staff_id_staff_id_fk" FOREIGN KEY ("created_by_staff_id") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_entry_id_stock_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."stock_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_order_item_id_order_items_id_fk" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "action_tokens_order_id_idx" ON "action_tokens" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "banners_status_window_idx" ON "banners" USING btree ("status","starts_at");--> statement-breakpoint
CREATE INDEX "customers_email_idx" ON "customers" USING btree ("email");--> statement-breakpoint
CREATE INDEX "customers_user_id_idx" ON "customers" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "location_prices_product_id_idx" ON "location_prices" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "order_events_order_at_idx" ON "order_events" USING btree ("order_id","at");--> statement-breakpoint
CREATE INDEX "order_items_order_id_idx" ON "order_items" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "order_items_product_id_idx" ON "order_items" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "orders_status_slot_idx" ON "orders" USING btree ("status","requested_slot_at");--> statement-breakpoint
CREATE INDEX "orders_location_slot_idx" ON "orders" USING btree ("location_id","requested_slot_at");--> statement-breakpoint
CREATE INDEX "orders_customer_id_idx" ON "orders" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "orders_created_at_idx" ON "orders" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "outbox_due_idx" ON "outbox" USING btree ("next_attempt_at") WHERE "outbox"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "outbox_order_id_idx" ON "outbox" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "payments_order_id_idx" ON "payments" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "settings_history_key_changed_idx" ON "settings_history" USING btree ("key","changed_at");--> statement-breakpoint
CREATE INDEX "staff_locations_location_id_idx" ON "staff_locations" USING btree ("location_id");--> statement-breakpoint
CREATE INDEX "stock_entries_week_idx" ON "stock_entries" USING btree ("week_start");--> statement-breakpoint
CREATE INDEX "stock_entries_location_id_idx" ON "stock_entries" USING btree ("location_id");--> statement-breakpoint
CREATE INDEX "stock_movements_entry_id_idx" ON "stock_movements" USING btree ("entry_id");--> statement-breakpoint
CREATE INDEX "stock_movements_order_item_id_idx" ON "stock_movements" USING btree ("order_item_id");--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_qty_not_nan" CHECK ("products"."min_qty" <> 'NaN' AND "products"."step_qty" <> 'NaN');