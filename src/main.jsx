import React, { Component, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Button,
  Checkbox,
  FluentProvider,
  Input,
  webLightTheme,
} from '@fluentui/react-components';
import { Reactree } from 'reactreejs';
import 'reactreejs/style.css';
import './style.css';
import { megaDefaultDisplayNewick } from './mega-display.js';
import {
  buildViewerSnapshot,
  defaultExportBaseName,
  installPHGOSaveBridge,
  PGV_VIEWER_STATE_SCHEMA_VERSION,
  saveTextFile,
  snapshotFilename,
} from './pgv.js';
import { nextTreeZoomPercent, setNativeRangeValue, treeZoomPercentForKey, wheelDeltaPixels } from './tree-wheel-zoom.js';
import { decisionFlowSteps, decisionSummaryEntries, isInferenceDecisionGroup } from './analysis-details.js';

const VIEWER_STATE_SCHEMA_VERSION = PGV_VIEWER_STATE_SCHEMA_VERSION;

class ViewerErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { message: '' };
  }

  static getDerivedStateFromError(error) {
    return { message: error instanceof Error ? error.message : String(error) };
  }

  componentDidCatch(error, info) {
    const message = error instanceof Error ? error.message : String(error);
    window.__phgoViewerLastRenderError = { message, stack: error?.stack || '', componentStack: info?.componentStack || '' };
    console.error('[phgo-viewer] render failed', error, info);
  }

  render() {
    if (!this.state.message) {
      return this.props.children;
    }
    return (
      <FluentProvider theme={webLightTheme} className="phgo-viewer-provider">
        <main className="shell">
          <section className="phgo-warning-toast" role="alert" aria-live="assertive">
            <p className="phgo-warning-toast-message">Tree viewer render failed: {this.state.message}</p>
            <button type="button" className="phgo-warning-toast-close" onClick={() => this.setState({ message: '' })}>
              Close
            </button>
          </section>
        </main>
      </FluentProvider>
    );
  }
}

function sessionIDFromPath() {
  const parts = window.location.pathname.split('/').filter(Boolean);
  const index = parts.indexOf('sessions');
  if (index >= 0 && parts[index + 1]) {
    return decodeURIComponent(parts[index + 1]);
  }
  return 'canvas';
}

async function fetchPayload(sessionID) {
  const response = await fetch(`/sessions/${encodeURIComponent(sessionID)}/payload`, { cache: 'no-store' });
  if (!response.ok) throw new Error(`payload request failed: ${response.status}`);
  return response.json();
}

async function fetchViewerState(sessionID) {
  const response = await fetch(`/sessions/${encodeURIComponent(sessionID)}/state`, { cache: 'no-store' });
  if (!response.ok) throw new Error(`viewer state request failed: ${response.status}`);
  return response.json();
}

async function fetchSessionStatus(sessionID) {
  const response = await fetch(`/sessions/${encodeURIComponent(sessionID)}/status`, { cache: 'no-store' });
  if (!response.ok) throw new Error(`viewer status request failed: ${response.status}`);
  return response.json();
}

async function putViewerState(sessionID, state) {
  const response = await fetch(`/sessions/${encodeURIComponent(sessionID)}/state`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(state || {}),
  });
  if (!response.ok) throw new Error(`viewer state update failed: ${response.status}`);
}

function liveInitialViewerState(state, sessionID) {
  if (!state || typeof state !== 'object') {
    return null;
  }
  if (String(sessionID || '').startsWith('nwk-browser-')) {
    return state;
  }
  const next = { ...state };
  if (next.reactree && typeof next.reactree === 'object') {
    const reactree = { ...next.reactree };
    delete reactree.treeData;
    delete reactree.history;
    delete reactree.currentNewick;
    delete reactree.collapsedNodes;
    delete reactree.collapseLabels;
    delete reactree.cladeEditor;
    delete reactree.nodeInfo;
    reactree.rerootMode = false;
    reactree.flipMode = false;
    reactree.swapMode = false;
    next.reactree = reactree;
  }
  return Object.keys(next).length > 0 ? next : null;
}

