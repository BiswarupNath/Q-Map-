/**
 * Q-MAP Quantum Risk Assessment Engine & Separate Evidence Confidence Engine
 *
 * Prototype Formula:
 * Risk Score = (0.30 * Cryptographic Vulnerability)
 *            + (0.25 * Data Lifetime)
 *            + (0.25 * Business Criticality)
 *            + (0.20 * Migration Difficulty)
 *
 * NOTE: Weights are prototype assumptions for demonstration, not official industry standards.
 * Evidence & Confidence is calculated completely separately and NEVER lowers Risk Score.
 */
(function (global) {
  'use strict';

  const QMAP = (global.QMAP = global.QMAP || {});

  const WEIGHTS = Object.freeze({
    cryptoVulnerability: 0.30,
    dataLifetime: 0.25,
    businessCriticality: 0.25,
    migrationDifficulty: 0.20
  });

  function clamp(num, min, max) {
    return Math.max(min, Math.min(max, num));
  }

  function scoreCryptoVulnerability(supplier) {
    const method = (supplier.encryptionMethod || 'Other').trim();
    const detail = (supplier.encryptionDetail || '').toLowerCase();
    const status = supplier.pqcStatus || 'Not Started';

    let score = 70;
    let rationale = '';

    if (method === 'RSA') {
      if (status === 'Ready') {
        score = 18;
        rationale = 'Transitioned from legacy RSA to PQC-capable exchange/signatures, with legacy compatibility residual review.';
      } else if (status === 'In Progress' || detail.includes('hybrid')) {
        score = 50;
        rationale = 'RSA public-key cryptography is vulnerable to Shor’s algorithm; active hybrid migration lowers near-term exposure.';
      } else if (detail.includes('1024')) {
        score = 98;
        rationale = 'RSA-1024 is classically weak and fully broken by Shor’s algorithm on fault-tolerant quantum computers.';
      } else if (detail.includes('4096') || detail.includes('3072')) {
        score = 86;
        rationale = 'Larger RSA key sizes do not protect against Shor’s algorithm; public-key RSA remains quantum-vulnerable.';
      } else {
        score = 92;
        rationale = 'RSA-2048 public-key cryptography is directly vulnerable to Shor’s algorithm and Harvest-Now, Decrypt-Later attacks.';
      }
    } else if (method === 'ECC') {
      if (status === 'Ready') {
        score = 16;
        rationale = 'ECC endpoints upgraded to verified post-quantum or hybrid PQC primitives.';
      } else if (status === 'In Progress' || detail.includes('hybrid') || detail.includes('ml-kem') || detail.includes('ml-dsa')) {
        score = 44;
        rationale = 'Standard ECC (ECDSA/ECDH/X25519) is vulnerable to Shor’s algorithm, though hybrid PQC rollout is underway.';
      } else {
        score = 88;
        rationale = 'ECC public-key cryptography (ECDSA/ECDH/X25519) is vulnerable to Shor’s algorithm and requires PQC replacement.';
      }
    } else if (method === 'AES') {
      // AES is symmetric: NOT broken by Shor's algorithm; Grover halves effective key strength.
      if (detail.includes('128')) {
        score = status === 'Ready' ? 35 : 52;
        rationale = 'AES-128 is symmetric and not broken by Shor’s algorithm, but Grover’s algorithm reduces margin to ~64-bit; upgrade to AES-256 and audit key exchange.';
      } else {
        score = status === 'Ready' ? 10 : 24;
        rationale = 'AES-256 symmetric encryption remains quantum-resilient (~128-bit post-quantum margin); focus shifts to ensuring PQC-safe key transport/wrapping.';
      }
    } else {
      // Other
      const hasPqc =
        detail.includes('ml-kem') ||
        detail.includes('ml-dsa') ||
        detail.includes('slh-dsa') ||
        detail.includes('kyber') ||
        detail.includes('dilithium') ||
        detail.includes('sphincs') ||
        detail.includes('fips 203') ||
        detail.includes('fips 204') ||
        detail.includes('fips 205');

      if (hasPqc && status === 'Ready') {
        score = 10;
        rationale = 'Uses NIST-standardized Post-Quantum Cryptography primitives with completed readiness validation.';
      } else if (hasPqc) {
        score = 30;
        rationale = 'Post-quantum algorithm adopted in architecture, pending full production validation.';
      } else if (detail.includes('chacha20')) {
        score = 26;
        rationale = 'ChaCha20-256 symmetric cipher is quantum-resilient, but asymmetric key exchange requires PQC verification.';
      } else {
        score = 78;
        rationale = 'Non-standard or unspecified cryptography without verified PQC protection is treated cautiously as elevated risk.';
      }
    }

    return {
      score: clamp(Math.round(score), 0, 100),
      rationale
    };
  }

  function scoreDataLifetime(yearsInput) {
    const years = Number(yearsInput);
    if (!Number.isFinite(years) || years <= 0) {
      // Missing/zero lifetime should NOT reduce risk; use cautious baseline 60
      return {
        score: 60,
        rationale: 'Record retention lifetime is unspecified; cautious baseline (60/100) applied to avoid underestimating Harvest-Now, Decrypt-Later risk.'
      };
    }
    let score;
    if (years <= 1) score = 15;
    else if (years <= 3) score = 32;
    else if (years <= 5) score = 48;
    else if (years <= 10) score = 68;
    else if (years <= 15) score = 82;
    else if (years <= 20) score = 90;
    else score = 96;

    const rationale =
      years >= 10
        ? `${years}-year confidentiality requirement creates severe Harvest-Now, Decrypt-Later (HNDL) exposure if paired with quantum-vulnerable key exchange.`
        : years >= 4
        ? `${years}-year record lifetime requires timely PQC planning before fault-tolerant quantum decryption capability emerges.`
        : `${years}-year short record lifetime moderates long-term HNDL retrospective decryption exposure.`;

    return { score, rationale };
  }

  function scoreBusinessCriticality(level) {
    const map = {
      Low: { score: 20, rationale: 'Low operational dependency; disruption has limited enterprise blast radius.' },
      Medium: { score: 48, rationale: 'Moderate business dependency; affects regional or departmental workflows.' },
      High: { score: 76, rationale: 'High criticality; cryptographic compromise or migration outage impacts core operations.' },
      'Mission-Critical': { score: 96, rationale: 'Mission-critical tier; failure or decryption compromises core enterprise continuity and trust.' }
    };
    return map[level] || { score: 65, rationale: 'Criticality tier unspecified; cautious baseline applied.' };
  }

  function scoreMigrationDifficulty(level) {
    const map = {
      Low: { score: 20, rationale: 'Low migration difficulty; modern software stacks support rapid crypto-agility updates.' },
      Moderate: { score: 48, rationale: 'Moderate difficulty; requires coordinated API/protocol testing across connected endpoints.' },
      High: { score: 75, rationale: 'High difficulty; complex legacy integrations, HSM/PKI dependencies, or multi-party coordination.' },
      'Very High': { score: 95, rationale: 'Very high difficulty; constrained embedded hardware, firmware certification, or rigid protocols extend migration timeline.' }
    };
    return map[level] || { score: 65, rationale: 'Migration complexity unspecified; cautious baseline applied.' };
  }

  function getRiskCategory(score) {
    if (score >= 75) return { label: 'Critical', key: 'critical', color: '#dc2626' };
    if (score >= 50) return { label: 'High', key: 'high', color: '#ea580c' };
    if (score >= 25) return { label: 'Moderate', key: 'moderate', color: '#ca8a04' };
    return { label: 'Low', key: 'low', color: '#16a34a' };
  }

  function buildSuggestedAction(supplier, overallScore, category) {
    const method = supplier.encryptionMethod;
    const useCase = supplier.cryptoUseCase || '';

    if (supplier.pqcStatus === 'Ready' && category.key === 'low') {
      return 'Maintain cryptographic agility monitoring and schedule annual CBOM re-verification.';
    }
    if (method === 'AES') {
      const detail = (supplier.encryptionDetail || '').toLowerCase();
      if (detail.includes('128')) {
        return 'Upgrade symmetric payloads from AES-128 to AES-256-GCM and verify asymmetric key wrapping uses ML-KEM (FIPS 203).';
      }
      return 'Retain AES-256 symmetric encryption and verify all key transport/wrapping layers migrate to ML-KEM (FIPS 203).';
    }
    if (useCase.includes('PKI')) {
      return 'Initiate dual-root / hybrid certificate planning with ML-DSA (FIPS 204) for leaf certs and SLH-DSA (FIPS 205) for root anchors.';
    }
    if (useCase.includes('Signatures')) {
      return 'Plan dual-signature transition toward ML-DSA (FIPS 204) for APIs and software signing, or SLH-DSA (FIPS 205) for long-lived firmware.';
    }
    if (overallScore >= 75) {
      return 'Immediate priority: require vendor CBOM, deploy hybrid X25519+ML-KEM-768 (FIPS 203) pilot, and isolate long-retention channels.';
    }
    if (overallScore >= 50) {
      return 'Schedule near-term migration roadmap to hybrid ML-KEM (FIPS 203) / ML-DSA (FIPS 204) and validate downstream compatibility.';
    }
    return 'Continue readiness tracking and confirm PQC roadmap milestones during next vendor review.';
  }

  function assessRisk(supplier) {
    const crypto = scoreCryptoVulnerability(supplier);
    const lifetime = scoreDataLifetime(supplier.dataLifetimeYears);
    const criticality = scoreBusinessCriticality(supplier.businessCriticality);
    const difficulty = scoreMigrationDifficulty(supplier.migrationDifficulty);

    const rawScore =
      WEIGHTS.cryptoVulnerability * crypto.score +
      WEIGHTS.dataLifetime * lifetime.score +
      WEIGHTS.businessCriticality * criticality.score +
      WEIGHTS.migrationDifficulty * difficulty.score;

    const score = clamp(Math.round(rawScore), 0, 100);
    const category = getRiskCategory(score);

    const explanation = [
      crypto.rationale,
      lifetime.rationale,
      criticality.rationale,
      difficulty.rationale
    ].join(' ');

    return {
      score,
      category: category.label,
      categoryKey: category.key,
      color: category.color,
      factors: {
        cryptoVulnerability: {
          label: 'Cryptographic Vulnerability',
          weight: WEIGHTS.cryptoVulnerability,
          score: crypto.score,
          weighted: +(WEIGHTS.cryptoVulnerability * crypto.score).toFixed(1),
          rationale: crypto.rationale
        },
        dataLifetime: {
          label: 'Data / Record Lifetime',
          weight: WEIGHTS.dataLifetime,
          score: lifetime.score,
          weighted: +(WEIGHTS.dataLifetime * lifetime.score).toFixed(1),
          rationale: lifetime.rationale
        },
        businessCriticality: {
          label: 'Business Criticality',
          weight: WEIGHTS.businessCriticality,
          score: criticality.score,
          weighted: +(WEIGHTS.businessCriticality * criticality.score).toFixed(1),
          rationale: criticality.rationale
        },
        migrationDifficulty: {
          label: 'Migration Difficulty',
          weight: WEIGHTS.migrationDifficulty,
          score: difficulty.score,
          weighted: +(WEIGHTS.migrationDifficulty * difficulty.score).toFixed(1),
          rationale: difficulty.rationale
        }
      },
      explanation,
      suggestedAction: buildSuggestedAction(supplier, score, category)
    };
  }

  /**
   * Evidence & Confidence Score (0-100%) — strictly separate from Risk Score.
   * Missing info NEVER implies safety or PQC readiness.
   */
  function assessConfidence(supplier, referenceDate) {
    const now = referenceDate ? new Date(referenceDate) : new Date();
    const missing = [];
    let completenessPts = 0;

    if (supplier.encryptionMethod && supplier.encryptionDetail && supplier.encryptionDetail.trim().length >= 4) {
      completenessPts += 12;
    } else {
      missing.push('Detailed cipher suite / key size specification');
    }

    if (supplier.cryptoUseCase && supplier.cryptoUseCase.trim()) {
      completenessPts += 8;
    } else {
      missing.push('Cryptographic use case classification');
    }

    if (Number.isFinite(Number(supplier.dataLifetimeYears)) && Number(supplier.dataLifetimeYears) > 0) {
      completenessPts += 8;
    } else {
      missing.push('Data/record retention lifetime (years)');
    }

    if (supplier.businessCriticality && supplier.migrationDifficulty) {
      completenessPts += 8;
    } else {
      missing.push('Business criticality or migration difficulty tier');
    }

    if (supplier.evidenceArtifacts && supplier.evidenceArtifacts.trim().length >= 4) {
      completenessPts += 8;
    } else {
      missing.push('Supporting cryptographic evidence / CBOM artifact');
    }

    if (supplier.notes && supplier.notes.trim().length >= 10) {
      completenessPts += 6;
    } else {
      missing.push('Technical assessment notes');
    }

    // Verification status (30 pts)
    let verificationPts = 0;
    const evStatus = supplier.evidenceStatus || 'Unverified';
    if (evStatus === 'Verified') verificationPts = 30;
    else if (evStatus === 'Partially Verified') verificationPts = 16;
    else {
      verificationPts = 0;
      missing.push('Independent verification of vendor cryptographic claims');
    }

    // Recency of verification (20 pts)
    let recencyPts = 0;
    let daysSinceVerified = null;
    let recencyLabel = 'Never verified';

    if (supplier.lastVerifiedDate) {
      const parsed = new Date(supplier.lastVerifiedDate + 'T00:00:00');
      const localToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      if (!Number.isNaN(parsed.getTime())) {
        daysSinceVerified = Math.max(0, Math.floor((localToday.getTime() - parsed.getTime()) / (1000 * 60 * 60 * 24)));
        if (daysSinceVerified <= 90) {
          recencyPts = 20;
          recencyLabel = `Current (${daysSinceVerified}d ago)`;
        } else if (daysSinceVerified <= 180) {
          recencyPts = 14;
          recencyLabel = `Aging (${daysSinceVerified}d ago)`;
        } else if (daysSinceVerified <= 365) {
          recencyPts = 7;
          recencyLabel = `Stale (${daysSinceVerified}d ago)`;
          missing.push('Recent re-verification (>180 days old)');
        } else {
          recencyPts = 2;
          recencyLabel = `Outdated (${daysSinceVerified}d ago)`;
          missing.push('Annual cryptographic re-verification (>365 days old)');
        }
      } else {
        missing.push('Valid last verified date');
      }
    } else {
      missing.push('Last verification date');
    }

    const score = clamp(Math.round(completenessPts + verificationPts + recencyPts), 0, 100);
    const tier = score >= 80 ? 'High Confidence' : score >= 50 ? 'Moderate Confidence' : 'Low Confidence';

    return {
      score,
      tier,
      isVerified: evStatus === 'Verified',
      evidenceStatus: evStatus,
      lastVerifiedDate: supplier.lastVerifiedDate || '',
      daysSinceVerified,
      recencyLabel,
      missing,
      breakdown: {
        completenessPts,
        verificationPts,
        recencyPts
      }
    };
  }

  /**
   * Simulates upgrading a supplier's cryptography to a selected target PQC solution.
   */
  function simulateUpgrade(supplier, targetScheme, options) {
    const opts = options || {};
    const before = assessRisk(supplier);

    const schemeConfigs = {
      'ML-KEM-768': {
        encryptionMethod: 'Other',
        encryptionDetail: 'X25519 + ML-KEM-768 Hybrid (FIPS 203)',
        pqcStatus: 'Ready',
        cryptoUseCase: supplier.cryptoUseCase || 'Key Exchange / TLS',
        label: 'Hybrid ML-KEM-768 (FIPS 203)'
      },
      'ML-DSA-65': {
        encryptionMethod: 'Other',
        encryptionDetail: 'ML-DSA-65 Dual-Signature (FIPS 204)',
        pqcStatus: 'Ready',
        cryptoUseCase: 'Digital Signatures / Code Signing',
        label: 'ML-DSA-65 Signatures (FIPS 204)'
      },
      'SLH-DSA': {
        encryptionMethod: 'Other',
        encryptionDetail: 'SLH-DSA-SHA2-128f Stateless Root (FIPS 205)',
        pqcStatus: 'Ready',
        cryptoUseCase: 'PKI / Root Certificates',
        label: 'SLH-DSA Root Anchor (FIPS 205)'
      },
      'AES-256-MLKEM': {
        encryptionMethod: 'AES',
        encryptionDetail: 'AES-256-GCM + ML-KEM-1024 Key Wrapping (FIPS 203)',
        pqcStatus: 'Ready',
        cryptoUseCase: 'Data at Rest / Symmetric',
        label: 'AES-256-GCM + ML-KEM Key Wrapping'
      }
    };

    const chosen = schemeConfigs[targetScheme] || schemeConfigs['ML-KEM-768'];

    const simulatedSupplier = Object.assign({}, supplier, {
      encryptionMethod: chosen.encryptionMethod,
      encryptionDetail: chosen.encryptionDetail,
      pqcStatus: chosen.pqcStatus,
      cryptoUseCase: chosen.cryptoUseCase,
      dataLifetimeYears: opts.reducedLifetimeYears ? Number(opts.reducedLifetimeYears) : supplier.dataLifetimeYears,
      migrationDifficulty: opts.postMigrationDifficulty || supplier.migrationDifficulty
    });

    const after = assessRisk(simulatedSupplier);
    return {
      schemeLabel: chosen.label,
      before,
      after,
      delta: after.score - before.score,
      simulatedSupplier
    };
  }

  /**
   * Shared portfolio metrics so Dashboard and Reports always match identically.
   */
  function computePortfolioMetrics(suppliers) {
    const assessed = suppliers.map((s) => ({
      supplier: s,
      risk: assessRisk(s),
      conf: assessConfidence(s)
    }));

    const total = assessed.length;
    const critical = assessed.filter((a) => a.risk.category === 'Critical').length;
    const high = assessed.filter((a) => a.risk.category === 'High').length;
    const moderate = assessed.filter((a) => a.risk.category === 'Moderate').length;
    const low = assessed.filter((a) => a.risk.category === 'Low').length;

    const ready = suppliers.filter((s) => s.pqcStatus === 'Ready').length;
    const inProgress = suppliers.filter((s) => s.pqcStatus === 'In Progress').length;
    const assessing = suppliers.filter((s) => s.pqcStatus === 'Assessing').length;
    const notStarted = suppliers.filter((s) => s.pqcStatus === 'Not Started').length;
    const awaiting = notStarted + assessing;

    const readinessPct =
      total === 0
        ? 0
        : Math.round(((ready * 1.0 + inProgress * 0.5 + assessing * 0.15) / total) * 100);

    const avgRisk = total ? Math.round(assessed.reduce((a, b) => a + b.risk.score, 0) / total) : 0;
    const avgConfidence = total ? Math.round(assessed.reduce((a, b) => a + b.conf.score, 0) / total) : 0;

    return {
      assessed,
      total,
      riskCounts: { critical, high, moderate, low },
      statusCounts: { notStarted, assessing, inProgress, ready, awaiting },
      readinessPct,
      avgRisk,
      avgConfidence
    };
  }

  QMAP.Risk = {
    WEIGHTS,
    assessRisk,
    assessConfidence,
    getRiskCategory,
    simulateUpgrade,
    computePortfolioMetrics
  };
})(window);
