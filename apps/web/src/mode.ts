/**
 * The try-out build (`npm run build:demo`): one self-contained page, everything in memory, screens
 * switched inside the page rather than through the address bar. Nothing is kept once it is closed.
 */
export const DEMO = import.meta.env.MODE === 'demo';
