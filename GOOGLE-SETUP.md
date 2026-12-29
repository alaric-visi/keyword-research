# Connecting Google Search Console

Until you do this, My site offers Bing only and everything else works as before. Steps 1 and 2 have to be done by you, because they involve your Google account, Google's terms and secret values.

These steps are for **your own use**. Opening the app to other people needs a separate Google project; see the end.

## 1. Set up the Google side

1. Open Google's [guide to personal use](https://support.google.com/cloud/answer/15544987) and follow its link to the **Personal mode onboarding page**. Sign in with the Google account that can see your sites in Search Console, because a Personal project only works for the account that made it.
2. For the application type, choose **Web application**.
3. Under authorised redirect URIs, add the return address for each place you'll use the app. They must match exactly:

   ```
   http://localhost:8765/api/keyword-research/google/callback
   https://keyword-research.mikehiggins.me.uk/api/keyword-research/google/callback
   ```

4. Accept the terms if you agree with them, and continue. **Copy the client ID and client secret now.** Google shows the full secret only once.
5. In the same project, open **APIs & Services → Library**, search for **Google Search Console API** and turn it on.

I haven't been able to confirm that a Personal project accepts this type of client for Search Console; Google's guide says it does for web applications in general. If it refuses, make an **External** project instead and add yourself as a test user. Connections made that way end after 7 days.

## 2. Add the settings

| Setting | What to put |
|---|---|
| `GOOGLE_CLIENT_ID` | From step 1 |
| `GOOGLE_CLIENT_SECRET` | From step 1 |
| `SESSION_KEY` | A random key that encrypts the sign-in cookie. Make one with the command below |
| `ALLOWED_EMAILS` | The Google accounts that may connect, separated by commas. `*` means anyone |
| `SITE_URL` | The app's address: `http://localhost:8765` on your computer. On Netlify, leave it out if the main address is already right |

```bash
openssl rand -base64 32
```

All of them are needed, apart from `SITE_URL` on Netlify. If one is missing or wrong, Google stays off and the server's log says which.

**On your computer**, put them in a file called `.env` in this folder, one per line, such as `SITE_URL=http://localhost:8765`. Git already ignores that file. Then build and start the server:

```bash
npm run build
```

```bash
npm start
```

Open `http://localhost:8765`, not `127.0.0.1`. For `npm run dev`, use port 5173 in both `SITE_URL` and the return address.

**On Netlify**, add them as environment variables, mark the secret and the key as secret values, and deploy again. Use a different `SESSION_KEY` there.

## 3. Check it with your own site

1. Open **My site**, choose **Google** and press **Connect Google**. Leave the Search Console box ticked on Google's page.
2. Choose a site and press **Show report**.
3. In Search Console, open the Performance report for the same site, with the search type set to Web and the same dates as shown under the headline. Clicks and impressions should match.
4. Try **Pages** and **Competing pages**.
5. Press **Disconnect**, then check that the app has gone from [your Google account's connections](https://myaccount.google.com/connections).

## If something goes wrong

| What you see | What to check |
|---|---|
| No choice of Google on My site | A setting is missing. Look for "Google Search Console is off" in the server's log |
| Google says `redirect_uri_mismatch` | The return address in step 1 must match `SITE_URL` exactly |
| "Google couldn't complete the sign-in" | The log shows Google's reason. `invalid_client` means the ID or secret is wrong |
| "That Google account isn't on this site's list" | Add it to `ALLOWED_EMAILS` |
| "The Search Console API is turned off" | Step 1, part 5. It can take a few minutes to start working |

Changing `SESSION_KEY` disconnects every browser. Do that if it may have leaked.

## Try it first without a Google account

The tests use a pretend Google with made-up sites, and you can use it too. Start it, then start the app in a second terminal:

```bash
node tests/support/pretend-google.mjs
```

```bash
PORT=8770 SITE_URL=http://localhost:8770 GOOGLE_TEST_URL=http://localhost:18766 GOOGLE_CLIENT_ID=test-client GOOGLE_CLIENT_SECRET=test-secret ALLOWED_EMAILS=owner@example.com SESSION_KEY=$(openssl rand -base64 32) npm start
```

Then open `http://localhost:8770`. The server only accepts a pretend Google when `SITE_URL` is this computer.

## Before opening it to other people

- Make a second Google project, because a Personal one can't be converted.
- Publish a home page and a privacy policy on the same domain, and confirm that you own the domain. The policy must say that looking up a Google search sends it to seodata.dev.
- Check in Google's console whether the Search Console permission counts as "sensitive", which decides how much review is needed.
- Set `ALLOWED_EMAILS` to `*`.
