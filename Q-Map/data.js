/**
 * Q-MAP Data Layer & LocalStorage Persistence
 * Fictional demonstration dataset + CRUD operations + activity log.
 */
(function (global) {
  'use strict';

  const QMAP = (global.QMAP = global.QMAP || {});

  const STORAGE_KEY = 'qmap_suppliers_v1';
  const ACTIVITY_KEY = 'qmap_activity_v1';

  /**
   * 18 realistic fictional suppliers across diverse industries,
   * encryption methods, record lifetimes, PQC statuses, evidence completeness,
   * and directed dependencies (Supplier A depends on Supplier B).
   */
  const DEMO_SUPPLIERS = [
    {
      id: 'SUP-001',
      name: 'Meridian Clearing Corp',
      industry: 'Financial Services',
      encryptionMethod: 'RSA',
      encryptionDetail: 'RSA-2048 (TLS 1.2 & Settlement S/MIME)',
      cryptoUseCase: 'Key Exchange / TLS',
      pqcStatus: 'Not Started',
      dataLifetimeYears: 25,
      businessCriticality: 'Mission-Critical',
      migrationDifficulty: 'High',
      evidenceStatus: 'Verified',
      evidenceArtifacts: 'CBOM v1.2, SOC2 Type II Crypto Addendum',
      lastVerifiedDate: '2026-11-18',
      dependencies: ['SUP-003', 'SUP-009', 'SUP-016'],
      notes: 'Core interbank settlement gateway; 25-year regulatory retention creates acute Harvest-Now, Decrypt-Later (HNDL) exposure.'
    },
    {
      id: 'SUP-002',
      name: 'HelixGen Diagnostics',
      industry: 'Healthcare & Biotech',
      encryptionMethod: 'ECC',
      encryptionDetail: 'ECC P-256 (ECDH / ECDSA API Tokens)',
      cryptoUseCase: 'Key Exchange / TLS',
      pqcStatus: 'Assessing',
      dataLifetimeYears: 30,
      businessCriticality: 'Mission-Critical',
      migrationDifficulty: 'High',
      evidenceStatus: 'Partially Verified',
      evidenceArtifacts: 'External TLS Endpoint Scan',
      lastVerifiedDate: '2026-10-04',
      dependencies: ['SUP-003', 'SUP-012'],
      notes: 'Processes genomic sequencing records requiring multi-decade confidentiality.'
    },
    {
      id: 'SUP-003',
      name: 'StratusCore Cloud IaaS',
      industry: 'Cloud & Infrastructure',
      encryptionMethod: 'ECC',
      encryptionDetail: 'X25519 + ML-KEM-768 Hybrid Preview (TLS 1.3)',
      cryptoUseCase: 'Hybrid / Mixed',
      pqcStatus: 'In Progress',
      dataLifetimeYears: 10,
      businessCriticality: 'Mission-Critical',
      migrationDifficulty: 'Moderate',
      evidenceStatus: 'Verified',
      evidenceArtifacts: 'Vendor PQC Attestation Q4-2026, TLS 1.3 Telemetry',
      lastVerifiedDate: '2026-12-01',
      dependencies: ['SUP-009', 'SUP-016'],
      notes: 'Primary Tier-1 IaaS backbone hosting multiple downstream supplier workloads; hybrid ML-KEM rollout at 65%.'
    },
    {
      id: 'SUP-004',
      name: 'NordTel Backbone Services',
      industry: 'Telecommunications',
      encryptionMethod: 'RSA',
      encryptionDetail: 'RSA-2048 (IPsec IKEv2 & BGP Control)',
      cryptoUseCase: 'Key Exchange / TLS',
      pqcStatus: 'Not Started',
      dataLifetimeYears: 12,
      businessCriticality: 'High',
      migrationDifficulty: 'Very High',
      evidenceStatus: 'Unverified',
      evidenceArtifacts: '',
      lastVerifiedDate: '',
      dependencies: ['SUP-009', 'SUP-014'],
      notes: 'Legacy router firmware across regional PoPs requires hardware refresh before hybrid PQC IKEv2 support.'
    },
    {
      id: 'SUP-005',
      name: 'Aegis Avionics Telemetry',
      industry: 'Defense & Aerospace',
      encryptionMethod: 'RSA',
      encryptionDetail: 'RSA-4096 (Firmware Code Signing & Link Auth)',
      cryptoUseCase: 'Digital Signatures / Code Signing',
      pqcStatus: 'Assessing',
      dataLifetimeYears: 25,
      businessCriticality: 'Mission-Critical',
      migrationDifficulty: 'Very High',
      evidenceStatus: 'Verified',
      evidenceArtifacts: 'CNSA 2.0 Gap Inventory, Firmware Signing Audit',
      lastVerifiedDate: '2026-11-28',
      dependencies: ['SUP-014', 'SUP-016'],
      notes: 'Long-lifecycle embedded avionics modules with strict DO-178C re-certification timelines.'
    },
    {
      id: 'SUP-006',
      name: 'HarborLink Freight EDI',
      industry: 'Logistics & Maritime',
      encryptionMethod: 'AES',
      encryptionDetail: 'AES-128-CBC (Legacy AS2 Payload Encryption)',
      cryptoUseCase: 'Data at Rest / Symmetric',
      pqcStatus: 'Not Started',
      dataLifetimeYears: 5,
      businessCriticality: 'Medium',
      migrationDifficulty: 'Moderate',
      evidenceStatus: 'Partially Verified',
      evidenceArtifacts: 'AS2 Partner Configuration Sheet',
      lastVerifiedDate: '2026-04-12',
      dependencies: ['SUP-010'],
      notes: 'Uses AES-128 symmetric cipher; Grover security margin drops toward 64-bit equivalent, plus RSA-2048 key wrap needs upgrade.'
    },
    {
      id: 'SUP-007',
      name: 'Apex Treasury Systems',
      industry: 'Financial Services',
      encryptionMethod: 'ECC',
      encryptionDetail: 'ECDSA P-384 (API Request Signing)',
      cryptoUseCase: 'Digital Signatures / Code Signing',
      pqcStatus: 'In Progress',
      dataLifetimeYears: 15,
      businessCriticality: 'High',
      migrationDifficulty: 'Moderate',
      evidenceStatus: 'Verified',
      evidenceArtifacts: 'API Gateway Crypto Inventory, Staging Test Logs',
      lastVerifiedDate: '2026-11-22',
      dependencies: ['SUP-001', 'SUP-003'],
      notes: 'Testing dual-signing transition with ML-DSA-65 on treasury disbursement webhooks.'
    },
    {
      id: 'SUP-008',
      name: 'GridPulse SCADA Telemetry',
      industry: 'Energy & Utilities',
      encryptionMethod: 'RSA',
      encryptionDetail: 'RSA-1024 / RSA-2048 (Substation DNP3-SA)',
      cryptoUseCase: 'PKI / Root Certificates',
      pqcStatus: 'Not Started',
      dataLifetimeYears: 20,
      businessCriticality: 'Mission-Critical',
      migrationDifficulty: 'Very High',
      evidenceStatus: 'Unverified',
      evidenceArtifacts: '',
      lastVerifiedDate: '2025-09-14',
      dependencies: ['SUP-004', 'SUP-009'],
      notes: 'Field RTUs have constrained memory and infrequent maintenance windows.'
    },
    {
      id: 'SUP-009',
      name: 'CertiTrust Root CA',
      industry: 'Identity & PKI',
      encryptionMethod: 'Other',
      encryptionDetail: 'SLH-DSA-SHA2-128f + Dual-Root Transition',
      cryptoUseCase: 'PKI / Root Certificates',
      pqcStatus: 'Ready',
      dataLifetimeYears: 20,
      businessCriticality: 'Mission-Critical',
      migrationDifficulty: 'Low',
      evidenceStatus: 'Verified',
      evidenceArtifacts: 'WebTrust PQC Audit Report, FIPS 205 Root Test Chain',
      lastVerifiedDate: '2026-12-05',
      dependencies: ['SUP-016'],
      notes: 'Provides hybrid X.509 and stateless hash-based SLH-DSA issuing hierarchies for enterprise customers.'
    },
    {
      id: 'SUP-010',
      name: 'EdgeMesh CDN',
      industry: 'Cloud & Infrastructure',
      encryptionMethod: 'Other',
      encryptionDetail: 'X25519+ML-KEM-768 (TLS 1.3 Edge Termination)',
      cryptoUseCase: 'Key Exchange / TLS',
      pqcStatus: 'Ready',
      dataLifetimeYears: 3,
      businessCriticality: 'High',
      migrationDifficulty: 'Low',
      evidenceStatus: 'Verified',
      evidenceArtifacts: 'Live TLS 1.3 KeyShare Telemetry, RFC Draft Compliance',
      lastVerifiedDate: '2026-12-03',
      dependencies: ['SUP-009'],
      notes: 'Hybrid ML-KEM-768 enabled across 100% of edge PoPs.'
    },
    {
      id: 'SUP-011',
      name: 'LexisArchive eDiscovery',
      industry: 'Legal & Compliance',
      encryptionMethod: 'AES',
      encryptionDetail: 'AES-256-GCM (Immutable Vault Storage)',
      cryptoUseCase: 'Data at Rest / Symmetric',
      pqcStatus: 'Ready',
      dataLifetimeYears: 15,
      businessCriticality: 'Medium',
      migrationDifficulty: 'Low',
      evidenceStatus: 'Verified',
      evidenceArtifacts: 'KMS Key Wrapping Audit (ML-KEM-1024 Envelope)',
      lastVerifiedDate: '2026-11-10',
      dependencies: ['SUP-003', 'SUP-016'],
      notes: 'Bulk storage encrypted with AES-256-GCM and envelope-wrapped via FIPS 203 ML-KEM-1024.'
    },
    {
      id: 'SUP-012',
      name: 'MedVault EHR Cloud',
      industry: 'Healthcare & Biotech',
      encryptionMethod: 'RSA',
      encryptionDetail: 'RSA-2048 (HL7 FHIR Mutual TLS)',
      cryptoUseCase: 'Key Exchange / TLS',
      pqcStatus: 'Not Started',
      dataLifetimeYears: 20,
      businessCriticality: 'High',
      migrationDifficulty: 'High',
      evidenceStatus: 'Partially Verified',
      evidenceArtifacts: 'Vendor Questionnaire Response',
      lastVerifiedDate: '2026-07-19',
      dependencies: ['SUP-003', 'SUP-018'],
      notes: 'HIPAA electronic health records retained for 20+ years; awaits vendor PQC timeline.'
    },
    {
      id: 'SUP-013',
      name: 'CartFlow Checkout Gateway',
      industry: 'Retail & E-Commerce',
      encryptionMethod: 'ECC',
      encryptionDetail: 'ECC P-256 (TLS 1.3 + Webhook HMAC)',
      cryptoUseCase: 'Key Exchange / TLS',
      pqcStatus: 'In Progress',
      dataLifetimeYears: 2,
      businessCriticality: 'High',
      migrationDifficulty: 'Low',
      evidenceStatus: 'Verified',
      evidenceArtifacts: 'PCI-DSS Crypto Summary, CDN Proxy Logs',
      lastVerifiedDate: '2026-11-30',
      dependencies: ['SUP-001', 'SUP-010'],
      notes: 'Short transaction data lifetime limits HNDL risk; migrating edge TLS via EdgeMesh.'
    },
    {
      id: 'SUP-014',
      name: 'SiliconForge Foundry IP',
      industry: 'Semiconductors',
      encryptionMethod: 'RSA',
      encryptionDetail: 'RSA-3072 (GDSII Mask File Encryption)',
      cryptoUseCase: 'Digital Signatures / Code Signing',
      pqcStatus: 'Assessing',
      dataLifetimeYears: 12,
      businessCriticality: 'High',
      migrationDifficulty: 'High',
      evidenceStatus: 'Partially Verified',
      evidenceArtifacts: 'Partner Transfer Spec v3',
      lastVerifiedDate: '2026-06-15',
      dependencies: ['SUP-016'],
      notes: 'Proprietary chip mask schematics transferred via legacy PGP/RSA workflows.'
    },
    {
      id: 'SUP-015',
      name: 'Borealis Actuarial Data',
      industry: 'Insurance',
      encryptionMethod: 'AES',
      encryptionDetail: 'AES-256-CTR (Warehouse Encryption at Rest)',
      cryptoUseCase: 'Data at Rest / Symmetric',
      pqcStatus: 'Assessing',
      dataLifetimeYears: 10,
      businessCriticality: 'Medium',
      migrationDifficulty: 'Moderate',
      evidenceStatus: 'Unverified',
      evidenceArtifacts: '',
      lastVerifiedDate: '',
      dependencies: ['SUP-003', 'SUP-017'],
      notes: 'Symmetric AES-256 at rest is strong, but external SFTP key exchange method is undocumented.'
    },
    {
      id: 'SUP-016',
      name: 'VaultKey HSM Services',
      industry: 'Identity & PKI',
      encryptionMethod: 'Other',
      encryptionDetail: 'ML-KEM-1024 & ML-DSA-87 (FIPS 140-3 Level 3 HSM)',
      cryptoUseCase: 'Hybrid / Mixed',
      pqcStatus: 'Ready',
      dataLifetimeYears: 15,
      businessCriticality: 'Mission-Critical',
      migrationDifficulty: 'Moderate',
      evidenceStatus: 'Verified',
      evidenceArtifacts: 'FIPS 140-3 Firmware Release Notes, PQC Benchmark',
      lastVerifiedDate: '2026-12-08',
      dependencies: [],
      notes: 'Foundational cloud HSM provider supporting NIST FIPS 203/204/205 hardware primitives.'
    },
    {
      id: 'SUP-017',
      name: 'Quantix Telemetry Lake',
      industry: 'AI & Analytics',
      encryptionMethod: 'AES',
      encryptionDetail: 'AES-256-GCM (Parquet Columnar Encryption)',
      cryptoUseCase: 'Data at Rest / Symmetric',
      pqcStatus: 'In Progress',
      dataLifetimeYears: 4,
      businessCriticality: 'Medium',
      migrationDifficulty: 'Low',
      evidenceStatus: 'Verified',
      evidenceArtifacts: 'Cloud KMS Config Export',
      lastVerifiedDate: '2026-11-15',
      dependencies: ['SUP-003'],
      notes: 'Data at rest protected by AES-256; upgrading ingestion TLS clients to hybrid ML-KEM.'
    },
    {
      id: 'SUP-018',
      name: 'CivicID Federated Auth',
      industry: 'Government & Civic',
      encryptionMethod: 'ECC',
      encryptionDetail: 'ECDSA P-256 (OIDC / SAML Assertion Signing)',
      cryptoUseCase: 'Digital Signatures / Code Signing',
      pqcStatus: 'Not Started',
      dataLifetimeYears: 8,
      businessCriticality: 'Mission-Critical',
      migrationDifficulty: 'High',
      evidenceStatus: 'Unverified',
      evidenceArtifacts: '',
      lastVerifiedDate: '2025-11-02',
      dependencies: ['SUP-009'],
      notes: 'Identity provider used by healthcare and public-sector portals; unverified migration plan.'
    }
  ];

  const DEMO_ACTIVITY = [
    {
      id: 'ACT-1',
      timestamp: '2026-12-08T14:20:00Z',
      action: 'Verified',
      supplierId: 'SUP-016',
      supplierName: 'VaultKey HSM Services',
      detail: 'Confirmed FIPS 140-3 HSM firmware supports ML-KEM-1024 and ML-DSA-87.'
    },
    {
      id: 'ACT-2',
      timestamp: '2026-12-05T09:45:00Z',
      action: 'Status Updated',
      supplierId: 'SUP-009',
      supplierName: 'CertiTrust Root CA',
      detail: 'Transitioned PQC status to Ready with SLH-DSA issuing hierarchy.'
    },
    {
      id: 'ACT-3',
      timestamp: '2026-12-01T16:10:00Z',
      action: 'Updated',
      supplierId: 'SUP-003',
      supplierName: 'StratusCore Cloud IaaS',
      detail: 'Hybrid X25519+ML-KEM-768 rollout reached 65% of regional clusters.'
    },
    {
      id: 'ACT-4',
      timestamp: '2026-11-28T11:05:00Z',
      action: 'Assessed',
      supplierId: 'SUP-005',
      supplierName: 'Aegis Avionics Telemetry',
      detail: 'Completed CNSA 2.0 gap inventory; flagged RSA-4096 code signing.'
    },
    {
      id: 'ACT-5',
      timestamp: '2026-11-18T08:30:00Z',
      action: 'Flagged Critical',
      supplierId: 'SUP-001',
      supplierName: 'Meridian Clearing Corp',
      detail: '25-year settlement retention with RSA-2048 flagged for priority ML-KEM transition.'
    }
  ];

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function loadSuppliers() {
    try {
      const raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const seeded = deepClone(DEMO_SUPPLIERS);
        saveSuppliers(seeded);
        return seeded;
      }
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        const seeded = deepClone(DEMO_SUPPLIERS);
        saveSuppliers(seeded);
        return seeded;
      }
      return parsed;
    } catch (err) {
      console.warn('Q-MAP: Failed reading LocalStorage, falling back to demo data.', err);
      return deepClone(DEMO_SUPPLIERS);
    }
  }

  function saveSuppliers(list) {
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch (err) {
      console.error('Q-MAP: Failed saving suppliers to LocalStorage.', err);
    }
  }

  function loadActivity() {
    try {
      const raw = global.localStorage.getItem(ACTIVITY_KEY);
      if (!raw) {
        const seeded = deepClone(DEMO_ACTIVITY);
        global.localStorage.setItem(ACTIVITY_KEY, JSON.stringify(seeded));
        return seeded;
      }
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : deepClone(DEMO_ACTIVITY);
    } catch (err) {
      return deepClone(DEMO_ACTIVITY);
    }
  }

  function logActivity(action, supplierId, supplierName, detail) {
    const items = loadActivity();
    items.unshift({
      id: 'ACT-' + Date.now(),
      timestamp: new Date().toISOString(),
      action,
      supplierId,
      supplierName,
      detail
    });
    const trimmed = items.slice(0, 25);
    try {
      global.localStorage.setItem(ACTIVITY_KEY, JSON.stringify(trimmed));
    } catch (err) {
      console.warn('Q-MAP: Could not persist activity log.', err);
    }
    return trimmed;
  }

  function getSupplierById(suppliers, id) {
    return suppliers.find((s) => s.id === id) || null;
  }

  /**
   * Returns direct and transitive suppliers that depend on `targetId`.
   * Consistent dependency rule: if A.dependencies includes B, A depends on B.
   * Therefore, A is affected when B changes.
   */
  function getAffectedDependents(suppliers, targetId) {
    const direct = [];
    const transitive = [];
    const visited = new Set([targetId]);
    const queue = [];

    suppliers.forEach((s) => {
      if (Array.isArray(s.dependencies) && s.dependencies.includes(targetId)) {
        direct.push(s);
        visited.add(s.id);
        queue.push(s.id);
      }
    });

    while (queue.length > 0) {
      const currentId = queue.shift();
      suppliers.forEach((s) => {
        if (!visited.has(s.id) && Array.isArray(s.dependencies) && s.dependencies.includes(currentId)) {
          visited.add(s.id);
          transitive.push(s);
          queue.push(s.id);
        }
      });
    }

    return { direct, transitive };
  }

  function resetDemoData() {
    const seededSuppliers = deepClone(DEMO_SUPPLIERS);
    const seededActivity = deepClone(DEMO_ACTIVITY);
    saveSuppliers(seededSuppliers);
    try {
      global.localStorage.setItem(ACTIVITY_KEY, JSON.stringify(seededActivity));
    } catch (err) {
      console.warn('Q-MAP: Could not reset activity log.', err);
    }
    return seededSuppliers;
  }

  function generateNextSupplierId(suppliers) {
    let maxNum = 0;
    suppliers.forEach((s) => {
      const m = /^SUP-(\d+)$/i.exec(s.id || '');
      if (m) {
        maxNum = Math.max(maxNum, parseInt(m[1], 10));
      }
    });
    const next = String(maxNum + 1).padStart(3, '0');
    return `SUP-${next}`;
  }

  QMAP.Data = {
    STORAGE_KEY,
    ACTIVITY_KEY,
    DEMO_SUPPLIERS,
    loadSuppliers,
    saveSuppliers,
    loadActivity,
    logActivity,
    getSupplierById,
    getAffectedDependents,
    resetDemoData,
    generateNextSupplierId
  };
})(window);
