import type { Page } from '@playwright/test';

/**
 * Waits long enough for Accented to recalculate trigger positions in response to a scroll or a DOM change.
 * Call this after the change has taken effect.
 */
export async function waitForAnimationFrames(page: Page) {
  await page.evaluate(async () => {
    // Accented recalculates positions in an animation frame callback.
    // In the first frame, that callback may run after ours, so we need a second frame to be sure that it has run.
    // The third one is a safety margin.
    const frameCount = 3;
    for (let i = 0; i < frameCount; i++) {
      await new Promise((resolve) => window.requestAnimationFrame(resolve));
    }
  });
}
