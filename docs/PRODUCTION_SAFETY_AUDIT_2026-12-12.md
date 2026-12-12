# Production Safety Audit — 12 December 2026

## Scope
Read-only inspection of the existing Supabase project and the ERP V2 development branch. No SQL writes, migrations, policy changes, function deployments, or production data edits were performed.

## Confirmed production baseline
- Supabase project status: ACTIVE_HEALTHY.
- PostgreSQL engine: 17.
- Existing public tables: `employees` (15 rows), `leave_requests` (5 rows), `leave_balance` (15 rows), `app_settings` (1 row).
- RLS is enabled on all four tables.
- A read-only inspection of `pg_policies` returned no policies for those four tables. With RLS enabled and no policies, direct client access is denied by default; the application must use appropriately authenticated server-side operations.
- Existing `leave-admin` Edge Function is ACTIVE, requires JWT verification, and checks the authenticated user ID against the configured owner ID before using the service-role client for supported actions.
- No separate development database branch is currently available. The branch listing contains only the default project branch.

## Security follow-up
1. Preserve the owner-ID check for every administrative Edge Function action.
2. Keep the service-role key exclusively in Edge Function secrets; never expose it to Vite/browser code.
3. Keep RLS enabled. Add narrowly scoped policies only after mapping every client query and verifying owner authorization.
4. Verify the configured owner user ID and secret names through the Supabase dashboard without placing secret values in source control.
5. Enable leaked-password protection after owner sign-in impact and recovery options are reviewed.
6. Add audit events for employee, leave, attendance, payroll, invoice and RT report changes.
7. Use private Storage buckets and signed access for employee and inspection documents.

## ERP V2 data integration status
| Module | Current state | Safe next step |
|---|---|---|
| Employee Master | Existing server function | Reuse owner-authenticated Edge Function; add audit event coverage |
| Leave | Existing production workflow | Preserve current tables and webhook; regression test before any change |
| Attendance | Browser-only preview | New tables/API on isolated database |
| Incentives | Browser-only preview | Rule-engine tests, then approved ledger schema |
| Payroll | Browser-only preview | Salary-period ledger, approval and payslip generation |
| Accounts / Invoices | Browser-only preview | Customer ledger, tax line model, server numbering and audit |
| Customers / Sites | Browser-only preview | Master tables and relational links |
| RT Jobs / Reports | Browser-only preview | Job, weld/joint, film and QC relations; controlled report numbering |
| Inventory | Browser-only preview | Stock ledger, lot/batch and equipment history |
| Settings | Browser-only preview | Owner-protected server settings and audit |

## Release blockers
- No isolated development database has been provisioned.
- The draft HR/attendance migration has not been applied.
- Most ERP modules are not persistent and must not be used for live business records.
- Build verification and preview deployment are not yet confirmed.
- Production merge and deployment are intentionally blocked pending backup, database isolation, test results and owner review.

## Release gate
Do not apply ERP V2 migrations to the existing production project or merge the draft PR until a separate development database or verified restore environment is available, the migration has been reviewed, build/tests pass, and the owner explicitly approves the production change.
