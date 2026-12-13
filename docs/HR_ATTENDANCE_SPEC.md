# Pune NDT Services ERP V2 — HR & Attendance Specification

## Scope
This is the first functional module after the ERP shell. It is being developed on the GitHub branch `erp-v2-foundation`. The SQL migration is a draft for review and has NOT been applied to the production Supabase database.

## Existing data that must remain unchanged
- `public.employees`: current employee master (15 records at the time of audit).
- `public.leave_requests`, `public.leave_balance`, and `public.app_settings`: existing leave workflow data and settings.
- Existing leave-admin and WhatsApp leave webhook functions must not be overwritten as part of HR/attendance work.

## Employee master
Use the existing `employees` table as the authoritative employee identity source:
- Employee ID, employee name, mobile number, designation, joining date.
- Employment status and weekly off.
- Existing CL/SL/EL entitlements remain authoritative for leave.
- Store optional HR profile extensions in `employee_profiles`, linked by employee_id.
- Do not store Aadhaar numbers/scans, PAN scans, passwords, or full bank credentials in this general-purpose table.

## Attendance workflow
1. Owner/authorized admin configures shift definitions.
2. Attendance is entered/imported per employee, date and shift.
3. Status values: Present, Absent, Weekly Off, Holiday, Leave, Half Day.
4. Capture check-in, check-out, overtime minutes and remarks.
5. Supervisor/owner reviews overtime; approved overtime is kept separately from recorded overtime.
6. Corrections must be auditable before payroll consumes attendance.

## Operational rules to configure
- Employee-specific weekly offs (existing `employees.weekly_off` field).
- 12-hour night shift support; do not hard-code a single shift time.
- Night shifts crossing midnight must be represented using full timestamps for check-in/check-out.
- Overtime is recorded separately from approved overtime.
- Leave status should reconcile with the existing leave approval system; do not silently mark leave as approved from attendance entry.

## Security and release gates
- New tables have RLS enabled and intentionally have no client-access policies yet.
- Do not connect browser-side writes directly to these tables.
- Implement server-side owner/role authorization and audit logging before enabling data entry.
- Test with a separate development database first. Production migrations require explicit review and a backup.
- The migration file is additive and must be reviewed/tested before application.

## Next implementation sequence
1. Owner authorization and audit trail.
2. Employee directory (read-only first), profile editing through protected server-side actions.
3. Shift configuration.
4. Daily attendance entry and correction history.
5. Overtime approval.
6. Attendance summary/export for payroll.


## UI progress (2026-12-12)
- Employee Master UI is connected to the existing `leave-admin` function for employee list/create/update/status actions.
- Attendance UI currently provides an in-browser draft preview only: employee/date/shift/status/check-in/check-out/break and calculated hours/OT preview.
- Attendance draft rows are not persisted and are cleared on refresh. The UI explicitly tells the user this.
- Permanent attendance saving remains blocked until an isolated development database and a server-side owner-authorized attendance endpoint are available.
- The current Supabase plan does not support database branching. Do not apply the migration to production just to activate the UI.
