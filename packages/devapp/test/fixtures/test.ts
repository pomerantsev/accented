import { test as base, expect } from '@playwright/test';
import { ConsoleRecorder } from '../helpers/console';

export const test = base.extend<{
  expectErrors: (expectedCount: number) => void;
  consoleMessages: ConsoleRecorder;
}>({
  expectErrors: [
    async ({ page }, use) => {
      let errorCount = 0;
      let expectedErrorCount = 0;

      const setExpectedErrors = (count: number) => {
        expectedErrorCount = count;
      };

      page.on('pageerror', () => {
        errorCount++;
      });

      await use(setExpectedErrors);

      expect(errorCount).toBe(expectedErrorCount);
    },
    { auto: true },
  ],
  // Auto, so that recording starts before any hooks run (some of them navigate).
  consoleMessages: [
    async ({ page }, use) => {
      await use(new ConsoleRecorder(page));
    },
    { auto: true },
  ],
});
