# RT Job Management — Preview Specification

## Operating model
- Pune NDT Services ERP is owner-only. Employees do not receive ERP accounts; the Owner operates the module.
- Mobile-first data entry is required for Android/PWA use. The current UI uses responsive form grids and card-style job drafts.
- Existing employee master is read through the existing `leave-admin` Edge Function. No browser-side direct writes to Supabase are used.

## Job fields
- Draft job number in the format `PNS-RT-YYYY-00001` (current preview seed: `PNS-RT-2026-00001`; authoritative numbering must be server-side).
- Customer, PO number/date, site/plant and address.
- Drawing number, applicable code/standard.
- Priority: Low, Normal, High, Urgent.
- Planned date, Day/Night shift, vehicle number, status.
- Statuses: Open, Scheduled, In Progress, On Hold, Completed, Cancelled.
- Seam/joint identification, L-seam length and C-seam OD.
- Team member selection from active employee master and optional supervisor.
- Job notes including RT scope, repair details and photo reference/location.

## Film / exposure entries
Each job can include multiple film entries:
- Exposure date.
- Film type: D5, D7 or Other.
- Film size and quantity.
- Technique: SWSI, DWSI or DWDI.
- RT report number.
- Reshoot quantity and reason.
- Summary of planned films and reshoots.

## Current Preview limitations
- Job and film drafts are held in React/browser memory only and are lost on refresh.
- Job number is a local draft suggestion only; no server-side sequence is reserved.
- Photo attachment is not yet implemented; only a text photo reference/location can be entered.
- Status changes, job edits, issue/return film reconciliation, report/QC integration and permanent audit trail are not implemented.
- No database migration or production write has been performed.

## Release requirements
1. Create permanent job, film, job-team and job-status-history tables in an isolated development database.
2. Add owner-authorized server actions and audit logging; employees must not have ERP logins.
3. Enforce unique job numbers and prevent duplicate/invalid film entries on the server.
4. Implement secure photo upload and retention rules for repair/reshoot identification.
5. Integrate RT report/QC, attendance, incentives and invoice workflows.
6. Verify Android mobile layout and offline-limited read/sync behaviour before release.
7. Test on a separate development database and preserve the existing production leave data.
