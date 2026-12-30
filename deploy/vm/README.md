# Run the backend on a Linux VM (Azure for Students)

The API runs in Docker behind Caddy, which serves HTTPS with a free Let's
Encrypt certificate. Any Ubuntu VM with ports 22, 80 and 443 open works.

There are two installations. They share nothing but the Azure credit.

| | First site | This branch |
|---|---|---|
| Website | unistream-downloader.vercel.app | unistream-bd.vercel.app |
| Vercel project | `uni-stream-downloader` | `unistream-bd` |
| Git branch | `ccr-83b3074e-h4txdu` | `photo-downloads` |
| Azure resource group, VM | `unistream`, `unistream-backend` | `unistream-bd`, `unistream-bd-api` |
| API | unistream-api.indiasouthcentral.cloudapp.azure.com | unistream-bd-api.indiasouthcentral.cloudapp.azure.com |
| Accounts | Supabase | SQLite file on the VM's disk |

## Layout on the VM

| Path | What |
|---|---|
| `/opt/unistream/src` | this repository, on the branch above |
| `/opt/unistream/app.env` | settings and secrets, `chmod 600` (same names as on Render) |
| `/opt/unistream/domain` | the HTTPS host name(s); several names separated by spaces all get a certificate |
| `/opt/unistream/proxy_key` | what the website proves itself with; the same value is `API_PROXY_KEY` on Vercel |
| Docker volume `unistream_api_data` | the database, and `backups/` with a copy of each of the last 14 nights |

Never run `docker compose down -v`: `-v` deletes the volume, and every account
and credit with it.

## Run something on the VM

With SSH, where the network lets port 22 through:

```sh
ssh -i ~/.ssh/unistream-bd azureuser@unistream-bd-api.indiasouthcentral.cloudapp.azure.com
```

From any network, through Azure (also in the portal: the VM → Operations → Run
command → RunShellScript). It runs as root and shows the last 4 KB of output:

```sh
az vm run-command invoke -g unistream-bd -n unistream-bd-api \
  --command-id RunShellScript --scripts "COMMAND"
```

| To | Command |
|---|---|
| update to the latest code | `sudo -iu azureuser /opt/unistream/src/deploy/vm/deploy.sh` |
| change a setting | `/opt/unistream/src/deploy/vm/set.sh NAME VALUE` |
| read the API's log | `docker logs --tail 100 unistream-api-1` |
| restart the API | `docker restart unistream-api-1` |
| copy the database now | `docker exec unistream-api-1 python backup.py` |

## Turn on email

Until then the admin panel shows each new password, to be sent on WhatsApp, and
the site tells people so. From a computer signed in to Azure, run:

```powershell
powershell -ExecutionPolicy Bypass -File deploy\vm\email.ps1
```

It asks for the sending address and for one of these, without showing it:

- a Gmail **app password** (needs 2-Step Verification on that account): emails
  come from the Gmail address itself. Gmail limits how many a day.
- a [Brevo](https://www.brevo.com) **API key** (300 emails a day): without a
  domain of your own, Brevo replaces a `gmail.com` sender with its own address.

On the server the same can be done with `set.sh NAME VALUE NAME VALUE ...`.
Then use **Settings → Send test email** in the admin panel.

## Go back to a copy of the database

```sh
docker stop unistream-api-1
docker run --rm -v unistream_api_data:/data alpine \
  cp /data/backups/2026-12-30.sqlite3 /data/unistream.sqlite3
docker run --rm -v unistream_api_data:/data alpine chown 1000:1000 /data/unistream.sqlite3
docker start unistream-api-1
```

The copies are on the same disk. They help after a mistake, not after the VM
is deleted.

## Update the website

Pushing the branch does not deploy it (`frontend/vercel.json`), so that the
first site's Vercel project, which is connected to the same repository, stays
as it is. From `frontend/`, linked to the `unistream-bd` project:

```sh
npx vercel link --project unistream-bd   # once; do not connect the Git repository
npx vercel deploy --prod
```

Its environment variables: `API_URL` (the API's address), `API_PROXY_KEY`,
`NEXT_PUBLIC_SITE_URL` and `ADMIN_PATH` (the admin panel's address on the site,
known to the owners only; never put it in the repository). All are read while
building.

## Set up a new VM

1. Create it with Docker and swap (`cloud-init.yml`), then open the web ports:

   ```sh
   az group create -n unistream-bd -l indiasouthcentral
   az vm create -g unistream-bd -n unistream-bd-api \
     --image Canonical:ubuntu-24_04-lts:server:latest --size Standard_B2ats_v2 \
     --admin-username azureuser --ssh-key-values ~/.ssh/unistream-bd.pub \
     --public-ip-sku Standard --public-ip-address-dns-name unistream-bd-api \
     --storage-sku StandardSSD_LRS --os-disk-size-gb 32 --nsg-rule SSH \
     --custom-data cloud-init.yml
   az vm open-port -g unistream-bd -n unistream-bd-api --port 80,443 --priority 1010
   ```

2. As `azureuser`, clone the branch into `/opt/unistream/src`, write the host
   name into `/opt/unistream/domain` and the settings into
   `/opt/unistream/app.env`:

   ```ini
   STORAGE_BACKEND=sqlite
   LOCAL_DB_PATH=/data/unistream.sqlite3
   ADMIN_SECRET=<openssl rand -hex 24>
   AUTH_SECRET=<openssl rand -hex 32>
   FRONTEND_URL=https://unistream-bd.vercel.app
   APP_TIMEZONE=Asia/Dhaka
   EMAIL_PROVIDER=auto
   YOUTUBE_WARP=true
   YOUTUBE_ANALYSIS_SLOTS=1
   MAX_CONCURRENT_DOWNLOADS=3
   ```

3. Run `deploy.sh`. It makes `proxy_key`, starts everything and sets up the
   nightly copy.

The WARP tunnel needs an x64 VM; the ARM sizes don't work.

## Settings for a 1 GB VM

Measured on Standard_B2ats_v2 (2 vCPU, 1 GB RAM, 2 GB swap):

- `YOUTUBE_ANALYSIS_SLOTS=1`: one YouTube lookup takes ~7 s and both vCPUs.
  Two at once were only ~25% faster overall and pushed ~190 MB into swap;
  three at once were slower than one by one and swapped ~680 MB.
- `MAX_CONCURRENT_DOWNLOADS=3`: downloads reuse the analysed info, so they
  are light on memory (3 at once, 4K + 2 × 1080p, peaked at ~150 MB) but use
  the CPU fully (the WARP tunnel). More slots would not add throughput.

Raise both on a VM with more RAM and vCPUs.

## What Facebook and YouTube give this server

Facebook shows this server posts and photo sets, but asks it to sign in for the
page of a single photo. So the first 24 photos of a post arrive, which is all of
them for most posts, and the site says so when there are more. The browser
extension is not affected. A throwaway account's cookies in
`FACEBOOK_COOKIES_BASE64` lift the limit; Facebook may close such an account.

Reels and public videos download. Some videos inside posts are for signed-in
people only when the request comes from a data centre; the site then says that
Facebook is limiting the server.

YouTube goes through the WARP tunnel, which is up about ten seconds after the
API starts. A YouTube link in those seconds can fail once ("confirm it is not a
bot"); trying again works.
