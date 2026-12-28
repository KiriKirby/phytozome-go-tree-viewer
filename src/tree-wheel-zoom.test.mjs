import assert from 'node:assert/strict';
import { nextTreeZoomPercent, treeZoomPercentForKey, wheelDeltaPixels } from './tree-wheel-zoom.js';

assert.equal(wheelDeltaPixels({ deltaY: 2, deltaMode: 1 }), 32);
assert.equal(wheelDeltaPixels({ deltaY: 1, deltaMode: 2 }, 600), 600);
assert.equal(wheelDeltaPixels({ deltaY: -12, deltaMode: 0 }), -12);

assert.equal(nextTreeZoomPercent(100, 0), 100);
assert.equal(nextTreeZoomPercent(25, 1000), 25);
assert.equal(nextTreeZoomPercent(400, -1000), 400);
assert.ok(nextTreeZoomPercent(100, -100) > 100);
assert.ok(nextTreeZoomPercent(100, 100) < 100);
assert.ok(nextTreeZoomPercent(100, -100) < 110, 'one wheel notch should remain a small zoom step');
assert.equal(treeZoomPercentForKey(175, '0'), 100);
assert.ok(treeZoomPercentForKey(100, '+') > 100);
assert.ok(treeZoomPercentForKey(100, '-') < 100);
assert.equal(treeZoomPercentForKey(100, 'x'), null);
