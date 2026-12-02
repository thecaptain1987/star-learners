# Star Learners ⭐

A fun, installable quiz app for primary-school children (Year 1 and Year 4 to start), built around the English National Curriculum, with a family leaderboard.

- **Who's playing?** Each child has their own profile, avatar and school year.
- **Quiz packs** by subject: maths (questions generated fresh every game), English, science, history, geography.
- **Daily mix**, **60-second blitz** and **My spellings** (grown-ups type in the weekly spelling list).
- **Points, stars, streaks** and a weekly family leaderboard that resets every Monday.
- **Read aloud** option for younger children.
- Works offline once opened; scores are stored on the device.

## Adding this half-term's school topics
Add a pack with `source: 'school'` to the top of `questions.js` — it appears under "🏫 From school".

Plain HTML/CSS/JS, no build step. Hosted on GitHub Pages from `main`.
When changing `app.js`, `style.css` or `questions.js`, bump the `?v=` numbers in `index.html` and `sw.js`.

## Sharing between tablets
Children and scores sync through Firebase Firestore (project `star-learners-f4bfd`, London, free Spark plan)
using the REST API in `sync.js`. Each family is `families/{STAR-XXXX-XXXX-XXXX}/kids/{kidId}`.
The Firebase web API key in `sync.js` is public by design; the Firestore rules only allow reading/writing
inside a family path that matches the code format, with a fixed document shape and size limit.
