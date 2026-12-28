import assert from 'node:assert/strict';
import { decisionFlowSteps, decisionSummaryEntries, isInferenceDecisionGroup } from './analysis-details.js';

const group = {
  title: 'Inference decision summary',
  entries: [
    { name: 'Decision flow', value: 'MEGA alignment → ModelFinder (BIC) → Final model LG+F+G4 → Maximum likelihood tree' },
    { name: 'Final selected model', value: 'LG+F+G4' },
    { name: 'Inference algorithm', value: 'Maximum likelihood (ML)' },
  ],
};

assert.equal(isInferenceDecisionGroup(group), true);
assert.deepEqual(decisionFlowSteps(group), ['MEGA alignment', 'ModelFinder (BIC)', 'Final model LG+F+G4', 'Maximum likelihood tree']);
assert.deepEqual(decisionSummaryEntries(group).map((entry) => entry.name), ['Final selected model', 'Inference algorithm']);
assert.deepEqual(decisionFlowSteps({ title: 'Program', entries: [] }), []);

console.log('analysis details tests passed');
