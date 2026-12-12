/**
 * Q-MAP Main Application Controller
 * Coordinates routing across all 8 sections, Supplier CRUD, Chart.js dashboards,
 * Evidence & Confidence views, Reports & CSV export, and LocalStorage persistence.
 */
(function (global) {
  'use strict';

  const QMAP = (global.QMAP = global.QMAP || {});

  function escapeHTML(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getLocalIsoDate() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  QMAP.Utils = { escapeHTML, getLocalIsoDate };

  const SECTION_META = {
    dashboard: {
      title: 'Executive Dashboard',
      subtitle: 'Quantum readiness telemetry across third-party cryptographic dependencies'
    },
    suppliers: {
      title: 'Supplier Management',
      subtitle: 'Manage monitored vendors, cryptographic profiles, and dependency links'
    },
    network: {
      title: 'Interactive Supply Chain Network Map',
      subtitle: 'Visualize dependency chains, risk concentration, and downstream blast radius'
    },
    risk: {
      title: 'Quantum Risk Assessment Engine',
      subtitle: 'Transparent multi-factor scoring (prototype weighting assumptions)'
    },
    evidence: {
      title: 'Evidence & Confidence Score',
      subtitle: 'Separate verification audit tracking completeness, attestation, and freshness'
    },
    planner: {
      title: 'PQC Migration Planner',
      subtitle: 'Prioritized roadmap aligned to NIST FIPS 203, FIPS 204, and FIPS 205'
    },
    simulator: {
      title: 'What-If Impact Simulator',
      subtitle: 'Model post-quantum upgrades and inspect dependent supplier compatibility impact'
    },
    reports: {
      title: 'Executive Reports & CSV Export',
      subtitle: 'Printable posture summary and structured CSV export from local state'
    }
  };

  const state = (QMAP.State = {
    suppliers: [],
    activity: [],
    activeSection: 'dashboard',
    editingId: null,
    selectedRiskId: null,
    viewingId: null
  });

  const charts = {
    riskDist: null,
    pqcStatus: null,
    evidenceStatus: null
  };

  /* ---------------- Toast & Dialog Helpers ---------------- */

  function showToast(message) {
    const region = document.getElementById('toast-region');
    if (!region) return;
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    region.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 3400);
  }

  function setupDialogFallbacks() {
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      document.querySelectorAll('dialog[closedby="any"]').forEach((dialog) => {
        let pressedOutside = false;
        const isOutside = (e) => {
          const r = dialog.getBoundingClientRect();
          return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
        };
        dialog.addEventListener('pointerdown', (e) => {
          pressedOutside = isOutside(e);
        });
        dialog.addEventListener('pointerup', (e) => {
          if (pressedOutside && isOutside(e)) dialog.close();
        });
      });
    }
  }

  function askConfirmation(title, message, okLabel, onConfirm) {
    const dialog = document.getElementById('confirm-dialog');
    const titleEl = document.getElementById('confirm-dialog-title');
    const msgEl = document.getElementById('confirm-dialog-message');
    const okBtn = document.getElementById('confirm-ok-btn');
    if (!dialog || !titleEl || !msgEl || !okBtn) return;

    titleEl.textContent = title;
    msgEl.textContent = message;
    okBtn.textContent = okLabel || 'Confirm';
    dialog.returnValue = '';

    const handler = () => {
      const val = dialog.returnValue;
      dialog.returnValue = '';
      dialog.removeEventListener('close', handler);
      if (val === 'confirm' && typeof onConfirm === 'function') {
        onConfirm();
      }
    };

    dialog.addEventListener('close', handler);
    dialog.showModal();
  }

  /* ---------------- Navigation & Mobile Sidebar ---------------- */

  function openMobileSidebar() {
    const sidebar = document.getElementById('app-sidebar');
    const backdrop = document.getElementById('sidebar-backdrop');
    const btn = document.getElementById('mobile-menu-btn');
    if (!sidebar || !backdrop) return;
    sidebar.classList.add('open');
    backdrop.hidden = false;
    btn?.setAttribute('aria-expanded', 'true');
  }

  function closeMobileSidebar() {
    const sidebar = document.getElementById('app-sidebar');
    const backdrop = document.getElementById('sidebar-backdrop');
    const btn = document.getElementById('mobile-menu-btn');
    if (!sidebar || !backdrop) return;
    sidebar.classList.remove('open');
    backdrop.hidden = true;
    btn?.setAttribute('aria-expanded', 'false');
  }

  function navigateTo(sectionKey, contextOptions) {
    if (!SECTION_META[sectionKey]) return;
    state.activeSection = sectionKey;

    document.querySelectorAll('.page-section').forEach((sec) => {
      sec.hidden = sec.id !== `section-${sectionKey}`;
    });

    document.querySelectorAll('.nav-item').forEach((btn) => {
      const isCurrent = btn.getAttribute('data-section') === sectionKey;
      btn.classList.toggle('active', isCurrent);
      if (isCurrent) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });

    const titleEl = document.getElementById('topbar-title');
    const subEl = document.getElementById('topbar-subtitle');
    if (titleEl) titleEl.textContent = SECTION_META[sectionKey].title;
    if (subEl) subEl.textContent = SECTION_META[sectionKey].subtitle;

    closeMobileSidebar();

    // Render target section cleanly
    if (sectionKey === 'dashboard') {
      renderDashboard();
    } else if (sectionKey === 'suppliers') {
      renderSuppliersTable();
    } else if (sectionKey === 'network') {
      QMAP.Network.initOrUpdate(state.suppliers, networkCallbacks);
      requestAnimationFrame(() => {
        if (contextOptions?.focusSupplierId) {
          QMAP.Network.focusSupplier(contextOptions.focusSupplierId, state.suppliers, networkCallbacks);
        } else {
          QMAP.Network.fit();
        }
      });
    } else if (sectionKey === 'risk') {
      if (contextOptions?.supplierId) state.selectedRiskId = contextOptions.supplierId;
      renderRiskSection();
    } else if (sectionKey === 'evidence') {
      renderEvidenceSection();
    } else if (sectionKey === 'planner') {
      renderPlannerSection();
    } else if (sectionKey === 'simulator') {
      QMAP.Simulator.render(state.suppliers, contextOptions?.supplierId || null);
    } else if (sectionKey === 'reports') {
      renderReportsSection();
    }
  }

  const networkCallbacks = {
    onOpenRisk: (id) => navigateTo('risk', { supplierId: id }),
    onOpenSimulator: (id) => navigateTo('simulator', { supplierId: id })
  };

  /* ---------------- Section 1: Dashboard ---------------- */

  function renderDashboard() {
    const suppliers = state.suppliers;
    const metrics = QMAP.Risk.computePortfolioMetrics(suppliers);
    const { total, riskCounts, statusCounts, readinessPct, assessed } = metrics;

    document.getElementById('kpi-total').textContent = String(total);
    document.getElementById('kpi-critical').textContent = String(riskCounts.critical);
    document.getElementById('kpi-high').textContent = String(riskCounts.high);
    document.getElementById('kpi-ready').textContent = String(statusCounts.ready);
    document.getElementById('kpi-awaiting').textContent = String(statusCounts.awaiting);
    document.getElementById('kpi-readiness-pct').textContent = `${readinessPct}%`;
    document.getElementById('kpi-readiness-bar').style.width = `${readinessPct}%`;

    renderDashboardCharts(riskCounts, statusCounts);
    renderTop5Table(assessed);
    renderActivityFeed();
  }

  function renderDashboardCharts(riskCounts, statusCounts) {
    if (typeof global.Chart !== 'function') return;

    const riskCanvas = document.getElementById('chart-risk-dist');
    if (riskCanvas) {
      if (charts.riskDist) charts.riskDist.destroy();
      charts.riskDist = new global.Chart(riskCanvas, {
        type: 'doughnut',
        data: {
          labels: ['Critical (75–100)', 'High (50–74)', 'Moderate (25–49)', 'Low (0–24)'],
          datasets: [
            {
              data: [riskCounts.critical, riskCounts.high, riskCounts.moderate, riskCounts.low],
              backgroundColor: ['#dc2626', '#ea580c', '#eab308', '#16a34a'],
              borderWidth: 2,
              borderColor: '#ffffff'
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '62%',
          plugins: {
            legend: { position: 'bottom' }
          }
        }
      });
    }

    const pqcCanvas = document.getElementById('chart-pqc-status');
    if (pqcCanvas) {
      if (charts.pqcStatus) charts.pqcStatus.destroy();
      charts.pqcStatus = new global.Chart(pqcCanvas, {
        type: 'bar',
        data: {
          labels: ['Not Started', 'Assessing', 'In Progress', 'Ready'],
          datasets: [
            {
              label: 'Suppliers',
              data: [statusCounts.notStarted, statusCounts.assessing, statusCounts.inProgress, statusCounts.ready],
              backgroundColor: ['#ef4444', '#f59e0b', '#2563eb', '#16a34a'],
              borderRadius: 6
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            y: { beginAtZero: true, ticks: { stepSize: 1 }, grid: { color: '#e2e8f0' } },
            x: { grid: { display: false } }
          },
          plugins: { legend: { display: false } }
        }
      });
    }
  }

  function renderTop5Table(assessed) {
    const tbody = document.getElementById('dash-top5-body');
    if (!tbody) return;

    const top5 = [...assessed].sort((a, b) => b.risk.score - a.risk.score).slice(0, 5);
    if (top5.length === 0) {
      tbody.innerHTML = '<tr><td colspan="4" class="empty-cell">No suppliers monitored yet. Add a supplier to begin.</td></tr>';
      return;
    }

    tbody.innerHTML = top5
      .map(({ supplier, risk }) => {
        const statusSlug = supplier.pqcStatus.toLowerCase().replace(/\s+/g, '-');
        return `
          <tr>
            <th>
              <button type="button" class="btn btn-ghost btn-sm dash-inspect-btn" data-id="${escapeHTML(supplier.id)}" style="padding:0; text-align:left;">
                ${escapeHTML(supplier.name)}
              </button>
              <div class="cell-sub">${escapeHTML(supplier.industry)}</div>
            </th>
            <td>${escapeHTML(supplier.encryptionMethod)}</td>
            <td><span class="badge badge-${escapeHTML(risk.categoryKey)}">${risk.score} · ${escapeHTML(risk.category)}</span></td>
            <td><span class="status-pill status-${escapeHTML(statusSlug)}">${escapeHTML(supplier.pqcStatus)}</span></td>
          </tr>
        `;
      })
      .join('');

    tbody.querySelectorAll('.dash-inspect-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        navigateTo('risk', { supplierId: btn.getAttribute('data-id') });
      });
    });
  }

  function renderActivityFeed() {
    const listEl = document.getElementById('dash-activity-list');
    if (!listEl) return;

    const items = state.activity.slice(0, 6);
    if (items.length === 0) {
      listEl.innerHTML = '<li class="muted-text">No recent supplier activity recorded.</li>';
      return;
    }

    listEl.innerHTML = items
      .map((item) => {
        const dateStr = item.timestamp ? new Date(item.timestamp).toLocaleDateString() : '';
        return `
          <li class="activity-item">
            <div>
              <div class="activity-title">${escapeHTML(item.action)} · ${escapeHTML(item.supplierName)} <span class="mono-id">(${escapeHTML(item.supplierId)})</span></div>
              <div class="activity-detail">${escapeHTML(item.detail)}</div>
            </div>
            <span class="activity-time">${escapeHTML(dateStr)}</span>
          </li>
        `;
      })
      .join('');
  }

  /* ---------------- Section 2: Suppliers CRUD ---------------- */

  function renderSuppliersTable() {
    const tbody = document.getElementById('suppliers-table-body');
    const countEl = document.getElementById('sup-count-label');
    if (!tbody) return;

    const query = (document.getElementById('sup-search')?.value || '').trim().toLowerCase();
    const riskFilter = document.getElementById('sup-filter-risk')?.value || 'ALL';
    const statusFilter = document.getElementById('sup-filter-status')?.value || 'ALL';

    const rows = state.suppliers
      .map((s) => ({
        supplier: s,
        risk: QMAP.Risk.assessRisk(s),
        conf: QMAP.Risk.assessConfidence(s)
      }))
      .filter(({ supplier, risk }) => {
        if (riskFilter !== 'ALL' && risk.category !== riskFilter) return false;
        if (statusFilter !== 'ALL' && supplier.pqcStatus !== statusFilter) return false;
        if (!query) return true;
        const haystack = [
          supplier.id,
          supplier.name,
          supplier.industry,
          supplier.encryptionMethod,
          supplier.encryptionDetail,
          supplier.notes
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(query);
      });

    if (countEl) countEl.textContent = String(rows.length);

    if (rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" class="empty-cell">No suppliers match the current search or filters.</td></tr>';
      return;
    }

    tbody.innerHTML = rows
      .map(({ supplier: s, risk: r, conf: c }) => {
        const statusSlug = s.pqcStatus.toLowerCase().replace(/\s+/g, '-');
        const evSlug = (s.evidenceStatus || 'Unverified').toLowerCase().replace(/\s+/g, '-');
        const depsCount = Array.isArray(s.dependencies) ? s.dependencies.length : 0;
        const dependentsCount = QMAP.Data.getAffectedDependents(state.suppliers, s.id).direct.length;

        return `
          <tr>
            <th>
              <div class="cell-primary">${escapeHTML(s.name)}</div>
              <div class="cell-sub"><span class="mono-id">${escapeHTML(s.id)}</span></div>
            </th>
            <td>${escapeHTML(s.industry)}</td>
            <td>
              <div class="cell-primary">${escapeHTML(s.encryptionMethod)}</div>
              <div class="cell-sub">${escapeHTML(s.encryptionDetail || 'Detail unspecified')}</div>
            </td>
            <td><span class="status-pill status-${escapeHTML(statusSlug)}">${escapeHTML(s.pqcStatus)}</span></td>
            <td><span class="badge badge-${escapeHTML(r.categoryKey)}">${r.score} · ${escapeHTML(r.category)}</span></td>
            <td>
              <div class="cell-primary">${c.score}%</div>
              <div class="cell-sub"><span class="ev-pill ev-${escapeHTML(evSlug)}">${escapeHTML(s.evidenceStatus)}</span></div>
            </td>
            <td>
              <div class="cell-sub">${depsCount} upstream</div>
              <div class="cell-sub">${dependentsCount} downstream</div>
            </td>
            <td>
              <div class="row-actions">
                <button type="button" class="btn btn-secondary btn-sm sup-view-btn" data-id="${escapeHTML(s.id)}">View</button>
                <button type="button" class="btn btn-secondary btn-sm sup-edit-btn" data-id="${escapeHTML(s.id)}">Edit</button>
                <button type="button" class="btn btn-ghost btn-sm sup-del-btn text-danger" data-id="${escapeHTML(s.id)}">Delete</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');

    tbody.querySelectorAll('.sup-view-btn').forEach((b) =>
      b.addEventListener('click', () => openDetailModal(b.getAttribute('data-id')))
    );
    tbody.querySelectorAll('.sup-edit-btn').forEach((b) =>
      b.addEventListener('click', () => openSupplierFormModal(b.getAttribute('data-id')))
    );
    tbody.querySelectorAll('.sup-del-btn').forEach((b) =>
      b.addEventListener('click', () => confirmDeleteSupplier(b.getAttribute('data-id')))
    );
  }

  function populateDependenciesChecklist(excludeId, selectedIds) {
    const box = document.getElementById('f-dependencies-box');
    if (!box) return;
    const selectedSet = new Set(selectedIds || []);
    const candidates = state.suppliers.filter((s) => s.id !== excludeId);

    if (candidates.length === 0) {
      box.innerHTML = '<span class="muted-text">No other suppliers available to link.</span>';
      return;
    }

    box.innerHTML = candidates
      .map((s) => {
        const checked = selectedSet.has(s.id) ? 'checked' : '';
        return `
          <label class="dep-check-item">
            <input type="checkbox" name="dependencies" value="${escapeHTML(s.id)}" ${checked}>
            <span>${escapeHTML(s.name)} <span class="mono-id">(${escapeHTML(s.id)})</span></span>
          </label>
        `;
      })
      .join('');
  }

  function clearFormErrors() {
    const summary = document.getElementById('form-error-summary');
    if (summary) {
      summary.hidden = true;
      summary.textContent = '';
    }
    ['f-id', 'f-name', 'f-industry', 'f-lifetime', 'f-verified-date'].forEach((id) => {
      const input = document.getElementById(id);
      const errId = input?.getAttribute('aria-describedby');
      if (input) input.removeAttribute('aria-invalid');
      if (errId) {
        const errEl = document.getElementById(errId);
        if (errEl) errEl.textContent = '';
      }
    });
  }

  function setFieldError(inputId, message) {
    const input = document.getElementById(inputId);
    if (!input) return;
    input.setAttribute('aria-invalid', 'true');
    const errId = input.getAttribute('aria-describedby');
    if (errId) {
      const errEl = document.getElementById(errId);
      if (errEl) errEl.textContent = message;
    }
  }

  function openSupplierFormModal(editId) {
    const dialog = document.getElementById('supplier-form-dialog');
    const form = document.getElementById('supplier-form');
    const titleEl = document.getElementById('form-dialog-title');
    if (!dialog || !form || !titleEl) return;

    clearFormErrors();
    form.reset();
    const dateInput = document.getElementById('f-verified-date');
    if (dateInput) dateInput.max = getLocalIsoDate();

    if (editId) {
      const s = QMAP.Data.getSupplierById(state.suppliers, editId);
      if (!s) return;
      state.editingId = editId;
      titleEl.textContent = `Edit Supplier — ${s.name}`;

      document.getElementById('f-id').value = s.id;
      document.getElementById('f-id').readOnly = true;
      document.getElementById('f-name').value = s.name;
      document.getElementById('f-industry').value = s.industry;
      document.getElementById('f-enc-method').value = s.encryptionMethod || 'RSA';
      document.getElementById('f-enc-detail').value = s.encryptionDetail || '';
      document.getElementById('f-use-case').value = s.cryptoUseCase || 'Key Exchange / TLS';
      document.getElementById('f-pqc-status').value = s.pqcStatus || 'Not Started';
      document.getElementById('f-lifetime').value = String(s.dataLifetimeYears || 5);
      document.getElementById('f-criticality').value = s.businessCriticality || 'Medium';
      document.getElementById('f-difficulty').value = s.migrationDifficulty || 'Moderate';
      document.getElementById('f-evidence-status').value = s.evidenceStatus || 'Unverified';
      document.getElementById('f-verified-date').value = s.lastVerifiedDate || '';
      document.getElementById('f-artifacts').value = s.evidenceArtifacts || '';
      document.getElementById('f-notes').value = s.notes || '';
      populateDependenciesChecklist(s.id, s.dependencies || []);
    } else {
      state.editingId = null;
      titleEl.textContent = 'Add New Supplier';
      document.getElementById('f-id').readOnly = false;
      document.getElementById('f-id').value = QMAP.Data.generateNextSupplierId(state.suppliers);
      document.getElementById('f-lifetime').value = '10';
      document.getElementById('f-evidence-status').value = 'Unverified';
      populateDependenciesChecklist(null, []);
    }

    dialog.showModal();
    document.getElementById('f-name').focus();
  }

  function validateSupplierForm() {
    clearFormErrors();
    const errors = [];
    let firstInvalid = null;

    const idVal = document.getElementById('f-id').value.trim().toUpperCase();
    const nameVal = document.getElementById('f-name').value.trim();
    const industryVal = document.getElementById('f-industry').value.trim();
    const lifetimeRaw = document.getElementById('f-lifetime').value;
    const lifetimeVal = Number(lifetimeRaw);
    const verifiedDateVal = document.getElementById('f-verified-date').value;

    if (!/^[A-Za-z0-9\-_]{3,20}$/.test(idVal)) {
      const msg = 'Supplier ID must be 3–20 alphanumeric, hyphen, or underscore characters.';
      setFieldError('f-id', msg);
      errors.push(msg);
      firstInvalid = firstInvalid || document.getElementById('f-id');
    } else if (!state.editingId && state.suppliers.some((s) => s.id.toUpperCase() === idVal)) {
      const msg = `Supplier ID "${idVal}" already exists.`;
      setFieldError('f-id', msg);
      errors.push(msg);
      firstInvalid = firstInvalid || document.getElementById('f-id');
    }

    if (nameVal.length < 2) {
      const msg = 'Supplier name must be at least 2 characters.';
      setFieldError('f-name', msg);
      errors.push(msg);
      firstInvalid = firstInvalid || document.getElementById('f-name');
    }

    if (industryVal.length < 2) {
      const msg = 'Please specify an industry sector.';
      setFieldError('f-industry', msg);
      errors.push(msg);
      firstInvalid = firstInvalid || document.getElementById('f-industry');
    }

    if (!Number.isFinite(lifetimeVal) || lifetimeVal < 1 || lifetimeVal > 100) {
      const msg = 'Data lifetime must be between 1 and 100 years.';
      setFieldError('f-lifetime', msg);
      errors.push(msg);
      firstInvalid = firstInvalid || document.getElementById('f-lifetime');
    }

    if (verifiedDateVal) {
      const today = getLocalIsoDate();
      if (verifiedDateVal > today) {
        const msg = 'Last verified date cannot be in the future.';
        setFieldError('f-verified-date', msg);
        errors.push(msg);
        firstInvalid = firstInvalid || document.getElementById('f-verified-date');
      }
    }

    if (errors.length > 0) {
      const summary = document.getElementById('form-error-summary');
      if (summary) {
        summary.hidden = false;
        summary.textContent = `Please correct ${errors.length} validation issue(s) before saving.`;
      }
      firstInvalid?.focus();
      return null;
    }

    const deps = Array.from(document.querySelectorAll('#f-dependencies-box input[type="checkbox"]:checked')).map(
      (cb) => cb.value
    );

    return {
      id: idVal,
      name: nameVal,
      industry: industryVal,
      encryptionMethod: document.getElementById('f-enc-method').value,
      encryptionDetail: document.getElementById('f-enc-detail').value.trim(),
      cryptoUseCase: document.getElementById('f-use-case').value,
      pqcStatus: document.getElementById('f-pqc-status').value,
      dataLifetimeYears: Math.round(lifetimeVal),
      businessCriticality: document.getElementById('f-criticality').value,
      migrationDifficulty: document.getElementById('f-difficulty').value,
      evidenceStatus: document.getElementById('f-evidence-status').value,
      lastVerifiedDate: verifiedDateVal,
      evidenceArtifacts: document.getElementById('f-artifacts').value.trim(),
      dependencies: deps,
      notes: document.getElementById('f-notes').value.trim()
    };
  }

  function handleSaveSupplier(e) {
    e.preventDefault();
    const record = validateSupplierForm();
    if (!record) return;

    if (state.editingId) {
      const idx = state.suppliers.findIndex((s) => s.id === state.editingId);
      if (idx !== -1) {
        state.suppliers[idx] = record;
        state.activity = QMAP.Data.logActivity(
          'Updated',
          record.id,
          record.name,
          `Updated profile (${record.encryptionMethod}, PQC: ${record.pqcStatus}, Evidence: ${record.evidenceStatus}).`
        );
        showToast(`Updated ${record.name}`);
      }
    } else {
      state.suppliers.push(record);
      state.activity = QMAP.Data.logActivity(
        'Added',
        record.id,
        record.name,
        `Added new supplier (${record.encryptionMethod}, ${record.dataLifetimeYears}y retention).`
      );
      showToast(`Added ${record.name}`);
    }

    QMAP.Data.saveSuppliers(state.suppliers);
    document.getElementById('supplier-form-dialog').close();
    refreshCurrentView();
  }

  function confirmDeleteSupplier(id) {
    const s = QMAP.Data.getSupplierById(state.suppliers, id);
    if (!s) return;
    askConfirmation(
      'Delete Supplier',
      `Remove "${s.name}" (${s.id}) from Q-MAP? Any dependency references pointing to this supplier will also be cleaned up.`,
      'Delete Supplier',
      () => {
        state.suppliers = state.suppliers
          .filter((item) => item.id !== id)
          .map((item) => ({
            ...item,
            dependencies: (item.dependencies || []).filter((depId) => depId !== id)
          }));
        QMAP.Data.saveSuppliers(state.suppliers);
        state.activity = QMAP.Data.logActivity(
          'Deleted',
          s.id,
          s.name,
          'Removed supplier record and updated downstream dependency links.'
        );
        showToast(`Deleted ${s.name}`);
        refreshCurrentView();
      }
    );
  }

  function openDetailModal(id) {
    const dialog = document.getElementById('supplier-detail-dialog');
    const body = document.getElementById('detail-dialog-body');
    const titleEl = document.getElementById('detail-dialog-title');
    const s = QMAP.Data.getSupplierById(state.suppliers, id);
    if (!dialog || !body || !s) return;

    state.viewingId = id;
    titleEl.textContent = `${s.name} (${s.id})`;

    const r = QMAP.Risk.assessRisk(s);
    const c = QMAP.Risk.assessConfidence(s);
    const upstream = (s.dependencies || [])
      .map((depId) => QMAP.Data.getSupplierById(state.suppliers, depId)?.name || depId);
    const { direct, transitive } = QMAP.Data.getAffectedDependents(state.suppliers, s.id);

    body.innerHTML = `
      <div class="grid-two">
        <div class="card">
          <div class="eyebrow">Quantum Risk Score (Prototype)</div>
          <div style="margin:8px 0;">
            <strong style="font-size:1.8rem;">${r.score}/100</strong>
            <span class="badge badge-${escapeHTML(r.categoryKey)}">${escapeHTML(r.category)}</span>
          </div>
          <p class="muted-text">${escapeHTML(r.explanation)}</p>
        </div>
        <div class="card">
          <div class="eyebrow">Evidence &amp; Confidence (Separate)</div>
          <div style="margin:8px 0;">
            <strong style="font-size:1.8rem;">${c.score}%</strong>
            <span class="ev-pill ev-${escapeHTML((s.evidenceStatus || 'Unverified').toLowerCase().replace(/\s+/g, '-'))}">${escapeHTML(s.evidenceStatus)}</span>
          </div>
          <p class="muted-text">Last Verified: <strong>${escapeHTML(s.lastVerifiedDate || 'Never')}</strong> · Artifacts: ${escapeHTML(s.evidenceArtifacts || 'None recorded')}</p>
        </div>
      </div>

      <dl class="inspector-meta">
        <div><dt>Industry</dt><dd>${escapeHTML(s.industry)}</dd></div>
        <div><dt>PQC Status</dt><dd>${escapeHTML(s.pqcStatus)}</dd></div>
        <div><dt>Encryption Method</dt><dd>${escapeHTML(s.encryptionMethod)} — ${escapeHTML(s.encryptionDetail || 'Unspecified')}</dd></div>
        <div><dt>Crypto Use Case</dt><dd>${escapeHTML(s.cryptoUseCase || 'Unspecified')}</dd></div>
        <div><dt>Data Lifetime</dt><dd>${escapeHTML(s.dataLifetimeYears)} years</dd></div>
        <div><dt>Criticality / Difficulty</dt><dd>${escapeHTML(s.businessCriticality)} / ${escapeHTML(s.migrationDifficulty)}</dd></div>
        <div><dt>Depends On (Upstream)</dt><dd>${upstream.length ? escapeHTML(upstream.join(', ')) : 'None'}</dd></div>
        <div><dt>Affected Dependents</dt><dd>${direct.length + transitive.length ? escapeHTML([...direct, ...transitive].map((d) => d.name).join(', ')) : 'None'}</dd></div>
      </dl>

      <div class="explanation-box">
        <strong>Assessment Notes:</strong> ${escapeHTML(s.notes || 'No technical notes provided.')}
      </div>
    `;

    dialog.showModal();
  }

  /* ---------------- Section 4: Risk Assessment ---------------- */

  function renderRiskSection() {
    const selectEl = document.getElementById('risk-supplier-select');
    const detailEl = document.getElementById('risk-detail-panel');
    const matrixBody = document.getElementById('risk-matrix-body');
    if (!selectEl || !detailEl || !matrixBody) return;

    if (state.suppliers.length === 0) {
      selectEl.innerHTML = '';
      detailEl.innerHTML = '<div class="empty-state">No suppliers available for risk scoring.</div>';
      matrixBody.innerHTML = '<tr><td colspan="7" class="empty-cell">No suppliers monitored.</td></tr>';
      return;
    }

    const assessed = state.suppliers
      .map((s) => ({ supplier: s, risk: QMAP.Risk.assessRisk(s) }))
      .sort((a, b) => b.risk.score - a.risk.score);

    const chosenId = assessed.some((a) => a.supplier.id === state.selectedRiskId)
      ? state.selectedRiskId
      : assessed[0].supplier.id;
    state.selectedRiskId = chosenId;

    selectEl.innerHTML = assessed
      .map(
        ({ supplier, risk }) =>
          `<option value="${escapeHTML(supplier.id)}" ${supplier.id === chosenId ? 'selected' : ''}>${escapeHTML(supplier.name)} (${risk.score} · ${risk.category})</option>`
      )
      .join('');

    const current = assessed.find((a) => a.supplier.id === chosenId);
    if (current) {
      const { supplier: s, risk: r } = current;
      const factorsHtml = Object.values(r.factors)
        .map(
          (f) => `
          <div>
            <div class="factor-row-head">
              <span>${escapeHTML(f.label)} (Weight: ${Math.round(f.weight * 100)}%)</span>
              <span>${f.score}/100 → <strong>+${f.weighted} pts</strong></span>
            </div>
            <div class="factor-track"><div class="factor-fill" style="width:${f.score}%; background:${f.score >= 75 ? '#dc2626' : f.score >= 50 ? '#ea580c' : f.score >= 25 ? '#eab308' : '#16a34a'}"></div></div>
            <p class="factor-rationale">${escapeHTML(f.rationale)}</p>
          </div>
        `
        )
        .join('');

      detailEl.innerHTML = `
        <div class="risk-deep-grid">
          <div class="risk-score-box">
            <div class="eyebrow">${escapeHTML(s.id)} · ${escapeHTML(s.industry)}</div>
            <div class="risk-big-number" style="color:${r.color}">${r.score}</div>
            <span class="badge badge-${escapeHTML(r.categoryKey)}">${escapeHTML(r.category)} Risk</span>
            <p class="muted-text" style="margin-top:12px;">${escapeHTML(s.encryptionMethod)} · ${escapeHTML(s.encryptionDetail || 'Unspecified')}</p>
            <div style="margin-top:12px; display:flex; gap:8px; justify-content:center; flex-wrap:wrap;">
              <button type="button" class="btn btn-secondary btn-sm" id="risk-open-sim">Simulate PQC</button>
              <button type="button" class="btn btn-ghost btn-sm" id="risk-open-map">View in Map</button>
            </div>
          </div>
          <div>
            <div class="factor-bars">${factorsHtml}</div>
            <div class="explanation-box">
              <div><strong>Why this score was assigned:</strong> ${escapeHTML(r.explanation)}</div>
              <div style="margin-top:8px;"><strong>Suggested Action:</strong> ${escapeHTML(r.suggestedAction)}</div>
            </div>
          </div>
        </div>
      `;

      document.getElementById('risk-open-sim')?.addEventListener('click', () => navigateTo('simulator', { supplierId: s.id }));
      document.getElementById('risk-open-map')?.addEventListener('click', () => navigateTo('network', { focusSupplierId: s.id }));
    }

    matrixBody.innerHTML = assessed
      .map(({ supplier: s, risk: r }) => {
        const f = r.factors;
        return `
          <tr>
            <th>
              <button type="button" class="btn btn-ghost btn-sm risk-row-select" data-id="${escapeHTML(s.id)}" style="padding:0; text-align:left;">
                ${escapeHTML(s.name)}
              </button>
              <div class="cell-sub"><span class="mono-id">${escapeHTML(s.id)}</span> · ${escapeHTML(s.encryptionMethod)}</div>
            </th>
            <td>${f.cryptoVulnerability.score} <span class="muted-text">(${f.cryptoVulnerability.weighted})</span></td>
            <td>${f.dataLifetime.score} <span class="muted-text">(${f.dataLifetime.weighted})</span></td>
            <td>${f.businessCriticality.score} <span class="muted-text">(${f.businessCriticality.weighted})</span></td>
            <td>${f.migrationDifficulty.score} <span class="muted-text">(${f.migrationDifficulty.weighted})</span></td>
            <td><span class="badge badge-${escapeHTML(r.categoryKey)}">${r.score} · ${escapeHTML(r.category)}</span></td>
            <td>${escapeHTML(r.suggestedAction)}</td>
          </tr>
        `;
      })
      .join('');

    matrixBody.querySelectorAll('.risk-row-select').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedRiskId = btn.getAttribute('data-id');
        renderRiskSection();
      });
    });
  }

  /* ---------------- Section 5: Evidence & Confidence ---------------- */

  function renderEvidenceSection() {
    const cardsEl = document.getElementById('ev-summary-cards');
    const warnEl = document.getElementById('ev-warnings');
    const tbody = document.getElementById('evidence-table-body');
    if (!cardsEl || !tbody) return;

    const evaluated = state.suppliers.map((s) => ({
      supplier: s,
      risk: QMAP.Risk.assessRisk(s),
      conf: QMAP.Risk.assessConfidence(s)
    }));

    const total = evaluated.length;
    const avgConf = total ? Math.round(evaluated.reduce((acc, e) => acc + e.conf.score, 0) / total) : 0;
    const verifiedCount = evaluated.filter((e) => e.supplier.evidenceStatus === 'Verified').length;
    const partialCount = evaluated.filter((e) => e.supplier.evidenceStatus === 'Partially Verified').length;
    const unverifiedCount = evaluated.filter((e) => e.supplier.evidenceStatus === 'Unverified').length;

    // Flag suppliers claiming Ready or Low/Moderate Risk while having Unverified or Low Confidence (<60%)
    const unverifiedClaims = evaluated.filter(
      (e) =>
        (e.supplier.pqcStatus === 'Ready' || e.risk.category === 'Low' || e.risk.category === 'Moderate') &&
        (e.supplier.evidenceStatus === 'Unverified' || e.conf.score < 60)
    );

    cardsEl.innerHTML = `
      <div class="kpi-card kpi-accent"><div class="kpi-label">Average Confidence</div><div class="kpi-value">${avgConf}%</div><div class="kpi-foot">Across ${total} suppliers</div></div>
      <div class="kpi-card kpi-ready"><div class="kpi-label">Verified Suppliers</div><div class="kpi-value">${verifiedCount}</div><div class="kpi-foot">Attested evidence on file</div></div>
      <div class="kpi-card kpi-awaiting"><div class="kpi-label">Partially Verified</div><div class="kpi-value">${partialCount}</div><div class="kpi-foot">Requires follow-up CBOM</div></div>
      <div class="kpi-card kpi-critical"><div class="kpi-label">Unverified Records</div><div class="kpi-value">${unverifiedCount}</div><div class="kpi-foot">Cannot confirm safety</div></div>
    `;

    if (warnEl) {
      warnEl.innerHTML =
        unverifiedClaims.length > 0
          ? `<div class="info-banner info-banner-danger">
              <div>
                <strong>Attention: ${unverifiedClaims.length} supplier(s) appear Moderate/Low Risk or Ready without sufficient verified evidence</strong>
                <p>${unverifiedClaims.map((u) => escapeHTML(u.supplier.name)).join(', ')} — Missing or unverified evidence does <em>not</em> confirm quantum safety; request CBOM verification.</p>
              </div>
            </div>`
          : '';
    }

    const evCanvas = document.getElementById('chart-evidence-status');
    if (evCanvas && typeof global.Chart === 'function') {
      if (charts.evidenceStatus) charts.evidenceStatus.destroy();
      charts.evidenceStatus = new global.Chart(evCanvas, {
        type: 'doughnut',
        data: {
          labels: ['Verified', 'Partially Verified', 'Unverified'],
          datasets: [
            {
              data: [verifiedCount, partialCount, unverifiedCount],
              backgroundColor: ['#06b6d4', '#eab308', '#64748b'],
              borderColor: '#ffffff',
              borderWidth: 2
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '60%',
          plugins: { legend: { position: 'bottom' } }
        }
      });
    }

    if (evaluated.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="empty-cell">No suppliers monitored.</td></tr>';
      return;
    }

    evaluated.sort((a, b) => a.conf.score - b.conf.score);

    tbody.innerHTML = evaluated
      .map(({ supplier: s, risk: r, conf: c }) => {
        const evSlug = (s.evidenceStatus || 'Unverified').toLowerCase().replace(/\s+/g, '-');
        const missingHtml =
          c.missing.length > 0
            ? c.missing.map((m) => `<span class="missing-pill">${escapeHTML(m)}</span>`).join('')
            : '<span class="text-ok">Complete evidence package</span>';

        return `
          <tr>
            <th>
              <button type="button" class="btn btn-ghost btn-sm ev-view-btn" data-id="${escapeHTML(s.id)}" style="padding:0; text-align:left;">
                ${escapeHTML(s.name)}
              </button>
              <div class="cell-sub"><span class="mono-id">${escapeHTML(s.id)}</span> · ${escapeHTML(s.industry)}</div>
            </th>
            <td>
              <strong>${c.score}%</strong>
              <div class="cell-sub">${escapeHTML(c.tier)}</div>
            </td>
            <td><span class="ev-pill ev-${escapeHTML(evSlug)}">${escapeHTML(s.evidenceStatus)}</span></td>
            <td>
              <div>${escapeHTML(s.lastVerifiedDate || 'Not recorded')}</div>
              <div class="cell-sub">${escapeHTML(c.recencyLabel)}</div>
            </td>
            <td>${missingHtml}</td>
            <td><span class="badge badge-${escapeHTML(r.categoryKey)}">Risk ${r.score} · ${escapeHTML(r.category)}</span></td>
            <td><button type="button" class="btn btn-secondary btn-sm ev-edit-btn" data-id="${escapeHTML(s.id)}">Update Evidence</button></td>
          </tr>
        `;
      })
      .join('');

    tbody.querySelectorAll('.ev-view-btn').forEach((btn) => {
      btn.addEventListener('click', () => openDetailModal(btn.getAttribute('data-id')));
    });
    tbody.querySelectorAll('.ev-edit-btn').forEach((btn) => {
      btn.addEventListener('click', () => openSupplierFormModal(btn.getAttribute('data-id')));
    });
  }

  /* ---------------- Section 6: PQC Migration Planner ---------------- */

  function renderPlannerSection() {
    const filterVal = document.getElementById('planner-filter-status')?.value || 'ALL';
    QMAP.Planner.render(state.suppliers, filterVal, (supplierId, newPqcStatus, plannerLabel) => {
      const idx = state.suppliers.findIndex((s) => s.id === supplierId);
      if (idx === -1) return;
      state.suppliers[idx].pqcStatus = newPqcStatus;
      QMAP.Data.saveSuppliers(state.suppliers);
      state.activity = QMAP.Data.logActivity(
        'Migration Status',
        supplierId,
        state.suppliers[idx].name,
        `Planner status changed to ${plannerLabel} (Supplier PQC Status: ${newPqcStatus}).`
      );
      showToast(`${state.suppliers[idx].name}: Migration status set to ${plannerLabel}`);
      renderPlannerSection();
    });
  }

  /* ---------------- Section 8: Reports & CSV Export ---------------- */

  function renderReportsSection() {
    const summaryEl = document.getElementById('rep-summary-grid');
    const distEl = document.getElementById('rep-risk-dist');
    const evEl = document.getElementById('rep-evidence-summary');
    const hrBody = document.getElementById('rep-high-risk-body');
    const migBody = document.getElementById('rep-migration-body');
    const genEl = document.getElementById('rep-generated-at');
    if (!summaryEl || !distEl || !evEl || !hrBody || !migBody) return;

    if (genEl) {
      genEl.textContent = `Snapshot generated ${new Date().toLocaleString()} · Fictional Demonstration Dataset`;
    }

    const suppliers = state.suppliers;
    const metrics = QMAP.Risk.computePortfolioMetrics(suppliers);
    const { assessed, total, readinessPct, avgRisk, avgConfidence: avgConf } = metrics;

    summaryEl.innerHTML = `
      <div class="kpi-card"><div class="kpi-label">Monitored Suppliers</div><div class="kpi-value">${total}</div></div>
      <div class="kpi-card kpi-accent"><div class="kpi-label">Readiness Index</div><div class="kpi-value">${readinessPct}%</div><div class="kpi-foot">Ready 100% · In Progress 50% · Assessing 15%</div></div>
      <div class="kpi-card kpi-high"><div class="kpi-label">Average Quantum Risk</div><div class="kpi-value">${avgRisk}/100</div></div>
      <div class="kpi-card kpi-ready"><div class="kpi-label">Average Evidence Confidence</div><div class="kpi-value">${avgConf}%</div></div>
    `;

    const counts = {
      Critical: assessed.filter((a) => a.risk.category === 'Critical').length,
      High: assessed.filter((a) => a.risk.category === 'High').length,
      Moderate: assessed.filter((a) => a.risk.category === 'Moderate').length,
      Low: assessed.filter((a) => a.risk.category === 'Low').length
    };
    const colors = { Critical: '#dc2626', High: '#ea580c', Moderate: '#eab308', Low: '#16a34a' };

    distEl.innerHTML = Object.keys(counts)
      .map((k) => {
        const pct = total ? Math.round((counts[k] / total) * 100) : 0;
        return `
          <div class="rep-bar-row">
            <strong>${k}</strong>
            <div class="factor-track"><div class="factor-fill" style="width:${pct}%; background:${colors[k]};"></div></div>
            <span>${counts[k]} (${pct}%)</span>
          </div>
        `;
      })
      .join('');

    const verified = assessed.filter((a) => a.supplier.evidenceStatus === 'Verified').length;
    const partial = assessed.filter((a) => a.supplier.evidenceStatus === 'Partially Verified').length;
    const unverified = assessed.filter((a) => a.supplier.evidenceStatus === 'Unverified').length;

    evEl.innerHTML = `
      <ul class="rubric-list">
        <li><strong>Verified Evidence:</strong> ${verified} suppliers</li>
        <li><strong>Partially Verified:</strong> ${partial} suppliers</li>
        <li><strong>Unverified (Require CBOM):</strong> ${unverified} suppliers</li>
        <li><strong>Policy Note:</strong> Risk and Confidence are tracked independently; unverified suppliers are never assumed safe.</li>
      </ul>
    `;

    const highCrit = assessed
      .filter((a) => a.risk.category === 'Critical' || a.risk.category === 'High')
      .sort((a, b) => b.risk.score - a.risk.score);

    hrBody.innerHTML = highCrit.length
      ? highCrit
          .map(
            ({ supplier: s, risk: r, conf: c }) => `
            <tr>
              <th>${escapeHTML(s.name)} <span class="mono-id">(${escapeHTML(s.id)})</span></th>
              <td>${escapeHTML(s.encryptionMethod)} — ${escapeHTML(s.encryptionDetail || 'Unspecified')}</td>
              <td><span class="badge badge-${escapeHTML(r.categoryKey)}">${r.score} · ${escapeHTML(r.category)}</span></td>
              <td>${c.score}% (${escapeHTML(s.evidenceStatus)})</td>
              <td>${escapeHTML(s.pqcStatus)}</td>
              <td>${escapeHTML(r.factors.cryptoVulnerability.rationale)}</td>
            </tr>
          `
          )
          .join('')
      : '<tr><td colspan="6" class="empty-cell">No Critical or High-risk suppliers present.</td></tr>';

    const plan = QMAP.Planner.buildMigrationPlan(suppliers);
    migBody.innerHTML = plan.length
      ? plan
          .map(
            (p) => `
            <tr>
              <td>${p.priority !== null ? `#${p.priority}` : 'Done'}</td>
              <th>${escapeHTML(p.supplier.name)}</th>
              <td><span class="badge badge-${escapeHTML(p.risk.categoryKey)}">${p.risk.score}</span></td>
              <td><span class="std-tag">${escapeHTML(p.recommendation.standard)}</span></td>
              <td>${escapeHTML(p.migrationStatus)}</td>
              <td>${escapeHTML(p.recommendation.nextStep)}</td>
            </tr>
          `
          )
          .join('')
      : '<tr><td colspan="6" class="empty-cell">No migration entries available.</td></tr>';
  }

  function csvCell(value) {
    let str = String(value ?? '');
    if (/^[=+\-@\t\r]/.test(str)) {
      str = "'" + str;
    }
    return `"${str.replace(/"/g, '""')}"`;
  }

  function exportSuppliersCsv() {
    const headers = [
      'Supplier ID',
      'Supplier Name',
      'Industry',
      'Encryption Method',
      'Cipher Detail',
      'Cryptographic Use Case',
      'PQC Status',
      'Data Lifetime (Years)',
      'Business Criticality',
      'Migration Difficulty',
      'Quantum Risk Score',
      'Risk Category',
      'Recommended NIST PQC Standard',
      'Confidence Score (%)',
      'Evidence Status',
      'Last Verified Date',
      'Evidence Artifacts',
      'Dependencies (Depends On)',
      'Affected Downstream Count',
      'Notes'
    ];

    const lines = [headers.map(csvCell).join(',')];

    state.suppliers.forEach((s) => {
      const r = QMAP.Risk.assessRisk(s);
      const c = QMAP.Risk.assessConfidence(s);
      const rec = QMAP.Planner.recommendPqcStandard(s, r);
      const deps = QMAP.Data.getAffectedDependents(state.suppliers, s.id);
      const affectedCount = deps.direct.length + deps.transitive.length;
      const row = [
        s.id,
        s.name,
        s.industry,
        s.encryptionMethod,
        s.encryptionDetail,
        s.cryptoUseCase,
        s.pqcStatus,
        s.dataLifetimeYears,
        s.businessCriticality,
        s.migrationDifficulty,
        r.score,
        r.category,
        rec.standard,
        c.score,
        s.evidenceStatus,
        s.lastVerifiedDate || '',
        s.evidenceArtifacts || '',
        (s.dependencies || []).join('; '),
        affectedCount,
        s.notes || ''
      ];
      lines.push(row.map(csvCell).join(','));
    });

    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `qmap-quantum-readiness-${getLocalIsoDate()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Exported suppliers report as CSV');
  }

  /* ---------------- Global Refresh & Event Wiring ---------------- */

  function refreshCurrentView() {
    navigateTo(state.activeSection);
  }

  function bindEvents() {
    // Sidebar navigation
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        navigateTo(btn.getAttribute('data-section'));
      });
    });

    // Quick navigation buttons
    document.querySelectorAll('[data-nav-target]').forEach((btn) => {
      btn.addEventListener('click', () => {
        navigateTo(btn.getAttribute('data-nav-target'));
      });
    });

    // Mobile drawer controls
    document.getElementById('mobile-menu-btn')?.addEventListener('click', openMobileSidebar);
    document.getElementById('sidebar-close-btn')?.addEventListener('click', closeMobileSidebar);
    document.getElementById('sidebar-backdrop')?.addEventListener('click', closeMobileSidebar);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && document.getElementById('app-sidebar')?.classList.contains('open')) {
        closeMobileSidebar();
        document.getElementById('mobile-menu-btn')?.focus();
      }
    });

    // Topbar & Suppliers Add
    document.getElementById('topbar-add-btn')?.addEventListener('click', () => openSupplierFormModal(null));
    document.getElementById('btn-add-supplier')?.addEventListener('click', () => openSupplierFormModal(null));

    // Reset Demo Data
    document.getElementById('btn-reset-demo')?.addEventListener('click', () => {
      askConfirmation(
        'Reset Demo Dataset',
        'Restore all 18 fictional demonstration suppliers and reset LocalStorage edits?',
        'Reset Data',
        () => {
          state.suppliers = QMAP.Data.resetDemoData();
          state.activity = QMAP.Data.loadActivity();
          state.selectedRiskId = null;
          if (document.getElementById('sup-search')) document.getElementById('sup-search').value = '';
          if (document.getElementById('sup-filter-risk')) document.getElementById('sup-filter-risk').value = 'ALL';
          if (document.getElementById('sup-filter-status')) document.getElementById('sup-filter-status').value = 'ALL';
          if (document.getElementById('planner-filter-status')) document.getElementById('planner-filter-status').value = 'ALL';
          if (document.getElementById('net-filter-risk')) document.getElementById('net-filter-risk').value = 'ALL';
          QMAP.Network.setRiskFilter('ALL', state.suppliers, networkCallbacks);
          QMAP.Network.clearSelection();
          showToast('Demo dataset restored');
          refreshCurrentView();
        }
      );
    });

    // Supplier filters
    document.getElementById('sup-search')?.addEventListener('input', renderSuppliersTable);
    document.getElementById('sup-filter-risk')?.addEventListener('change', renderSuppliersTable);
    document.getElementById('sup-filter-status')?.addEventListener('change', renderSuppliersTable);

    // Supplier Form Modal
    const formDialog = document.getElementById('supplier-form-dialog');
    document.getElementById('supplier-form')?.addEventListener('submit', handleSaveSupplier);
    document.getElementById('form-cancel-btn')?.addEventListener('click', () => formDialog?.close());
    document.getElementById('form-close-x')?.addEventListener('click', () => formDialog?.close());

    // Blur validation + clear-on-input for immediate non-intrusive feedback
    const clearErrOnInput = (inputId) => {
      const el = document.getElementById(inputId);
      el?.addEventListener('input', () => {
        el.removeAttribute('aria-invalid');
        const errId = el.getAttribute('aria-describedby');
        if (errId && document.getElementById(errId)) document.getElementById(errId).textContent = '';
      });
    };
    ['f-id', 'f-name', 'f-industry', 'f-lifetime', 'f-verified-date'].forEach(clearErrOnInput);

    document.getElementById('f-id')?.addEventListener('blur', (e) => {
      const idVal = e.target.value.trim().toUpperCase();
      if (!/^[A-Za-z0-9\-_]{3,20}$/.test(idVal)) {
        setFieldError('f-id', 'Supplier ID must be 3–20 alphanumeric, hyphen, or underscore characters.');
      } else if (!state.editingId && state.suppliers.some((s) => s.id.toUpperCase() === idVal)) {
        setFieldError('f-id', `Supplier ID "${idVal}" already exists.`);
      }
    });
    document.getElementById('f-name')?.addEventListener('blur', (e) => {
      if (e.target.value.trim().length < 2) setFieldError('f-name', 'Supplier name must be at least 2 characters.');
    });
    document.getElementById('f-industry')?.addEventListener('blur', (e) => {
      if (e.target.value.trim().length < 2) setFieldError('f-industry', 'Please specify an industry sector.');
    });
    document.getElementById('f-lifetime')?.addEventListener('blur', (e) => {
      const v = Number(e.target.value);
      if (!Number.isFinite(v) || v < 1 || v > 100) setFieldError('f-lifetime', 'Enter 1 to 100 years.');
    });
    document.getElementById('f-verified-date')?.addEventListener('blur', (e) => {
      if (e.target.value && e.target.value > getLocalIsoDate()) {
        setFieldError('f-verified-date', 'Last verified date cannot be in the future.');
      }
    });

    // Detail Modal
    const detailDialog = document.getElementById('supplier-detail-dialog');
    document.getElementById('detail-close-btn')?.addEventListener('click', () => detailDialog?.close());
    document.getElementById('detail-close-x')?.addEventListener('click', () => detailDialog?.close());
    document.getElementById('detail-edit-btn')?.addEventListener('click', () => {
      const id = state.viewingId;
      detailDialog?.close();
      if (id) openSupplierFormModal(id);
    });

    // Network Map Controls
    document.getElementById('net-focus-select')?.addEventListener('change', (e) => {
      const id = e.target.value;
      if (id) QMAP.Network.focusSupplier(id, state.suppliers, networkCallbacks);
      else QMAP.Network.clearSelection();
    });
    document.getElementById('net-zoom-in')?.addEventListener('click', () => QMAP.Network.zoomIn());
    document.getElementById('net-zoom-out')?.addEventListener('click', () => QMAP.Network.zoomOut());
    document.getElementById('net-fit')?.addEventListener('click', () => QMAP.Network.fit());
    document.getElementById('net-clear')?.addEventListener('click', () => QMAP.Network.clearSelection());
    document.getElementById('net-layout-select')?.addEventListener('change', (e) => QMAP.Network.setLayout(e.target.value));
    document.getElementById('net-filter-risk')?.addEventListener('change', (e) =>
      QMAP.Network.setRiskFilter(e.target.value, state.suppliers, networkCallbacks)
    );

    // Risk Assessment selector
    document.getElementById('risk-supplier-select')?.addEventListener('change', (e) => {
      state.selectedRiskId = e.target.value;
      renderRiskSection();
    });

    // Planner filter
    document.getElementById('planner-filter-status')?.addEventListener('change', renderPlannerSection);

    // Impact Simulator controls
    document.getElementById('sim-supplier-select')?.addEventListener('change', (e) => {
      const sup = QMAP.Data.getSupplierById(state.suppliers, e.target.value);
      if (sup) {
        document.getElementById('sim-scheme-select').value = QMAP.Simulator.suggestDefaultScheme(sup);
      }
      QMAP.Simulator.render(state.suppliers, null);
    });
    document.getElementById('sim-scheme-select')?.addEventListener('change', () => QMAP.Simulator.render(state.suppliers, null));
    document.getElementById('sim-lifetime-select')?.addEventListener('change', () => QMAP.Simulator.render(state.suppliers, null));
    document.getElementById('sim-difficulty-select')?.addEventListener('change', () => QMAP.Simulator.render(state.suppliers, null));

    // Reports
    document.getElementById('btn-export-csv')?.addEventListener('click', exportSuppliersCsv);
    document.getElementById('btn-print-report')?.addEventListener('click', () => global.print());
  }

  QMAP.UI = {
    openDetailModal,
    navigateTo
  };

  function init() {
    state.suppliers = QMAP.Data.loadSuppliers();
    state.activity = QMAP.Data.loadActivity();
    setupDialogFallbacks();
    bindEvents();
    navigateTo('dashboard');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
