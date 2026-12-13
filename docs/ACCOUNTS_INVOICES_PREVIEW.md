# Accounts & Invoices — Preview Specification

## Current draft workspace
Supports Quotation, Proforma Invoice and Tax Invoice draft types; manual document number/date/due date; customer name, GSTIN text and place of supply; multiple description/quantity/rate lines; single GST percentage preview; manually entered TDS percentage and base; payment received; balance preview; temporary draft register.

## Formulas
- Line amount = quantity × rate.
- Taxable value = sum of line amounts.
- GST preview = taxable value × entered GST percentage.
- Invoice total = taxable value + GST preview.
- TDS preview = selected base (taxable value or invoice total) × manually entered TDS percentage.
- Balance = invoice total − TDS preview − payment received.

## Limitations
- Drafts exist only in browser memory and are cleared on refresh.
- No server-side numbering, customer database, approval, invoice issue, PDF, ledger, payment allocation or audit history.
- GST is a single-rate estimate only; CGST/SGST/IGST split and tax compliance validation are not implemented.
- TDS defaults to zero and is manually configurable. Correct section, rate, base and applicability must be confirmed for each transaction with the company's tax professional.
- No production database writes or migrations have been made.

## Release gates
1. Build customer master with verified legal name, billing/shipping addresses, GSTIN and credit terms.
2. Implement place-of-supply based CGST/SGST/IGST calculations and invoice statutory fields.
3. Implement owner-authorized backend actions, sequential numbering, audit log and immutable issued invoices.
4. Implement quotation → proforma → tax invoice conversion, credit/debit notes, receipts, outstanding ageing and ledger.
5. Validate templates and tax logic with the company's accountant; test in isolated development database before production.