function beginRightPaneResize(event, setWidth, minimumWidth) {
  event.preventDefault();
  const pointerId = event.pointerId;
  event.currentTarget.setPointerCapture?.(pointerId);
  document.body.classList.add('phgo-resizing-sidepane');
  const update = (moveEvent) => {
    const maximumWidth = Math.max(minimumWidth, window.innerWidth - 180);
    setWidth(Math.min(maximumWidth, Math.max(minimumWidth, window.innerWidth - moveEvent.clientX)));
  };
  const finish = () => {
    document.body.classList.remove('phgo-resizing-sidepane');
    window.removeEventListener('pointermove', update);
    window.removeEventListener('pointerup', finish);
    window.removeEventListener('pointercancel', finish);
  };
  update(event);
  window.addEventListener('pointermove', update);
  window.addEventListener('pointerup', finish, { once: true });
  window.addEventListener('pointercancel', finish, { once: true });
}

function App() {
  const sessionID = useMemo(sessionIDFromPath, []);
  const [payload, setPayload] = useState(null);
  const [initialViewerState, setInitialViewerState] = useState(null);
  const viewerStateRef = useRef({});
  const [sessionStatus, setSessionStatus] = useState({});
  const [error, setError] = useState('');
  const [splitPercent, setSplitPercent] = useState(42);
  const splitPercentRef = useRef(splitPercent);
  const [showPhgoCoords, setShowPhgoCoords] = useState(false);
  const showPhgoCoordsRef = useRef(showPhgoCoords);
  const viewerStageRef = useRef(null);
  const [viewerHeight, setViewerHeight] = useState(520);
  const [treeListOpen, setTreeListOpen] = useState(false);
  const [treeRows, setTreeRows] = useState([]);
  const [hoveredTaxon, setHoveredTaxon] = useState('');
  const [editingTaxon, setEditingTaxon] = useState('');
  const [treeApplyPending, setTreeApplyPending] = useState(false);
  const [analysisDetailsOpen, setAnalysisDetailsOpen] = useState(false);
  const [treePaneWidth, setTreePaneWidth] = useState(390);
  const [detailsPaneWidth, setDetailsPaneWidth] = useState(680);
  const treeRowRefs = useRef(new Map());
  const viewerHeightRef = useRef(520);
  const loadedPayloadStampRef = useRef('');
  const hasLoadedPayloadRef = useRef(false);
  const hasTree = Boolean(payload?.newick?.trim());
  const newick = useMemo(() => megaDefaultDisplayNewick(payload?.newick, payload?.metadata), [payload]);
  const fasta = useMemo(() => String(payload?.aligned_fasta || ''), [payload]);
  const viewerTitle = useMemo(() => {
    const rawTitle = String(payload?.title || payload?.metadata?.title || sessionID || '').trim();
    return rawTitle ? `Phgotreer: ${rawTitle}` : 'Phgotreer';
  }, [payload, sessionID]);
  const exportBaseName = useMemo(() => defaultExportBaseName(payload, sessionID || 'phgo-viewer'), [payload, sessionID]);
  const analysisDetailGroups = useMemo(() => {
    const groups = Array.isArray(payload?.metadata?.analysis_details) ? payload.metadata.analysis_details : [];
    return [...groups].sort((left, right) => Number(isInferenceDecisionGroup(right)) - Number(isInferenceDecisionGroup(left)));
  }, [payload]);
  const preventTextSelection = (event) => {
    if (event.target?.closest?.('.phgo-tree-sidepane, .phgo-analysis-details-pane')) return;
    event.preventDefault();
  };

  useEffect(() => {
    const records = payload?.metadata?.records || [];
    if (!records.length) {
      setTreeRows([]);
      return;
    }
    let cancelled = false;
    fetch(`/sessions/${encodeURIComponent(sessionID)}/msa/selection`, { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : { rows: [] }))
      .catch(() => ({ rows: [] }))
      .then((selection) => {
        if (cancelled) return;
        const states = new Map((selection.rows || []).map((row) => [row.taxon_id, row.state]));
        const colors = new Map(initialViewerState?.reactree?.colorOverrides || []);
        setTreeRows(records.map((record) => {
          const currentState = states.get(record.taxon_id);
          return {
            taxonId: record.taxon_id,
            name: record.display_name || record.original_head || record.taxon_id,
            selected: currentState ? currentState === 'green' : true,
            canvasItemIndex: record.canvas_item_index + 1,
            canvasRow: record.canvas_row + 1,
            color: colors.get(record.taxon_id) || '#000000',
          };
        }));
      });
    return () => { cancelled = true; };
  }, [payload?.updated_at, sessionID, initialViewerState]);

  useEffect(() => {
    window.__PHGO_TREE_SELECTION_MODE__ = treeListOpen;
    window.__PHGO_TREE_TOGGLE_TAXON__ = (taxonId) => {
      if (!window.__PHGO_TREE_SELECTION_MODE__) return false;
      setTreeRows((current) => current.map((row) => row.taxonId === taxonId ? { ...row, selected: !row.selected } : row));
      return true;
    };
    return () => {
      delete window.__PHGO_TREE_SELECTION_MODE__;
      delete window.__PHGO_TREE_TOGGLE_TAXON__;
    };
  }, [treeListOpen]);

  useEffect(() => {
    const handleTaxonColor = (event) => {
      const taxonId = String(event?.detail?.taxonId || '');
      if (!taxonId) return;
      const color = String(event?.detail?.color || '#000000');
      setTreeRows((rows) => rows.map((row) => row.taxonId === taxonId ? { ...row, color } : row));
    };
    window.addEventListener('phgo-tree-taxon-color', handleTaxonColor);
    return () => window.removeEventListener('phgo-tree-taxon-color', handleTaxonColor);
  }, []);

  useEffect(() => {
    const toggle = () => setTreeListOpen((open) => !open);
    window.addEventListener('phgo-toggle-tree-list', toggle);
    return () => window.removeEventListener('phgo-toggle-tree-list', toggle);
  }, []);

  useEffect(() => {
    const toggle = () => {
      setTreeListOpen(false);
      setAnalysisDetailsOpen((open) => !open);
    };
    window.addEventListener('phgo-toggle-analysis-details', toggle);
    return () => window.removeEventListener('phgo-toggle-analysis-details', toggle);
  }, []);

  async function copyAnalysisDetails() {
    const text = analysisDetailGroups.map((group) => {
      const entries = (group.entries || []).map((entry) => `${entry.name || 'Value'}:\n${entry.value || ''}`).join('\n\n');
      return `[${group.title || 'Details'}]\n${entries}`;
    }).join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      setError('All analysis details copied to the clipboard.');
    } catch (err) {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const copied = document.execCommand('copy');
      area.remove();
      if (!copied) throw err;
      setError('All analysis details copied to the clipboard.');
    }
  }

  useEffect(() => {
    const stage = viewerStageRef.current;
    if (!stage) return undefined;
    let frame = 0;
    const rows = new Map(treeRows.map((row) => [row.taxonId, row]));
    const syncMarkers = () => {
      frame = 0;
      stage.querySelectorAll('.leaf-label[data-taxon-id]').forEach((label) => {
        const row = rows.get(label.getAttribute('data-taxon-id'));
        const current = String(label.textContent || '');
        const base = current.replace(/ \(Excluded\)$/u, '');
        const desired = `${base}${row && !row.selected ? ' (Excluded)' : ''}`;
        if (current !== desired) label.textContent = desired;
      });
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(syncMarkers);
    };
    syncMarkers();
    const observer = new MutationObserver(schedule);
    observer.observe(stage, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [treeRows, hasTree]);

  useEffect(() => {
    const handleTreeHover = (event) => {
      const taxonId = String(event?.detail?.taxonId || '');
      setHoveredTaxon(taxonId);
      if (!taxonId) return;
      window.requestAnimationFrame(() => {
        treeRowRefs.current.get(taxonId)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
    };
    window.addEventListener('phgo-tree-hover-taxon', handleTreeHover);
    return () => window.removeEventListener('phgo-tree-hover-taxon', handleTreeHover);
  }, []);

  useEffect(() => {
    document.querySelectorAll('.viewer-stage .leaf-label[data-taxon-id]').forEach((label) => {
      const active = label.getAttribute('data-taxon-id') === hoveredTaxon;
      label.classList.toggle('phgo-selection-hover', active);
    });
  }, [hoveredTaxon]);

  async function applyTreeEdits() {
    if (treeApplyPending) return;
    setTreeApplyPending(true);
    try {
      const response = await fetch(`/sessions/${encodeURIComponent(sessionID)}/tree/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payload_updated_at: payload?.updated_at || '',
          rows: treeRows.map((row) => ({
            taxon_id: row.taxonId,
            display_name: row.name,
            state: row.selected ? 'green' : 'yellow',
            canvas_item_index: row.canvasItemIndex,
            canvas_row: row.canvasRow,
          })),
        }),
      });
      if (!response.ok) throw new Error(await response.text());
      const result = await response.json();
      setError(result.message || 'Tree changes applied.');
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setTreeApplyPending(false);
    }
  }

  async function reload() {
    try {
      setError('');
      const [nextPayload, nextState, nextStatus] = await Promise.all([
        fetchPayload(sessionID),
        fetchViewerState(sessionID).catch(() => ({})),
        fetchSessionStatus(sessionID).catch(() => ({})),
      ]);
      const statePayloadStamp = nextState?.phgo?.payload_updated_at;
      const payloadStamp = nextPayload?.updated_at || '';
      const stateMatchesPayload = !statePayloadStamp || statePayloadStamp === payloadStamp;
      const usableState = stateMatchesPayload ? liveInitialViewerState(nextState, sessionID) : {};
      const payloadChanged = !hasLoadedPayloadRef.current || loadedPayloadStampRef.current !== payloadStamp;
      setPayload(nextPayload);
      setSessionStatus(nextStatus || {});
      loadedPayloadStampRef.current = payloadStamp;
      hasLoadedPayloadRef.current = true;
      if (payloadChanged) {
        setInitialViewerState(usableState && Object.keys(usableState).length > 0 ? usableState : null);
        viewerStateRef.current = usableState || {};
        if (typeof usableState?.phgo?.split_percent === 'number') {
          setSplitPercent(usableState.phgo.split_percent);
        }
        setShowPhgoCoords(Boolean(usableState?.reactree?.showPhgoCoords));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  function handleViewerStateChange(state) {
    const taxonColors = new Map(state?.colorOverrides || []);
    setTreeRows((rows) => {
      let changed = false;
      const next = rows.map((row) => {
        const color = taxonColors.get(row.taxonId) || '#000000';
        if (color === row.color) return row;
        changed = true;
        return { ...row, color };
      });
      return changed ? next : rows;
    });
    viewerStateRef.current = {
      schema_version: VIEWER_STATE_SCHEMA_VERSION,
      reactree: state || {},
      phgo: {
        split_percent: splitPercentRef.current,
        payload_updated_at: payload?.updated_at || '',
        viewport: {
          inner_width: window.innerWidth,
          inner_height: window.innerHeight,
          device_pixel_ratio: window.devicePixelRatio || 1,
        },
      },
    };
    window.clearTimeout(handleViewerStateChange.timer);
    handleViewerStateChange.timer = window.setTimeout(() => {
      putViewerState(sessionID, viewerStateRef.current).catch((err) => {
        setError(err instanceof Error ? err.message : String(err));
      });
    }, 250);
  }

  async function handleViewerSnapshot(state) {
    try {
      const viewerState = {
        schema_version: VIEWER_STATE_SCHEMA_VERSION,
        reactree: state || viewerStateRef.current?.reactree || {},
        phgo: {
          ...(viewerStateRef.current?.phgo || {}),
          split_percent: splitPercentRef.current,
          payload_updated_at: payload?.updated_at || '',
          viewport: {
            inner_width: window.innerWidth,
            inner_height: window.innerHeight,
            device_pixel_ratio: window.devicePixelRatio || 1,
          },
        },
      };
      const snapshot = buildViewerSnapshot(payload, viewerState);
      await saveTextFile(
        `${JSON.stringify(snapshot, null, 2)}\n`,
        snapshotFilename(payload),
        'application/json',
        {
          description: 'PHgo Viewer Snapshot',
          accept: {
            'application/json': ['.pgv'],
          },
          extension: '.pgv',
          fallbackToDownloadOnError: true,
        },
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  useEffect(() => {
    reload();
    const events = new EventSource(`/events/${encodeURIComponent(sessionID)}`);
    events.addEventListener('update', reload);
    events.onerror = () => setError('Live update stream disconnected; refresh the page if updates stop.');
    return () => events.close();
  }, [sessionID]);

  useEffect(() => installPHGOSaveBridge((message) => setError(message), () => ({ payload, baseName: exportBaseName })), [payload, exportBaseName]);

  useEffect(() => {
    if (!hasTree) return undefined;
    const stopDoubleClickSearch = (event) => {
      const target = event.target;
      if (target?.closest?.('.Reactree_searchPanel, .Reactree_searchBtn, .phgo-office-search')) {
        return;
      }
      if (target?.closest?.('.viewer-stage .Reactree_container, .viewer-stage svg, .Reactree_taxaList, .Reactree_taxaListItem, .Reactree_leftPanel, .Reactree_sidebar')) {
        event.preventDefault();
        event.stopImmediatePropagation?.();
        event.stopPropagation();
      }
    };
    document.addEventListener('dblclick', stopDoubleClickSearch, true);
    return () => document.removeEventListener('dblclick', stopDoubleClickSearch, true);
  }, [hasTree]);

  useEffect(() => {
    document.title = viewerTitle;
  }, [viewerTitle]);

  useEffect(() => {
    const stage = viewerStageRef.current;
    if (!stage) return undefined;

    const updateHeight = () => {
      const nextHeight = Math.max(360, Math.floor(stage.getBoundingClientRect().height || 0));
      if (nextHeight === viewerHeightRef.current) {
        return;
      }
      viewerHeightRef.current = nextHeight;
      setViewerHeight(nextHeight);
    };

    updateHeight();
    const observer = new ResizeObserver(() => updateHeight());
    observer.observe(stage);
    return () => {
      observer.disconnect();
    };
  }, [hasTree]);

  useEffect(() => {
    const stage = viewerStageRef.current;
    if (!stage || !hasTree) return undefined;

    let activeSlider = null;
    let currentPercent = 100;
    const slider = () => stage.querySelector('.phgo-office-zoom-slider');
    const applyPercent = (nextPercent) => {
      const input = slider();
      if (!(input instanceof HTMLInputElement) || nextPercent == null) return false;
      activeSlider = input;
      currentPercent = nextPercent;
      setNativeRangeValue(input, nextPercent);
      return true;
    };
    const handleTreeZoom = (event) => {
      if (!event.ctrlKey && !event.metaKey) return;
      const input = slider();
      if (!(input instanceof HTMLInputElement)) return;
      event.preventDefault();
      event.stopPropagation();
      if (input !== activeSlider) {
        activeSlider = input;
        currentPercent = Number(input.value) || 100;
      }
      currentPercent = nextTreeZoomPercent(
        currentPercent,
        wheelDeltaPixels(event, window.innerHeight),
      );
      setNativeRangeValue(input, currentPercent);
    };
    const handleTreeZoomKey = (event) => {
      if (!event.ctrlKey && !event.metaKey) return;
      const input = slider();
      if (!(input instanceof HTMLInputElement)) return;
      const next = treeZoomPercentForKey(Number(input.value) || 100, event.key);
      if (next == null) return;
      event.preventDefault();
      event.stopPropagation();
      applyPercent(next);
    };
    const preventGestureZoom = (event) => event.preventDefault();

    document.addEventListener('wheel', handleTreeZoom, { capture: true, passive: false });
    document.addEventListener('keydown', handleTreeZoomKey, true);
    document.addEventListener('gesturestart', preventGestureZoom, { capture: true, passive: false });
    document.addEventListener('gesturechange', preventGestureZoom, { capture: true, passive: false });
    return () => {
      document.removeEventListener('wheel', handleTreeZoom, { capture: true });
      document.removeEventListener('keydown', handleTreeZoomKey, true);
      document.removeEventListener('gesturestart', preventGestureZoom, { capture: true });
      document.removeEventListener('gesturechange', preventGestureZoom, { capture: true });
    };
  }, [hasTree]);

  useEffect(() => {
    splitPercentRef.current = splitPercent;
    document
      .querySelectorAll('.viewer-stage .Reactree_bodyRowWithAln')
      .forEach((body) => body.style.setProperty('--phgo-aln-width', `${splitPercent}%`));
    if (viewerStateRef.current?.reactree) {
      viewerStateRef.current = {
        ...viewerStateRef.current,
        phgo: {
          ...(viewerStateRef.current.phgo || {}),
          split_percent: splitPercent,
          payload_updated_at: payload?.updated_at || '',
        },
      };
      window.clearTimeout(handleViewerStateChange.timer);
      handleViewerStateChange.timer = window.setTimeout(() => {
        putViewerState(sessionID, viewerStateRef.current).catch((err) => {
          setError(err instanceof Error ? err.message : String(err));
        });
      }, 250);
    }
  }, [splitPercent]);

  useEffect(() => {
    showPhgoCoordsRef.current = showPhgoCoords;
  }, [showPhgoCoords]);

  useEffect(() => {
    if (!hasTree) return undefined;

    let dragging = false;
    let activeBody = null;

    const clampSplit = (value) => Math.min(70, Math.max(22, value));

    const applySplit = (clientX) => {
      if (!activeBody) return;
      const rect = activeBody.getBoundingClientRect();
      if (rect.width <= 0) return;
      const alignmentWidth = ((rect.right - clientX) / rect.width) * 100;
      setSplitPercent(clampSplit(alignmentWidth));
    };

    const onPointerMove = (event) => {
      if (!dragging) return;
      event.preventDefault();
      applySplit(event.clientX);
    };

    const onPointerUp = () => {
      dragging = false;
      activeBody = null;
      document.body.classList.remove('phgo-resizing-alignment');
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.dispatchEvent(new Event('phgo-alignment-resize'));
    };

    const attachSplitter = () => {
      const body = document.querySelector('.viewer-stage .Reactree_bodyRowWithAln');
      if (!body) return;
      body.style.setProperty('--phgo-aln-width', `${splitPercentRef.current}%`);
      const container = body.querySelector('.Reactree_container');
      const alignment = body.querySelector('.Reactree_alnPanel');
      if (!container || !alignment || body.querySelector('.phgo-aln-splitter')) return;

      const splitter = document.createElement('div');
      splitter.className = 'phgo-aln-splitter';
      splitter.setAttribute('role', 'separator');
      splitter.setAttribute('aria-orientation', 'vertical');
      splitter.setAttribute('title', 'Drag to resize tree and alignment panels');
      splitter.addEventListener('pointerdown', (event) => {
        dragging = true;
        activeBody = body;
        splitter.setPointerCapture?.(event.pointerId);
        document.body.classList.add('phgo-resizing-alignment');
        applySplit(event.clientX);
        window.addEventListener('pointermove', onPointerMove);
        window.addEventListener('pointerup', onPointerUp);
      });
      body.insertBefore(splitter, alignment);
    };

    attachSplitter();
    const observer = new MutationObserver(attachSplitter);
    observer.observe(viewerStageRef.current ?? document.getElementById('root'), { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      onPointerUp();
    };
  }, [hasTree]);

  return (
    <FluentProvider theme={webLightTheme} className="phgo-viewer-provider">
      <main className="shell" onSelectStart={preventTextSelection} onDragStart={preventTextSelection}>
        {error && (
          <section className="phgo-warning-toast" role="status" aria-live="polite">
            <p className="phgo-warning-toast-message">{error}</p>
            <button type="button" className="phgo-warning-toast-close" onClick={() => setError('')}>
              Close
            </button>
          </section>
        )}
        {sessionStatus?.refreshing && (
          <section className="phgo-warning-toast phgo-status-toast" role="status" aria-live="polite">
            <p className="phgo-warning-toast-message">{sessionStatus.message || 'Refreshing tree and MSA...'}</p>
          </section>
        )}
        {hasTree && (
          <div className={`viewer-stage ${treeListOpen ? 'phgo-tree-list-active' : ''} ${analysisDetailsOpen ? 'phgo-analysis-details-active' : ''}`} ref={viewerStageRef}>
            <Reactree
              key={payload?.updated_at || sessionID}
              newick={newick}
              fasta={fasta}
              defaultHeight={viewerHeight}
              initialState={initialViewerState?.reactree}
              onStateChange={handleViewerStateChange}
              onViewerSnapshot={handleViewerSnapshot}
              labelMetadata={payload?.metadata}
              showPhgoCoords={showPhgoCoords}
              setShowPhgoCoords={setShowPhgoCoords}
            />
            {treeListOpen && (
              <aside className="phgo-tree-sidepane" aria-label="Tree sequences" style={{ width: `${treePaneWidth}px` }}>
                <div className="phgo-sidepane-resize-handle" role="separator" aria-orientation="vertical" aria-label="Resize sequence list" onPointerDown={(event) => beginRightPaneResize(event, setTreePaneWidth, 300)} />
                <header className="phgo-tree-sidepane-header">
                  <Button className="phgo-sidepane-close" size="small" appearance="subtle" onClick={() => setTreeListOpen(false)} aria-label="Close sequence list">×</Button>
                  <strong>Sequences</strong>
                  <Button appearance="subtle" onClick={() => setTreeRows((rows) => rows.map((row) => ({ ...row, selected: true })))}>Reset</Button>
                  <Button appearance="primary" disabled={treeApplyPending} onClick={applyTreeEdits}>{treeApplyPending ? 'Applying…' : 'Apply'}</Button>
                </header>
                <div className="phgo-tree-sidepane-list" role="list">
                  {treeRows.map((row) => (
                    <div
                      className={`phgo-tree-sidepane-row ${row.selected ? '' : 'phgo-tree-row-unselected'} ${hoveredTaxon === row.taxonId ? 'phgo-tree-row-hover' : ''}`}
                      key={row.taxonId}
                      role="listitem"
                      ref={(node) => {
                        if (node) treeRowRefs.current.set(row.taxonId, node);
                        else treeRowRefs.current.delete(row.taxonId);
                      }}
                      onClick={(event) => {
                        if (event.target?.closest?.('input, button, .fui-Checkbox, .fui-Input')) return;
                        if (String(window.getSelection?.()?.toString() || '').trim()) return;
                        window.__PHGO_TREE_COLOR_TAXON__?.(row.taxonId);
                      }}
                    >
                      <Checkbox className="phgo-tree-colored-checkbox" style={{ '--phgo-row-color': row.color || '#000000' }} checked={row.selected} onChange={(_, data) => setTreeRows((rows) => rows.map((item) => item.taxonId === row.taxonId ? { ...item, selected: Boolean(data.checked) } : item))} />
                      <span className="phgo-tree-row-coordinate">[{row.canvasItemIndex}, {row.canvasRow}]</span>
                      <span
                        className="phgo-tree-row-name"
                        onDoubleClick={() => setEditingTaxon(row.taxonId)}
                      >{editingTaxon === row.taxonId ? (
                        <Input
                          autoFocus
                          value={row.name}
                          onChange={(_, data) => setTreeRows((rows) => rows.map((item) => item.taxonId === row.taxonId ? { ...item, name: data.value } : item))}
                          onBlur={() => setEditingTaxon('')}
                          onKeyDown={(event) => { if (event.key === 'Enter' || event.key === 'Escape') { event.preventDefault(); setEditingTaxon(''); } }}
                        />
                      ) : row.name}</span>
                    </div>
                  ))}
                </div>
              </aside>
            )}
            {analysisDetailsOpen && (
              <aside className="phgo-analysis-details-pane" aria-label="Tree analysis details" style={{ width: `${detailsPaneWidth}px` }}>
                <div className="phgo-sidepane-resize-handle" role="separator" aria-orientation="vertical" aria-label="Resize analysis details" onPointerDown={(event) => beginRightPaneResize(event, setDetailsPaneWidth, 360)} />
                <header className="phgo-tree-sidepane-header">
                  <Button className="phgo-sidepane-close" size="small" appearance="subtle" onClick={() => setAnalysisDetailsOpen(false)} aria-label="Close analysis details">×</Button>
                  <strong>Analysis details</strong>
                  <Button appearance="primary" disabled={!analysisDetailGroups.length} onClick={copyAnalysisDetails}>Copy all</Button>
                </header>
                <div className="phgo-analysis-details-list">
                  {!analysisDetailGroups.length && <p className="phgo-analysis-details-empty">Refresh the tree to collect inference details.</p>}
                  {analysisDetailGroups.map((group, groupIndex) => {
                    const decisionGroup = isInferenceDecisionGroup(group);
                    const flowSteps = decisionFlowSteps(group);
                    const entries = decisionGroup ? decisionSummaryEntries(group) : (group.entries || []);
                    return (
                      <section className={`phgo-analysis-details-group ${decisionGroup ? 'phgo-analysis-decision-group' : ''}`} key={`${group.title || 'group'}-${groupIndex}`}>
                        <h2>{group.title || 'Details'}</h2>
                        {flowSteps.length > 0 && (
                          <div className="phgo-analysis-decision-flow" aria-label="Inference decision flow">
                            {flowSteps.map((step, stepIndex) => (
                              <React.Fragment key={`${step}-${stepIndex}`}>
                                {stepIndex > 0 && <span className="phgo-analysis-flow-arrow" aria-hidden="true">→</span>}
                                <div className={`phgo-analysis-flow-step ${/final model/i.test(step) ? 'phgo-analysis-flow-final-model' : ''}`}>{step}</div>
                              </React.Fragment>
                            ))}
                          </div>
                        )}
                        <div className={decisionGroup ? 'phgo-analysis-decision-facts' : ''}>
                          {entries.map((entry, entryIndex) => (
                            <div className={`phgo-analysis-details-entry ${String(entry.name || '').toLowerCase() === 'final selected model' ? 'phgo-analysis-final-model' : ''}`} key={`${entry.name || 'entry'}-${entryIndex}`}>
                              <h3>{entry.name || 'Value'}</h3>
                              <pre>{entry.value || ''}</pre>
                            </div>
                          ))}
                        </div>
                      </section>
                    );
                  })}
                </div>
              </aside>
            )}
          </div>
        )}
      </main>
    </FluentProvider>
  );
}

createRoot(document.getElementById('root')).render(
  <ViewerErrorBoundary>
    <App />
  </ViewerErrorBoundary>,
);
