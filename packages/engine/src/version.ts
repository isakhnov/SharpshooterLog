/**
 * Stored on every derived result. Bump the minor version when a number can change for the same
 * inputs, so old sessions can be found and rerun.
 */
// 0.2.0: statistics are worked out per load (velocity, slope, expected sizes, ladder). A session
// with one load gives the same numbers as 0.1.0; a session with several loads no longer pools them.
export const ENGINE_VERSION = '0.2.0';
