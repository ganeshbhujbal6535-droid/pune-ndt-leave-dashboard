# Customers & Sites — Preview Specification

## Customer master fields
- Legal name, customer code, GSTIN, optional PAN.
- Contact person, mobile, email.
- State, billing address, credit period and customer status (Active / Inactive / On Hold).
- Notes.

## Site / plant master
- Multiple sites per customer.
- Site name, full address, site contact, mobile and notes.
- Selected customer context displays its linked site drafts.

## Current preview controls
- Customer code duplicate check within the current browser session.
- GSTIN format check when a value is entered.
- Search/filter customer drafts by name, code, GSTIN, contact and status.
- Draft-only site association to selected customer.

## Limitations
- Customer and site records exist in browser memory only and are lost on refresh.
- GSTIN check validates only a basic format, not GST portal registration or legal identity.
- No permanent database writes, audit trail, edit/merge, PO document upload, multiple GST registrations, credit-limit approval or customer ledger.
- No production database changes.

## Release requirements
1. Permanent customer and site tables with owner-only server-side actions and audit trail.
2. Server-side duplicate validation and secure role enforcement.
3. Link customer/site records to RT jobs, quotations, invoices, payments and ageing reports.
4. Add PO history, credit limit and document attachment workflow.
5. Test with isolated development database before production rollout.
