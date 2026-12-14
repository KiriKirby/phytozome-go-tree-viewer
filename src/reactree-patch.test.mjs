import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const dist = resolve(root, 'node_modules/reactreejs/dist');

const esm = readFileSync(resolve(dist, 'index.mjs'), 'utf8');
const dts = readFileSync(resolve(dist, 'index.d.ts'), 'utf8');
const dmts = readFileSync(resolve(dist, 'index.d.mts'), 'utf8');
const app = readFileSync(resolve(root, 'src/main.jsx'), 'utf8');

assert.match(
  esm,
  /function Reactree\(\{ newick, defaultHeight = 520, fasta, initialState, onStateChange, onViewerSnapshot, labelMetadata, showPhgoCoords = false, setShowPhgoCoords \}\)/,
);
assert.match(esm, /function buildPhgoDisplayTreeLabelResolver\(metadata, showPhgoCoords\)/);
assert.match(esm, /const displayLabelResolver = useMemo\(\(\) => buildPhgoDisplayTreeLabelResolver\(labelMetadata, showPhgoCoords\), \[labelMetadata, showPhgoCoords\]\)/);
assert.match(esm, /showPhgoCoords,\n\s+setShowPhgoCoords,\n\s+collapsedNodes,/);
assert.match(esm, /const coordItem = \{ key: "phgoCoords", label: "Coord"/);
assert.match(esm, /children: \[alignmentItem\.node, alignItem\.node, coordItem\.node, labelItem\.node, expandItem\.node\]/);
assert.match(esm, /showPhgoCoords,\n\s+containerH,/);
assert.match(esm, /data-taxon-id.*d\.data\.name/);
assert.match(esm, /__PHGO_TREE_SELECTION_MODE__.*__PHGO_TREE_TOGGLE_TAXON__.*d\.data\.name/);
assert.match(esm, /key: "sequenceList".*items: \[selectionItem\]/);
assert.match(esm, /window\.__PHGO_TREE_FOCUS_TAXON__ = \(taxonId\) =>/);
assert.match(esm, /zoom2\.transform, d32\.zoomIdentity\.translate\(current\.x \+ dx, current\.y \+ dy\)/);
assert.match(esm, /if \(event\.ctrlKey \|\| event\.metaKey\) \{\n\s+\/\/ Preserve the browser's native Ctrl\/Command\+wheel page zoom\.[\s\S]*?\n\s+return;\n\s+\}\n\s+event\.preventDefault\(\);/);
assert.match(
  esm,
  /\[treeData, history, layout, renderStyle, treeType, labelMode, alignLabels, truncateNames, showAlignment, showPhgoCoords,/,
);
assert.match(esm, /showPhgoCoords,\n\s+setShowPhgoCoords,\n\s+collapsedNodes,/);
assert.match(
  esm,
  /if \(rerootModeRef\.current\) \{\n\s+event\.stopPropagation\(\);\n\s+setTooltip\(null\);\n\s+dispatch\(\{ type: "REROOT", newData: buildRerooted\(d, null\) \}\);/,
);
assert.match(
  esm,
  /else if \(flipModeRef\.current && d\.children\) \{\n\s+event\.stopPropagation\(\);\n\s+setTooltip\(null\);\n\s+dispatch\(\{ type: "FLIP", newData: rebuildWithFlip\(root, d\) \}\);/,
);
assert.match(
  esm,
  /else if \(first\.parent === d\.parent\) \{\n\s+setTooltip\(null\);\n\s+setSwapFirst\(null\);\n\s+dispatch\(\{ type: "SWAP", newData: rebuildWithSwap\(root, first, d\) \}\);/,
);
assert.doesNotMatch(esm, /setRerootMode\(false\);\n\s+dispatch\(\{ type: "REROOT", newData: buildRerooted/);
assert.doesNotMatch(esm, /setFlipMode\(false\);\n\s+dispatch\(\{ type: "FLIP", newData: rebuildWithFlip/);
assert.doesNotMatch(esm, /setSwapMode\(false\);\n\s+dispatch\(\{ type: "SWAP", newData: rebuildWithSwap/);
assert.match(app, /window\.__PHGO_TREE_FOCUS_TAXON__\?\.\(hoveredTaxon\)/);
assert.match(app, /\(Excluded\)/);
assert.match(app, /phgo-tree-row-coordinate/);
assert.match(app, /disabled=\{treeApplyPending\}/);
assert.match(app, /onDoubleClick=\{\(\) => setEditingTaxon\(row\.taxonId\)\}/);

for (const types of [dts, dmts]) {
  assert.match(types, /labelMetadata\?: Record<string, unknown>;/);
  assert.match(types, /showPhgoCoords\?: boolean;/);
  assert.match(types, /setShowPhgoCoords\?: \(updater: boolean \| \(\(value: boolean\) => boolean\)\) => void;/);
  assert.match(
    types,
    /declare function Reactree\(\{ newick, defaultHeight, fasta, initialState, onStateChange, onViewerSnapshot, labelMetadata, showPhgoCoords, setShowPhgoCoords \}: ReactreeProps\)/,
  );
}
