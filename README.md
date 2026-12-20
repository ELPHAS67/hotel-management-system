# Hotel Godka Management System

A small hotel website with a room enquiry form and a staff dashboard. The project uses Node.js, Express and SQLite.

## Features

- Responsive pages for accommodation, restaurant menu, chefs and contact details.
- Room booking requests saved in a local SQLite database.
- Basic date availability check using the room inventory and existing booking requests.
- Staff sign-in, request overview, status updates and room inventory management.
- Input validation, a login rate limit and session cookies.

## Requirements

- Node.js 20 or newer
- npm

## Run locally

1. Install packages:

   ```bash
   npm install
   ```

2. Set the environment variables. Use a long random session secret and a private admin password.

   **Windows PowerShell**
   ```powershell
   $env:ADMIN_PASSWORD="choose-a-strong-password"
   $env:SESSION_SECRET="replace-with-a-long-random-secret"
   npm start
   ```

   **macOS / Linux**
   ```bash
   ADMIN_PASSWORD="choose-a-strong-password" SESSION_SECRET="replace-with-a-long-random-secret" npm start
   ```

3. Open http://localhost:3000. The staff dashboard is at http://localhost:3000/admin.html.

## Notes before deployment

- The menu, sample prices, chef names and hotel details are demonstration content. Replace them with verified business information.
- Set `NODE_ENV=production`, `ADMIN_PASSWORD` and a unique `SESSION_SECRET` in the hosting provider's environment settings. Never commit credentials or the `.env` file.
- The default Express session store is intended for local development. Use a persistent session store and HTTPS for a production deployment.
- The availability check is a basic estimate, not a guaranteed reservation. For a live hotel, add transactional room allocation, payment integration and a proper booking workflow before accepting confirmed reservations.
- The supplied project does not include payment processing. Do not collect card or M-Pesa PIN details.

## Project layout

```
public/
  index.html
  menu.html
  chefs.html
  contact.html
  admin.html
  site.css
  site.js
  admin.js
server.js
package.json
```
