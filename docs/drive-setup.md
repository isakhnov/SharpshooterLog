# Setting up Google sign-in for Drive sync

One-time, about 10 minutes, in the [Google Cloud console](https://console.cloud.google.com/). Everything is
free. The result is a **Web client ID** (ends in `.apps.googleusercontent.com`) to put in
`apps/web/src/config.ts`. A client ID is public by design: it names the app to Google and grants nothing.

## 1. Project and Drive API
1. At the top of the console, open the project picker and choose **New project**. Name it `SharpshooterLog`, then **Create** and select it.
2. Go to **APIs & Services → Library**, search **Google Drive API**, then **Enable**.

## 2. Consent screen (Google Auth Platform)
1. **Branding:** app name `SharpshooterLog`, your email as support and developer contact. Save.
2. **Audience:** choose **External**. While it says **Testing**, add your Google account under **Test users**.
3. **Data access → Add or remove scopes:** add `https://www.googleapis.com/auth/drive.file`
   ("See, edit, create and delete only the specific Google Drive files you use with this app"). Save.
4. Once sync works, go to **Audience → Publish app**. `drive.file` is a non-sensitive scope, so this needs no
   Google review. Publishing stops the Testing limits, such as sign-ins that lapse after 7 days.

## 3. Two OAuth clients (Google Auth Platform → Clients → Create client)

**Web application**: used by the browser version and, behind the scenes, by the Android app.
- Name: `SharpshooterLog web`
- Authorized JavaScript origins:
  - `https://isakhnov.github.io`
  - `http://localhost:5173` (for local development)
- No redirect URIs needed.
- Copy its **Client ID**. This is the one the app needs.

**Android**: lets the installed app ask Google for Drive access.
- Name: `SharpshooterLog Android`
- Package name: `app.sharpshooterlog`
- SHA-1 certificate fingerprint (of the app's signing key):
  `44:48:96:1D:DB:FD:D9:39:57:7B:32:BB:61:57:80:FF:99:B6:7D:F1`
- Nothing to copy: Google matches the installed app by package name and key.

## 4. Into the app
Put the Web client ID in `apps/web/src/config.ts` (or send it to Claude to do it), then release a new
version. The next APK, and the web version at https://isakhnov.github.io/SharpshooterLog/, show **Sign in with
Google** under Settings → Sync.

## 5. The web version (once)
Repository **Settings → Pages → Build and deployment → Source: GitHub Actions**. After the next push the app is at
https://isakhnov.github.io/SharpshooterLog/. Open it on the Mac or Windows PC and sign in with the same Google account.

## If sign-in fails on Android
- "Developer console is not set up correctly": the Android client's package name or SHA-1 doesn't match the installed
  app. An APK built without the signing key (a throwaway debug key) won't match; release APKs will.
- "Access blocked" or "app not verified": while in Testing, your account must be under Test users.
