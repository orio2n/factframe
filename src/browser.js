/**
 * Launch a headless Chromium. Tries, in order: FACTFRAME_CHROME (an executable path),
 * Playwright's bundled Chromium, then the Chrome or Edge installed on the machine.
 */
export async function launchBrowser() {
  const { chromium } = await import('playwright');
  const attempts = [];
  if (process.env.FACTFRAME_CHROME) attempts.push({ executablePath: process.env.FACTFRAME_CHROME });
  attempts.push({}, { channel: 'chrome' }, { channel: 'msedge' });

  const failures = [];
  for (const options of attempts) {
    try {
      return await chromium.launch({ headless: true, ...options });
    } catch (err) {
      failures.push(err.message.split('\n')[0]);
    }
  }
  throw new Error(
    'Aucun navigateur Chromium utilisable. Installe celui de Playwright avec `npx playwright install chromium`, '
    + `installe Chrome, ou indique un exécutable dans FACTFRAME_CHROME.\n  ${failures.join('\n  ')}`,
  );
}
