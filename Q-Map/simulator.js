/**
 * Q-MAP What-If Impact Simulator
 * Simulates upgrading a supplier's quantum-vulnerable cryptography to a PQC solution,
 * recalculates projected risk, compares before/after, and highlights affected downstream dependents.
 */
(function (global) {
  'use strict';

  const QMAP = (global.QMAP = global.QMAP || {});
  let simChart = null;

  function getEscaper() {
    return QMAP.Utils ? QMAP.Utils.escapeHTML : (s) => String(s ?? '');
  }

  function suggestDefaultScheme(supplier) {
    if (!supplier) return 'ML-KEM-768';
    const uc = supplier.cryptoUseCase || '';
    if (supplier.encryptionMethod === 'AES') return 'AES-256-MLKEM';
    if (uc.includes('PKI')) return 'SLH-DSA';
    if (uc.includes('Signatures')) return 'ML-DSA-65';
    return 'ML-KEM-768';
  }

  function render(suppliers, preferredSupplierId) {
    const selectEl = document.getElementById('sim-supplier-select');
    const schemeEl = document.getElementById('sim-scheme-select');
    const lifetimeEl = document.getElementById('sim-lifetime-select');
    const difficultyEl = document.getElementById('sim-difficulty-select');
    const resultsEl = document.getElementById('sim-results');
    if (!selectEl || !schemeEl || !resultsEl) return;

    const esc = getEscaper();

    if (suppliers.length === 0) {
      selectEl.innerHTML = '<option value="">No suppliers available</option>';
      resultsEl.innerHTML = '<div class="empty-state"><strong>No suppliers available</strong><p>Add suppliers first to simulate PQC upgrades.</p></div>';
      return;
    }

    // Populate supplier dropdown preserving selection or defaulting to highest-risk vulnerable supplier
    const previousSelection = preferredSupplierId || selectEl.value;
    const sorted = [...suppliers].sort((a, b) => QMAP.Risk.assessRisk(b).score - QMAP.Risk.assessRisk(a).score);
    const chosenId = suppliers.some((s) => s.id === previousSelection) ? previousSelection : sorted[0].id;

    selectEl.innerHTML = sorted
      .map((s) => {
        const r = QMAP.Risk.assessRisk(s);
        return `<option value="${esc(s.id)}" ${s.id === chosenId ? 'selected' : ''}>${esc(s.name)} (${esc(s.id)} — ${r.score} ${r.category})</option>`;
      })
      .join('');

    const supplier = QMAP.Data.getSupplierById(suppliers, chosenId);
    if (!supplier) return;

    if (preferredSupplierId) {
      schemeEl.value = suggestDefaultScheme(supplier);
    }

    const sim = QMAP.Risk.simulateUpgrade(supplier, schemeEl.value, {
      reducedLifetimeYears: lifetimeEl?.value ? Number(lifetimeEl.value) : null,
      postMigrationDifficulty: difficultyEl?.value || null
    });

    const { direct, transitive } = QMAP.Data.getAffectedDependents(suppliers, supplier.id);
    const allDependents = [
      ...direct.map((s) => ({ supplier: s, hop: 'Direct' })),
      ...transitive.map((s) => ({ supplier: s, hop: 'Transitive' }))
    ];

    const deltaAbs = Math.abs(sim.delta);
    const deltaText = sim.delta < 0 ? `-${deltaAbs} pts reduction` : sim.delta > 0 ? `+${deltaAbs} pts` : '0 pts (Already PQC-Ready)';
    const deltaClass = sim.delta < 0 ? 'delta-positive' : 'delta-neutral';

    resultsEl.innerHTML = `
      <div class="sim-compare-grid">
        <div class="card sim-card">
          <div class="sim-card-head">
            <span class="eyebrow">Current Baseline</span>
            <span class="badge badge-${esc(sim.before.categoryKey)}">${esc(sim.before.category)}</span>
          </div>
          <div class="sim-score-row">
            <span class="sim-big-score">${esc(sim.before.score)}</span>
            <span class="sim-score-max">/ 100</span>
          </div>
          <p class="sim-algo">${esc(supplier.encryptionMethod)} — ${esc(supplier.encryptionDetail || 'Unspecified')}</p>
          <p class="muted-text">Status: <strong>${esc(supplier.pqcStatus)}</strong> · Retention: <strong>${esc(supplier.dataLifetimeYears)}y</strong></p>
        </div>

        <div class="sim-arrow-box" aria-hidden="true">
          <div class="sim-delta-pill ${deltaClass}">${esc(deltaText)}</div>
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M5 12h14M13 6l6 6-6 6"/>
          </svg>
        </div>

        <div class="card sim-card sim-card-projected">
          <div class="sim-card-head">
            <span class="eyebrow">Projected Post-PQC Upgrade</span>
            <span class="badge badge-${esc(sim.after.categoryKey)}">${esc(sim.after.category)}</span>
          </div>
          <div class="sim-score-row">
            <span class="sim-big-score">${esc(sim.after.score)}</span>
            <span class="sim-score-max">/ 100</span>
          </div>
          <p class="sim-algo">${esc(sim.schemeLabel)}</p>
          <p class="muted-text">Projected Status: <strong>Ready (Simulated)</strong> · Retention: <strong>${esc(sim.simulatedSupplier.dataLifetimeYears)}y</strong></p>
        </div>
      </div>

      <div class="grid-two sim-detail-grid">
        <div class="card">
          <h3>Before vs. After Factor Comparison (Projected)</h3>
          <div class="chart-box-sm">
            <canvas id="sim-compare-chart" aria-label="Simulated before and after risk factor comparison"></canvas>
          </div>
        </div>

        <div class="card">
          <h3>Factor Delta Breakdown</h3>
          <div tabindex="0" role="region" aria-label="Simulation factor comparison table" class="table-wrapper">
            <table class="compact-table">
              <thead>
                <tr>
                  <th>Factor (Weight)</th>
                  <th>Before</th>
                  <th>After (Proj.)</th>
                  <th>Delta</th>
                </tr>
              </thead>
              <tbody>
                ${Object.keys(sim.before.factors)
                  .map((k) => {
                    const bf = sim.before.factors[k];
                    const af = sim.after.factors[k];
                    const d = af.score - bf.score;
                    return `
                      <tr>
                        <th>${esc(bf.label)} (${Math.round(bf.weight * 100)}%)</th>
                        <td>${bf.score}</td>
                        <td>${af.score}</td>
                        <td><span class="${d < 0 ? 'text-ok' : 'muted-text'}">${d < 0 ? d : d === 0 ? '0' : '+' + d}</span></td>
                      </tr>
                    `;
                  })
                  .join('')}
                <tr class="total-row">
                  <th>Overall Risk Score</th>
                  <td><strong>${sim.before.score}</strong></td>
                  <td><strong>${sim.after.score}</strong></td>
                  <td><strong class="${sim.delta < 0 ? 'text-ok' : ''}">${sim.delta <= 0 ? sim.delta : '+' + sim.delta}</strong></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header-row">
          <div>
            <h3>Affected Dependent Suppliers Requiring Compatibility Testing (${allDependents.length})</h3>
            <p class="muted-text">Because these suppliers depend on <strong>${esc(supplier.name)}</strong>, upgrading to <strong>${esc(sim.schemeLabel)}</strong> requires protocol negotiation, packet/certificate size, and handshake compatibility verification.</p>
          </div>
        </div>
        ${
          allDependents.length === 0
            ? '<p class="muted-text">No other monitored suppliers depend on this supplier.</p>'
            : `<div tabindex="0" role="region" aria-label="Affected dependent suppliers table" class="table-wrapper">
                <table>
                  <thead>
                    <tr>
                      <th>Supplier</th>
                      <th>Dependency Type</th>
                      <th>Current Encryption</th>
                      <th>Current Risk</th>
                      <th>Required Follow-Up Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${allDependents
                      .map(({ supplier: dep, hop }) => {
                        const depRisk = QMAP.Risk.assessRisk(dep);
                        const followUp =
                          hop === 'Direct'
                            ? `Test ${sim.schemeLabel} handshake/signature interoperability and client library buffer limits.`
                            : 'Validate transitive trust chain & re-assess downstream service timeouts.';
                        return `
                          <tr>
                            <th>
                              <div class="cell-primary">${esc(dep.name)}</div>
                              <div class="cell-sub"><span class="mono-id">${esc(dep.id)}</span> · ${esc(dep.industry)}</div>
                            </th>
                            <td><span class="hop-pill hop-${hop.toLowerCase()}">${esc(hop)} Dependent</span></td>
                            <td>${esc(dep.encryptionMethod)} (${esc(dep.pqcStatus)})</td>
                            <td><span class="badge badge-${esc(depRisk.categoryKey)}">${depRisk.score} · ${esc(depRisk.category)}</span></td>
                            <td>${esc(followUp)}</td>
                          </tr>
                        `;
                      })
                      .join('')}
                  </tbody>
                </table>
              </div>`
        }
      </div>
    `;

    renderChart(sim);
  }

  function renderChart(sim) {
    const canvas = document.getElementById('sim-compare-chart');
    if (!canvas || typeof global.Chart !== 'function') return;

    if (simChart) {
      simChart.destroy();
      simChart = null;
    }

    const labels = [
      'Overall Risk',
      'Crypto Vuln.',
      'Data Lifetime',
      'Criticality',
      'Migration Diff.'
    ];
    const beforeData = [
      sim.before.score,
      sim.before.factors.cryptoVulnerability.score,
      sim.before.factors.dataLifetime.score,
      sim.before.factors.businessCriticality.score,
      sim.before.factors.migrationDifficulty.score
    ];
    const afterData = [
      sim.after.score,
      sim.after.factors.cryptoVulnerability.score,
      sim.after.factors.dataLifetime.score,
      sim.after.factors.businessCriticality.score,
      sim.after.factors.migrationDifficulty.score
    ];

    simChart = new global.Chart(canvas, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Current Baseline',
            data: beforeData,
            backgroundColor: 'rgba(220, 38, 38, 0.78)',
            borderRadius: 6
          },
          {
            label: 'Projected Post-PQC',
            data: afterData,
            backgroundColor: 'rgba(6, 182, 212, 0.85)',
            borderRadius: 6
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: {
            beginAtZero: true,
            max: 100,
            grid: { color: '#e2e8f0' }
          },
          x: {
            grid: { display: false }
          }
        },
        plugins: {
          legend: { position: 'bottom' }
        }
      }
    });
  }

  QMAP.Simulator = {
    render,
    suggestDefaultScheme
  };
})(window);
