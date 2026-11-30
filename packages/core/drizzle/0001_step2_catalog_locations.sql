CREATE TYPE "public"."location_kind" AS ENUM('storefront', 'truck');--> statement-breakpoint
CREATE TYPE "public"."product_unit" AS ENUM('lb', 'pc', 'pack');--> statement-breakpoint
CREATE TABLE "categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "categories_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "location_closed_dates" (
	"location_id" text NOT NULL,
	"date" date NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "location_closed_dates_location_id_date_pk" PRIMARY KEY("location_id","date")
);
--> statement-breakpoint
CREATE TABLE "location_pickup_rules" (
	"location_id" text PRIMARY KEY NOT NULL,
	"weekly_hours" jsonb NOT NULL,
	"slot_minutes" integer NOT NULL,
	"lead_minutes" integer NOT NULL,
	"days_ahead" integer NOT NULL,
	"max_per_slot" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pickup_rules_slot_minutes" CHECK ("location_pickup_rules"."slot_minutes" IN (15, 30, 60)),
	CONSTRAINT "pickup_rules_nonneg" CHECK ("location_pickup_rules"."lead_minutes" >= 0 AND "location_pickup_rules"."days_ahead" >= 0 AND "location_pickup_rules"."max_per_slot" >= 0)
);
--> statement-breakpoint
CREATE TABLE "location_products" (
	"location_id" text NOT NULL,
	"product_id" uuid NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "location_products_location_id_product_id_pk" PRIMARY KEY("location_id","product_id")
);
--> statement-breakpoint
CREATE TABLE "locations" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" "location_kind" NOT NULL,
	"name" text NOT NULL,
	"address" text NOT NULL,
	"city" text NOT NULL,
	"state" text NOT NULL,
	"zip" text NOT NULL,
	"map_url" text,
	"whatsapp_url" text,
	"confirmed" boolean DEFAULT false NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"deleted_at" timestamp with time zone,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "option_groups" (
	"id" text PRIMARY KEY NOT NULL,
	"label" text NOT NULL,
	"choices" jsonb NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "product_option_groups" (
	"product_id" uuid NOT NULL,
	"group_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_option_groups_product_id_group_id_pk" PRIMARY KEY("product_id","group_id")
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plu" integer NOT NULL,
	"barcode" text,
	"category_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"unit" "product_unit" NOT NULL,
	"price_cents" integer,
	"special_price_cents" integer,
	"special_starts_at" timestamp with time zone,
	"special_ends_at" timestamp with time zone,
	"min_qty" numeric(6, 2) DEFAULT '1' NOT NULL,
	"step_qty" numeric(6, 2) DEFAULT '1' NOT NULL,
	"image_url" text,
	"active" boolean DEFAULT true NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "products_plu_unique" UNIQUE("plu"),
	CONSTRAINT "products_barcode_unique" UNIQUE("barcode"),
	CONSTRAINT "products_price_nonneg" CHECK ("products"."price_cents" IS NULL OR "products"."price_cents" >= 0),
	CONSTRAINT "products_special_below_price" CHECK ("products"."special_price_cents" IS NULL OR ("products"."price_cents" IS NOT NULL AND "products"."special_price_cents" >= 0 AND "products"."special_price_cents" < "products"."price_cents")),
	CONSTRAINT "products_special_window" CHECK ("products"."special_starts_at" IS NULL OR "products"."special_ends_at" IS NULL OR "products"."special_ends_at" > "products"."special_starts_at"),
	CONSTRAINT "products_qty_positive" CHECK ("products"."min_qty" > 0 AND "products"."step_qty" > 0)
);
--> statement-breakpoint
ALTER TABLE "location_closed_dates" ADD CONSTRAINT "location_closed_dates_location_id_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "location_pickup_rules" ADD CONSTRAINT "location_pickup_rules_location_id_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "location_products" ADD CONSTRAINT "location_products_location_id_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "location_products" ADD CONSTRAINT "location_products_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_option_groups" ADD CONSTRAINT "product_option_groups_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_option_groups" ADD CONSTRAINT "product_option_groups_group_id_option_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."option_groups"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "location_products_product_id_idx" ON "location_products" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "product_option_groups_group_id_idx" ON "product_option_groups" USING btree ("group_id");--> statement-breakpoint
CREATE INDEX "products_category_id_idx" ON "products" USING btree ("category_id");