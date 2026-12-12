# HR & Attendance — Validation Checklist

This checklist is the acceptance gate before any migration or UI is enabled.

## Employee master
- [ ] List the existing employee master without modifying it.
- [ ] Search by employee ID, name, mobile and designation.
- [ ] Filter Active and Inactive employees.
- [ ] Show each employee's weekly off and joining date.
- [ ] Edit optional HR profile fields only through owner-authorized server actions.
- [ ] Never expose full bank account credentials, Aadhaar or PAN scans in this module.

## Shift setup
- [ ] Create, edit, deactivate shift definitions.
- [ ] Support shifts that cross midnight.
- [ ] Support 12-hour shifts without hard-coding start/end times.
- [ ] Configure break duration and night-shift flag.

## Daily attendance
- [ ] Select date, shift and employee/team.
- [ ] Enter Present, Absent, Weekly Off, Holiday, Leave or Half Day.
- [ ] Capture check-in and check-out as timestamps, including next-day checkout.
- [ ] Calculate worked duration from timestamps and configured breaks.
- [ ] Record overtime separately from approved overtime.
- [ ] Prevent duplicate employee/date/shift entries, including rows with no shift selected.
- [ ] Validate check-out is not earlier than check-in.
- [ ] Require a reason for corrections after the attendance day is closed.

## Approval and audit
- [ ] Only authorized owner/admin can approve overtime.
- [ ] Approved overtime cannot exceed recorded overtime without an override reason.
- [ ] Every insert, update and delete is written to attendance_audit_log.
- [ ] Audit history is not editable by normal application users.
- [ ] UI writes remain disabled until server-side authorization and RLS policies are tested.

## Payroll readiness
- [ ] Monthly employee-wise present/absent/weekly-off/holiday/leave/half-day totals.
- [ ] Recorded and approved overtime totals are separate.
- [ ] Export is reproducible for a selected payroll month.
- [ ] Attendance corrections after payroll lock require an explicit reopen process.

## Release gate
- [ ] Apply migration only to isolated development database.
- [ ] Test with owner, unauthorized user and unauthenticated session.
- [ ] Confirm existing leave tables and data remain unchanged.
- [ ] Obtain backup and review before production migration.
