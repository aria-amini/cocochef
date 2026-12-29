CREATE TABLE "recipe_pages" (
	"recipe_id" text PRIMARY KEY,
	"published_at" timestamp with time zone,
	"ratings_read_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "recipe_rating_counts" (
	"recipe_id" text,
	"read_on" date,
	"count" integer NOT NULL,
	CONSTRAINT "recipe_rating_counts_pkey" PRIMARY KEY("recipe_id","read_on")
);
--> statement-breakpoint
ALTER TABLE "recipe_pages" ADD CONSTRAINT "recipe_pages_recipe_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "recipes"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "recipe_rating_counts" ADD CONSTRAINT "recipe_rating_counts_recipe_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "recipes"("id") ON DELETE CASCADE;