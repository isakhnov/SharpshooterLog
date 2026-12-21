// Google sign-in for Drive sync. The client id is public by design (it names the app to Google, it
// grants nothing), so it lives here. A build can override it with VITE_GOOGLE_CLIENT_ID.
// Set it to the "Web application" OAuth client id from the Google Cloud project; see docs/drive-setup.md.
export const GOOGLE_WEB_CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID || '383798679927-hkjsp4fbhsps3iv294j9r11e05c35410.apps.googleusercontent.com';

/** Only files this app made: your other Drive files stay out of its reach. */
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
