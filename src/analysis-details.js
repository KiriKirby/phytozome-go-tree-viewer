export function isInferenceDecisionGroup(group) {
  return String(group?.title || '').trim().toLowerCase() === 'inference decision summary';
}

export function decisionFlowSteps(group) {
  if (!isInferenceDecisionGroup(group)) return [];
  const flow = (group.entries || []).find((entry) => String(entry?.name || '').trim().toLowerCase() === 'decision flow');
  return String(flow?.value || '').split(/\s*→\s*/u).map((step) => step.trim()).filter(Boolean);
}

export function decisionSummaryEntries(group) {
  if (!isInferenceDecisionGroup(group)) return [];
  return (group.entries || []).filter((entry) => String(entry?.name || '').trim().toLowerCase() !== 'decision flow');
}
