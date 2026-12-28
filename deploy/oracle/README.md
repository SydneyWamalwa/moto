# Ember on Oracle Cloud (free)

Oracle's **Always Free** servers are free for good and include **10 TB of data a month**: enough
for thousands of films, where Render's free plan allowed 5 GB. One server runs everything: the
website, film streaming for the website and the Android/TV app, addons and Ember Social.

You need about 30 minutes. Oracle asks for a card when you sign up, only to check who you are.
Always Free servers are never charged.

## 1. A permanent name (DuckDNS, free)

The apps open Ember at one address. With a name of your own you can move Ember to another server
later without updating any app.

1. Go to <https://www.duckdns.org> and sign in with GitHub.
2. Add a subdomain, for example `ember` → **ember.duckdns.org**. Any free name works.
3. Keep the page open: you need the **token** shown at the top.

## 2. The Oracle account

1. Sign up at <https://signup.cloud.oracle.com>.
2. **Home region**: choose one near your users (e.g. *South Africa Central (Johannesburg)*,
   or *Germany Central (Frankfurt)*). It can't be changed later, and free servers only run there.
3. Finish sign-up. The account stays on the free tier unless you choose to upgrade it.

## 3. The server

In the Oracle console: **☰ → Compute → Instances → Create instance**.

1. **Image and shape → Edit**
   - Image: **Canonical Ubuntu 24.04** (or 22.04).
   - Shape: **Ampere → VM.Standard.A1.Flex**, **4 OCPUs, 24 GB memory** (all Always Free).
     If Oracle says it is *out of capacity*, try another availability domain or try again later.
     The small **VM.Standard.E2.1.Micro** (AMD) also works, but more slowly.
2. **Networking**: leave the defaults (a new network with a public IPv4 address).
3. **Add SSH keys**: *Generate a key pair for me* → **Save private key** (keep it safe).
4. **Boot volume**: tick *Specify a custom boot volume size* → **100 GB** (up to 200 GB is free).
5. **Show advanced options → Management → Paste cloud-init script**: open
   [`cloud-init.sh`](cloud-init.sh), fill in the settings at the top, and paste the whole file:
   - `DUCKDNS_NAME` and `DUCKDNS_TOKEN` from step 1
   - `TRAKT_CLIENT_ID`, `OMDB_API_KEY`, `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`: the same values
     as on Render (Render dashboard → the *moto* service → Environment)
   - `ADMIN_USERS`: your Ember username
6. **Create**.

## 4. Open the web ports

Oracle's network blocks everything but SSH until you allow it:

1. On the instance page, click the **subnet** link (under *Primary VNIC*).
2. **Security → the Default Security List → Add Ingress Rules**, then add two rules:
   - Source CIDR `0.0.0.0/0`, IP protocol **TCP**, destination port **80**
   - Source CIDR `0.0.0.0/0`, IP protocol **TCP**, destination port **443**

## 5. Check it

After 10–15 minutes, open **https://ember.duckdns.org/api/health** (your name). It should show
`{"name":"Moto",…}`. Then open the site and sign in.

If it doesn't come up, connect with the SSH key (`ssh -i key ubuntu@<public IP>`) and read
`sudo tail -50 /var/log/ember-setup.log`.

## Afterwards

- **Updates**: the server checks GitHub every 5 minutes and rebuilds itself when `main` changes.
  To update right away: `sudo /opt/ember/update.sh --force`.
- **Settings**: edit `/opt/ember/.env`, then `cd /opt/ember && sudo docker compose up -d`.
- **Logs**: `cd /opt/ember && sudo docker compose logs -f ember`.
- **Old Render address**: once Render's monthly allowance resets, set `REDIRECT_TO` to
  `https://ember.duckdns.org` in Render's Environment. Every old link and app then goes to the new
  server, and Render serves almost no data.
- **Idle servers**: Oracle may reclaim an Always Free server whose processor, network *and* memory
  use all stay under 20% for 7 days, which a quiet Ember could hit. To rule this out, upgrade the
  account to **Pay As You Go** (Billing → Upgrade). Always Free resources stay free on it and
  idle servers are never reclaimed; only resources beyond the free limits would be charged. Set
  a **budget alert** (Billing → Budgets, e.g. $1) so you would hear of any charge.
