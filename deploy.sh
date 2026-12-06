#!/bin/sh
# Deploy StockTrack to Cloudflare Pages.
#   Store: https://anasravioglu.pages.dev        (branch main)
#   Admin: https://admin.anasravioglu.pages.dev  (branch admin; "/" opens the admin)
set -e
cd "$(dirname "$0")"

npx --yes wrangler@4 pages deploy public --project-name anasravioglu --branch main --commit-dirty=true

# Admin build: same files, plus a redirect so the bare admin address opens the admin panel.
rm -rf .build && mkdir -p .build && cp -R public .build/admin-site
printf '/  /admin/  302\n' > .build/admin-site/_redirects
npx --yes wrangler@4 pages deploy .build/admin-site --project-name anasravioglu --branch admin --commit-dirty=true
rm -rf .build
