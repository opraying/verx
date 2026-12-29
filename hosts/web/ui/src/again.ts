// One failure on the way is not the end of it.

/** `make` again, up to four times in all and later each time, if `worth` says that it may be another time. */
export async function again<T>(make: () => Promise<T>, worth: (e: unknown) => boolean = () => true): Promise<T> {
  for (let tried = 1; ; tried++) {
    try { return await make() } catch (e) { if (tried === 4 || !worth(e)) throw e }
    await new Promise(done => setTimeout(done, 250 * 2 ** tried))
  }
}
