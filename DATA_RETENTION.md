# Data Retention Runbook

Navigate Design Studio deliberately does not impose an automatic research or evaluation retention schedule. The project owner must document and apply Roseman’s approved schedule before live collection begins.

## Before collection

1. Record the approved retention period and responsible data steward.
2. Confirm whether Google Sheets export is enabled and uses the same schedule.
3. Confirm the Sheets receiver handles `journey_session_delete` tombstones.
4. Restrict D1 and Sheets access to approved project personnel.

## Manual purge

The parameterized statements in `worker/maintenance/purge-before.sql` delete records older than an approved ISO-8601 cutoff. Test the cutoff against a D1 backup or staging database first. Run all statements inside a transaction, inspect row counts, and apply an equivalent purge to any delivered Sheets copy.

Session expiry prevents resume after 30 days but does not itself delete evaluation records.
