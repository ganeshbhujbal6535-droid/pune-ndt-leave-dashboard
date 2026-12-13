# RT Reports & QC — Preview Specification

## Report header
- RT Job Number and Report Number (draft entry only)
- Report Date
- Customer, Site/Plant, Drawing Number, Component/Item
- Weld/Joint Number, Material/Grade, Thickness and Pipe OD

## Examination details
- Examination code and acceptance standard / edition
- Technique: SWSI, DWSI, DWDI, Panoramic or Other
- Source: Ir-192, Se-75, Co-60, X-ray or Other
- Source activity, SFD, film type, IQI type/size and placement
- Density minimum/maximum, sensitivity/wire visibility, exposure time
- Interpreter name and qualification

## Film-wise interpretation
- Film/cassette ID and density
- Film quality
- Defect/indication, location/distance
- Disposition: Pending Review, Accept, Reject, Repair/Reshoot, Not Interpretable

## Overall result and QC
- Primary defect/indication, location, length
- Overall result and remarks/QC comments
- Multiple film entries per report

## Compliance boundaries
- The preview captures values; it does not determine code compliance or automatically accept/reject welds.
- Acceptance standard and edition must come from the approved project specification / inspection procedure.
- IQI selection, density range, sensitivity, technique and interpretation require qualified personnel review.
- No generic acceptance criteria are hard-coded because requirements differ by construction code, edition, project specification and examination technique.

## Current limitations
- Report drafts exist only in browser memory and are lost on refresh.
- No permanent database ledger, job linkage, report PDF, film image upload, reviewer workflow, electronic signature or audit history.
- No production database writes or migrations have been made.

## Release gates
1. Implement owner-authorized server actions and permanent RT report/film tables in isolated development DB.
2. Link report entries to RT job and customer/site masters.
3. Add controlled report numbering, revision history, review/approval and audit trail.
4. Add film image attachments and controlled access.
5. Build printable PDF report matching the company's approved report format.
6. Verify all code references and acceptance criteria against the current licensed code editions and approved project procedures before operational use.
