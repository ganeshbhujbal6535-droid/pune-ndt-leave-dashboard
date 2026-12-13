# Pune NDT Services ERP — Operational Requirements
Updated: 2026-12-13
Target users: 1 Owner, up to 15 Employees
Timezone: Asia/Kolkata; currency: INR

This document records the owner's stated real operating workflow. It is the acceptance baseline for ERP changes. Do not mark a module complete until its UI, backend validation, database migration, and end-to-end tests are verified.

## 1. Shifts and attendance
- Owner account plus employee master for 15 employees.
- Day shift: 12 hours, 09:00–21:00.
- Night shift: 12 hours, 21:00–09:00 (crosses midnight).
- General shift: 8 hours, 09:30–18:00.
- Employee IN/OUT through WhatsApp; capture date/time, employee, location/GPS and total exposure at OUT.
- OUT must not be accepted until total exposure is entered.
- Owner should be able to see live IN/OUT and daily exposure records.
- Retain a manual/admin correction route with audit trail.

## 2. Work Program (printable)
Each work program must support:
- Operator(s) assigned; choose Single Operator or Team (2 or more) for the program.
- Equipment serial number and activity.
- One or multiple customer/company names on the same program.
- Film size and planned quantity by company/line (examples: 3x5 = 19, 4x5 = 12, 3x15 = 50).
- Mark work complete and enter actual exposed film quantities by company and film size.
- Printable work program with operator name(s), equipment serial no., activity, company names, film sizes and quantities, and completion/exposed-film entry.
- Program assignment must be the source for single/team incentive attribution and later reshoot attribution.

## 3. Film inventory and consumption
- Film stock is maintained by film size and packet; one packet of 12x15 contains 100 sheets (allow pack size to be configured for other sizes).
- When Owner records exposed/consumed films against a completed work program, deduct the actual quantity automatically from atomic/film stock.
- Block or warn on insufficient stock; record stock ledger movement, work program, operator/team, date and owner audit details.
- Company-wise film consumption report, broken down by size and quantity.

## 4. Incentives
- Team mode (2 or more operators): no incentive on the first 60 films; for every film above 60, ₹7 per film per operator.
- Single-operator mode: ₹10 per film from the first film.
- Work Program's Single/Team selection determines the applicable rule and operator allocation.
- Owner can review/override incentive amounts with reason and audit history.
- Show calculations by work program, employee, and payroll month. Confirm the threshold aggregation period before production payroll; do not silently assume it.

## 5. Developing / dark room
- Dark-room technician role and developing-film register.
- Developing incentive after 300 films, subject to Owner-defined rule/approval.
- Track developer, fixer and replenisher chemical stock, receipts, usage, balance and low-stock alerts.
- Provide chemical handling / SOP reference area.
- Chemical incentive threshold/rate must be configurable by Owner.

## 6. RT reports and reshoots
- RT report formats: EN, U-Stamp, IBR, Non-U Stamp and N-IBR.
- Report format is selected per customer/company/job; keep the common Pune NDT Services letterhead, while fields and film tables follow the selected approved sample.
- Company-wise report and film register must retain film size, quantity, report number, job/work-program link, operator/team and result.
- Identify reshoot films from company-wise reports and link them back to the originating work program and assigned operator/team.
- Monthly reshoot allowance: 2% of an employee's total exposure. Count only reshoots exceeding the 2% allowance. Example: 100 exposure -> allowance 2; 1 reshoot -> 0 deductible; 3 reshoots -> 1 deductible.
- Deduct chargeable reshoot films/cost from the relevant employee salary, with a traceable calculation and owner review. The cost per film must be configured/derived from the approved customer quotation or other owner-approved source; no invented rate.

## 7. Payroll and salary
Employee-wise monthly salary calculation must support:
- Basic salary, allowance, other allowance, breakfast.
- Leave taken, leave balance, absent days.
- Advance taken, monthly advance deduction and remaining advance balance.
- Reshoot films and reshoot deduction; other deductions/cutting.
- Team incentive, single-operator incentive and bonus incentive.
- Salary calculation preview, owner approval, paid/unpaid status and payment date/reference.
- Advance: store principal, start month and number of instalments; auto-calculate monthly deduction and outstanding balance; support early/extra recovery by Owner.
- Employee-wise total salary/payment sheet for bank/cash payment.
- Printable salary slip for each employee and month.
- Preserve monthly payroll snapshots so later edits do not silently change a paid salary.

## 8. Leave
- Employee applies through WhatsApp.
- Owner receives notification and can Approve, Reject or Review/hold.
- Keep request status, dates, leave type, reason, decision and audit trail.
- Existing leave entitlement/settings should remain configurable; do not overwrite existing balances during feature work.

## 9. Vehicle expenses
- Expense tracking for up to 5 vehicles.
- Track vehicle, date, expense type (petrol, maintenance, other), amount, odometer if provided, vendor, receipt/reference and notes.
- Vehicle-wise and monthly totals.

## 10. Cash book and office expenses
- Daily cash expenses with date, category, description, amount, paid-to and receipt/reference.
- Cash withdrawals recorded separately as cash-in movements.
- Track payments such as room rent, electricity/light bill, stationery and other office expenses.
- Daily cash balance = opening cash + withdrawals/receipts - expenses; provide daily/monthly printable ledger and owner correction audit trail.

## 11. Owner controls and reports
- Owner-only access to payroll, employee data, financials, stock adjustments, approvals and overrides.
- Reports: attendance/exposure, work programs, company-wise film consumption, stock ledger, incentives, developing, reshoots, payroll, advances, vehicle expenses and cash book.
- Manual entry/import/correction options where practical, with audit history.
- All calculations should be reproducible and traceable to source records.

## Implementation and release gates
- Build on the existing GitHub development branch and current Supabase/Vercel projects; do not create a new Vercel account or deploy prematurely.
- For each feature: UI + backend authorization/validation + database migration + test.
- Preserve existing data. Apply migrations and deploy Edge Functions before frontend release where required.
- Do not call any item "complete" until verified end-to-end in the live-like preview environment.
- Deployment remains scheduled for the owner's chosen date after the full audit and acceptance testing.
