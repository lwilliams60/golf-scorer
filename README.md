# Golf Scorer

Scores, stats and side games for golf groups of 2 to 32. Installable web app (add to home screen on iPhone or Android).

- Formats: Stroke play, Stableford, Match play, Better ball, Skins, Nassau, Texas scramble, Six Point, Wolf, Snake
- WHS handicaps (course handicap from slope and rating, allowances per format)
- One scorer per group or everyone scores themselves; personal stats entered by each player
- Live sync between phones via Supabase; works offline and catches up when signal returns
- Accounts with Apple, Google or email code sign-in (Supabase Auth)
- Money games with a settle-up screen

## Run locally

    npm install
    npm run dev      # app
    npm test         # scoring engine tests

Without Supabase settings the app runs in test mode (rounds saved on one device only).

## Live sync

1. Create a Supabase project and run `supabase/schema.sql` in its SQL editor.
2. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (see `.env.example`) in Vercel or `.env.local`.

## Accounts

Players sign in with Apple, Google or a 6-digit code sent to their email (and optionally a text message). Supabase Auth
handles it, so the app never sees or stores a password. Once accounts are on, a round can only be read or changed by
players who have joined it with its code, and nobody can list other people's rounds.

1. **Email codes.** Supabase > Authentication > Emails:
   - SMTP Settings: connect a sender such as [Resend](https://resend.com) (Supabase's built-in sender only mails your own team).
   - Templates > Magic Link: include `{{ .Token }}` so the email shows the 6-digit code, e.g.
     `<h2>Your Golf Scorer code</h2><p>{{ .Token }}</p><p>It expires in 1 hour.</p>`
   - Sign In / Providers > Email: keep "Email OTP Length" at 6.
2. **Google.** Create an OAuth client (Web) in Google Cloud Console with redirect URI
   `https://<project>.supabase.co/auth/v1/callback`, then paste its ID and secret into Supabase > Sign In / Providers > Google.
3. **Apple** (needs an Apple Developer account). Create a Services ID with the same callback URL and a Sign in with Apple
   key, then fill in Supabase > Sign In / Providers > Apple. The secret it generates lasts 6 months, so set a reminder.
4. Supabase > Authentication > URL Configuration: set Site URL to the app's address and add it (plus
   `http://localhost:5173`) to Redirect URLs.
5. Set `VITE_SIGNIN=email,google,apple` in Vercel (and `.env.local`), leaving out any you haven't set up, and redeploy.
6. Run `supabase/auth.sql` in the SQL editor. This locks rounds to signed-in players who joined them, and shared courses to the player who added them.
   Projects that ran it before December 2026 need `supabase/library.sql` once for the shared courses part.

Coach links keep working without an account. Players can delete their account from Your details.

## Shot videos

Tap the camera beside a player's score to record up to 30 seconds, take a photo or pick from the camera roll. Clips are
tagged with the player, hole and score, and show in the Moments tab, on the leaderboard and on each player's scorecard.

- Run `supabase/clips.sql` once, after `auth.sql`, **before** deploying. It adds a private store that only players who
  joined the round can open. Without accounts (`VITE_SIGNIN`) the camera and Moments tab stay hidden.
- Phones shrink each video to 720p MP4 (up to about 8 MB for 30 seconds) before sending. Clips wait on the phone when
  there's no signal and send when it returns.
- Supabase's free plan holds about 130 full-length clips. Clips are kept until someone removes them.
- In test mode clips stay on one device.

## Swing review

Practice > Swing review reads a down-the-line or face-on video on the phone, finds P1 to P10, lets the player correct
them, then sends those ten stills, about 20 smaller timed ones that show the movement, and their launch monitor and course numbers to `api/swing.ts` for one priority and a drill.

- Two swings can be compared, a good strike against a poor one. Both go in one request.
- Turning speed isn't measured: body tracking wasn't steady enough through impact when tried on real clips.
- Body tracking is MediaPipe Pose Landmarker (Apache 2.0). The model is in `src/assets`, and both it and the tracking code are
  served by the app and loaded only when a swing is added.
- `@mediapipe/tasks-vision` is pinned to 0.10.35 on purpose: versions 1.0.0 and later report usage to Google.
- What the coach counts as good or needing work at each position is written down in `src/engine/swingChecks.ts`. Change it there.
- Needs `ANTHROPIC_API_KEY` in Vercel, like the practice coach. With accounts on, only signed-in players can use any of the AI features.

## Course search

New round searches every course saved in the app (the shared `library` entries in Supabase). If a course isn't there,
"Search all UK courses" calls `api/courses.ts`, a Vercel function that queries the UK Golf Course Data API with
`GOLF_API_KEY` (set in Vercel for Production and Preview; it never reaches the browser). Each added course is checked
against the club card, then saved to the library for everyone. Results are cached by Vercel for 30 days to save requests.
