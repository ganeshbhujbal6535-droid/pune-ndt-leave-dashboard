# PNS ERP mobile app setup

This repository keeps the existing React/Vite ERP and Supabase backend. Capacitor packages and configuration are added to prepare Android and iOS native shells; no database schema or production deployment is changed.

## Build prerequisites
- Node.js 20 or newer
- Android Studio + Android SDK for Android builds
- macOS + Xcode for iOS builds (iOS builds cannot be produced on Windows/Linux)

## Local setup

```bash
npm install
npm run build
npx cap add android
npx cap add ios
npx cap sync
npx cap open android
# On macOS, also run:
npx cap open ios
```

Run `npm run build` and `npx cap sync` after each web app change. Keep signing keys and store credentials out of Git.

## Important
- Both mobile apps use the same PNS ERP login and existing Supabase authentication.
- Role routing remains inside the existing React app.
- Native store builds, device testing, signing and store submission are separate steps.
