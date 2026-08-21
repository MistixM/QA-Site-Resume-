# Deploying resume.miketech.me

Static site — three files, no build step, no runtime. Nginx serves them directly.

| | |
|---|---|
| Server | `144.202.11.186` |
| Domain | `resume.miketech.me` |
| Repo | `https://github.com/MistixM/QA-Site-Resume-.git` |
| Clone path | `/root/QA-Site-Resume-` |
| Served path | `/var/www/resume.miketech.me` |
| TLS | Let's Encrypt via **certbot** |

> **Why two paths?** Nginx workers run as `www-data`, and `/root` is mode `700` — `www-data`
> cannot traverse it, so pointing nginx at `/root/...` returns **403 Forbidden**. The repo
> still lives in `/root` as you wanted; deploys copy the files out to `/var/www`.
> See [Appendix A](#appendix-a--serving-straight-out-of-root) if you'd rather serve from `/root` anyway.

---

## Step 0 — Push the site to GitHub (from your Mac)

```bash
cd "/Users/mdevv/Python/HaloLab Site"
git init
git add index.html styles.css script.js DEPLOY.md
git commit -m "QA resume landing page"
git branch -M main
git remote add origin https://github.com/MistixM/QA-Site-Resume-.git
git push -u origin main
```

## Step 1 — Point DNS at the server

In your DNS provider for `miketech.me`, add:

```
Type: A     Host: resume     Value: 144.202.11.186     TTL: 300
```

**Do this before Step 4.** Certbot proves you own the domain over HTTP-01, which means
Let's Encrypt has to reach `http://resume.miketech.me` at that IP. Confirm it resolves:

```bash
dig +short resume.miketech.me     # must print 144.202.11.186
```

DNS can take a few minutes to propagate. Don't run certbot until this returns the right IP.

## Step 2 — Install nginx and certbot (on the server)

```bash
ssh root@144.202.11.186

apt update
apt install -y nginx certbot python3-certbot-nginx git rsync

systemctl enable --now nginx
```

If `ufw` is active, open the web ports (check with `ufw status`):

```bash
ufw allow 80/tcp
ufw allow 443/tcp
```

Also check the **Vultr control panel → Firewall** — if you attached a cloud firewall group
to this instance, ports 80 and 443 must be open there too. It sits in front of the OS
firewall, so a blocked port there fails before `ufw` ever sees the packet.

## Step 3 — Clone and deploy

```bash
cd /root
git clone https://github.com/MistixM/QA-Site-Resume-.git
mkdir -p /var/www/resume.miketech.me

rsync -a --delete --exclude '.git' --exclude 'DEPLOY.md' \
  /root/QA-Site-Resume-/ /var/www/resume.miketech.me/

chown -R www-data:www-data /var/www/resume.miketech.me
find /var/www/resume.miketech.me -type d -exec chmod 755 {} \;
find /var/www/resume.miketech.me -type f -exec chmod 644 {} \;
```

## Step 4 — Nginx server block

```bash
nano /etc/nginx/sites-available/resume.miketech.me
```

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name resume.miketech.me;

    root /var/www/resume.miketech.me;
    index index.html;

    location / {
        try_files $uri $uri/ =404;
    }

    # Never serve .git, .env or any other dotfile — but keep /.well-known/
    # reachable, that's where certbot puts its ACME challenge files.
    # Regex locations are matched in source order, so this must come BEFORE
    # the .css/.js rule below, or a request for /.git/x.css would be served.
    location ~ /\.(?!well-known) {
        deny all;
        access_log off;
        log_not_found off;
    }

    # index.html must never be cached, or deploys won't show up.
    # NOTE: `expires`, not `add_header` — see the warning under this block.
    location = /index.html {
        expires -1;
    }

    # Filenames aren't content-hashed, so keep asset caching short.
    location ~* \.(css|js)$ {
        expires 1h;
    }

    gzip on;
    gzip_vary on;
    gzip_min_length 256;
    gzip_types text/plain text/css application/javascript image/svg+xml;

    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "DENY" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

    access_log /var/log/nginx/resume.access.log;
    error_log  /var/log/nginx/resume.error.log;
}
```

> **The `add_header` trap.** Nginx inherits `add_header` directives from the server block
> into a `location` block *only if that location defines no `add_header` of its own* — one
> `add_header` inside a location silently drops **all** inherited ones. Writing the cache
> rules as `add_header Cache-Control ...` would therefore strip `X-Content-Type-Options`,
> `X-Frame-Options` and `Referrer-Policy` from `index.html` and the CSS/JS — the exact files
> you want them on. The `expires` directive sets `Cache-Control` without being an
> `add_header`, so inheritance survives. If you ever do add an `add_header` to a location,
> you must repeat every security header inside it.

Enable it, test the config, reload:

```bash
ln -s /etc/nginx/sites-available/resume.miketech.me /etc/nginx/sites-enabled/
nginx -t
systemctl reload nginx
```

`nginx -t` must say `syntax is ok` / `test is successful`. Never reload on a failed test.

Verify plain HTTP works before touching TLS:

```bash
curl -I http://resume.miketech.me     # expect HTTP/1.1 200 OK
```

## Step 5 — HTTPS with certbot

(You called it "cryptobot" — the tool is **certbot**, the Let's Encrypt client.)

```bash
certbot --nginx -d resume.miketech.me
```

It will ask for an email (renewal warnings) and the ToS. When it offers to redirect
HTTP traffic to HTTPS, **choose redirect** — certbot rewrites the server block to add
the `listen 443 ssl` block, the certificate paths, and a 301 from port 80.

Certificates last 90 days and renew automatically via a systemd timer. Confirm both:

```bash
systemctl status certbot.timer     # should be active (waiting)
certbot renew --dry-run            # should end in "Congratulations"
```

If the dry run fails, renewal will silently fail in ~60 days and the site will start
throwing certificate errors. Fix it now, not then.

## Step 6 — Verify

```bash
curl -I https://resume.miketech.me                    # 200, and a valid cert
curl -I http://resume.miketech.me                     # 301 -> https://
curl -sI https://resume.miketech.me/styles.css | grep -i content-encoding   # gzip
curl -sI https://resume.miketech.me/.git/config       # 403 (dotfiles denied)
curl -sI https://resume.miketech.me | grep -i -e x-frame -e nosniff   # headers present on the HTML
```

Then in a browser: check the Rubik font loads (headings look heavy and squarish, not
system sans), the case-study cards expand and collapse, "Back to top" and the logo jump
to the top, and the layout holds at 390px in device toolbar.

For a full TLS report: https://www.ssllabs.com/ssltest/analyze.html?d=resume.miketech.me

---

## Updating the site

```bash
cd /root/QA-Site-Resume- && git pull
rsync -a --delete --exclude '.git' --exclude 'DEPLOY.md' \
  /root/QA-Site-Resume-/ /var/www/resume.miketech.me/
