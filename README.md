# Writer Portal

Independent baseball writing desk for mlbwriterportal.cloud. Plain HTML, CSS and JavaScript, no build step, hosted on GitHub Pages.

- Scores, roster moves, standings and stats load in the browser from the public MLB stats feed.
- `worker/` is the sign-in and draft storage service, a Cloudflare Worker named `writer-portal-login`. The email and password are Cloudflare secrets (`LOGIN_EMAIL`, `LOGIN_PASSWORD`).
- Nothing private belongs in this repo: it is public.
- Landing photo: "Crowd watching baseball" by Nick Jio, CC0, from Wikimedia Commons.

Not affiliated with Major League Baseball.
