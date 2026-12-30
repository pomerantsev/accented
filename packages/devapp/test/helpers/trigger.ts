import type { Locator, Page } from '@playwright/test';
import { expect } from '@playwright/test';

export async function getTriggerContainer(page: Page, locator: Locator) {
  await expect(locator).toHaveAttribute('data-accented');
  const id = await locator.getAttribute('data-accented');
  return page.locator(`accented-trigger[data-id="${id}"]`);
}

export async function getTrigger(triggerContainer: Locator) {
  return triggerContainer.locator('#trigger');
}

export async function getTransform(element: Locator) {
  return await element.evaluate((el) => {
    return window.getComputedStyle(el).transform;
  });
}

async function getBoundingClientRect(element: Locator) {
  return await element.evaluate((el) => {
    return (el as Element).getBoundingClientRect();
  });
}

/**
 * Retries until the trigger is aligned with the element, because triggers are repositioned asynchronously.
 *
 * This can't tell whether the element is still about to move: if it is, the check passes on the old position.
 * So after an action whose effect may be delayed, first wait for that effect in the test,
 * e.g. for `:fullscreen` to match after requesting fullscreen.
 */
export async function expectElementAndTriggerToBeAligned(
  element: Locator,
  triggerContainer: Locator,
) {
  const direction = await element.evaluate((el) => window.getComputedStyle(el).direction);
  const side = direction === 'ltr' ? 'right' : 'left';
  const trigger = await getTrigger(triggerContainer);

  // For ease of testing, make the trigger button flush with the element's inline end and block start
  // (usually top right).
  await trigger.evaluate((el) => {
    el.style.setProperty('margin-inline-end', '0');
    el.style.setProperty('margin-block-start', '0');
  });

  await expect(async () => {
    const elementRect = await getBoundingClientRect(element);
    const triggerRect = await getBoundingClientRect(trigger);

    // We check for approximate equality because some browsers may not line the elements up precisely.
    expect(triggerRect[side]).toBeGreaterThan(elementRect[side] - 2);
    expect(triggerRect[side]).toBeLessThan(elementRect[side] + 2);
    expect(triggerRect.top).toBeGreaterThan(elementRect.top - 2);
    expect(triggerRect.top).toBeLessThan(elementRect.top + 2);
  }).toPass();
}
