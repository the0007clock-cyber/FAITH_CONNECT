# FaithConnect

Full-stack multi-faith platform (**Hindu · Muslim · Sikh · Christian**) built with Node.js, Express 5, SQLite (`node:sqlite`), Leaflet maps, Firebase Web SDK (`faithconnect-8cb01`), and Cloudinary media uploads (`nutsk0gs` / `FAITH_CONNECT_MEDIA`).

## Features
- **No-OTP Auth Flow**: Name + Phone + Email verification link, password creation, and Forgot Password reset via verified email (with Firebase Auth hooks).
- **Dynamic Multi-Faith Experience**: Selecting Hindu (*Pooja Seva*), Muslim (*Ibadat & Namaz Seva*), Sikh (*Paath & Seva*), or Christian (*Prayer & Church Seva*) automatically switches theme colors, menus, leader titles (Pandit Ji / Maulana / Granthi Ji / Pastor), places, packages, community posts, and store listings.
- **Close Places & Live Timings**: Leaflet map, GPS/Haversine distance, live countdown timers, prayer alerts, and check-in reward coupons.
- **Verified Clergy Directory & Ratings**: Photo, bio, years of experience, specialty tags, booking modal, and 1–5 star customer reviews.
- **Flipkart-Style E-Commerce Store**: Quality variants (Standard / Premium / Royal), MRP vs selling price, Add to Cart, Buy Now, coupon codes, and dynamic payment gateways/QR code checkout.
- **Community Feed & Multilingual Voice Search**: Hindi/English voice search and faith-specific posts with global Master Admin ON/OFF feature toggles synced via SSE.
- **Multi-Level RBAC Admin Panel**:
  - 1 Master Admin (`the0007clock@gmail.com`) with full authority over permissions, admin profiles, feature flags, payment/QR config, and audit logs.
  - Protected Sub-Admins cannot edit, suspend, or remove each other (`HTTP 403 Forbidden` + audit log).
  - Real-time Customers & Leads directory powered by SSE with CSV export.

## Run Locally
```bash
npm install
npm start
```
Open `http://localhost:3000`.

## Environment Variables (Optional)
- `PORT` (default: `3000`)
- `SESSION_SECRET` (auto-generated locally in `data/.session_secret` if unset)
- `CLOUDINARY_CLOUD_NAME` (default: `nutsk0gs`)
- `CLOUDINARY_UPLOAD_PRESET` (default: `FAITH_CONNECT_MEDIA`)
- `CLOUDINARY_FOLDER` (default: `faithconnect`)
- Optional signed Cloudinary / Cloudflare R2 keys: `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, or `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_URL`.
