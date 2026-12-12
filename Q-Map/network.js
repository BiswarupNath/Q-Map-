/**
 * Q-MAP Interactive Supply Chain Network Map (Cytoscape.js)
 * Consistent Dependency Direction:
 *   Edge A -> B means "Supplier A depends on Supplier B" (depends on).
 *   When B is selected, A is highlighted as an Affected Downstream Consumer.
 */
(function (global) {
  'use strict';

  const QMAP = (global.QMAP = global.QMAP || {});

  let cy = null;
  let selectedNodeId = null;
  let currentLayout = 'breadthfirst';
  let currentRiskFilter = 'ALL';

  function getEscaper() {
    return QMAP.Utils ? QMAP.Utils.escapeHTML : (s) => String(s ?? '');
  }


  /* ------------------------------------------------------------------
   * Layout constants. Nodes are wide rounded rectangles that carry the
   * supplier name INSIDE the shape, so a label can never spill out of its
   * node and collide with a neighbouring label.
   * ------------------------------------------------------------------ */
  const NODE_W = 136;
  const NODE_H = 52;
  const H_GAP = 26; // horizontal breathing room between nodes in one tier
  const V_GAP = 90; // vertical room between tiers (edges travel here)

  /**
   * Tiered (layered) dependency layout.
   *   - Top tier    = suppliers nobody else depends on (pure consumers)
   *   - Lower tiers = suppliers they depend on, down to foundational providers
   * Every edge therefore points downward (A depends on B => A is above B),
   * edges never run sideways through other nodes, and nodes in one tier are
   * spaced so that their boxes can never overlap. Cycles are handled by
   * ignoring the back-edge that closes the loop when assigning tiers.
   * Returns { positions: Map(id -> {x,y}), routes: Map(edgeId -> [{x,y}...]) }
   */
  function computeTieredLayout(nodes, edges) {
    const ids = nodes.map((n) => n.data.id);
    const risk = new Map(nodes.map((n) => [n.data.id, n.data.riskScore || 0]));
    const deps = new Map(ids.map((id) => [id, []])); // id -> suppliers it depends on
    edges.forEach((e) => {
      if (deps.has(e.data.source) && deps.has(e.data.target)) deps.get(e.data.source).push(e.data.target);
    });

    // --- 1. find back-edges (cycles) with an iterative DFS and ignore them ---
    const color = new Map(); // 1 = on stack, 2 = finished
    const backEdges = new Set();
    ids.forEach((root) => {
      if (color.has(root)) return;
      const stack = [{ id: root, i: 0 }];
      color.set(root, 1);
      while (stack.length) {
        const top = stack[stack.length - 1];
        const list = deps.get(top.id);
        if (top.i < list.length) {
          const next = list[top.i++];
          if (!color.has(next)) {
            color.set(next, 1);
            stack.push({ id: next, i: 0 });
          } else if (color.get(next) === 1) {
            backEdges.add(`${top.id}__${next}`);
          }
        } else {
          color.set(top.id, 2);
          stack.pop();
        }
      }
    });

    const dagDeps = new Map(ids.map((id) => [id, deps.get(id).filter((d) => !backEdges.has(`${id}__${d}`))]));
    const dagUsers = new Map(ids.map((id) => [id, []])); // id -> suppliers that depend on it
    dagDeps.forEach((list, id) => list.forEach((d) => dagUsers.get(d).push(id)));

    // --- 2. tier assignment (longest path from the consumers downward) ---
    const indeg = new Map(ids.map((id) => [id, dagUsers.get(id).length]));
    const tier = new Map(ids.map((id) => [id, 0]));
    const queue = ids.filter((id) => indeg.get(id) === 0);
    const topo = [];
    while (queue.length) {
      const u = queue.shift();
      topo.push(u);
      dagDeps.get(u).forEach((v) => {
        tier.set(v, Math.max(tier.get(v), tier.get(u) + 1));
        indeg.set(v, indeg.get(v) - 1);
        if (indeg.get(v) === 0) queue.push(v);
      });
    }
    // Pull pure consumers down next to what they depend on (shorter edges)
    ids.forEach((id) => {
      if (dagUsers.get(id).length === 0 && dagDeps.get(id).length) {
        tier.set(id, Math.min(...dagDeps.get(id).map((d) => tier.get(d))) - 1);
      }
    });
    const minTier = Math.min(...ids.map((id) => tier.get(id)));
    ids.forEach((id) => tier.set(id, tier.get(id) - minTier));
    const tierCount = Math.max(...ids.map((id) => tier.get(id))) + 1;

    // --- 3. build tiers, adding invisible "slots" for edges that skip tiers ---
    const layers = Array.from({ length: tierCount }, () => []);
    ids.forEach((id) => layers[tier.get(id)].push({ id, dummy: false }));
    const links = []; // [upperItemKey, lowerItemKey, edgeId, realSource, realTarget]
    const chains = new Map(); // edgeId -> [dummy keys top→bottom]
    const itemByKey = new Map();
    layers.forEach((layer) => layer.forEach((it) => itemByKey.set(it.id, it)));

    edges.forEach((e) => {
      const a = e.data.source;
      const b = e.data.target;
      if (!tier.has(a) || !tier.has(b) || backEdges.has(`${a}__${b}`)) return;
      const ta = tier.get(a);
      const tb = tier.get(b);
      if (tb <= ta) return;
      let prev = a;
      const dummies = [];
      for (let t = ta + 1; t < tb; t++) {
        const key = `~${e.data.id}~${t}`;
        const it = { id: key, dummy: true };
        layers[t].push(it);
        itemByKey.set(key, it);
        dummies.push(key);
        links.push([prev, key]);
        prev = key;
      }
      links.push([prev, b]);
      chains.set(e.data.id, dummies);
    });

    const up = new Map();
    const down = new Map();
    itemByKey.forEach((_, k) => {
      up.set(k, []);
      down.set(k, []);
    });
    links.forEach(([u, d]) => {
      down.get(u).push(d);
      up.get(d).push(u);
    });

    // --- 4. order each tier to reduce edge crossings (barycenter sweeps) ---
    layers.forEach((layer) =>
      layer.sort((x, y) => (y.dummy ? 0 : risk.get(y.id)) - (x.dummy ? 0 : risk.get(x.id)))
    );
    const indexOf = () => {
      const m = new Map();
      layers.forEach((layer) => layer.forEach((it, i) => m.set(it.id, i)));
      return m;
    };
    const countCrossings = () => {
      const idx = indexOf();
      let total = 0;
      for (let t = 0; t < tierCount - 1; t++) {
        const pairs = [];
        layers[t].forEach((it) => down.get(it.id).forEach((d) => pairs.push([idx.get(it.id), idx.get(d)])));
        for (let i = 0; i < pairs.length; i++) {
          for (let j = i + 1; j < pairs.length; j++) {
            if ((pairs[i][0] - pairs[j][0]) * (pairs[i][1] - pairs[j][1]) < 0) total++;
          }
        }
      }
      return total;
    };
    const sweep = (t, neighbours) => {
      const idx = indexOf();
      const bary = new Map();
      layers[t].forEach((it) => {
        const ns = neighbours.get(it.id);
        bary.set(it.id, ns.length ? ns.reduce((acc, n) => acc + idx.get(n), 0) / ns.length : idx.get(it.id));
      });
      layers[t].sort((x, y) => bary.get(x.id) - bary.get(y.id) || idx.get(x.id) - idx.get(y.id));
    };
    let best = layers.map((l) => l.slice());
    let bestCross = countCrossings();
    for (let pass = 0; pass < 30 && bestCross > 0; pass++) {
      if (pass % 2 === 0) for (let t = 1; t < tierCount; t++) sweep(t, up);
      else for (let t = tierCount - 2; t >= 0; t--) sweep(t, down);
      const c = countCrossings();
      if (c < bestCross) {
        bestCross = c;
        best = layers.map((l) => l.slice());
      }
    }
    best.forEach((l, t) => (layers[t] = l));

    // --- 5. x coordinates: stay near neighbours, never closer than one slot ---
    const pitch = NODE_W + H_GAP;
    const xs = new Map();
    layers.forEach((layer) => {
      const w = (layer.length - 1) * pitch;
      layer.forEach((it, i) => xs.set(it.id, i * pitch - w / 2));
    });
    const isotonic = (desired) => {
      // exact least-squares placement with order + minimum-gap constraints
      const y = desired.map((d, i) => d - i * pitch);
      const blocks = [];
      y.forEach((v) => {
        blocks.push({ sum: v, n: 1 });
        while (blocks.length > 1) {
          const b = blocks[blocks.length - 1];
          const a = blocks[blocks.length - 2];
          if (a.sum / a.n <= b.sum / b.n) break;
          blocks.splice(blocks.length - 2, 2, { sum: a.sum + b.sum, n: a.n + b.n });
        }
      });
      const out = [];
      blocks.forEach((b) => {
        for (let k = 0; k < b.n; k++) out.push(b.sum / b.n);
      });
      return out.map((v, i) => v + i * pitch);
    };
    const place = (t, neighbours) => {
      const layer = layers[t];
      const desired = layer.map((it) => {
        const ns = neighbours.get(it.id);
        return ns.length ? ns.reduce((acc, n) => acc + xs.get(n), 0) / ns.length : xs.get(it.id);
      });
      isotonic(desired).forEach((x, i) => xs.set(layer[i].id, x));
    };
    for (let pass = 0; pass < 8; pass++) {
      for (let t = 1; t < tierCount; t++) place(t, up);
      for (let t = tierCount - 2; t >= 0; t--) place(t, down);
    }
    // centre the whole drawing on x = 0
    const allX = [...xs.values()];
    const shift = (Math.min(...allX) + Math.max(...allX)) / 2;
    xs.forEach((x, k) => xs.set(k, x - shift));

    const rowH = NODE_H + V_GAP;
    const positions = new Map();
    ids.forEach((id) => positions.set(id, { x: xs.get(id), y: tier.get(id) * rowH }));
    const routes = new Map();
    chains.forEach((keys, edgeId) => {
      routes.set(
        edgeId,
        keys.map((k) => ({ x: xs.get(k), y: Number(k.split('~')[2]) * rowH }))
      );
    });
    return { positions, routes, tierCount };
  }

  /** Route edges that skip a tier through the reserved free slots. */
  function applyEdgeRoutes(routes) {
    if (!cy) return;
    cy.edges().forEach((edge) => {
      const pts = routes.get(edge.id());
      if (!pts || !pts.length) {
        edge.removeStyle('curve-style segment-distances segment-weights edge-distances');
        return;
      }
      const s = edge.source().position();
      const t = edge.target().position();
      const vx = t.x - s.x;
      const vy = t.y - s.y;
      const len2 = vx * vx + vy * vy || 1;
      const len = Math.sqrt(len2);
      const weights = [];
      const dists = [];
      pts.forEach((p) => {
        weights.push(((p.x - s.x) * vx + (p.y - s.y) * vy) / len2);
        // signed perpendicular distance (Cytoscape: positive = right of source→target)
        dists.push(((p.y - s.y) * vx - (p.x - s.x) * vy) / len);
      });
      edge.style({
        'curve-style': 'segments',
        'segment-weights': weights,
        'segment-distances': dists,
        'edge-distances': 'node-position'
      });
    });
  }

  function buildElements(suppliers, riskFilter) {
    const assessed = new Map();
    suppliers.forEach((s) => {
      assessed.set(s.id, {
        supplier: s,
        risk: QMAP.Risk.assessRisk(s),
        confidence: QMAP.Risk.assessConfidence(s)
      });
    });

    const visibleIds = new Set();
    suppliers.forEach((s) => {
      const r = assessed.get(s.id).risk;
      if (riskFilter === 'ALL' || r.category === riskFilter) {
        visibleIds.add(s.id);
      }
    });

    const nodes = [];
    const edges = [];

    suppliers.forEach((s) => {
      if (!visibleIds.has(s.id)) return;
      const { risk, confidence } = assessed.get(s.id);
      nodes.push({
        data: {
          id: s.id,
          label: `${s.name}\n${risk.score} · ${risk.category}`,
          shortName: s.name,
          industry: s.industry,
          riskScore: risk.score,
          riskCategory: risk.category,
          riskColor: risk.color,
          pqcStatus: s.pqcStatus,
          confidenceScore: confidence.score
        }
      });
    });

    suppliers.forEach((s) => {
      if (!visibleIds.has(s.id) || !Array.isArray(s.dependencies)) return;
      s.dependencies.forEach((depId) => {
        if (visibleIds.has(depId) && depId !== s.id) {
          edges.push({
            data: {
              id: `${s.id}__${depId}`,
              source: s.id,
              target: depId,
              label: 'depends on'
            }
          });
        }
      });
    });

    return { nodes, edges, assessed };
  }

  let lastRoutes = new Map();

  function runLayout(layoutName, animate) {
    if (!cy) return;
    currentLayout = layoutName || currentLayout;
    const anim = animate ? { animate: true, animationDuration: 400, animationEasing: 'ease-in-out-cubic' } : { animate: false };
    let opts;

    if (currentLayout === 'breadthfirst') {
      const nodes = cy.nodes().map((n) => ({ data: n.data() }));
      const edges = cy.edges().map((e) => ({ data: e.data() }));
      if (!nodes.length) return;
      const { positions, routes } = computeTieredLayout(nodes, edges);
      lastRoutes = routes;
      opts = {
        name: 'preset',
        positions: (node) => positions.get(node.id()) || { x: 0, y: 0 },
        fit: true,
        padding: 30,
        ...anim
      };
    } else {
      lastRoutes = new Map();
      if (currentLayout === 'cose') {
        opts = {
          name: 'cose',
          padding: 30,
          fit: true,
          randomize: true,
          nodeDimensionsIncludeLabels: true,
          nodeRepulsion: () => 1800000,
          idealEdgeLength: () => 230,
          edgeElasticity: () => 80,
          nodeOverlap: 60,
          componentSpacing: 120,
          gravity: 0.35,
          numIter: 2500,
          ...anim
        };
      } else if (currentLayout === 'concentric') {
        opts = {
          name: 'concentric',
          padding: 30,
          fit: true,
          avoidOverlap: true,
          minNodeSpacing: 28,
          spacingFactor: 1.15,
          concentric: (node) => node.data('riskScore'),
          levelWidth: () => 25,
          ...anim
        };
      } else {
        opts = { name: 'circle', padding: 30, fit: true, avoidOverlap: true, spacingFactor: 1.05, ...anim };
      }
    }

    const layout = cy.layout(opts);
    layout.one('layoutstop', () => {
      applyEdgeRoutes(lastRoutes);
    });
    layout.run();
    // Edge routes depend on final node positions; apply immediately when not animating.
    if (!animate) applyEdgeRoutes(lastRoutes);
  }

  function initOrUpdate(suppliers, callbacks) {
    const container = document.getElementById('cy-network');
    if (!container) return;

    if (typeof global.cytoscape !== 'function') {
      container.innerHTML =
        '<div class="empty-state"><strong>Cytoscape.js failed to load.</strong><p>Please check network connectivity to load the interactive graph library, or review dependencies in the Suppliers table.</p></div>';
      return;
    }

    const { nodes, edges, assessed } = buildElements(suppliers, currentRiskFilter);

    const countPill = document.getElementById('net-count-pill');
    if (countPill) {
      countPill.textContent = `${nodes.length} node${nodes.length === 1 ? '' : 's'} · ${edges.length} link${edges.length === 1 ? '' : 's'}`;
    }

    const emptyOverlay = document.getElementById('cy-empty-overlay');
    if (emptyOverlay) {
      emptyOverlay.hidden = nodes.length > 0;
    }

    const focusSelect = document.getElementById('net-focus-select');
    if (focusSelect) {
      const esc = getEscaper();
      const visibleSuppliers = suppliers.filter((s) => nodes.some((n) => n.data.id === s.id));
      focusSelect.innerHTML =
        '<option value="">Select supplier to highlight...</option>' +
        visibleSuppliers
          .map((s) => `<option value="${esc(s.id)}">${esc(s.name)} (${esc(s.id)})</option>`)
          .join('');
      if (selectedNodeId && visibleSuppliers.some((s) => s.id === selectedNodeId)) {
        focusSelect.value = selectedNodeId;
      }
    }

    if (!cy) {
      cy = global.cytoscape({
        container,
        elements: [...nodes, ...edges],
        minZoom: 0.3,
        maxZoom: 2.8,
        wheelSensitivity: 0.25,
        style: [
          {
            selector: 'node',
            style: {
              'shape': 'round-rectangle',
              'width': NODE_W,
              'height': NODE_H,
              'background-color': 'data(riskColor)',
              'label': 'data(label)',
              'color': '#ffffff',
              'font-family': 'Inter, system-ui, sans-serif',
              'font-size': '11px',
              'font-weight': 600,
              'line-height': 1.25,
              'text-valign': 'center',
              'text-halign': 'center',
              'text-wrap': 'wrap',
              'text-max-width': NODE_W - 14,
              'text-outline-width': 0,
              'border-width': 2,
              'border-color': '#ffffff',
              'overlay-padding': 4,
              'z-index': 10
            }
          },
          {
            selector: 'node[pqcStatus = "Ready"]',
            style: {
              'border-color': '#06b6d4',
              'border-width': 4
            }
          },
          {
            selector: 'edge',
            style: {
              'width': 1.8,
              'line-color': '#94a3b8',
              'target-arrow-color': '#64748b',
              'target-arrow-shape': 'triangle',
              'arrow-scale': 1.2,
              'curve-style': 'bezier',
              'target-distance-from-node': 2,
              'source-distance-from-node': 1,
              'opacity': 0.8,
              'z-index': 1
            }
          },
          {
            selector: '.dimmed',
            style: {
              'opacity': 0.14
            }
          },
          {
            selector: '.selected-node',
            style: {
              'border-color': '#0f172a',
              'border-width': 4,
              'z-index': 30
            }
          },
          {
            selector: '.upstream-node',
            style: {
              'border-color': '#2563eb',
              'border-width': 4,
              'border-style': 'dashed',
              'opacity': 1,
              'z-index': 20
            }
          },
          {
            selector: '.affected-node',
            style: {
              'border-color': '#7f1d1d',
              'border-width': 4,
              'opacity': 1,
              'z-index': 20
            }
          },
          {
            selector: '.upstream-edge',
            style: {
              'line-color': '#2563eb',
              'target-arrow-color': '#2563eb',
              'width': 2.6,
              'opacity': 1,
              'z-index': 15
            }
          },
          {
            selector: '.affected-edge',
            style: {
              'line-color': '#dc2626',
              'target-arrow-color': '#dc2626',
              'width': 2.6,
              'opacity': 1,
              'z-index': 15
            }
          }
        ]
      });

      // Hover preview: show a node's direct links without needing to click it.
      cy.on('mouseover', 'node', (evt) => {
        if (selectedNodeId) return;
        const node = evt.target;
        cy.elements().addClass('dimmed');
        node.removeClass('dimmed').addClass('selected-node');
        node.outgoers('edge').removeClass('dimmed').addClass('upstream-edge');
        node.outgoers('node').removeClass('dimmed').addClass('upstream-node');
        node.incomers('edge').removeClass('dimmed').addClass('affected-edge');
        node.incomers('node').removeClass('dimmed').addClass('affected-node');
        container.style.cursor = 'pointer';
      });
      cy.on('mouseout', 'node', () => {
        container.style.cursor = '';
        if (selectedNodeId) return;
        cy.elements().removeClass('dimmed selected-node upstream-node affected-node upstream-edge affected-edge');
      });

      cy.on('tap', 'node', (evt) => {
        const id = evt.target.id();
        selectNode(id, QMAP.State ? QMAP.State.suppliers : suppliers, callbacks);
      });

      cy.on('tap', (evt) => {
        if (evt.target === cy) {
          clearSelection(QMAP.State ? QMAP.State.suppliers : suppliers, callbacks);
        }
      });
    } else {
      cy.elements().remove();
      cy.add([...nodes, ...edges]);
    }

    cy.resize();
    runLayout(currentLayout, false);

    if (selectedNodeId && assessed.has(selectedNodeId)) {
      selectNode(selectedNodeId, suppliers, callbacks);
    } else {
      selectedNodeId = null;
      renderEmptyInspector();
    }
  }

  function selectNode(nodeId, suppliers, callbacks) {
    if (!cy) return;
    const targetNode = cy.getElementById(nodeId);
    if (!targetNode || targetNode.empty()) return;

    selectedNodeId = nodeId;
    cy.elements().removeClass('dimmed selected-node upstream-node affected-node upstream-edge affected-edge');
    cy.elements().addClass('dimmed');

    targetNode.removeClass('dimmed').addClass('selected-node');

    const supplier = QMAP.Data.getSupplierById(suppliers, nodeId);
    const { direct, transitive } = QMAP.Data.getAffectedDependents(suppliers, nodeId);
    const affectedIds = new Set([...direct.map((s) => s.id), ...transitive.map((s) => s.id)]);

    // Upstream: suppliers this node depends on (outgoing edges from selectedNode)
    const upstreamIds = new Set(Array.isArray(supplier?.dependencies) ? supplier.dependencies : []);

    upstreamIds.forEach((uid) => {
      const n = cy.getElementById(uid);
      if (n && !n.empty()) n.removeClass('dimmed').addClass('upstream-node');
      const e = cy.getElementById(`${nodeId}__${uid}`);
      if (e && !e.empty()) e.removeClass('dimmed').addClass('upstream-edge');
    });

    // Downstream affected: suppliers that depend on selectedNode (directly or transitively)
    affectedIds.forEach((aid) => {
      const n = cy.getElementById(aid);
      if (n && !n.empty()) n.removeClass('dimmed').addClass('affected-node');
    });

    cy.edges().forEach((edge) => {
      const src = edge.data('source');
      const tgt = edge.data('target');
      if (affectedIds.has(src) && (tgt === nodeId || affectedIds.has(tgt))) {
        edge.removeClass('dimmed').addClass('affected-edge');
      }
    });

    const focusSelect = document.getElementById('net-focus-select');
    if (focusSelect) focusSelect.value = nodeId;

    renderInspector(supplier, suppliers, direct, transitive, callbacks);
  }

  function clearSelection() {
    selectedNodeId = null;
    if (cy) {
      cy.elements().removeClass('dimmed selected-node upstream-node affected-node upstream-edge affected-edge');
    }
    const focusSelect = document.getElementById('net-focus-select');
    if (focusSelect) focusSelect.value = '';
    renderEmptyInspector();
  }

  function renderEmptyInspector() {
    const panel = document.getElementById('network-inspector');
    if (!panel) return;
    panel.innerHTML = `
      <div class="inspector-placeholder">
        <div class="inspector-icon" aria-hidden="true">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75">
            <circle cx="12" cy="5" r="3"/><circle cx="5" cy="19" r="3"/><circle cx="19" cy="19" r="3"/>
            <path d="M10.5 7.6 6.5 16.4M13.5 7.6l4 8.8M8 19h8"/>
          </svg>
        </div>
        <h3>Select a Supplier Node</h3>
        <p>Click any node on the graph to inspect cryptographic exposure, upstream dependencies, and affected downstream suppliers.</p>
        <div class="direction-callout">
          <strong>Direction Rule:</strong> An arrow <code>A → B</code> means <em>Supplier A depends on Supplier B</em>.
        </div>
      </div>
    `;
  }

  function renderInspector(supplier, suppliers, directAffected, transitiveAffected, callbacks) {
    const panel = document.getElementById('network-inspector');
    if (!panel || !supplier) return;
    const esc = getEscaper();
    const risk = QMAP.Risk.assessRisk(supplier);
    const conf = QMAP.Risk.assessConfidence(supplier);

    const upstreamList = (supplier.dependencies || [])
      .map((id) => QMAP.Data.getSupplierById(suppliers, id))
      .filter(Boolean);

    const makeChip = (s, badgeText) => {
      const sr = QMAP.Risk.assessRisk(s);
      return `
        <button type="button" class="dep-chip" data-focus-node="${esc(s.id)}">
          <span class="risk-dot risk-dot-${esc(sr.categoryKey)}"></span>
          <span class="dep-chip-name">${esc(s.name)}</span>
          <span class="dep-chip-meta">${esc(badgeText || sr.category)}</span>
        </button>
      `;
    };

    panel.innerHTML = `
      <div class="inspector-content">
        <div class="inspector-header">
          <div>
            <span class="mono-id">${esc(supplier.id)}</span>
            <h3>${esc(supplier.name)}</h3>
            <p class="muted-text">${esc(supplier.industry)}</p>
          </div>
          <span class="badge badge-${esc(risk.categoryKey)}">${esc(risk.score)} · ${esc(risk.category)}</span>
        </div>

        <dl class="inspector-meta">
          <div><dt>Encryption</dt><dd>${esc(supplier.encryptionMethod)} — ${esc(supplier.encryptionDetail || 'Unspecified')}</dd></div>
          <div><dt>PQC Status</dt><dd><span class="status-pill status-${esc(supplier.pqcStatus.toLowerCase().replace(/\s+/g, '-'))}">${esc(supplier.pqcStatus)}</span></dd></div>
          <div><dt>Confidence</dt><dd>${esc(conf.score)}% (${esc(conf.evidenceStatus)})</dd></div>
          <div><dt>Data Lifetime</dt><dd>${esc(supplier.dataLifetimeYears)} years · ${esc(supplier.businessCriticality)}</dd></div>
        </dl>

        <div class="inspector-group">
          <h4>Upstream Dependencies (${upstreamList.length})</h4>
          <p class="hint-text">Suppliers that <strong>${esc(supplier.name)}</strong> relies upon:</p>
          <div class="chip-list">
            ${upstreamList.length ? upstreamList.map((u) => makeChip(u, 'Upstream')).join('') : '<span class="muted-text">No upstream dependencies mapped.</span>'}
          </div>
        </div>

        <div class="inspector-group">
          <h4>Affected Downstream Suppliers (${directAffected.length + transitiveAffected.length})</h4>
          <p class="hint-text">Suppliers impacted if <strong>${esc(supplier.name)}</strong> experiences compromise or PQC protocol changes:</p>
          <div class="chip-list">
            ${
              directAffected.length + transitiveAffected.length
                ? [
                    ...directAffected.map((d) => makeChip(d, 'Direct')),
                    ...transitiveAffected.map((t) => makeChip(t, 'Transitive'))
                  ].join('')
                : '<span class="muted-text">No downstream suppliers depend on this node.</span>'
            }
          </div>
        </div>

        <div class="inspector-actions">
          <button type="button" class="btn btn-primary btn-sm" id="net-goto-risk">Risk Breakdown</button>
          <button type="button" class="btn btn-secondary btn-sm" id="net-goto-sim">Simulate Upgrade</button>
          <button type="button" class="btn btn-ghost btn-sm" id="net-clear-sel">Clear</button>
        </div>
      </div>
    `;

    panel.querySelectorAll('[data-focus-node]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextId = btn.getAttribute('data-focus-node');
        const target = cy && cy.getElementById(nextId);
        if (target && !target.empty()) {
          selectNode(nextId, suppliers, callbacks);
        }
      });
    });

    panel.querySelector('#net-goto-risk')?.addEventListener('click', () => {
      if (callbacks?.onOpenRisk) callbacks.onOpenRisk(supplier.id);
    });
    panel.querySelector('#net-goto-sim')?.addEventListener('click', () => {
      if (callbacks?.onOpenSimulator) callbacks.onOpenSimulator(supplier.id);
    });
    panel.querySelector('#net-clear-sel')?.addEventListener('click', () => {
      clearSelection();
    });
  }

  function zoomIn() {
    if (!cy) return;
    cy.zoom({ level: cy.zoom() * 1.25, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
  }

  function zoomOut() {
    if (!cy) return;
    cy.zoom({ level: cy.zoom() * 0.8, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
  }

  function fit() {
    if (!cy) return;
    cy.resize();
    cy.fit(undefined, 36);
  }

  function setLayout(name) {
    runLayout(name, true);
  }

  function setRiskFilter(riskCategory, suppliers, callbacks) {
    currentRiskFilter = riskCategory || 'ALL';
    initOrUpdate(suppliers, callbacks);
  }

  function focusSupplier(supplierId, suppliers, callbacks) {
    if (!cy) initOrUpdate(suppliers, callbacks);
    if (!cy) return;
    const node = cy.getElementById(supplierId);
    if (node && !node.empty()) {
      selectNode(supplierId, suppliers, callbacks);
    }
  }

  QMAP.Network = {
    initOrUpdate,
    zoomIn,
    zoomOut,
    fit,
    setLayout,
    setRiskFilter,
    clearSelection,
    focusSupplier
  };
})(window);
