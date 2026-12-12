/**
 * Q-MAP PQC Migration Planner
 * Prioritizes suppliers using Risk Score, Business Criticality, Data Lifetime, and Migration Difficulty,
 * and maps tailored NIST PQC standards (ML-KEM FIPS 203, ML-DSA FIPS 204, SLH-DSA FIPS 205) by use case.
 */
(function (global) {
  'use strict';

  const QMAP = (global.QMAP = global.QMAP || {});

  function getEscaper() {
    return QMAP.Utils ? QMAP.Utils.escapeHTML : (s) => String(s ?? '');
  }

  function toPlannerStatus(pqcStatus) {
    if (pqcStatus === 'Ready') return 'Completed';
    if (pqcStatus === 'In Progress') return 'In Progress';
    return 'Not Started';
  }

  function toSupplierPqcStatus(plannerStatus) {
    if (plannerStatus === 'Completed') return 'Ready';
    if (plannerStatus === 'In Progress') return 'In Progress';
    return 'Not Started';
  }

  /**
   * Tailors NIST PQC recommendation to the supplier's cryptographic use case.
   */
  function recommendPqcStandard(supplier, risk) {
    const useCase = supplier.cryptoUseCase || '';
    const method = supplier.encryptionMethod || '';
    const detail = (supplier.encryptionDetail || '').toLowerCase();

    if (method === 'AES') {
      if (detail.includes('128')) {
        return {
          standard: 'AES-256 + ML-KEM (FIPS 203)',
          action: 'Upgrade AES-128 symmetric cipher to AES-256-GCM and transition key wrapping/exchange to ML-KEM (FIPS 203).',
          nextStep: 'Audit symmetric key lengths and test ML-KEM-1024 envelope wrapping in staging.'
        };
      }
      return {
        standard: 'ML-KEM (FIPS 203) Key Transport',
        action: 'Keep AES-256 symmetric encryption for data at rest; verify all key transport/TLS channels use ML-KEM (FIPS 203).',
        nextStep: 'Confirm KMS / SFTP key exchange endpoints support hybrid X25519+ML-KEM-768.'
      };
    }

    if (useCase.includes('PKI')) {
      return {
        standard: 'SLH-DSA (FIPS 205) + ML-DSA (FIPS 204)',
        action: 'Adopt SLH-DSA (FIPS 205) stateless hash-based signatures for long-lived Root CAs and ML-DSA (FIPS 204) for issuing/leaf certificates.',
        nextStep: 'Stand up dual-root PQC test hierarchy and verify certificate chain size compatibility.'
      };
    }

    if (useCase.includes('Signatures')) {
      if (Number(supplier.dataLifetimeYears) >= 20 || detail.includes('firmware')) {
        return {
          standard: 'SLH-DSA (FIPS 205) / ML-DSA (FIPS 204)',
          action: 'Migrate long-lived firmware/code signing to SLH-DSA (FIPS 205) or ML-DSA-87 (FIPS 204) for conservative post-quantum integrity.',
          nextStep: 'Benchmark signature verification memory footprint on target devices and issue dual-signed artifacts.'
        };
      }
      return {
        standard: 'ML-DSA (FIPS 204)',
        action: 'Replace ECDSA/RSA API and token signatures with ML-DSA-65 (FIPS 204) dual-signing during transition.',
        nextStep: 'Validate JWT/OIDC/webhook payload size tolerance across downstream consumers.'
      };
    }

    if (useCase.includes('Hybrid')) {
      return {
        standard: 'ML-KEM (FIPS 203) + ML-DSA (FIPS 204)',
        action: 'Complete hybrid ML-KEM (FIPS 203) key establishment and phase in ML-DSA (FIPS 204) authentication.',
        nextStep: 'Verify production telemetry and deprecate classical-only fallback cipher suites.'
      };
    }

    // Default: Key Exchange / TLS
    return {
      standard: 'ML-KEM (FIPS 203)',
      action: 'Deploy hybrid X25519 + ML-KEM-768 (FIPS 203) key encapsulation on TLS/VPN boundaries to mitigate Harvest-Now, Decrypt-Later exposure.',
      nextStep:
        risk.score >= 75
          ? 'Issue urgent vendor CBOM request and enable hybrid TLS 1.3 key shares within 90 days.'
          : 'Schedule TLS stack upgrade and run interoperability tests with connected partners.'
    };
  }

  function buildMigrationPlan(suppliers) {
    const items = suppliers.map((supplier) => {
      const risk = QMAP.Risk.assessRisk(supplier);
      const migrationStatus = toPlannerStatus(supplier.pqcStatus);
      const rec = recommendPqcStandard(supplier, risk);

      // Composite priority score: favors high risk, high business criticality, long data lifetime, and accounts for difficulty
      const f = risk.factors;
      const priorityScore =
        migrationStatus === 'Completed'
          ? -1
          : +(
              0.45 * risk.score +
              0.25 * f.businessCriticality.score +
              0.20 * f.dataLifetime.score +
              0.10 * (100 - f.migrationDifficulty.score * 0.4)
            ).toFixed(1);

      return {
        supplier,
        risk,
        migrationStatus,
        priorityScore,
        recommendation: rec
      };
    });

    items.sort((a, b) => {
      if (a.migrationStatus === 'Completed' && b.migrationStatus !== 'Completed') return 1;
      if (b.migrationStatus === 'Completed' && a.migrationStatus !== 'Completed') return -1;
      return b.priorityScore - a.priorityScore || b.risk.score - a.risk.score;
    });

    let activeRank = 1;
    items.forEach((item) => {
      item.priority = item.migrationStatus === 'Completed' ? null : activeRank++;
    });

    return items;
  }

  function render(suppliers, filterStatus, onStatusChange) {
    const tbody = document.getElementById('planner-table-body');
    const summaryEl = document.getElementById('planner-summary');
    if (!tbody) return;

    const esc = getEscaper();
    const plan = buildMigrationPlan(suppliers);

    const counts = {
      total: plan.length,
      notStarted: plan.filter((p) => p.migrationStatus === 'Not Started').length,
      inProgress: plan.filter((p) => p.migrationStatus === 'In Progress').length,
      completed: plan.filter((p) => p.migrationStatus === 'Completed').length
    };

    if (summaryEl) {
      summaryEl.innerHTML = `
        <div class="mini-stat"><span class="mini-stat-label">Active Queue</span><strong>${counts.notStarted + counts.inProgress}</strong></div>
        <div class="mini-stat"><span class="mini-stat-label">Not Started</span><strong class="text-danger">${counts.notStarted}</strong></div>
        <div class="mini-stat"><span class="mini-stat-label">In Progress</span><strong class="text-warn">${counts.inProgress}</strong></div>
        <div class="mini-stat"><span class="mini-stat-label">Completed</span><strong class="text-ok">${counts.completed}</strong></div>
      `;
    }

    const filtered = plan.filter((item) => !filterStatus || filterStatus === 'ALL' || item.migrationStatus === filterStatus);

    if (filtered.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="empty-cell">No suppliers match the selected migration status filter.</td></tr>';
      return;
    }

    tbody.innerHTML = filtered
      .map((item) => {
        const s = item.supplier;
        const r = item.risk;
        const priorityBadge =
          item.priority !== null
            ? `<span class="priority-rank">#${item.priority}</span>`
            : `<span class="priority-rank priority-done">Done</span>`;

        return `
          <tr>
            <td>${priorityBadge}</td>
            <td>
              <button type="button" class="btn btn-ghost btn-sm planner-view-btn" data-id="${esc(s.id)}" style="padding:0; text-align:left;">
                ${esc(s.name)}
              </button>
              <div class="cell-sub"><span class="mono-id">${esc(s.id)}</span> · ${esc(s.industry)} · ${esc(s.businessCriticality)}</div>
            </td>
            <td>
              <span class="badge badge-${esc(r.categoryKey)}">${esc(r.score)} · ${esc(r.category)}</span>
              <div class="cell-sub">${esc(s.dataLifetimeYears)}y retention · ${esc(s.migrationDifficulty)} effort</div>
            </td>
            <td>
              <span class="std-tag">${esc(item.recommendation.standard)}</span>
              <div class="cell-sub">${esc(s.cryptoUseCase || 'Key Exchange / TLS')}</div>
            </td>
            <td>${esc(item.recommendation.action)}</td>
            <td>
              <select class="inline-select planner-status-select" aria-label="Migration status for ${esc(s.name)}" data-supplier-id="${esc(s.id)}">
                <option value="Not Started" ${item.migrationStatus === 'Not Started' ? 'selected' : ''}>Not Started</option>
                <option value="In Progress" ${item.migrationStatus === 'In Progress' ? 'selected' : ''}>In Progress</option>
                <option value="Completed" ${item.migrationStatus === 'Completed' ? 'selected' : ''}>Completed</option>
              </select>
            </td>
            <td>${esc(item.recommendation.nextStep)}</td>
          </tr>
        `;
      })
      .join('');

    tbody.querySelectorAll('.planner-status-select').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        const supplierId = e.target.getAttribute('data-supplier-id');
        const nextPlannerStatus = e.target.value;
        if (onStatusChange) {
          onStatusChange(supplierId, toSupplierPqcStatus(nextPlannerStatus), nextPlannerStatus);
        }
      });
    });

    tbody.querySelectorAll('.planner-view-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (QMAP.UI?.openDetailModal) {
          QMAP.UI.openDetailModal(btn.getAttribute('data-id'));
        }
      });
    });
  }

  QMAP.Planner = {
    buildMigrationPlan,
    recommendPqcStandard,
    render
  };
})(window);
