# App (PWA) guide

The website can be installed like an app. It needs the live site on `https://`.

## Install

- **Android (Chrome, Edge, Samsung Internet):** open the site, go to **Profile**, tap **Install app**. Or use the browser menu, **Add to Home screen**.
- **iPhone and iPad (Safari):** tap **Share**, then **Add to Home Screen**. Apple has no install button, so the Profile page shows these steps.
- **Computer (Chrome, Edge):** use the install icon in the address bar.

## Offline

Pages always come from the internet, so prices and availability are never out of date. Offline, visitors see a page that says so, with a button to try again. Only pictures and build files are kept on the device. Bookings, vouchers, account and admin pages are never stored, and a booking is never sent later by itself. Guests should save their voucher as a picture (**Save voucher**) in case there is no signal at the gate.

## Updates

After you deploy, people with the app open see **A new version is ready**. Nothing reloads while someone is filling in a booking.

## Changing the icon or name

Icons are in `public/icons` (192, 512, 512 maskable and Apple 180 px). The name and colors are in `src/app/manifest.ts`. If you change how files are cached, raise `VERSION` in `public/sw.js`.

## Push notifications

Not included. They need a push service, keys and each guest's permission. Staff alerts appear inside the admin, and guests get email once it is set up.
