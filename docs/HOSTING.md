# Put Ember online for free

This takes about 15 minutes. You'll end up with a link like `https://moto-xxxx.onrender.com` that you can send to friends.

You need three free accounts:

| What | Why | Where |
|---|---|---|
| **Trakt** | Movie & show catalogs, people, calendar | trakt.tv |
| **Turso** | Keeps Friends accounts safe, even when the server restarts | turso.tech |
| **Render** | Runs Ember on the internet | render.com |

---

## Step 1: Your Trakt Client ID

1. Sign in at **https://trakt.tv**.
2. Open **https://trakt.tv/oauth/applications/new**.
3. Fill in **Name**: `Ember`, and **Redirect uri**: `urn:ietf:wg:oauth:2.0:oob`. Leave the rest empty.
4. Click **Save App**.
5. On the next page, copy the **Client ID** (the first long code). Keep it for Step 3.

> Only the **Client ID** is needed. Never share the **Client Secret**.

## Step 2: A free Turso database (so accounts are never lost)

1. Go to **https://app.turso.tech** and click **Sign up with GitHub**. Use your SydneyWamalwa account.
2. Click **Create Database**.
   * **Name**: `moto`
   * **Location**: pick one in **Europe** (e.g. Frankfurt or Ireland), close to the Render server (Frankfurt).
   * Click **Create Database**.
3. On the database page, copy the **URL**. It starts with `libsql://` and looks like `libsql://moto-sydneywamalwa.turso.io`.
4. Click **Create Token** (sometimes under **Connect** or **Generate Token**). Choose **No expiration** and **Read & Write**, then copy the token. It's a very long code starting with `ey…`.

> Keep the token private. It's the password to your database.

## Step 3: Deploy on Render

1. Open **https://render.com/deploy?repo=https://github.com/SydneyWamalwa/moto**, or click the **Deploy to Render** button in the README.
2. Click **Sign in with GitHub** and allow Render to see the `moto` repository. The free plan doesn't need a card.
3. Render shows the **moto** service and asks for these values. Paste them in:

   | Field | Paste |
   |---|---|
   | `TRAKT_CLIENT_ID` | the Client ID from Step 1 |
   | `TURSO_DATABASE_URL` | the `libsql://…` URL from Step 2 |
   | `TURSO_AUTH_TOKEN` | the token from Step 2 |
   | `OMDB_API_KEY` | *optional* (see below). Leave empty for now. |

4. Click **Apply** (or **Deploy Blueprint**). The first build takes about 5–10 minutes.
5. When the status shows **Live**, open the link at the top of the page (`https://moto-xxxx.onrender.com`).
6. To check it worked, open **Settings** in Ember. Under *Streaming server* it should say **catalogs by Trakt**, and the Home page should show **Made in Africa** and **Series on Netflix / Showmax** rows.

**Changing a key later:** in Render, open the **moto** service → **Environment**, edit or add the value, then click **Save, rebuild, and deploy**.

## Step 4 (optional): IMDb & Rotten Tomatoes ratings

1. Go to **https://www.omdbapi.com/apikey.aspx**, choose **FREE**, and enter your email.
2. Click the activation link in the email. The key arrives in that email.
3. In Render, open **moto** → **Environment** → add `OMDB_API_KEY` → **Save, rebuild, and deploy**.

## Step 5: Share it

* Send friends the link. It works in any browser on phones, tablets and computers.
* On a phone, open the link, then:
  * **Android (Chrome):** menu ⋮ → **Add to Home screen**
  * **iPhone (Safari):** Share → **Add to Home Screen**

  Ember then opens like an app, with the Ember icon.
* Each person taps **Friends** → **Create account** to follow each other.

## Good to know

* **Sleeping:** on the free plan the server sleeps after 15 minutes with no visitors. The next visit takes about a minute to wake it up. Everything is still there afterwards.
* **Accounts:** stored in your Turso database, so they're kept through restarts and redeploys. Profiles, watchlists, history and Replay are saved on each person's own device.
* **Torrents:** free hosting has limited bandwidth and may limit peer-to-peer traffic. Live TV, browsing, Friends and direct streams work well. For heavy torrent streaming, use the Ember desktop app.
