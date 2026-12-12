# ERP V2 Database Foundation

Date: 2026-12-12

## Environment
- Supabase project: Pune NDT ERP Development
- Project ref: bnrrjjjfbapmnafzkqgc
- Region: ap-south-1 (Mumbai)
- PostgreSQL: 17
- Status at verification: ACTIVE_HEALTHY

## Applied scope
The initial schema was applied only to the isolated development project. No production database, existing Leave System project, employee data, or customer data was changed or copied.

Created 25 public tables:
- Company and HR: company_settings, employees, employee_advances
- Attendance and leave: attendance_shifts, attendance_records, leave_requests, leave_balances
- Customers and operations: customers, customer_sites, rt_jobs, rt_job_team, rt_film_entries
- RT reporting and QC: rt_reports, rt_report_films
- Incentives and payroll: incentive_rules, incentive_entries, payroll_periods, payroll_entries
- Accounts: invoice_documents, invoice_items, document_sequences
- Inventory and equipment: inventory_items, stock_transactions, equipment_register
- Audit: erp_audit_log

## Security
- RLS is enabled on all 25 tables.
- No anon/authenticated policies were created. Client-side direct table access is intentionally blocked until the owner-authenticated server API is implemented.
- Security advisor check completed with no warning issues returned.
- Do not expose the service-role/secret key in browser code.
- Data API exposure/grants and owner-only Edge Function access must be configured and tested before connecting the React UI.

## Important next steps
1. Implement owner-only Edge Function API with JWT validation against the configured owner user ID.
2. Confirm Data API exposure settings and least-privilege grants for the server-side role.
3. Add safe seed data only after explicit review (initial company settings, shift presets, incentive rules).
4. Migrate employee master only after field mapping and user approval. Do not copy production data automatically.
5. Connect and test each React module against the development project.
6. Run build and end-to-end tests; preview deployment must be verified before claiming availability.
