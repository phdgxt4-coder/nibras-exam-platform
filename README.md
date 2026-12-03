# نبراس - منصة الامتحانات والمراجعة

Static site (no build step). Open `index.html` through any web server.

Roles: admin, teacher (needs admin approval), student, parent (links by student code).
Features: exams (timer, shuffle, auto-grade, manual essay grading), question bank, video + summary lessons,
practice quizzes, spaced-repetition flashcards, progress, parent view, notifications, admin reports, CSV student import.

Data layer (`js/db.js`) is localStorage demo mode. Next step: Firebase adapter (Auth + Firestore, Spark plan) + Firestore rules.
Tests: `npm i puppeteer-core && python3 -m http.server 8099 & node test/e2e.mjs`
