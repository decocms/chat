/** A tile's picture that failed is drawn again (a new request) when `again` runs; one that loaded is left alone. */
export function createPictureRetry() {
  let failed = false,
    attempt = $state(0);
  return {
    /** The key of the image: a new number draws it again. */
    get attempt() {
      return attempt;
    },
    fail() {
      failed = true;
    },
    /** Another picture: nothing failed yet. */
    reset() {
      failed = false;
    },
    again() {
      if (!failed) return;
      failed = false;
      attempt++;
    },
  };
}
