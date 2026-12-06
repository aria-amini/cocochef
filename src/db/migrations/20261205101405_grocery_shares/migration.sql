CREATE TABLE "grocery_shares" (
	"user_id" text PRIMARY KEY,
	"token" text NOT NULL UNIQUE,
	"created_at" timestamp with time zone NOT NULL,
	"last_opened_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "grocery_shares" ADD CONSTRAINT "grocery_shares_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE;