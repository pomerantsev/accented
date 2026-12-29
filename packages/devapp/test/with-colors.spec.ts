import { expect } from '@playwright/test';
import axe from 'axe-core';
import { test } from './fixtures/test';
import { openAccentedDialog } from './helpers/dialog';
import { expectElementStyles } from './helpers/element';
import { isDarkMode } from './helpers/env';
import { expectElementAndTriggerToBeAligned, getTriggerContainer } from './helpers/trigger';

const accentedDataAttr = 'data-accented';
const accentedSelector = `[${accentedDataAttr}]`;

test.describe('Accented', () => {
  test.describe('rendering', () => {
    test('outline and trigger with certain styles are added to element', async ({ page }) => {
      await page.goto('/');
      const buttonWithIssue = await page
        .getByRole('button')
        .and(page.locator(accentedSelector))
        .first();
      await expectElementStyles(page, buttonWithIssue);
    });

    test('outline and trigger styles can be changed with custom props', async ({ page }) => {
      await page.goto('?custom-props');
      const buttonWithIssue = await page
        .getByRole('button')
        .and(page.locator(accentedSelector))
        .first();
      await expectElementStyles(page, buttonWithIssue, {
        primaryColor: 'rgb(0, 0, 0)',
        secondaryColor: 'rgb(255, 255, 255)',
        outlineWidth: '3px',
        outlineStyle: 'dotted',
      });
    });
  });

  test.describe('issue dialogs', () => {
    test('issues are sorted by impact and have specific background colors', async ({ page }) => {
      await page.goto('/');
      const dialog = await openAccentedDialog(page, '#various-impacts');
      const impactElements = await dialog.getByText(/User impact:/);
      const impacts = await impactElements.evaluateAll((elements) =>
        elements.map((element) => element.textContent?.match(/User impact: (\w+)$/)?.[1]),
      );
      await expect(impacts).toEqual(['critical', 'critical', 'serious', 'moderate', 'minor']);

      const colorMap = (await isDarkMode(page))
        ? {
            critical: 'oklch(0.45 0.16 0)',
            serious: 'oklch(0.45 0.16 90)',
            moderate: 'oklch(0.45 0.16 230)',
            minor: 'oklch(0.45 0 0)',
          }
        : {
            critical: 'oklch(0.8 0.16 0)',
            serious: 'oklch(0.8 0.16 90)',
            moderate: 'oklch(0.8 0.16 230)',
            minor: 'oklch(0.8 0 0)',
          };

      const backgroundColors = await impactElements.evaluateAll((elements) =>
        elements.map((element) => window.getComputedStyle(element).backgroundColor),
      );
      await expect(backgroundColors).toEqual([
        colorMap.critical,
        colorMap.critical,
        colorMap.serious,
        colorMap.moderate,
        colorMap.minor,
      ]);
    });

    test('the dialog itself doesn’t have accessibility issues identifiable by axe-core', async ({
      page,
    }) => {
      await page.goto('/');
      const dialog = await openAccentedDialog(page, '#various-impacts');
      const violations = await dialog.evaluate(
        async (dialogElement) => (await axe.run(dialogElement)).violations,
      );
      expect(violations).toHaveLength(0);
    });
  });

  test.describe('web platform support', () => {
    test.describe('shadow DOM', () => {
      test('an element in shadow DOM has a trigger that is aligned with the element, and an outline', async ({
        page,
      }) => {
        await page.goto('/');
        const elementWithIssue = await page.locator(`#button-in-shadow-dom${accentedSelector}`);
        await elementWithIssue.scrollIntoViewIfNeeded();
        await page.waitForTimeout(200);
        const triggerContainer = await getTriggerContainer(page, elementWithIssue);
        await expectElementAndTriggerToBeAligned(elementWithIssue, triggerContainer);
        await expectElementStyles(page, elementWithIssue);
      });

      test('when an element is moved to a different shadow root, it gets a trigger that is aligned with the element', async ({
        page,
      }) => {
        await page.goto('/');
        await page
          .getByRole('button', {
            name: 'Move button to a container within a shadow root',
          })
          .click();
        const destination = page.locator('#shadow-dom-container-2');
        const elementWithIssue = destination.locator(`#button-in-shadow-dom${accentedSelector}`);
        // The button's old trigger stays in the old shadow root until the next scan removes it,
        // and in firefox-dark, a paragraph in the destination has a trigger of its own (color-contrast).
        const triggerContainer = destination.locator('#button-in-shadow-dom + accented-trigger');
        await expect(triggerContainer).toBeAttached();
        await elementWithIssue.scrollIntoViewIfNeeded();
        await expectElementAndTriggerToBeAligned(elementWithIssue, triggerContainer);
        await expectElementStyles(page, elementWithIssue);
      });
    });
  });
});