chown -R www-data:www-data /var/www/resume.miketech.me
```

Save that as `/root/deploy.sh` and `chmod +x /root/deploy.sh`, then a deploy is one command.
No nginx reload is needed — it reads the files off disk on every request.

If a CSS change doesn't appear, it's the browser cache, not the server. Hard-reload
(Cmd+Shift+R), or bump the version in `index.html`: `styles.css?v=2`.

---

## Appendix A — Serving straight out of /root

If you really want nginx's `root` pointed at `/root/QA-Site-Resume-`, you must let
`www-data` traverse `/root`:

```bash
chmod 711 /root                      # execute-only: can traverse, cannot list
chmod -R 755 /root/QA-Site-Resume-
```

That works, but it permanently loosens the permissions on your root home directory —
anything under `/root` becomes reachable by any process that can guess a path, and the
`location ~ /\.` rule becomes the only thing standing between the public internet and
`/root/QA-Site-Resume-/.git`. The `/var/www` copy in Step 3 avoids the whole question.

## Appendix B — If you add a Content-Security-Policy

The page loads its font stylesheet from Google Fonts and the font files from
`fonts.gstatic.com`, and the favicon is an inline `data:` SVG. A naive
`default-src 'self'` will silently kill the typography. Use:

```nginx
add_header Content-Security-Policy "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; script-src 'self'; base-uri 'none'; frame-ancestors 'none'" always;
```

## Appendix C — Common failures

| Symptom | Cause |
|---|---|
| `403 Forbidden` | nginx can't traverse the path — the `/root` permission issue above |
| `404 Not Found` | `root` path wrong, or files landed in a nested dir (check `ls /var/www/resume.miketech.me`) |
| Certbot: "Timeout during connect" | DNS not propagated yet, or port 80 blocked (ufw / Vultr firewall) |
| Certbot: "unauthorized" | The A record points somewhere else — re-check `dig +short resume.miketech.me` |
| Default "Welcome to nginx" page | Default site still enabled: `rm /etc/nginx/sites-enabled/default && systemctl reload nginx` |
| Headings render in system sans | Google Fonts blocked by CSP or by the network — see Appendix B |
| Old CSS after deploy | Browser cache — hard-reload, or bump `styles.css?v=N` |
