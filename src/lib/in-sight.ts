// A phone cuts a page off while another app is in front of it, like the wallet.

type Page = Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>

/** Waits until somebody can see the page. */
export function inSight(page: Page = document) {
  return new Promise<void>((resolve) => {
    const look = () => {
      if (page.visibilityState !== 'visible') return
      page.removeEventListener('visibilitychange', look)
      resolve()
    }
    page.addEventListener('visibilitychange', look)
    look()
  })
}

/**
 * For reading only. Whatever has no answer yet when somebody comes back to the page is read again, and a failure only
 * counts while they're looking. So approving something in the wallet never ends at an error that was over long ago.
 */
export function readInSight<T>(read: () => Promise<T>, page: Page = document): Promise<T> {
  return new Promise((resolve, reject) => {
    let latest = 0
    const start = () => {
      const mine = ++latest
      read().then((answer) => { over(); resolve(answer) }, (error) => {
        if (mine !== latest || page.visibilityState !== 'visible') return
        over()
        reject(error)
      })
    }
    const look = () => { if (page.visibilityState === 'visible') start() }
    const over = () => page.removeEventListener('visibilitychange', look)
    page.addEventListener('visibilitychange', look)
    start()
  })
}
