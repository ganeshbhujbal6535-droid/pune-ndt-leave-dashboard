# Inventory & Equipment — Preview Specification

## Inventory item master
- Item name and unique item code.
- Categories: RT Film, Radiography Chemical, PPE, Survey Meter, TLD / Dosimeter, Calibration Equipment, Source / Radiation Safety Record, Other.
- Unit, opening stock, reorder level, store/location.
- Expiry/valid-until date, calibration due date, serial/asset number and supplier/calibration agency.

## Stock movements
- Receipt and Issue draft transactions.
- Quantity, transaction date, employee (for issue), RT job/reference and remarks.
- Issue validation prevents quantity exceeding currently calculated draft stock.
- Current balance = opening stock + receipts − issues.
- Low stock and expiry/calibration watch summaries.

## Safety and compliance boundaries
- Source, TLD and survey-meter entries are administrative traceability fields only.
- This preview does not authorize source handling, exposure, transport, storage or regulatory activity.
- Calibration/validity dates are reminders only; verify certificates and authorized status before equipment use.

## Current limitations
- Item master and movements are browser-memory drafts only and are lost on refresh.
- No database writes, approval, lot/batch traceability, supplier PO, stock valuation, physical stocktake, secure attachments or audit log.
- Issue/return reconciliation and RT-job film linkage are pending.
- No production database changes have been made.

## Release requirements
1. Add permanent owner-authorized item, batch/lot, receipt, issue, return and stock-adjustment ledgers.
2. Add audit trail, duplicate prevention, server-side stock validation and owner approval.
3. Link film issue/return to RT jobs, employee/team and incentives.
4. Add calibration certificates, expiry reminders, out-of-service controls and secure document storage.
5. Add TLD issue/return and dose-report attachment tracking; keep source-related controls subject to applicable authorization and approved radiation-safety procedures.
6. Test on isolated development database before production rollout.
