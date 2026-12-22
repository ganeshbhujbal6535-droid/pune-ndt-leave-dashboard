# Pune NDT Services — Complete ERP Foundation

## Project decisions
- Product: one integrated Pune NDT Services ERP for web, mobile, and desktop browsers.
- Access model: owner-only application login. Employees do not receive ERP dashboard accounts; employee workflows may use approved WhatsApp channels.
- Preserve all existing leave-dashboard data and behavior during migration.
- Never reset, drop, truncate, or overwrite production data as part of setup.
- Keep secrets (Supabase service-role/secret keys, WhatsApp tokens, API credentials) out of browser code and Git.
- Use server-side authorization for every administrative operation; hiding UI is not authorization.

## Existing repository baseline
- Current default branch: main
- Existing files: index.html, README.md
- Existing frontend uses Supabase JS v2, email/password sign-in, getSession(), signOut(), and invokes an Edge Function named leave-admin.
- Current frontend actions: list, approve, reject, employee_list, employee_create, employee_update, employee_status, leave_balance_list.
- The source for leave-admin, database migrations/RLS policies, and deployment configuration were not present in the inspected main branch at project start.

## ERP modules in scope
1. Owner authentication, session management, audit trail, application settings
2. HR and employee master, documents, joining/exit history
3. Attendance, shifts, weekly offs, overtime, corrections
4. Leave requests, CL/SL/EL/emergency leave, balances, approvals, WhatsApp
5. RT job register, customer/site/job details, technician allocation, film/job summaries
6. Film incentive rules and team/technician calculations
7. Payroll, salary slips, OT, incentives, advances, reshoot deductions, statutory deductions
8. Employee advances, conveyance, petrol, cash and site expenses
9. Customer master, quotations, PO, proforma/tax invoices, GST/TDS, receipts and outstanding
10. Inventory, films, chemicals, consumables, equipment and calibration registers
11. RT reports, QC, reshoots, monthly/customer/employee reports
12. WhatsApp notifications and employee self-service workflows without ERP dashboard login
13. Owner dashboard, management reports, revenue, expenses and receivables

## Architecture direction
- Frontend: responsive web application / PWA.
- Backend: Supabase Auth, PostgreSQL, Row Level Security, and Edge Functions.
- Only public/publishable Supabase key may be used in browser.
- Service-role/secret keys stay in server-side environment variables.
- Edge Functions validate the caller's JWT and explicitly authorize the configured owner identity before privileged actions.
- Database policies enforce access independently of frontend visibility.
- Keep module boundaries, shared master data, consistent IDs, and audit logging.

## Safe implementation sequence
1. Inventory current repository, Supabase project, Edge Functions, tables, policies, storage, and deployment.
2. Take and verify database and file-storage backups before schema changes.
3. Create a migration plan; preserve existing tables and records.
4. Establish owner-only authorization and test unauthorized access rejection.
5. Build ERP modules incrementally against the existing data model.
6. Test calculations, permissions, backups, restore procedure, and mobile/desktop workflows.
7. Deploy only after owner acceptance and verified rollback plan.

## Current status
- Created this working branch from main: erp-foundation.
- No production code or database has been changed.
- No database backup has yet been taken or verified.
- No deployment has been performed.
- Next required input: inspect the Supabase project backend and take a verified backup before implementation.
