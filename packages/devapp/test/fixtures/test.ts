import { test as base, expect } from '@playwright/test';

declare global {
  interface Window {
    /**
     * Closed shadow roots by their host, recorded by the `page` fixture below.
     * Only present on pages opened by the tests.
     */
    __closedShadowRoots?: WeakMap<Element, ShadowRoot>;
  }
}

export const test = base.extend<{ expectErrors: (expectedCount: number) => void }>({
  /**
   * Accented's triggers have closed shadow roots, which neither Playwright's locators
   * nor `element.shadowRoot` can reach. Recording every closed shadow root as it's created
   * lets the tests get to the elements inside (see `getTrigger`)
   * while the shadow roots themselves stay closed, as they are for users.
   */
  page: async ({ page }, use) => {
    await page.addInitScript(() => {
      const closedShadowRoots = new WeakMap<Element, ShadowRoot>();
      window.__closedShadowRoots = closedShadowRoots;
      const attachShadow = Element.prototype.attachShadow;
      Element.prototype.attachShadow = function (init) {
        const shadowRoot = attachShadow.call(this, init);
        if (init.mode === 'closed') {
          closedShadowRoots.set(this, shadowRoot);
        }
        return shadowRoot;
      };
    });
    await use(page);
  },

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
});
