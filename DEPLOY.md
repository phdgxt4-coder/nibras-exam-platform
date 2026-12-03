# نشر نبراس مع Firebase (الخطة المجانية Spark)

Manual steps (Firebase Console, a few minutes). Nothing here needs a bank card.

1. Create a Firebase project. Add a Web app. Copy its config into `js/firebase-config.js` (apiKey, authDomain, projectId, appId). Keep `emulator: false`.
2. Authentication > Sign-in method > enable Email/Password.
3. Firestore Database > Create database (production mode). Then Rules > paste `firestore.rules` > Publish.
4. First admin: register a normal account on the site (as student), then in Firestore open `users/<that uid>` and change `role` to `admin` (and delete `gradeId`/`code` fields). Log out and in. Only the Console can create admins; the rules block it from the site.
5. Authentication > Settings > Authorized domains: add the site domain (e.g. `<user>.github.io`).
6. Admin adds grades and subjects, approves teachers.

Known limits on the free plan (no Cloud Functions):
- Exam answers are readable by students of that grade through the browser dev tools, and scoring happens in the browser. Fine for classroom revision and low-stakes tests, not for high-stakes exams.
- No email verification or password reset email flow yet (Firebase can send them; UI not built).
- Videos are links (YouTube / mp4 URL), no file upload.
- Deleting a user in the admin page removes the profile only; the Auth account stays but cannot sign in to the app.

Tests: `npm i`, then `npm run test:rules` (56 rules checks) and `npm run test:cloud` (full UI flow on the emulators). Needs Java 11+.
