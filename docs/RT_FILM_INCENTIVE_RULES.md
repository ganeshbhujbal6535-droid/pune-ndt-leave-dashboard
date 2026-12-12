# RT Film Incentive Rules — Pune NDT Services

## Approved calculation rules
1. Single operator: ₹10 per film from the first film.
2. Two-person team: no incentive for the first 60 films. For every film above 60, each team member receives ₹7 per film (₹14 total team incentive per eligible film).

## Formula
- Single operator: total films × ₹10.
- Two-person team: max(total films − 60, 0) × ₹7 per person.
- Two-person team total: max(total films − 60, 0) × ₹14.

## Examples
| Team | Films | Eligible films | Per-person incentive | Total team incentive |
|---|---:|---:|---:|---:|
| Single | 50 | 50 | ₹500 | ₹500 |
| Single | 60 | 60 | ₹600 | ₹600 |
| Two-person | 60 | 0 | ₹0 | ₹0 |
| Two-person | 70 | 10 | ₹70 | ₹140 |
| Two-person | 100 | 40 | ₹280 | ₹560 |

## UI behaviour
- Select RT date, job/report number, customer/site, team type, operator(s), and total films.
- A two-person team must contain two different active employees.
- Show eligible film count, per-person incentive, and total team amount before adding a draft.
- Draft register is temporary in-browser state only. It is not persisted, approved, or included in payroll.

## Not yet implemented
- Permanent incentive ledger and owner approval.
- Effective-date rate versioning and historical rate locking.
- Duplicate prevention across job/report numbers.
- Payroll export/integration.
- Server-side validation and authorization.

## Safety
Do not apply schema changes to production to activate this module. Complete the isolated development database and owner-authorized server action first.
