# Privacy and Data Boundaries

## Contributor mode

Contributor mode begins only after a student checks the explicit data notice and enters a valid workshop access code. The service stores:

- a random Participant ID;
- a hashed resume token and 30-day operational session expiry;
- module and journey progress;
- allowlisted navigation, phase, resource, and completion events;
- optional reflections the student chooses to answer or skip;
- consent notice version and timestamp.

The application does not request names, email addresses, grades, course submissions, survey profiles, or protected health information. Reflection fields remind participants not to include patient information or other sensitive details.

## View-only mode

The access-code validation request does not create a D1 participant record. After validation, view-only mode creates no Participant ID, does not write journey state to localStorage, disables response entry, and does not send application interaction events.

Normal network infrastructure may still process connection metadata such as an IP address. This application does not copy that metadata into D1 records.

## Participant controls

- **Reset this device** clears only the Navigate Design Studio browser key. It does not remove previously submitted service records.
- **Delete my contribution** deletes the session and associated D1 records and sends a deletion tombstone through the configured Sheets outbox. The downstream Sheets integration must be configured to honor that tombstone.

This document describes application behavior, not an institutional research-consent determination. Replace or approve the notice language before use if institutional review requires different wording.
