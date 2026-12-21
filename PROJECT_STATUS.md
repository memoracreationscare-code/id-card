# Project status (21 Dec 2026)

## Current phase
Editor upgrade done. Next: confirm cloud save on the live Firebase project.

## Completed
- 10 templates, front and back, live preview
- Every text field, photo and logo moves and resizes on its own
- Custom text, image and box; rotate, opacity, colour, size, layers, lock, duplicate, delete
- Undo/redo, keyboard shortcuts, centre guides, autosave with status
- PDF (CR80), A4 sheet, PNG/JPG at 600 DPI with print size stored in the file
- Excel/CSV bulk with column mapping, photos, PDF and ZIP
- Email signup, login, password reset, per-user Firestore save

## Tested
Headless Chromium: editor, export dimensions, bulk, local save, mobile width.
Login and cloud save: tested against a stand-in for the Firebase SDK only.

## Not tested
Real Firebase project, real printer, real phones, other browsers.

## Pending
- Admin panel, pricing/payments, Google login, email verification, account deletion
- Public verification page for QR, Privacy Policy and Terms
- Group/ungroup, zoom, custom card sizes, renaming fields
- More templates and template search; bulk row validation and background processing

## Known issues
- Bulk cards are saved only with the "My Cards mein save" button
- Bulk generation runs on the main thread; large batches can make the page slow
- Download history stays in the browser
