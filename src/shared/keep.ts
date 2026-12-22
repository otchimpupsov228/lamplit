/** Tests taken without an account are deleted after this long, because guests may forget they exist. */
export const GUEST_DAYS = 90;

/** Guest work started before this moment is too old to keep. */
export const guestCutoff = (now: number) => now - GUEST_DAYS * 24 * 60 * 60 * 1000;
