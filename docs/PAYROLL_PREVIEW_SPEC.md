# Payroll & Payslip — Preview Specification

## Current calculator
- Select active employee and salary month.
- Enter monthly fixed salary, payable days, paid days, overtime hours, overtime rate, approved incentive, advance recovery and other deductions.
- Earned fixed salary = monthly fixed salary × min(paid days, payable days) ÷ payable days.
- Overtime = overtime hours × entered hourly rate.
- Gross earnings = earned fixed salary + overtime + approved incentive.
- Total deductions = advance recovery + other deductions.
- Net pay = gross earnings − total deductions.

## Explicit limitations
- Salary amounts and statutory applicability were not supplied as approved company policy; values are entered by the owner/operator for each draft.
- PF, ESI, Professional Tax, TDS and other statutory calculations are not automated.
- Attendance and incentive values are not yet fetched or reconciled automatically.
- Drafts are held in browser memory only; refresh clears them.
- No PDF generation, approval workflow, payroll ledger, bank export or payslip distribution yet.

## Release requirements
1. Confirm salary components and employee-wise salary master.
2. Confirm payable-day and weekly-off rules, paid leave and half-day treatment.
3. Confirm OT eligibility, thresholds, rates and approval.
4. Confirm statutory applicability and current rates with payroll/accounting professional.
5. Add owner-authorized server-side payroll actions, audit trail and immutable monthly payroll snapshots.
6. Test on isolated development database before any production rollout.
