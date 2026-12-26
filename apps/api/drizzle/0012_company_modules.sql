CREATE TYPE "public"."module_key" AS ENUM('employees', 'leave', 'shifts', 'attendance', 'calendar', 'assets', 'documents', 'holidays', 'audit');--> statement-breakpoint
CREATE TABLE "company_modules" (
	"company_id" uuid NOT NULL,
	"module_key" "module_key" NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "company_modules_company_id_module_key_pk" PRIMARY KEY("company_id","module_key")
);
--> statement-breakpoint
ALTER TABLE "company_modules" ADD CONSTRAINT "company_modules_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;;--> statement-breakpoint
-- Mevcut tüm şirketler (platform kaydı dahil) için tüm modülleri açık başlat.
INSERT INTO "company_modules" ("company_id", "module_key", "enabled")
SELECT c."id", m."key"::"module_key", true
FROM "companies" c
CROSS JOIN (VALUES ('employees'), ('leave'), ('shifts'), ('attendance'), ('calendar'), ('assets'), ('documents'), ('holidays'), ('audit')) AS m("key")
ON CONFLICT DO NOTHING;
