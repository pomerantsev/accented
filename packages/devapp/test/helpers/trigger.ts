import type { ElementHandle, Locator, Page } from '@playwright/test';
import { expect } from '@playwright/test';

export async function getTriggerContainer(page: Page, locator: Locator) {
  await expect(locator).toHaveAttribute('data-accented');
  const id = await locator.getAttribute('data-accented');
  return await page.locator(`accented-trigger[data-id="${id}"]`);
}

/**
 * Returns the trigger button, which is inside the trigger container's closed shadow root.
 * Locators can't reach into closed shadow roots, so this returns an element handle instead.
 * It works with the `page` fixture from `../fixtures/test`, which records closed shadow roots.
 */
export async function getTrigger(triggerContainer: Locator): Promise<ElementHandle<HTMLElement>> {
  const handle = await triggerContainer.evaluateHandle((container) => {
    const trigger = window.__closedShadowRoots?.get(container)?.getElementById('trigger');
    if (!trigger) {
      throw new Error('Trigger button not found in the trigger container’s closed shadow root.');
    }
    return trigger;
  });
  const trigger = handle.asElement();
  if (!trigger) {
    throw new Error('Expected the trigger to be an element.');
  }
  return trigger;
}

export async function getTransform(element: Locator) {
  return await element.evaluate((el) => {
    return window.getComputedStyle(el).transform;
  });
}

async function getBoundingClientRect(element: Locator) {
  return await element.evaluate((el) => el.getBoundingClientRect());
}

export async function expectElementAndTriggerToBeAligned(
  element: Locator,
  triggerContainer: Locator,
) {
  const elementRect = await getBoundingClientRect(element);
  const direction = await element.evaluate((el) => window.getComputedStyle(el).direction);
  const side = direction === 'ltr' ? 'right' : 'left';
  const trigger = await getTrigger(triggerContainer);

  // For ease of testing, make the trigger button flush with the element's inline end and block start
  // (usually top right).
  await trigger.evaluate((el) => {
    el.style.setProperty('margin-inline-end', '0');
    el.style.setProperty('margin-block-start', '0');
  });

  const triggerRect = await trigger.evaluate((el) => el.getBoundingClientRect());

  // We check for approximate equality because some browsers may not line the elements up precisely.
  expect(triggerRect[side]).toBeGreaterThan(elementRect[side] - 2);
  expect(triggerRect[side]).toBeLessThan(elementRect[side] + 2);
  expect(triggerRect.top).toBeGreaterThan(elementRect.top - 2);
  expect(triggerRect.top).toBeLessThan(elementRect.top + 2);
}
