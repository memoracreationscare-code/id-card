# Project status (21 Dec 2026)

## Current phase
Features added. Next: publish new rules in Firebase and test on the live project.

## Completed
- 64 templates: 32 front+back and 32 one-side (including 6 hospital designs with address and mobile number in header), with search, category filter and sort
- Editor: separate movable elements, custom text/image/box, rotate, layers, lock, zoom, undo/redo, autosave, field renaming
- PDF (CR80), A4 sheet, PNG/JPG at 600 DPI
- Excel/CSV bulk with row validation (bad rows skipped)
- Email and Google login, verification email, password reset, data export, account deletion
- Opt-in QR verification page (shows small photo) with revoke and expiry
- Admin panel: counts, block users, add/edit/delete own templates, announcement, contact email, display prices
- Features, Pricing, About, Contact, Help, FAQ, Privacy, Terms pages

## Tested
Headless Chromium with a stand-in for the Firebase SDK.

## Not tested
Real Firebase project, `firestore.rules`, real Google popup and emails, printer, phones, other browsers.

## Not built
- Payments and plan limits (needs a payment provider)
- Server functions and rate limiting (needs Firebase Blaze plan)
- Group/ungroup, CR79 and custom card sizes, background worker for bulk, testimonials

## Known issues
- Admin counts are reported by each user's browser, so they can be inaccurate
- Blocking stops a user's new writes; their login and existing public records remain
- Privacy Policy and Terms are plain drafts, not reviewed by a lawyer
