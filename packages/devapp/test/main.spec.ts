import type { ConsoleMessage, Locator, Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { test } from './fixtures/test';

import { openAccentedDialog } from './helpers/dialog';
import {
  expectElementAndTriggerToBeAligned,
  getTrigger,
  getTriggerContainer,
} from './helpers/trigger';

const accentedDataAttr = 'data-accented';
const accentedSelector = `[${accentedDataAttr}]`;
const accentedTriggerElementName = 'accented-trigger';

test.describe('Accented', () => {
  test.describe('basic functionality', () => {
    test.describe('when enabled', () => {
      test('adds an Accented-specific stylesheet to the document', async ({ page }) => {
        await page.goto('/');
        const adoptedStyleSheets = await page.evaluate(() => document.adoptedStyleSheets);
        await expect(adoptedStyleSheets).toHaveLength(1);
      });

      test('adds its attributes to elements, and adds triggers in supporting browsers', async ({
        page,
      }) => {
        await page.goto('/');
        await page.locator(accentedSelector).first().waitFor();
        const count = await page.locator(accentedSelector).count();
        await expect(count).toBeGreaterThan(0);

        const triggerCount = await page.locator(accentedTriggerElementName).count();
        await expect(triggerCount).toBe(count);
      });

      test('triggers have meaningful accessible names', async ({ page }) => {
        await page.goto('/');
        await page.locator(accentedSelector).first().waitFor();
        const htmlTriggerCount = await page
          .getByRole('button', { name: 'Accessibility issues in html' })
          .count();
        await expect(htmlTriggerCount).toBe(1);
        const buttonTriggerCount = await page
          .getByRole('button', { name: 'Accessibility issues in button' })
          .count();
        await expect(buttonTriggerCount).toBeGreaterThan(1);
      });

      test('an element with issues can still be interacted with', async ({ page }) => {
        await page.goto('?no-console');
        const buttonWithIssue = await page.locator(`#button-with-single-issue${accentedSelector}`);
        let messageText: string | undefined;
        page.on('console', (message) => {
          messageText = message.text();
        });
        await buttonWithIssue.click();
        expect(messageText).toBe('Button clicked');
      });

      test('doesn’t report issues that may be caused by another Accented trigger', async ({
        page,
      }) => {
        await page.goto('?throttle-wait=100');
        await page.locator(`#low-contrast-list-item${accentedSelector}`);
        const addDivToListButton = await page.getByRole('button', { name: 'Add div to list' });
        await addDivToListButton.click();
        await page.waitForTimeout(500);

        // We know that the list contains a div, but the structural issue on the list may also be caused
        // by the trigger that's set on the low-contrast element,
        // so we decided not to report such cases.
        expect(
          await page.locator(`#correctly-structured-list${accentedSelector}`),
        ).not.toBeVisible();
        const increaseListItemContrastButton = await page.getByRole('button', {
          name: 'Increase list item contrast',
        });
        await increaseListItemContrastButton.click();
        await page.waitForTimeout(500);

        // Now the only issue in the list is the structural one (a div as a child of a ul),
        // however on the last scan the issue trigger on the low-contrast item was still present,
        // so this time the issue on the parent will not be reported.
        expect(
          await page.locator(`#correctly-structured-list${accentedSelector}`),
        ).not.toBeVisible();

        await addDivToListButton.click();
        await page.waitForTimeout(500);

        // Now finally we ran the scan without any triggers present,
        // so the issue will be reported.
        expect(await page.locator(`#correctly-structured-list${accentedSelector}`)).toBeVisible();
      });

      test('doesn’t introduce new elements that aren’t triggers', async ({ page }) => {
        await page.goto('?disable');
        const initialElementCount = await page.evaluate(
          () => document.querySelectorAll('*').length,
        );
        await page.getByRole('button', { name: 'Toggle Accented' }).click();
        await page.locator(accentedSelector).first().waitFor();
        const triggerCount = await page.evaluate(
          () => document.querySelectorAll('accented-trigger').length,
        );
        expect(triggerCount).toBeGreaterThan(0);
        const finalElementCount = await page.evaluate(() => document.querySelectorAll('*').length);
        expect(finalElementCount).toBe(initialElementCount + triggerCount);
      });
    });

    test.describe('when disabled', () => {
      test.beforeEach(async ({ page }) => {
        await page.goto('/');
        await page.getByRole('button', { name: 'Toggle Accented' }).click();
      });

      test('removes the Accented-specific stylesheet from the document', async ({ page }) => {
        const adoptedStyleSheets = await page.evaluate(() => document.adoptedStyleSheets);
        await expect(adoptedStyleSheets).toHaveLength(0);
      });

      test('Accented-specific attributes and triggers are removed', async ({ page }) => {
        const count = await page.locator(accentedSelector).count();
        await expect(count).toBe(0);

        const triggerCount = await page.locator(accentedTriggerElementName).count();
        expect(triggerCount).toBe(0);
      });

      test('can be successfully re-enabled', async ({ page }) => {
        await page.getByRole('button', { name: 'Toggle Accented' }).click();
        await page.locator(accentedSelector).first().waitFor();
        const count = await page.locator(accentedSelector).count();
        await expect(count).toBeGreaterThan(0);
      });
    });
  });

  test.describe('quick toggling off and on', () => {
    // I've seen this error in an external app, such quick toggling between on anf off may likely happen with hot reloading
    // in case Accented is toggled on and off on a component's mount and unmount.
    test('doesn’t cause an error', async ({ page }) => {
      await page.goto('?quick-toggle');
      await page.locator(accentedSelector).first().waitFor();
    });
  });

  test.describe('mutations', () => {
    test.beforeEach(async ({ page }) => {
      await page.goto('?no-console&callback&throttle-wait=0');
      await page.locator(accentedSelector).first().waitFor();
    });

    test('adding an element with an issue results in one more element with issues displayed', async ({
      page,
    }) => {
      const initialCount = await page.locator(accentedSelector).count();
      const button = await page.getByRole('button', { name: 'Add one element with an issue' });
      await button.click();
      const newButton1 = await page.getByRole('button', { name: 'Button 1' });
      await expect(newButton1).toHaveAttribute(accentedDataAttr);
      const finalCount = await page.locator(accentedSelector).count();
      const finalTriggerCount = await page.locator(accentedTriggerElementName).count();
      expect(finalCount).toBe(initialCount + 1);
      expect(finalTriggerCount).toBe(finalCount);
    });

    test('removing an element with an issue results in one fewer elements with issues displayed', async ({
      page,
    }) => {
      const initialCount = await page.locator(accentedSelector).count();
      const button = await page.getByRole('button', { name: 'Remove button' });
      await button.click();
      await expect(page.locator(accentedSelector)).toHaveCount(initialCount - 1);
      // The removed element takes its attribute with it, but its trigger is a sibling
      // that stays until the next scan.
      await expect(page.locator(accentedTriggerElementName)).toHaveCount(initialCount - 1);
    });

    test('removing an issue from an element with one issue results in one fewer elements with issues displayed', async ({
      page,
    }) => {
      const buttonWithIssue = page.locator('#button-with-single-issue');
      await expect(buttonWithIssue).toHaveAttribute(accentedDataAttr);
      const initialCount = await page.locator(accentedSelector).count();
      const button = await page.getByRole('button', { name: 'Add text to button' });
      await button.click();
      await expect(buttonWithIssue).not.toHaveAttribute(accentedDataAttr);
      const finalCount = await page.locator(accentedSelector).count();
      const finalTriggerCount = await page.locator(accentedTriggerElementName).count();
      expect(finalCount).toBe(initialCount - 1);
      expect(finalTriggerCount).toBe(finalCount);
    });

    test.describe('descendant-dependent rules', () => {
      test('aria-hidden-focus: issue appears on ancestor when a focusable grandchild is added', async ({
        page,
      }) => {
        await page.locator(accentedSelector).first().waitFor();
        const container = page.locator('#aria-hidden-focus-container');
        await expect(container).not.toHaveAttribute(accentedDataAttr);
        await page.getByRole('button', { name: 'Add focusable element' }).click();
        await expect(container).toHaveAttribute(accentedDataAttr);
      });

      test('nested-interactive: issue disappears from ancestor when the interactive grandchild is removed', async ({
        page,
      }) => {
        const outer = page.locator('#nested-interactive-outer');
        await expect(outer).toHaveAttribute(accentedDataAttr);
        await page.getByRole('button', { name: 'Remove link' }).click();
        await expect(outer).not.toHaveAttribute(accentedDataAttr);
      });
    });

    test('causing a mutation in a ShadowRoot doesn’t cause an axe.run error', async ({ page }) => {
      // See https://github.com/dequelabs/axe-core/issues/4941
      const consoleErrors: string[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error') {
          consoleErrors.push(message.text());
        }
      });
      (await page.getByRole('button', { name: 'Move button directly to shadow root' })).click();
      await page.waitForTimeout(1200);
      expect(consoleErrors).toHaveLength(0);
    });
  });

  test.describe('rendering', () => {
    test.beforeEach(async ({ page }) => {
      await page.goto('/');
      await page.locator(accentedSelector).first().waitFor();
    });

    test('sizes of Accented elements don’t fall below a certain threshold', async ({ page }) => {
      const round = (value: string) => Math.round(Number.parseFloat(value) * 10) / 10;

      const sizes = [
        // Default base font size, which in most browsers is 16px
        { baseFontSize: '', expectedTriggerSize: 32, expectedIssueLinkFontSize: 19.2 },
        // When base font size grows, Accented elements also grow
        { baseFontSize: '24px', expectedTriggerSize: 48, expectedIssueLinkFontSize: 28.8 },
        // When base font size shrinks, Accented elements stay at the base size
        // (so they don't become unreadable)
        { baseFontSize: '8px', expectedTriggerSize: 32, expectedIssueLinkFontSize: 19.2 },
      ];

      for (const { baseFontSize, expectedTriggerSize, expectedIssueLinkFontSize } of sizes) {
        await page.goto(`?base-font-size=${baseFontSize}`);
        const buttonWithIssue = await page.locator('#button-with-single-issue');
        const triggerContainer = await getTriggerContainer(page, buttonWithIssue);
        const trigger = await getTrigger(triggerContainer);
        const triggerInlineSize = await trigger.evaluate(
          (node) => window.getComputedStyle(node).inlineSize,
        );
        await expect(round(triggerInlineSize)).toBe(expectedTriggerSize);

        await trigger.click();
        const issueLink = await page.getByRole('link', {
          name: 'Buttons must have discernible text',
        });
        const issueLinkFontSize = await issueLink.evaluate(
          (node) => window.getComputedStyle(node).fontSize,
        );
        await expect(round(issueLinkFontSize)).toBe(expectedIssueLinkFontSize);
      }
    });

    test('triggers are rendered in the correct positions, and are all interactable', async ({
      page,
      browserName,
    }) => {
      const elements = await page.locator(accentedSelector).all();
      for (const element of elements) {
        await element.scrollIntoViewIfNeeded();
        await page.waitForTimeout(200);
        const triggerContainer = await getTriggerContainer(page, element);
        const direction = await triggerContainer.evaluate(
          (el) => window.getComputedStyle(el).direction,
        );
        // Temporarily exclude rtl elements from the position assertion,
        // until the regression is fixed: https://bugzilla.mozilla.org/show_bug.cgi?id=2031145
        if (!(browserName === 'firefox' && direction === 'rtl')) {
          await expectElementAndTriggerToBeAligned(element, triggerContainer);
        }

        const issueDialog = await openAccentedDialog(page, element);
        await expect(issueDialog).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(issueDialog).not.toBeVisible();
      }
    });

    test('trigger positions are updated on page resize', async ({ page }) => {
      await page.getByRole('button', { name: 'Toggle text direction' }).click();
      const elements = await page.locator(accentedSelector).all();
      for (const element of elements) {
        await element.scrollIntoViewIfNeeded();
        await page.waitForTimeout(200);
        const triggerContainer = await getTriggerContainer(page, element);
        await expectElementAndTriggerToBeAligned(element, triggerContainer);
      }
      await page.setViewportSize({ width: 400, height: 400 });
      for (const element of elements) {
        await element.scrollIntoViewIfNeeded();
        await page.waitForTimeout(200);
        const triggerContainer = await getTriggerContainer(page, element);
        await expectElementAndTriggerToBeAligned(element, triggerContainer);
      }
    });

    test('trigger positions get updated in scrollable regions and are hidden from view when scrolled out', async ({
      page,
    }) => {
      const scrollableRegion = await page.locator('#scrollable-region');
      const button1 = await page.locator('#scrollable-test-button-1');
      const button1TriggerContainer = await getTriggerContainer(page, button1);
      const button1Trigger = await getTrigger(button1TriggerContainer);
      const button2 = await page.locator('#scrollable-test-button-2');
      const button2TriggerContainer = await getTriggerContainer(page, button2);
      const button2Trigger = await getTrigger(button2TriggerContainer);

      async function expectToBeHiddenOutsideScrollableRegion(element: Locator) {
        await expect(element).not.toBeVisible();
      }

      await scrollableRegion.scrollIntoViewIfNeeded();
      await page.waitForTimeout(200);
      await expect(button1Trigger).toBeVisible();
      await expectElementAndTriggerToBeAligned(button1, button1TriggerContainer);
      await expectToBeHiddenOutsideScrollableRegion(button2Trigger);

      await scrollableRegion.evaluate((element) => element.scrollBy(0, 10));
      await page.waitForTimeout(200);
      await expect(button1Trigger).toBeVisible();
      await expectElementAndTriggerToBeAligned(button1, button1TriggerContainer);
      await expectToBeHiddenOutsideScrollableRegion(button2Trigger);

      await button2.scrollIntoViewIfNeeded();
      await page.waitForTimeout(200);
      await expectToBeHiddenOutsideScrollableRegion(button1TriggerContainer);
      await expect(button2Trigger).toBeVisible();
      await expectElementAndTriggerToBeAligned(button2, button2TriggerContainer);
    });

    test('trigger position is correct for a sticky positioned element', async ({ page }) => {
      const button2 = await page.locator('#scrollable-test-button-2');
      const stickyElement = await page.locator('#sticky');
      const stickyElementTriggerContainer = await getTriggerContainer(page, stickyElement);

      await button2.scrollIntoViewIfNeeded();
      await page.waitForTimeout(200);
      await expectElementAndTriggerToBeAligned(stickyElement, stickyElementTriggerContainer);
    });

    test('outlines change color if certain CSS props are set', async ({ page }) => {
      await page.goto('?name=green-accented');
      const buttonWithIssue = await page
        .getByRole('button')
        .and(page.locator('[data-green-accented]'))
        .first();
      const outlineColor = await buttonWithIssue.evaluate((buttonElement) => {
        const computedStyle = window.getComputedStyle(buttonElement);
        return computedStyle.getPropertyValue('outline-color');
      });
      await expect(outlineColor).toBe('rgb(0, 128, 0)');
    });

    test('trigger is interactable if the element with issues has a z-index', async ({ page }) => {
      const buttonWithIssue = await page.locator('#z-index-button');
      await buttonWithIssue.scrollIntoViewIfNeeded();
      const triggerContainer = await getTriggerContainer(page, buttonWithIssue);
      const trigger = await getTrigger(triggerContainer);
      await trigger.click();
    });

    test('a trigger is added for issues in the <html> element', async ({ page }) => {
      const html = await page.locator('html');
      const triggerContainer = await getTriggerContainer(page, html);
      await expect(triggerContainer).toBeVisible();
    });

    test('a trigger is positioned correctly on a fixed-positioned element', async ({ page }) => {
      const fixedPositionSection = await page.locator('section#fixed-position');
      const triggerContainer = await getTriggerContainer(page, fixedPositionSection);
      await page.mouse.wheel(0, 10);
      await expectElementAndTriggerToBeAligned(fixedPositionSection, triggerContainer);
    });

    test('a trigger’s position remains correct on transforms', async ({ page }) => {
      const elementWithTransforms = await page.locator('#transformed-button');
      const triggerContainer = await getTriggerContainer(page, elementWithTransforms);
      await page.waitForTimeout(200);
      await expectElementAndTriggerToBeAligned(elementWithTransforms, triggerContainer);
      (await page.getByRole('button', { name: 'Change button transform' })).click();
      await page.waitForTimeout(200);
      await expectElementAndTriggerToBeAligned(elementWithTransforms, triggerContainer);
      (await page.getByRole('button', { name: 'Change section transform' })).click();
      await page.waitForTimeout(200);
      await expectElementAndTriggerToBeAligned(elementWithTransforms, triggerContainer);
    });

    test.describe('anchor positioning', () => {
      test('element with no anchors', async ({ page }) => {
        const element = await page.getByRole('button', { name: 'Button with no anchors' });
        const id = await element.getAttribute(accentedDataAttr);
        const style = await element.getAttribute('style');
        await expect(style).toBe(`anchor-name: --accented-anchor-${id};`);

        await page.getByRole('button', { name: 'Toggle Accented' }).click();

        const styleAfterToggling = await element.getAttribute('style');
        await expect(styleAfterToggling).toBe('');
      });

      test('element with anchors in a stylesheet', async ({ page }) => {
        const element = await page.getByRole('button', {
          name: 'Button with anchors in a stylesheet',
        });
        const id = await element.getAttribute(accentedDataAttr);
        const style = await element.getAttribute('style');
        await expect(style).toBe(`anchor-name: --foo, --bar, --accented-anchor-${id};`);

        await page.getByRole('button', { name: 'Toggle Accented' }).click();

        const styleAfterToggling = await element.getAttribute('style');
        await expect(styleAfterToggling).toBe('anchor-name: --foo, --bar;');
      });

      test('element with anchors in a style attribute', async ({ page }) => {
        const element = await page.getByRole('button', {
          name: 'Button with anchors in a style attribute',
        });
        const id = await element.getAttribute(accentedDataAttr);
        const style = await element.getAttribute('style');
        await expect(style).toBe(`anchor-name: --foo, --bar, --accented-anchor-${id};`);

        await page.getByRole('button', { name: 'Toggle Accented' }).click();

        const styleAfterToggling = await element.getAttribute('style');
        await expect(styleAfterToggling).toBe('anchor-name: --foo, --bar;');
      });
    });

    test('dialog styles are unaffected by host app styles', async ({ page }) => {
      await page.goto('?small-caps');
      await openAccentedDialog(page, '#over-2-issues');
      const heading = await page.getByRole('heading', { name: 'Accessibility issues' });
      const fontVariant = await heading.evaluate(
        (node) => window.getComputedStyle(node).fontVariant,
      );
      await expect(fontVariant).toBe('normal');
    });
  });

  test.describe('console output', () => {
    /**
     * Collects the top-level messages that Accented logs (all of them mention "(Accented, …)").
     */
    function collectAccentedMessages(page: Page) {
      const messages: Array<string> = [];
      page.on('console', (msg) => {
        if (msg.text().includes('(Accented, ')) {
          messages.push(msg.text());
        }
      });
      return messages;
    }

    function waitForSummary(page: Page) {
      return page.waitForEvent('console', {
        predicate: (msg) =>
          /\d+ accessibility issues? in \d+ elements? \(Accented, /.test(msg.text()),
      });
    }

    test('logs the overall number of issues and elements with issues to the console', async ({
      page,
    }) => {
      const summaryPattern = /(\d+) accessibility issues? in (\d+) elements?/;

      // Start listening before navigating: the first scan can finish before `goto` resolves.
      // Match only the summary with counts: Accented logs "No accessibility issues" on startup,
      // before the first scan has finished.
      const consoleMessagePromise = page.waitForEvent('console', {
        predicate: (msg) => summaryPattern.test(msg.text()) && msg.text().includes('Accented'),
      });
      await page.goto('/');
      const consoleMessage = await consoleMessagePromise;

      const match = consoleMessage.text().match(summaryPattern);
      expect(match).toBeTruthy();

      if (match?.[1] && match[2]) {
        const issueCount = parseInt(match[1], 10);
        const elementCount = parseInt(match[2], 10);
        expect(issueCount).toBeGreaterThan(0);
        expect(elementCount).toBeGreaterThan(0);
      }
    });

    test('logs element groups with impact levels when there are 5 or fewer total issues, and doesn’t log top-level groups', async ({
      page,
    }) => {
      await page.goto(
        '?axe-context-selector=body&disable-rules=button-name,aria-allowed-attr,aria-valid-attr-value,svg-img-alt,valid-lang,autocomplete-valid,color-contrast,nested-interactive',
      );

      const consoleMessages: any[] = [];
      page.on('console', (msg) => {
        consoleMessages.push(msg);
      });

      // Wait for the main Accented console message
      await page.waitForEvent('console', {
        predicate: (msg) =>
          msg.text().includes('accessibility issue') && msg.text().includes('Accented'),
      });

      // Wait a bit more for all element groups to be logged
      await page.waitForTimeout(500);

      // Find collapsed group messages for elements (those containing impact levels)
      const groupCollapsedMessages = consoleMessages.filter(
        (msg) => msg.type() === 'startGroupCollapsed',
      );

      const topLevelGroupMessages = groupCollapsedMessages.filter(
        (msg) => msg.text().includes('All by element') || msg.text().includes('All by issue type'),
      );

      expect(topLevelGroupMessages.length).toBe(0);

      const elementGroupMessages = groupCollapsedMessages.filter((msg) =>
        /\d+ (minor|moderate|serious|critical)/.test(msg.text()),
      );

      // Should have 5 or fewer collapsed element groups
      expect(elementGroupMessages.length).toBeGreaterThan(0);
      expect(elementGroupMessages.length).toBeLessThanOrEqual(5);
    });

    test('logs top-level groups when there are over 5 total issues', async ({ page }) => {
      await page.goto('/');

      const consoleMessages: any[] = [];
      page.on('console', (msg) => {
        consoleMessages.push(msg);
      });

      // Wait for the main Accented console message
      await page.waitForEvent('console', {
        predicate: (msg) =>
          msg.text().includes('accessibility issue') && msg.text().includes('Accented'),
      });

      // Wait a bit more for all element groups to be logged
      await page.waitForTimeout(500);

      // Find collapsed group messages for elements (those containing impact levels)
      const groupCollapsedMessages = consoleMessages.filter(
        (msg) => msg.type() === 'startGroupCollapsed',
      );

      const topLevelGroupMessages = groupCollapsedMessages.filter(
        (msg) => msg.text().includes('All by element') || msg.text().includes('All by issue type'),
      );

      expect(topLevelGroupMessages.length).toBe(2);

      const elementGroupMessages = groupCollapsedMessages.filter((msg) =>
        /\d+ (minor|moderate|serious|critical)/.test(msg.text()),
      );

      // Should have more than 5 collapsed element groups
      expect(elementGroupMessages.length).toBeGreaterThan(5);
    });

    test('logs nothing before the first scan completes', async ({ page }) => {
      // Start listening before navigating, so that a scan that finishes before `load` isn’t missed.
      const accentedMessages = collectAccentedMessages(page);
      // The summary with counts is only logged once the first scan’s results are in.
      const summary = waitForSummary(page);
      await page.goto('/');
      await summary;
      // Nothing from Accented came before it.
      expect(accentedMessages).toHaveLength(1);
    });

    test('logs the absence of issues if the first scan finds none', async ({ page }) => {
      // Start listening before navigating, so that a scan that finishes before `load` isn’t missed.
      const firstAccentedMessage = page.waitForEvent('console', {
        predicate: (msg) => msg.text().includes('(Accented, '),
      });
      await page.goto('?axe-context-selector=%23toggleAccented');
      expect((await firstAccentedMessage).text()).toMatch(/^No accessibility issues/);
    });

    test('logs nothing after a scan that doesn’t change the issues', async ({ page }) => {
      const accentedMessages = collectAccentedMessages(page);
      // The devapp logs this from Accented's callback, which runs after the logger for each scan.
      let scanCount = 0;
      page.on('console', (msg) => {
        if (msg.text().startsWith('Scan context:')) {
          scanCount++;
        }
      });
      await page.goto('?scan-context&throttle-wait=100');
      await expect.poll(() => scanCount).toBe(1);
      expect(accentedMessages).toHaveLength(1);

      // Causes a scan that finds no new issues.
      await page.getByRole('button', { name: 'Add many elements with no issues' }).click();
      await expect.poll(() => scanCount).toBe(2);
      expect(accentedMessages).toHaveLength(1);
    });

    test('when Accented is toggled off and on, logs nothing before the first scan completes', async ({
      page,
    }) => {
      const toggleButton = page.getByRole('button', { name: 'Toggle Accented' });
      const initialSummary = waitForSummary(page);
      await page.goto('/');
      await initialSummary;
      await toggleButton.click();

      const accentedMessages = collectAccentedMessages(page);
      // The summary with counts is only logged once the first scan’s results are in.
      const summaryAfterReEnabling = waitForSummary(page);
      await toggleButton.click();
      await summaryAfterReEnabling;
      // Nothing from Accented came before it.
      expect(accentedMessages).toHaveLength(1);
    });

    test('when Accented is toggled off, it does not log an extra message', async ({ page }) => {
      await page.goto('/');
      let accentedMessageCount = 0;
      page.on('console', (msg) => {
        if (msg.text().includes('accessibility issue') && msg.text().includes('Accented')) {
          accentedMessageCount++;
        }
      });
      await page.locator(accentedSelector).first().waitFor();
      await page.getByRole('button', { name: 'Toggle Accented' }).click();
      const count = await page.locator(accentedSelector).count();
      await expect(count).toBe(0);
      await expect(accentedMessageCount).toBe(1);
    });

    test('console output can be disabled', async ({ page }) => {
      await page.goto('?no-console');
      let accentedMessageCount = 0;
      page.on('console', (msg) => {
        if (msg.text().includes('accessibility issue') && msg.text().includes('Accented')) {
          accentedMessageCount++;
        }
      });
      await page.locator(accentedSelector).first().waitFor();
      await expect(accentedMessageCount).toBe(0);
    });
  });

  test.describe('page output', () => {
    test('when page output is disabled, outlines and triggers are not added to the page', async ({
      page,
    }) => {
      await page.goto('?no-page');

      // Wait a moment for scanning to occur
      await page.waitForTimeout(1500);

      // No triggers should be added to the page
      const triggerCount = await page.locator(accentedTriggerElementName).count();
      await expect(triggerCount).toBe(0);

      // No elements should have the accented data attribute
      const accentedElementsCount = await page.locator(accentedSelector).count();
      await expect(accentedElementsCount).toBe(0);
    });

    test('when page output is disabled, console output still works', async ({ page }) => {
      await page.goto('?no-page');

      // Wait for the main Accented console message
      await page.waitForEvent('console', {
        predicate: (msg) =>
          msg.text().includes('accessibility issue') && msg.text().includes('Accented'),
      });
    });

    test('when both page and console output are disabled, scanning still occurs', async ({
      page,
    }) => {
      await page.goto('?no-page&no-console&callback');

      // Wait for callback to be called and log elements
      const consoleMessage = await page.waitForEvent('console', {
        predicate: (msg) => msg.text().includes('Elements from callback:'),
      });

      // Verify the callback received elements
      const callbackOutput = consoleMessage.text();
      await expect(callbackOutput).toContain('Elements from callback:');
    });

    test('when page output is disabled, no stylesheets are added to the document', async ({
      page,
    }) => {
      await page.goto('?no-page');

      // Check that no Accented stylesheets were added
      const adoptedStyleSheets = await page.evaluate(() => document.adoptedStyleSheets);
      await expect(adoptedStyleSheets).toHaveLength(0);
    });
  });

  test.describe('web platform support', () => {
    test('if the issue is within a link, the link isn’t followed', async ({ page }) => {
      await page.goto('/');
      const elementWithIssue = await page.locator('#issue-in-a-link-issue');
      const triggerContainer = await getTriggerContainer(page, elementWithIssue);
      const trigger = await getTrigger(triggerContainer);
      await elementWithIssue.scrollIntoViewIfNeeded();
      await trigger.click();
      const closeButton = await page.getByRole('button', { name: 'Close' });
      await closeButton.click();
      const hash = new URL(await page.url()).hash;
      expect(hash).toBe('');
    });

    test('when trigger is clicked, a click handler on an ancestor isn’t invoked', async ({
      page,
    }) => {
      await page.goto('?throttle-wait=500&no-leading&no-console');

      let messageCount = 0;
      page.on('console', () => {
        messageCount++;
      });

      const link = await page.locator('#issue-in-a-link-link');
      await link.scrollIntoViewIfNeeded();
      await link.click();
      await expect(messageCount).toBe(1);

      const elementWithIssue = await page.locator(`#issue-in-a-link-issue${accentedSelector}`);
      const triggerContainer = await getTriggerContainer(page, elementWithIssue);
      const trigger = await getTrigger(triggerContainer);
      await elementWithIssue.scrollIntoViewIfNeeded();
      await trigger.click();
      const closeButton = await page.getByRole('button', { name: 'Close' });
      await closeButton.click();

      await expect(messageCount).toBe(1);
    });

    test('issues in modal dialogs get reported correctly', async ({ page }) => {
      await page.goto('/');
      await page.getByRole('button', { name: 'Open modal dialog' }).click();
      const modalDialog = await page.locator('#modal-dialog');
      await modalDialog.locator(accentedSelector).first().waitFor();
      const issueDialog = await openAccentedDialog(page, '#modal-dialog-button');
      await expect(issueDialog).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(issueDialog).not.toBeVisible();
      await expect(modalDialog).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(modalDialog).not.toBeVisible();
    });

    test('issues in non-modal dialogs get reported correctly', async ({ page }) => {
      await page.goto('/');
      await page.getByRole('button', { name: 'Open non-modal dialog' }).click();
      const nonModalDialog = await page.locator('#non-modal-dialog');
      await nonModalDialog.locator(accentedSelector).first().waitFor();
      const issueDialog = await openAccentedDialog(page, '#non-modal-dialog-button');
      await expect(issueDialog).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(issueDialog).not.toBeVisible();
      await expect(nonModalDialog).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(nonModalDialog).toBeVisible();
    });

    test('issues in details elements get reported correctly', async ({ page }) => {
      await page.goto('/');
      const details = await page.locator('#details');
      const elementsWithIssues = await details.locator(accentedSelector);
      await page.locator(accentedSelector).first().waitFor();
      await expect(await elementsWithIssues.count()).toBe(0);
      await details.locator('summary').click();
      await elementsWithIssues.first().waitFor();
      await expect(await elementsWithIssues.count()).toBeGreaterThan(0);
    });

    test('the Accented trigger on a <summary> is visible when collapsed', async ({ page }) => {
      await page.goto('/');

      const summaryContainer = await page.locator('#summary');
      await summaryContainer.scrollIntoViewIfNeeded();

      const summary = await summaryContainer.locator('summary');

      const triggerContainer = await getTriggerContainer(page, summary);

      await expect(triggerContainer).toBeVisible();
    });

    test('issue triggers are correctly positioned in fullscreen mode', async ({ page }) => {
      await page.goto('/');
      const fullscreenContainer = await page.locator('#fullscreen-container');
      const elementWithIssues = await fullscreenContainer.locator(accentedSelector).first();
      await page.getByRole('button', { name: 'Enter fullscreen' }).click();
      await page.waitForTimeout(1000);
      const triggerContainer = await getTriggerContainer(page, elementWithIssues);
      await expectElementAndTriggerToBeAligned(elementWithIssues, triggerContainer);
    });

    // This ensures that we don't use instanceof
    test('element with an issue moved from an iframe behaves as expected', async ({ page }) => {
      await page.goto('/');
      (await page.getByRole('button', { name: 'Move element from iframe' })).click();
      const elementWithIssue = await page.locator(`#button-from-iframe${accentedSelector}`);
      await elementWithIssue.scrollIntoViewIfNeeded();
      await page.waitForTimeout(200);
      const triggerContainer = await getTriggerContainer(page, elementWithIssue);
      await expectElementAndTriggerToBeAligned(elementWithIssue, triggerContainer);
    });

    test.describe('shadow DOM', () => {
      test.beforeEach(async ({ page }) => {
        await page.goto('/');
      });

      test('the shadow root that contains elements with issues gets the Accented stylesheet', async ({
        page,
      }) => {
        const shadowDOMContainer1 = await page.locator('#shadow-dom-container-1');
        const adoptedStyleSheets = await shadowDOMContainer1.evaluate(
          (element) => element.shadowRoot?.adoptedStyleSheets,
        );
        await expect(adoptedStyleSheets).toHaveLength(1);
      });

      test('the shadow root that doesn’t contain elements with issues doesn’t get the Accented stylesheet', async ({
        page,
      }) => {
        const shadowDOMContainer2 = await page.locator('#shadow-dom-container-2');
        const adoptedStyleSheets = await shadowDOMContainer2.evaluate(
          (element) => element.shadowRoot?.adoptedStyleSheets,
        );
        await expect(adoptedStyleSheets).toHaveLength(0);
      });
    });

    test('an issue in a nested SVG is reported in the console, but an outline and trigger are not rendered for it', async ({
      page,
    }) => {
      // Start listening before navigating, so that a scan that finishes before `load` isn’t missed.
      // Match only the summary with counts, to make sure that the issue is actually found.
      const consoleMessage = page.waitForEvent('console', {
        predicate: (msg) => /\d+ accessibility issues? in \d+ elements?/.test(msg.text()),
      });
      await page.goto('?axe-context-selector=%23nested-svg');
      await consoleMessage;

      const count = await page.locator(accentedSelector).count();
      await expect(count).toBe(0);

      const triggerCount = await page.locator(accentedTriggerElementName).count();
      await expect(triggerCount).toBe(0);
    });

    test('an issue inside <head> is reported in the console, but a trigger is not rendered for it', async ({
      page,
    }) => {
      // Start listening before navigating, so that a scan that finishes before `load` isn’t missed.
      // Match only the summary with counts, to make sure that the issue is actually found.
      const consoleMessage = page.waitForEvent('console', {
        predicate: (msg) => /\d+ accessibility issues? in \d+ elements?/.test(msg.text()),
      });
      await page.goto('?axe-context-selector=head');
      await consoleMessage;

      const count = await page.locator(accentedSelector).count();
      await expect(count).toBe(0);

      const triggerCount = await page.locator(accentedTriggerElementName).count();
      await expect(triggerCount).toBe(0);
    });

    test('issues in table cells don’t break the table layout', async ({ page }) => {
      await page.goto('?axe-context-selector=%23table');
      await page.locator(accentedSelector).first().waitFor();

      const tableSection = await page.locator('#table');
      await tableSection.scrollIntoViewIfNeeded();

      const count = await page.locator(`${accentedSelector}:is(th, td)`).count();
      await expect(count).toBe(2);

      const rows = await tableSection.locator('tr').all();
      for (const row of rows) {
        expect(await row.evaluate((node) => node.children.length)).toBe(3);
      }
    });
  });

  test.describe('issue dialogs', () => {
    test('dialog is displayed and contains the element HTML and the expected number of issue descriptions', async ({
      page,
    }) => {
      await page.goto('/');
      const dialog = await openAccentedDialog(page, '#over-2-issues');
      await expect(dialog).toBeVisible();
      const issueDescriptions = await dialog.locator('#issues > li');
      expect(await issueDescriptions.count()).toBeGreaterThan(2);
      await expect(dialog).toContainText('role="directory"');
    });

    for (const url of [
      '?remove-some-issues-on-timeout',
      '?remove-all-issues-on-timeout',
      '?remove-element-on-timeout',
    ]) {
      test(`issue descriptions and element HTML are not updated when on ${url}`, async ({
        page,
      }) => {
        await page.goto(url);
        const dialog = await openAccentedDialog(page, '#over-2-issues');
        const initialIssueDescriptionCount = await dialog.locator('#issues > li').count();
        await expect(dialog).toContainText('role="directory"');
        const statusElement = page.locator('#issues-updated-status');
        await statusElement.waitFor();
        // Give the DOM a chance to stabilize
        await page.waitForTimeout(500);
        const updatedIssueDescriptionCount = await dialog.locator('#issues > li').count();
        expect(updatedIssueDescriptionCount).toBe(initialIssueDescriptionCount);
        await expect(dialog).not.toContainText('role=""');
      });
    }

    test('dialog can be dismissed by clicking the mouse outside the dialog', async ({ page }) => {
      await page.goto('/');
      const dialog = await openAccentedDialog(page, '#various-impacts');
      await expect(dialog).toBeVisible();
      await page.mouse.click(10, 10);
      await expect(dialog).not.toBeVisible();
    });

    test('dialog can be dismissed by pressing Escape, and the keydown event doesn’t propagate', async ({
      page,
    }) => {
      await page.goto('?no-console');
      let messageCount = 0;
      page.on('console', (event) => {
        messageCount++;
        console.log(event);
      });
      const dialog = await openAccentedDialog(page, '#various-impacts');
      await expect(dialog).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(dialog).not.toBeVisible();
      expect(messageCount).toBe(0);
    });
  });

  test.describe('mutation observer', () => {
    test('causes a single scan when the mutation list consists of more than one event', async ({
      page,
    }) => {
      await page.goto('?no-console&callback&throttle-wait=0');
      // Wait for the first console message
      await page.waitForEvent('console');

      let messageCount = 0;
      page.on('console', () => {
        messageCount++;
      });
      await page.getByRole('button', { name: 'Add two elements with issues' }).click();
      await page.waitForTimeout(200);
      await expect(messageCount).toBe(1);
    });
  });

  test.describe('API', () => {
    test.describe('validations', () => {
      test('throws an error if options is not an object', async ({ page, expectErrors }) => {
        expectErrors(1);
        await page.goto('?options-invalid=foo');
      });
      test('throws an error if throttle is not an object', async ({ page, expectErrors }) => {
        expectErrors(1);
        await page.goto('?throttle-invalid=foo');
      });
      test('throws an error if throttle.wait is negative', async ({ page, expectErrors }) => {
        expectErrors(1);
        await page.goto('?throttle-wait=-1');
      });
      test('throws an error if throttle.wait is not a number', async ({ page, expectErrors }) => {
        expectErrors(1);
        await page.goto('?throttle-wait-invalid=foo');
      });
      test('throws an error if output is not an object', async ({ page, expectErrors }) => {
        expectErrors(1);
        await page.goto('?output-invalid=foo');
      });
      test('throws an error if callback is not a function', async ({ page, expectErrors }) => {
        expectErrors(1);
        await page.goto('?callback-invalid=foo');
      });
      test('throws an error if name is invalid (starts with a number)', async ({
        page,
        expectErrors,
      }) => {
        expectErrors(1);
        await page.goto('?name=1foo');
      });
      test('throws an error if name is invalid (contains an uppercase character)', async ({
        page,
        expectErrors,
      }) => {
        expectErrors(1);
        await page.goto('?name=baR');
      });
      test('throws an error if name is invalid (contains unicode)', async ({
        page,
        expectErrors,
      }) => {
        expectErrors(1);
        await page.goto('?name=hello-你好');
      });
      test('throws an error if axeOptions is not an object', async ({ page, expectErrors }) => {
        expectErrors(1);
        await page.goto('?axe-options-invalid=foo');
      });
      test('throws an error if axeOptions contains unsupported keys', async ({
        page,
        expectErrors,
      }) => {
        expectErrors(1);
        await page.goto('?axe-options-reporter=v1');
      });
    });

    test.describe('callback', () => {
      test('elements with issues', async ({ page }) => {
        await page.goto('?callback&no-console');
        const consoleMessage = await page.waitForEvent('console');
        const arg1 = await consoleMessage.args()[0]?.jsonValue();
        await expect(arg1).toEqual('Elements from callback:');
      });

      // Besides being a functional test, this one guards performance:
      // a scan after a mutation should only cover what changed, not the whole document.
      test('uses expected scan context', async ({ page }) => {
        await page.goto('?disable&no-console&scan-context&throttle-wait=100&no-leading');
        await page.getByRole('button', { name: 'Toggle Accented' }).click();
        await page.waitForEvent('console');

        let contextLength: number | undefined;
        let contextElementId: string | undefined;

        page.on('console', async (message) => {
          const args = message.args();
          expect(args[1]).toBeTruthy();
          if (!args[1]) {
            return;
          }
          const { length, id } = await args[1].evaluate((scanContext) => {
            return {
              length: scanContext.length,
              id: scanContext[0].id,
            };
          })!;
          contextLength = length;
          contextElementId = id;
        });

        await page.getByRole('button', { name: 'Add one element with an issue' }).click();

        await page.waitForTimeout(500);

        expect(contextLength).toBe(1);
        expect(contextElementId).toBe('few-elements');
      });
    });

    test('name', async ({ page }) => {
      await page.goto('?name=my-name');
      await page.locator('[data-my-name]').first().waitFor();
      const count = await page.locator('[data-my-name]').count();
      await expect(count).toBeGreaterThan(0);
    });

    test.describe('throttle', () => {
      test('leading: false', async ({ page }) => {
        await page.goto('?throttle-wait=100&no-leading');
        const count = await page.locator(accentedSelector).count();
        await expect(count).toBe(0);
        await page.waitForTimeout(1000);
        const countAfter = await page.locator(accentedSelector).count();
        await expect(countAfter).toBeGreaterThan(0);
      });

      test('adding new elements with leading: true', async ({ page }) => {
        await page.goto('?throttle-wait=300');
        await page.waitForTimeout(350);
        const button = await page.getByRole('button', { name: 'Add one element with an issue' });
        await button.click();
        await button.click();
        const newButton1 = await page.getByRole('button', { name: 'Button 1' });
        const newButton2 = await page.getByRole('button', { name: 'Button 2' });
        await expect(newButton1).toHaveAttribute(accentedDataAttr);
        await expect(newButton2).not.toHaveAttribute(accentedDataAttr, { timeout: 50 });
        await page.waitForTimeout(350);
        await expect(newButton1).toHaveAttribute(accentedDataAttr);
        await expect(newButton2).toHaveAttribute(accentedDataAttr);
      });

      test('adding new elements with leading: false', async ({ page }) => {
        await page.goto('?throttle-wait=1000&no-leading');
        await page.waitForTimeout(1100);
        const button = await page.getByRole('button', { name: 'Add one element with an issue' });
        await button.click();
        await button.click();
        const newButton1 = await page.getByRole('button', { name: 'Button 1' });
        const newButton2 = await page.getByRole('button', { name: 'Button 2' });
        await expect(newButton1).not.toHaveAttribute(accentedDataAttr, { timeout: 50 });
        await expect(newButton2).not.toHaveAttribute(accentedDataAttr, { timeout: 50 });
        await page.waitForTimeout(1100);
        await expect(newButton1).toHaveAttribute(accentedDataAttr);
        await expect(newButton2).toHaveAttribute(accentedDataAttr);
      });
    });

    test('runOnly', async ({ page }) => {
      await page.goto('?run-only-tags=wcag21aa');
      await page.locator(accentedSelector).first().waitFor();
      const count = await page.locator(accentedSelector).count();
      // We only added one element with a WCAG 2.1 AA issue.
      await expect(count).toBe(1);
    });

    test('rules', async ({ page }) => {
      await page.goto('/');
      await page.locator(accentedSelector).first().waitFor();
      const totalCount = await page.locator(accentedSelector).count();
      await expect(totalCount).toBeGreaterThan(0);
      await page.goto('?disable-rules=button-name');
      await page.locator(accentedSelector).first().waitFor();
      const countWithoutButtonName = await page.locator(accentedSelector).count();
      await expect(countWithoutButtonName).toBeGreaterThan(1);
      await expect(countWithoutButtonName).toBeLessThan(totalCount);
    });

    test.describe('context', () => {
      test('selector', async ({ page }) => {
        await page.goto('/');
        await page.locator(accentedSelector).first().waitFor();
        const totalCount = await page.locator(accentedSelector).count();
        await expect(totalCount).toBeGreaterThan(0);
        await page.goto('?axe-context-selector=button');
        await page.locator(accentedSelector).first().waitFor();
        const countOnlyButtons = await page.locator(accentedSelector).count();
        await expect(countOnlyButtons).toBeGreaterThan(1);
        await expect(countOnlyButtons).toBeLessThan(totalCount);
      });

      test('element', async ({ page }) => {
        await page.goto('/');
        await page.locator(accentedSelector).first().waitFor();
        const totalCount = await page.locator(accentedSelector).count();
        await expect(totalCount).toBeGreaterThan(0);
        await page.goto('?axe-context-body');
        await page.locator(accentedSelector).first().waitFor();
        const countOnlyBody = await page.locator(accentedSelector).count();
        await expect(countOnlyBody).toBeGreaterThan(1);
        await expect(countOnlyBody).toBeLessThan(totalCount);

        // Also implicitly testing that passing an element as context
        // doesn't throw an error.
        // This was happening when deepMerge was trying to merge two Node instances.
      });

      test('shadow DOM selector', async ({ page }) => {
        await page.goto('/');
        await page.locator(accentedSelector).first().waitFor();
        const totalCount = await page.locator(accentedSelector).count();
        await expect(totalCount).toBeGreaterThan(0);
        await page.goto('?axe-context-shadow-dom');
        await page.locator(accentedSelector).first().waitFor();
        const countOnlyShadowDom = await page.locator(accentedSelector).count();
        await expect(countOnlyShadowDom).toBeGreaterThan(0);
        await expect(countOnlyShadowDom).toBeLessThan(totalCount);
      });

      test('node list', async ({ page }) => {
        await page.goto('/');
        await page.locator(accentedSelector).first().waitFor();
        const totalCount = await page.locator(accentedSelector).count();
        await expect(totalCount).toBeGreaterThan(0);
        /**
         * This is not the same test as the one with axe-context-selector.
         * The axe-context-nodelist query param is used to pass a NodeList
         * to the axe context, which is then used to filter the elements
         * that are scanned.
         * The axe-context-selector query param is used to pass a selector instead.
         */
        await page.goto('?axe-context-nodelist=button');
        await page.locator(accentedSelector).first().waitFor();
        const countOnlyButtons = await page.locator(accentedSelector).count();
        await expect(countOnlyButtons).toBeGreaterThan(1);
        await expect(countOnlyButtons).toBeLessThan(totalCount);
      });

      test('selector array', async ({ page }) => {
        await page.goto('/');
        await page.locator(accentedSelector).first().waitFor();
        const totalCount = await page.locator(accentedSelector).count();
        await expect(totalCount).toBeGreaterThan(0);

        await page.goto('?axe-context-selector=button');
        await page.locator(accentedSelector).first().waitFor();
        const buttonCount = await page.locator(accentedSelector).count();
        await expect(buttonCount).toBeGreaterThan(0);

        await page.goto('?axe-context-selector-array=button,input');
        await page.locator(accentedSelector).first().waitFor();
        const buttonAndInputCount = await page.locator(accentedSelector).count();
        await expect(buttonAndInputCount).toBeGreaterThan(buttonCount);
        await expect(buttonAndInputCount).toBeLessThan(totalCount);
      });

      test('include / exclude', async ({ page }) => {
        await page.goto('?axe-context-selector=%23non-initial-content-blocks');
        await page.locator(accentedSelector).first().waitFor();
        const countWithinSection = await page.locator(accentedSelector).count();
        await expect(countWithinSection).toBeGreaterThan(0);

        await page.goto(
          '?axe-context-selector-include=%23non-initial-content-blocks&axe-context-selector-exclude=%23non-initial-content-blocks-contain',
        );
        await page.locator(accentedSelector).first().waitFor();
        const countWithinSectionAfterExclude = await page.locator(accentedSelector).count();
        await expect(countWithinSectionAfterExclude).toBeGreaterThan(0);
        await expect(countWithinSectionAfterExclude).toBeLessThan(countWithinSection);
      });

      test('mutations outside the scoped context don’t cause new issues to be reported', async ({
        page,
      }) => {
        await page.goto('?axe-context-selector=%23fixed-position&throttle-wait=0');
        await page.locator(accentedSelector).first().waitFor();
        const initialCount = await page.locator(accentedSelector).count();
        await page.getByRole('button', { name: 'Add text to button' }).click();
        await page.waitForTimeout(500);
        const finalCount = await page.locator(accentedSelector).count();
        expect(finalCount).toBe(initialCount);
      });
    });
  });

  /**
   * These tests guard against performance regressions without relying on timing,
   * which proved too noisy on CI to gate on (https://github.com/pomerantsev/accented/issues/496).
   * Most of them instead check that Accented doesn't do more work than it should:
   * how many scans run, and how much of the DOM gets rewritten.
   * What each scan covers is checked in 'uses expected scan context'.
   * The last one is the exception: a timing check with limits loose enough
   * to only catch catastrophic regressions.
   *
   * All of them use a page with 1000 elements with issues,
   * since that's where doing too much work becomes expensive.
   */
  test.describe('performance', () => {
    const scanContextPrefix = 'Scan context:';
    const performancePrefix = 'Performance:';

    /**
     * Collects the console messages that the devapp logs from Accented's callback,
     * one per scan.
     */
    function collectCallbackMessages(page: Page, prefix: string) {
      const messages: Array<ConsoleMessage> = [];
      page.on('console', (message) => {
        if (message.text().startsWith(prefix)) {
          messages.push(message);
        }
      });
      return messages;
    }

    async function waitForScanCount(messages: Array<ConsoleMessage>, count: number) {
      await expect.poll(() => messages.length).toBe(count);
    }

    test('does not scan again because of its own DOM changes', async ({ page }) => {
      // Guards against Accented's own DOM changes (1000 triggers and highlight attributes here)
      // getting picked up by the mutation observer and causing more scans, possibly endlessly.
      const messages = collectCallbackMessages(page, scanContextPrefix);
      await page.goto('?disable&no-console&scan-context&throttle-wait=100&no-leading');
      await page.getByRole('button', { name: 'Toggle Accented' }).click();
      await waitForScanCount(messages, 1);

      await page.getByRole('button', { name: 'Add many elements with issues' }).click();
      await waitForScanCount(messages, 2);

      // Accented updates the DOM synchronously before the callback runs, and the mutation observer
      // queues any changes it doesn't filter out right after that, before this click happens.
      // So if any of Accented's own changes leaked through, the next scan would either run
      // before the one for this mutation, or include the leaked nodes in its scan context.
      await page.getByRole('button', { name: 'Add one element with an issue' }).click();
      await waitForScanCount(messages, 3);
      const scanContextIds = await messages[2]!
        .args()[1]!
        .evaluate((scanContext: Array<Element>) => scanContext.map((node) => node.id));
      expect(scanContextIds).toEqual(['few-elements']);
    });

    test('only adds one highlight when one element with an issue is added to many', async ({
      page,
    }) => {
      // Guards against the DOM updater redrawing existing highlights
      // instead of only adding the new one.
      const messages = collectCallbackMessages(page, performancePrefix);
      await page.goto('?disable&no-console&performance&throttle-wait=100&no-leading');
      await page.getByRole('button', { name: 'Toggle Accented' }).click();
      await waitForScanCount(messages, 1);
      await page.getByRole('button', { name: 'Add many elements with issues' }).click();
      await waitForScanCount(messages, 2);

      // The handle points to the live counts object in the page,
      // kept alive by the observer's callback.
      const domWriteCounts = await page.evaluateHandle(
        ({ attrName, triggerName }) => {
          const counts = { triggersAdded: 0, triggersRemoved: 0, attributeChanges: 0 };
          const isTrigger = (node: Node) => node.nodeName.toLowerCase() === triggerName;
          new MutationObserver((records) => {
            for (const record of records) {
              if (record.type === 'attributes') {
                counts.attributeChanges++;
              }
              counts.triggersAdded += [...record.addedNodes].filter(isTrigger).length;
              counts.triggersRemoved += [...record.removedNodes].filter(isTrigger).length;
            }
          }).observe(document, {
            subtree: true,
            childList: true,
            attributes: true,
            attributeFilter: [attrName],
          });
          return counts;
        },
        { attrName: accentedDataAttr, triggerName: accentedTriggerElementName },
      );

      await page.getByRole('button', { name: 'Add one element with an issue' }).click();
      await waitForScanCount(messages, 3);

      expect(await domWriteCounts.jsonValue()).toEqual({
        triggersAdded: 1,
        triggersRemoved: 0,
        attributeChanges: 1,
      });
    });

    test('does not get catastrophically slower', async ({ page }) => {
      /**
       * This only catches order-of-magnitude regressions, such as accidentally quadratic code.
       * Smaller slowdowns can't be reliably caught on CI, where durations
       * vary up to about 2× between jobs.
       *
       * The limits are 4× the slowest values seen on CI, rounded up to the next 500 ms
       * (as collected in https://github.com/pomerantsev/accented/issues/496):
       * - scan: 879 ms (WebKit, one element added to 1000 elements with issues) → 4000 ms.
       * - domUpdate: 209 ms (1000 elements with issues added) → 1000 ms.
       * The first scan of the page (before any elements are added) is checked against the same limits.
       * It's far below them: it never exceeded the previous limits of 600 ms (scan)
       * and 250 ms (domUpdate) in the 112 CI runs analyzed in #496.
       */
      const scanLimit = 4000;
      const domUpdateLimit = 1000;

      const messages = collectCallbackMessages(page, performancePrefix);
      await page.goto('?disable&no-console&performance&throttle-wait=100&no-leading');
      // The first scan of the page.
      await page.getByRole('button', { name: 'Toggle Accented' }).click();
      await waitForScanCount(messages, 1);

      // A scan of 1000 new elements with issues, and 1000 highlights added.
      await page.getByRole('button', { name: 'Add many elements with issues' }).click();
      await waitForScanCount(messages, 2);

      // A scan after one more element is added to those 1000.
      await page.getByRole('button', { name: 'Add one element with an issue' }).click();
      await waitForScanCount(messages, 3);

      for (const message of messages) {
        const { scan, domUpdate } = await message.args()[1]!.jsonValue();
        expect(scan).toBeLessThan(scanLimit);
        expect(domUpdate).toBeLessThan(domUpdateLimit);
      }
    });
  });
});
