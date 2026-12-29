ALTER TYPE "public"."leave_status" ADD VALUE 'manager_approved' BEFORE 'approved';--> statement-breakpoint
ALTER TABLE "leave_requests" ADD COLUMN "manager_decided_by" uuid;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD COLUMN "manager_decided_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_manager_decided_by_employees_id_fk" FOREIGN KEY ("manager_decided_by") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;