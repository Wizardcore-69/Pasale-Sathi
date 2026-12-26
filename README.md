# Pasal Khata

React screens styled with Tailwind CSS (`client/`), Express server with a SQLite database (`server/`), shared money and stock rules (`shared/`).

## Try it on your computer
Needs Node.js 22.13 or newer.

    npm ci
    npm run build
    npm start

Open http://localhost:3000, create your pasal, done. Run `npm test` to check the server rules.

## Use it on several phones
Put it on a host that gives you HTTPS **and a permanent disk** (a small VPS, or a hosting service with a volume).
Without a permanent disk your records are erased on restart.

    docker build -t khata .
    docker run -d --restart unless-stopped -p 127.0.0.1:3000:3000 -v khata-data:/data -e SETUP_CODE=choose-a-secret khata

Put an HTTPS proxy (for example Caddy) in front of port 3000. Login does not work over plain HTTP in production.
Open the site, enter the same setup code once, and create your pasal. Other phones log in with the pasal name and PIN.

## Moving from the old single-file khata
1. In the old app: Reports > Download full backup.
2. In the new, still empty app: Reports > choose that file.

## Looking after it
- Download a backup from Reports every week and keep it off the server.
- All phones share one login. Change of PIN is not built in yet.
- The app needs internet; it does not work offline.
