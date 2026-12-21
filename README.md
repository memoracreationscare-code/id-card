# ID Card Studio

ID card maker: templates, editor, bulk generation, PDF/PNG/JPG export, Firebase login and save.
Live: https://memoracreationscare-code.github.io/id-card/

## Code
- `src/` source files; `vendor/` pdf-lib and JSZip
- `index.html` is generated. Do not edit it by hand: run `python3 build.py`

## Deploy
GitHub Pages serves `index.html` from the `main` branch.

## Firebase setup
1. Authentication: enable Email/Password.
2. Firestore: create the database, then publish `firestore.rules` in the Rules tab.
3. Web config is in `src/cloud.js` (public by design; the rules protect the data). Never commit service account keys.
5. Google login: enable the Google provider in Authentication.
6. Admin: in Firestore create collection `admins`, document id = your User UID (Authentication > Users), with any field.
