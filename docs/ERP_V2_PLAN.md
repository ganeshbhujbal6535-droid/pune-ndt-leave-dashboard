# Pune NDT Services ERP V2 - Foundation Plan

## Safety rules
- This branch is isolated from production: erp-v2-foundation.
- Do not drop, rename, truncate, or overwrite existing production tables.
- Preserve current Owner authentication, leave-admin, WhatsApp webhook, employees, leave_requests, leave_balance, and app_settings.
- All schema changes must be additive migrations and reviewed before production deployment.
- Never put Supabase service-role keys, Meta tokens, passwords, or other secrets in frontend code or Git.

## Existing production baseline (read-only audit, 2026-12-12)
- Supabase project: Pune NDT Services leave; status ACTIVE_HEALTHY.
- public.employees: 15 rows.
- public.leave_requests: 5 rows.
- public.leave_balance: 15 rows.
- public.app_settings: 1 row.
- Edge Functions: leave-admin (JWT required), whatsapp-leave-webhook (webhook signature validation).
- Existing UI: Owner login, leave approval/rejection, employee master, leave balance.
- Current GitHub main contains a single-file HTML leave dashboard; no package.json or README was found at repository root.
- No Supabase project migrations are currently registered.

## Known issue to resolve before relying on leave-balance upsert
The leave-admin function upserts leave_balance with conflict target employee_id,leave_year. The inspected table metadata showed a primary key on id and a foreign key on employee_id, but did not show a unique constraint on (employee_id, leave_year). Verify catalog constraints and existing duplicate rows before adding a unique constraint. Do not apply a production change until verified and backed up.

## ERP modules roadmap
1. Foundation: app shell, owner-only authentication, navigation, audit trail, company settings.
2. HR: employee master, designations, documents, joining/exit, weekly off, leave policies.
3. Attendance: daily attendance, shifts, overtime, holidays, GPS/photo evidence optional.
4. Leave: request, approval, balances, half-day, holiday/week-off rules, audit.
5. RT Operations: customer, site, job/work order, drawing/joint register, technician allocation, RT job status.
6. RT Reports & QC: report numbering, film register, IQI/technique fields, interpretation, review, PDF print.
7. Incentives: configurable team-size rules, film/job-based calculation, approvals.
8. Payroll: salary components, OT, incentives, advances, deductions, PT/TDS where applicable, payslips.
9. Finance: quotations, invoices, GST, TDS, receipts, expenses, customer ledger.
10. Inventory: film stock, chemicals, consumables, source/equipment records, issue/return.
11. Admin: WhatsApp/email notifications, role and permission controls, reports, exports, backups.

## Build sequence
- Phase A: verify backups, current schema constraints, RLS policies, Edge Function secrets and auth.
- Phase B: implement additive schema and tests in an isolated development database/branch.
- Phase C: build and validate modules using sample data.
- Phase D: owner acceptance, production backup, controlled migration and deployment.
