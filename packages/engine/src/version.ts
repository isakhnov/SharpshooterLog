/**
 * Stored on every derived result. Bump the minor version when a number can change for the same
 * inputs, so old sessions can be found and rerun.
 */
// 0.2.0: statistics are worked out per load (velocity, slope, expected sizes, ladder). A session
// with one load gives the same numbers as 0.1.0; a session with several loads no longer pools them.
// 0.3.0: a group with no time carries its dial forward from the timed groups instead of back onto them
// (it used to sort first). Sessions where every group has a time give the same numbers.
export const ENGINE_VERSION = '0.3.0';
