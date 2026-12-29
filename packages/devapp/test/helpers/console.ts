import type { ConsoleMessage, Page } from '@playwright/test';

type Predicate = (message: ConsoleMessage) => boolean;

/**
 * Records every console message of a page, starting before the test (and its hooks) run.
 *
 * Tests shouldn't start listening for a message right before they need it:
 * by then, the message may already have been logged
 * (for example, by a scan that finished before `page.goto()` resolved).
 * Recording from the start avoids that, and `waitFor()` resolves immediately
 * if a matching message has already been recorded.
 */
export class ConsoleRecorder {
  readonly #page: Page;
  readonly #messages: Array<ConsoleMessage> = [];

  constructor(page: Page) {
    this.#page = page;
    page.on('console', (message) => {
      this.#messages.push(message);
    });
  }

  /**
   * Returns the recorded messages that match the predicate, in the order they were logged.
   */
  filter(predicate: Predicate): Array<ConsoleMessage> {
    return this.#messages.filter(predicate);
  }

  /**
   * Waits until `count` messages that match the predicate have been recorded,
   * and returns the last of them (the `count`-th one).
   */
  async waitFor(predicate: Predicate, count = 1): Promise<ConsoleMessage> {
    // The recorder's listener was added first, so by the time `waitForEvent` resolves,
    // the message has been recorded.
    while (this.filter(predicate).length < count) {
      await this.#page.waitForEvent('console', { predicate });
    }
    return this.filter(predicate)[count - 1]!;
  }
}

/**
 * A top-level message that Accented logs (all of them mention "(Accented, …)").
 */
export const isAccentedMessage: Predicate = (message) => message.text().includes('(Accented, ');

export const accentedSummaryPattern = /(\d+) accessibility issues? in (\d+) elements? \(Accented, /;

/**
 * The summary that Accented logs after a scan if there are any issues.
 */
export const isAccentedSummary: Predicate = (message) =>
  accentedSummaryPattern.test(message.text());

/*
 * Depending on URL params (`callback`, `scan-context`, `performance`),
 * the devapp logs one of the following messages from Accented's callback after each scan.
 * The callback runs after Accented's own logging for that scan,
 * so once one of these is recorded, everything that Accented logged for that scan is recorded too.
 */

export const isElementsFromCallback: Predicate = (message) =>
  message.text().startsWith('Elements from callback:');

export const isScanContextFromCallback: Predicate = (message) =>
  message.text().startsWith('Scan context:');

export const isPerformanceFromCallback: Predicate = (message) =>
  message.text().startsWith('Performance:');

/**
 * Returns the ids of the nodes in the scan context that the devapp logs from Accented's callback
 * (with the `scan-context` URL param).
 */
export async function getScanContextIds(message: ConsoleMessage): Promise<Array<string>> {
  return message
    .args()[1]!
    .evaluate((scanContext: Array<Element>) => scanContext.map((node) => node.id));
}
