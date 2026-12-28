-- Baseline: the whole schema plus the reference data the app cannot run without.
-- Supabase-specific SQL (RPCs, auth trigger, RLS) lives in prisma/functions and is applied by `npm run db:functions`.

-- Time-ordered UUID (version 7). Random bits come from gen_random_uuid(), which is built
-- into Postgres 13+, so no extension is needed.
CREATE OR REPLACE FUNCTION uuid7()
RETURNS uuid
AS $$
DECLARE
  uuid_bytes bytea;
BEGIN
  -- 48-bit millisecond timestamp, then 10 random bytes.
  uuid_bytes :=
    decode(lpad(to_hex((EXTRACT(EPOCH FROM clock_timestamp()) * 1000)::bigint), 12, '0'), 'hex')
    || substring(uuid_send(gen_random_uuid()) FROM 7);

  uuid_bytes := set_byte(uuid_bytes, 6, (get_byte(uuid_bytes, 6) & 15) | 112);  -- version 7
  uuid_bytes := set_byte(uuid_bytes, 8, (get_byte(uuid_bytes, 8) & 63) | 128);  -- variant 1

  RETURN encode(uuid_bytes, 'hex')::uuid;
END;
$$ LANGUAGE plpgsql VOLATILE;

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "OrgType" AS ENUM ('internal', 'investor', 'lender', 'realtor', 'contractor');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" TEXT,
    "name" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "phone" TEXT,
    "avatar" TEXT,
    "address" TEXT,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orgs" (
    "id" UUID NOT NULL DEFAULT uuid7(),
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "org_types" "OrgType"[],
    "color_bg" TEXT,
    "color_text" TEXT,
    "note_expiration_date" DATE,
    "investment_date" DATE,

    CONSTRAINT "orgs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "id" UUID NOT NULL DEFAULT uuid7(),
    "key" TEXT NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "app_modules" (
    "id" UUID NOT NULL DEFAULT uuid7(),
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category_key" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "app_modules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_module_permissions" (
    "role_id" UUID NOT NULL,
    "module_id" UUID NOT NULL,
    "can_view" BOOLEAN NOT NULL DEFAULT false,
    "can_create" BOOLEAN NOT NULL DEFAULT false,
    "can_edit" BOOLEAN NOT NULL DEFAULT false,
    "can_delete" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "role_module_permissions_pkey" PRIMARY KEY ("role_id","module_id")
);

-- CreateTable
CREATE TABLE "org_members" (
    "org_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "org_members_pkey" PRIMARY KEY ("org_id","user_id","role_id")
);

