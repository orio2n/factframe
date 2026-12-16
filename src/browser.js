/** The browsers factframe can render with, in the order it tries them. */
export function browserCandidates() {
  const list = [];
  if (process.env.FACTFRAME_CHROME) list.push({ label: `FACTFRAME_CHROME (${process.env.FACTFRAME_CHROME})`, options: { executablePath: process.env.FACTFRAME_CHROME } });
  list.push(
    { label: "Playwright's Chromium", options: {} },
    { label: 'Google Chrome', options: { channel: 'chrome' } },
    { label: 'Microsoft Edge', options: { channel: 'msedge' } },
  );
  return list;
}

/**
 * Launch a headless Chromium. Tries, in order: FACTFRAME_CHROME (an executable path),
 * Playwright's bundled Chromium, then the Chrome or Edge installed on the machine.
 * The browser gets a `factframeLabel` saying which one it is.
 */
export async function launchBrowser() {
  const { chromium } = await import('playwright');
  const failures = [];
  for (const { label, options } of browserCandidates()) {
    try {
      const browser = await chromium.launch({ headless: true, ...options });
      browser.factframeLabel = label;
      return browser;
    } catch (err) {
      failures.push(`${label}: ${err.message.split('\n')[0]}`);
    }
  }
  throw new Error(
    'No usable Chromium browser. Install Playwright\'s with `npx playwright install chromium`, '
    + `install Chrome, or set FACTFRAME_CHROME to an executable.\n  ${failures.join('\n  ')}`,
  );
}
