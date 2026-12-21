import assert from 'node:assert/strict';
import { beforeEach, suite, test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { JSDOM } from 'jsdom';
import { createShadowDOMAwareMutationObserver } from './shadow-dom-aware-mutation-observer';

type MutationAssertion = {
  type: string;
  target?: Node;
  addedNodes?: { length: number; tagName?: string };
  removedNodes?: { length: number; tagName?: string };
};

const createTestDOM = (html = '<div id="container"></div>') => {
  const dom = new JSDOM(html);
  return { dom, document: dom.window.document };
};

// jsdom delivers mutation records in a microtask, and `setImmediate` resolves
// only after the microtask queue has been drained.
const waitForMutation = () => setImmediate();

const createElementWithShadowRoot = (document: Document, tagName = 'div') => {
  const element = document.createElement(tagName);
  const shadowRoot = element.attachShadow({ mode: 'open' });
  return { element, shadowRoot };
};

const assertMutationEquals = (mutation: MutationRecord, expected: MutationAssertion) => {
  assert.equal(mutation.type, expected.type);
  if (expected.target) {
    assert.equal(mutation.target, expected.target);
  }
  if (expected.addedNodes) {
    assert.equal(mutation.addedNodes.length, expected.addedNodes.length);
    if (expected.addedNodes.tagName) {
      assert.equal((mutation.addedNodes[0] as Element)?.tagName, expected.addedNodes.tagName);
    }
  }
  if (expected.removedNodes) {
    assert.equal(mutation.removedNodes.length, expected.removedNodes.length);
    if (expected.removedNodes.tagName) {
      assert.equal((mutation.removedNodes[0] as Element)?.tagName, expected.removedNodes.tagName);
    }
  }
};

// Records the arguments of every observer callback call, so that tests can make all assertions
// in the test body, after the fact, instead of inside the callback.
const startObserving = (target: Node, options: MutationObserverInit) => {
  const calls: Array<Array<MutationRecord>> = [];
  const observer = createShadowDOMAwareMutationObserver('test', (mutations) => {
    calls.push(mutations);
  });
  observer.observe(target, options);
  return calls;
};

// Asserts that the callback was called exactly once per expected mutation,
// each time with a single mutation record that matches the expectation.
const assertCalls = (calls: Array<Array<MutationRecord>>, expected: Array<MutationAssertion>) => {
  assert.equal(calls.length, expected.length);
  for (const [index, expectedMutation] of expected.entries()) {
    const mutations = calls[index]!;
    assert.equal(mutations.length, 1);
    assertMutationEquals(mutations[0]!, expectedMutation);
  }
};

suite('ShadowDOMAwareMutationObserver', () => {
  beforeEach(() => {
    const dom = new JSDOM();
    global.Node = dom.window.Node;
    global.MutationObserver = dom.window.MutationObserver;
  });

  suite('inserting elements', () => {
    test('fires when a node is inserted in an observed node', async () => {
      const { document } = createTestDOM();
      const container = document.querySelector('#container')!;

      const calls = startObserving(container, { childList: true });

      const newDiv = document.createElement('div');
      container.appendChild(newDiv);
      await waitForMutation();

      assertCalls(calls, [{ type: 'childList', addedNodes: { length: 1, tagName: 'DIV' } }]);
    });

    test('fires when a node is inserted in a shadow root of an observed element', async () => {
      const { document } = createTestDOM('<div id="container"><div id="host"></div></div>');
      const container = document.querySelector('#container')!;
      const host = document.querySelector('#host')!;

      const shadowRoot = host.attachShadow({ mode: 'open' });

      const calls = startObserving(container, { childList: true });

      const newDiv = document.createElement('div');
      shadowRoot.appendChild(newDiv);
      await waitForMutation();

      assertCalls(calls, [{ type: 'childList', addedNodes: { length: 1, tagName: 'DIV' } }]);
    });

    // This is an unfortunate limitation: we cannot be notified when a shadow root is created
    // in the observed DOM. When that happens, the whole shadow root subtree will stay unobserved.
    test('does not fire when a node is inserted in a shadow root created after observer starts', async () => {
      const { document } = createTestDOM('<div id="container"><div id="host"></div></div>');
      const container = document.querySelector('#container')!;
      const host = document.querySelector('#host')!;

      const calls = startObserving(container, { childList: true, subtree: true });

      const shadowRoot = host.attachShadow({ mode: 'open' });
      const newDiv = document.createElement('div');
      shadowRoot.appendChild(newDiv);
      await waitForMutation();

      assert.equal(
        calls.length,
        0,
        'Callback should not have fired for shadow root created after observation',
      );
    });

    test('discovers shadow roots when descendants with shadow roots are added', async () => {
      // This test verifies that when a wrapper element containing descendant shadow hosts
      // is added to the DOM, the shadow roots are properly discovered and observed
      const { document } = createTestDOM();
      const container = document.querySelector('#container')!;

      const { element: hostElement, shadowRoot } = createElementWithShadowRoot(document);
      const wrapper = document.createElement('div');
      wrapper.appendChild(hostElement);

      const calls = startObserving(container, { childList: true, subtree: true });

      container.appendChild(wrapper);
      await waitForMutation();

      const shadowDiv = document.createElement('span');
      shadowRoot.appendChild(shadowDiv);
      await waitForMutation();

      assertCalls(calls, [
        // Wrapper with descendant that has shadow root
        { type: 'childList', target: container, addedNodes: { length: 1, tagName: 'DIV' } },
        // Element added to the shadow root that was discovered
        { type: 'childList', target: shadowRoot, addedNodes: { length: 1, tagName: 'SPAN' } },
      ]);
    });

    test('discovers shadow roots on directly added elements', async () => {
      // This test verifies that shadow roots are discovered on elements that are
      // added directly to the observed container (not just on descendants)
      const { document } = createTestDOM();
      const container = document.querySelector('#container')!;

      const { element: hostElement, shadowRoot } = createElementWithShadowRoot(document);

      const calls = startObserving(container, { childList: true, subtree: true });

      // Add element with shadow root directly to container
      // This should now work with the bug fix (previously didn't work)
      container.appendChild(hostElement);
      await waitForMutation();

      const shadowDiv = document.createElement('span');
      shadowRoot.appendChild(shadowDiv);
      await waitForMutation();

      assertCalls(calls, [
        // Element with shadow root added directly
        { type: 'childList', target: container, addedNodes: { length: 1, tagName: 'DIV' } },
        // Element added to the shadow root on the directly added element
        { type: 'childList', target: shadowRoot, addedNodes: { length: 1, tagName: 'SPAN' } },
      ]);
    });

    test('discovers and observes nested shadow roots (two levels deep)', async () => {
      const { document } = createTestDOM();
      const container = document.querySelector('#container')!;

      const { element: outerElement, shadowRoot: outerShadowRoot } =
        createElementWithShadowRoot(document);
      const { element: innerElement, shadowRoot: innerShadowRoot } = createElementWithShadowRoot(
        document,
        'span',
      );

      const calls = startObserving(container, { childList: true, subtree: true });

      container.appendChild(outerElement);
      await waitForMutation();

      outerShadowRoot.appendChild(innerElement);
      await waitForMutation();

      const deepElement = document.createElement('p');
      innerShadowRoot.appendChild(deepElement);
      await waitForMutation();

      assertCalls(calls, [
        // Outer element with shadow root added
        { type: 'childList', target: container, addedNodes: { length: 1, tagName: 'DIV' } },
        // Inner element with nested shadow root added to outer shadow root
        { type: 'childList', target: outerShadowRoot, addedNodes: { length: 1, tagName: 'SPAN' } },
        // Element added to nested (inner) shadow root
        { type: 'childList', target: innerShadowRoot, addedNodes: { length: 1, tagName: 'P' } },
      ]);
    });
  });

  suite('removing elements', () => {
    // Tests for proper cleanup when elements are removed from the DOM
    test('does not fire when elements are added to removed elements', async () => {
      const { document } = createTestDOM();
      const container = document.querySelector('#container')!;

      const calls = startObserving(container, { childList: true, subtree: true });

      const testElement = document.createElement('div');
      container.appendChild(testElement);
      await waitForMutation();

      container.removeChild(testElement);
      await waitForMutation();

      // Add element to the removed element (should NOT trigger mutation)
      const childElement = document.createElement('span');
      testElement.appendChild(childElement);
      await waitForMutation();

      assertCalls(calls, [
        // Element added to container
        { type: 'childList', target: container, addedNodes: { length: 1, tagName: 'DIV' } },
        // Element removed from container
        { type: 'childList', target: container, removedNodes: { length: 1, tagName: 'DIV' } },
      ]);
    });

    test('does not fire when elements are added to shadow roots of removed hosts', async () => {
      const { document } = createTestDOM();
      const container = document.querySelector('#container')!;

      const { element: shadowHost, shadowRoot } = createElementWithShadowRoot(document);

      const calls = startObserving(container, { childList: true, subtree: true });

      container.appendChild(shadowHost);
      await waitForMutation();

      const shadowChild = document.createElement('span');
      shadowRoot.appendChild(shadowChild);
      await waitForMutation();

      container.removeChild(shadowHost);
      await waitForMutation();

      // Add another element to the shadow root of removed host (should NOT trigger mutation)
      const anotherShadowChild = document.createElement('p');
      shadowRoot.appendChild(anotherShadowChild);
      await waitForMutation();

      assertCalls(calls, [
        // Shadow host added to container
        { type: 'childList', target: container, addedNodes: { length: 1, tagName: 'DIV' } },
        // Element added to shadow root
        { type: 'childList', target: shadowRoot, addedNodes: { length: 1, tagName: 'SPAN' } },
        // Shadow host removed from container
        { type: 'childList', target: container, removedNodes: { length: 1, tagName: 'DIV' } },
      ]);
    });
  });
});