-- CreateTable
CREATE TABLE "companies" (
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "id" UUID NOT NULL DEFAULT uuid7(),
    "color_bg" TEXT,
    "color_text" TEXT,

    CONSTRAINT "companies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "title_companies" (
    "id" UUID NOT NULL DEFAULT uuid7(),
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "color_bg" TEXT,
    "color_text" TEXT,

    CONSTRAINT "title_companies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_statuses" (
    "id" UUID NOT NULL DEFAULT uuid7(),
    "name" TEXT NOT NULL,
    "color_bg" TEXT,
    "color_text" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "include_in_arv" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_statuses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects" (
    "address" TEXT NOT NULL,
    "purchase_price" DECIMAL(12,2) DEFAULT 0,
    "rehab_budget" DECIMAL(12,2) DEFAULT 0,
    "after_repair_value" DECIMAL(12,2) DEFAULT 0,
    "mortgage_amount" DECIMAL(12,2) DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "lender_org_id" UUID,
    "purchase_closing_date" DATE,
    "realtor_org_id" UUID,
    "sale_date" DATE,
    "contractor_org_id" UUID,
    "title_company_id" UUID,
    "manual_sorting" INTEGER NOT NULL DEFAULT 0,
    "color_bg" TEXT,
    "color_text" TEXT,
    "monthly_mortgage_payment" DECIMAL(12,2),
    "project_status_id" UUID NOT NULL,
    "closing_date" DATE,

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "allocations" (
    "interest_rate_percentage" DECIMAL(12,2) NOT NULL,
    "investment_method" TEXT NOT NULL,
    "investment_type" TEXT NOT NULL,
    "profit_split_percentage" DECIMAL(12,2),
    "payment_term" TEXT NOT NULL,
    "note_maturity_date" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'active',
    "allocation_amount" DECIMAL(12,2) NOT NULL,
    "id" UUID NOT NULL DEFAULT uuid7(),
    "project_id" UUID NOT NULL,
    "created_by_user_id" UUID NOT NULL,
    "investor_org_id" UUID NOT NULL,
    "investment_date" DATE,
    "inactive_date" DATE,
    "company_id" UUID,
    "accrual_basis_amount" DECIMAL(12,2),
    "source_allocation_id" UUID,

    CONSTRAINT "allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_events" (
    "id" UUID NOT NULL DEFAULT uuid7(),
    "actor_user_id" UUID,
    "action" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" UUID NOT NULL,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transactions" (
    "id" UUID NOT NULL DEFAULT uuid7(),
    "amount" DECIMAL(12,2) NOT NULL,
    "to_org_id" UUID NOT NULL,
    "allocation_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "transfer_date" DATE,
    "covered_amount" DECIMAL(12,2) NOT NULL DEFAULT 0,

    CONSTRAINT "transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tokens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'password_reset',
    "used" BOOLEAN NOT NULL DEFAULT false,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rate_limits" (
    "key" TEXT NOT NULL,
    "window_start" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "hits" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "rate_limits_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "orgs_org_types_idx" ON "orgs"("org_types");

-- CreateIndex
CREATE UNIQUE INDEX "roles_key_key" ON "roles"("key");

-- CreateIndex
CREATE UNIQUE INDEX "app_modules_key_key" ON "app_modules"("key");

-- CreateIndex
CREATE INDEX "role_module_permissions_module_id_idx" ON "role_module_permissions"("module_id");

-- CreateIndex
CREATE INDEX "org_members_user_id_idx" ON "org_members"("user_id");

-- CreateIndex
CREATE INDEX "org_members_org_id_idx" ON "org_members"("org_id");

-- CreateIndex
CREATE INDEX "org_members_role_id_idx" ON "org_members"("role_id");

-- CreateIndex
CREATE UNIQUE INDEX "companies_name_key" ON "companies"("name");

-- CreateIndex
CREATE INDEX "projects_company_id_idx" ON "projects"("company_id");

-- CreateIndex
CREATE INDEX "projects_project_status_id_idx" ON "projects"("project_status_id");

-- CreateIndex
CREATE INDEX "projects_title_company_id_idx" ON "projects"("title_company_id");

-- CreateIndex
CREATE INDEX "projects_lender_org_id_idx" ON "projects"("lender_org_id");

-- CreateIndex
CREATE INDEX "projects_realtor_org_id_idx" ON "projects"("realtor_org_id");

-- CreateIndex
CREATE INDEX "projects_contractor_org_id_idx" ON "projects"("contractor_org_id");

-- CreateIndex
CREATE INDEX "allocations_investor_org_id_idx" ON "allocations"("investor_org_id");

-- CreateIndex
CREATE INDEX "allocations_created_by_user_id_idx" ON "allocations"("created_by_user_id");

-- CreateIndex
CREATE INDEX "allocations_project_id_idx" ON "allocations"("project_id");

-- CreateIndex
CREATE INDEX "allocations_company_id_idx" ON "allocations"("company_id");

-- CreateIndex
CREATE INDEX "allocations_source_allocation_id_idx" ON "allocations"("source_allocation_id");

-- CreateIndex
CREATE INDEX "audit_events_entity_type_entity_id_idx" ON "audit_events"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "audit_events_created_at_idx" ON "audit_events"("created_at");

-- CreateIndex
CREATE INDEX "audit_events_actor_user_id_idx" ON "audit_events"("actor_user_id");

-- CreateIndex
CREATE INDEX "transactions_to_org_id_idx" ON "transactions"("to_org_id");

-- CreateIndex
CREATE INDEX "transactions_allocation_id_idx" ON "transactions"("allocation_id");

-- CreateIndex
CREATE INDEX "transactions_created_at_idx" ON "transactions"("created_at");

-- CreateIndex
CREATE INDEX "tokens_user_id_idx" ON "tokens"("user_id");

-- CreateIndex
CREATE INDEX "tokens_expires_at_idx" ON "tokens"("expires_at");

-- CreateIndex
CREATE INDEX "tokens_type_used_idx" ON "tokens"("type", "used");

-- AddForeignKey
ALTER TABLE "role_module_permissions" ADD CONSTRAINT "role_module_permissions_module_id_fkey" FOREIGN KEY ("module_id") REFERENCES "app_modules"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "role_module_permissions" ADD CONSTRAINT "role_module_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "org_members" ADD CONSTRAINT "org_members_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "org_members" ADD CONSTRAINT "org_members_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "org_members" ADD CONSTRAINT "org_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_contractor_org_id_fkey" FOREIGN KEY ("contractor_org_id") REFERENCES "orgs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_lender_org_id_fkey" FOREIGN KEY ("lender_org_id") REFERENCES "orgs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_project_status_id_fkey" FOREIGN KEY ("project_status_id") REFERENCES "project_statuses"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_realtor_org_id_fkey" FOREIGN KEY ("realtor_org_id") REFERENCES "orgs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_title_company_id_fkey" FOREIGN KEY ("title_company_id") REFERENCES "title_companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "allocations" ADD CONSTRAINT "allocations_source_allocation_id_fkey" FOREIGN KEY ("source_allocation_id") REFERENCES "allocations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "allocations" ADD CONSTRAINT "allocations_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "allocations" ADD CONSTRAINT "allocations_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "allocations" ADD CONSTRAINT "allocations_investor_org_id_fkey" FOREIGN KEY ("investor_org_id") REFERENCES "orgs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "allocations" ADD CONSTRAINT "allocations_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_allocation_id_fkey" FOREIGN KEY ("allocation_id") REFERENCES "allocations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_to_org_id_fkey" FOREIGN KEY ("to_org_id") REFERENCES "orgs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tokens" ADD CONSTRAINT "tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ── Constraints Prisma cannot express ───────────────────────────────────────

CREATE UNIQUE INDEX project_statuses_single_default ON project_statuses (is_default) WHERE is_default = true;
CREATE INDEX orgs_note_expiration_date_idx ON orgs (note_expiration_date);
CREATE INDEX orgs_investment_date_idx ON orgs (investment_date);

-- Every mutation permission implies view.
ALTER TABLE role_module_permissions
  ADD CONSTRAINT role_module_permissions_create_implies_view CHECK (NOT can_create OR can_view),
  ADD CONSTRAINT role_module_permissions_edit_implies_view CHECK (NOT can_edit OR can_view),
  ADD CONSTRAINT role_module_permissions_delete_implies_view CHECK (NOT can_delete OR can_view);

-- Turning view off clears the mutation flags, so the CHECKs above never block it.
CREATE FUNCTION role_module_permissions_clear_mutations_when_no_view()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT NEW.can_view THEN
    NEW.can_create := false;
    NEW.can_edit := false;
    NEW.can_delete := false;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER role_module_permissions_clear_mutations_when_no_view_trg
  BEFORE INSERT OR UPDATE ON role_module_permissions
  FOR EACH ROW EXECUTE FUNCTION role_module_permissions_clear_mutations_when_no_view();

COMMENT ON COLUMN allocations.accrual_basis_amount IS
  'Principal that interest accrues on. NULL = use allocation_amount. Set on reallocation so transferred interest does not itself earn interest.';
COMMENT ON COLUMN orgs.investment_date IS
  'When this investor''s term starts. Seeds the default for new allocations; allocations.investment_date drives accrual.';

-- ── Reference data ──────────────────────────────────────────────────────────

INSERT INTO app_modules (id, key, name, category_key, sort_order) VALUES
  ('019d0a01-0001-77e0-8000-000000000001', 'dashboard', 'Dashboard', 'dashboard', 10),
  ('019d0a01-0002-77e0-8000-000000000002', 'project_board', 'Project Board', 'portfolio_management', 20),
  ('019d0a01-0003-77e0-8000-000000000003', 'investors', 'Investors', 'portfolio_management', 30),
  ('019d0a01-0004-77e0-8000-000000000004', 'monthly_distributions', 'Monthly Distributions', 'financial_reports', 40),
  ('019d0a01-0005-77e0-8000-000000000005', 'note_expirations', 'Note Expirations', 'financial_reports', 50),
  ('019d0a01-0006-77e0-8000-000000000006', 'newsletter_tracker', 'Newsletter Tracker', 'financial_reports', 60),
  ('019d0a01-0007-77e0-8000-000000000007', 'dropdown_configuration', 'Dropdown Configuration', 'admin_settings', 70),
  ('019d0a01-0008-77e0-8000-000000000008', 'user_management', 'User Management', 'admin_settings', 80);

INSERT INTO roles (key, name) VALUES
  ('admin', 'Admin'),
  ('management', 'Management'),
  ('project_manager', 'Project Manager'),
  ('realtor', 'Realtor'),
  ('marketing', 'Marketing'),
  ('investment_admin', 'Investment Admin'),
  ('user', 'User');

-- Full access to the listed modules.
INSERT INTO role_module_permissions (role_id, module_id, can_view, can_create, can_edit, can_delete)
SELECT r.id, m.id, true, true, true, true
FROM roles r
JOIN app_modules m ON
     r.key = 'admin'
  OR (r.key IN ('management', 'investment_admin') AND m.category_key <> 'admin_settings')
  OR (r.key IN ('project_manager', 'realtor') AND m.key = 'project_board')
  OR (r.key = 'marketing' AND m.key IN ('project_board', 'newsletter_tracker'));

-- 'user' is read-only: an investor looking at their own positions.
INSERT INTO role_module_permissions (role_id, module_id, can_view)
SELECT r.id, m.id, true
FROM roles r
JOIN app_modules m ON m.key IN ('dashboard', 'project_board', 'investors', 'monthly_distributions', 'note_expirations')
WHERE r.key = 'user';
