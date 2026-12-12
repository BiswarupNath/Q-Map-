# Q-MAP — Quantum Readiness & Supply Chain Intelligence Platform

Q-MAP is an interactive enterprise prototype for mapping third-party cryptographic dependencies, evaluating quantum risk exposure (including Harvest-Now, Decrypt-Later threats), separating evidence confidence from technical risk, and planning migration to NIST Post-Quantum Cryptography (PQC) standards.

> **Demonstration Notice:** All 18 pre-loaded suppliers and activity records are fictional demonstration data persisted locally in browser `LocalStorage`. Risk factor weights are transparent prototype assumptions, not official industry standards.

## Tech Stack

- **HTML5 & CSS3** (responsive enterprise UI with dark navy sidebar and accessible native `<dialog>` modals)
- **Vanilla JavaScript** (modular client-side architecture, zero framework or backend dependencies)
- **Cytoscape.js** for interactive supply-chain dependency visualization
- **Chart.js** for dynamic risk, readiness, simulation, and evidence charts
- **LocalStorage** for persistent supplier CRUD and migration status updates

## Project Structure

```text
Q-Map/
├── index.html      # Application shell, 8 platform sections, and modal dialogs
├── style.css       # Enterprise cybersecurity design system & responsive layouts
├── data.js         # Fictional 18-supplier dataset, LocalStorage persistence, dependency traversal
├── risk.js         # Transparent Quantum Risk Engine & separate Evidence Confidence Engine
├── network.js      # Cytoscape.js supply-chain network map & blast-radius inspector
├── planner.js      # Prioritized PQC migration queue mapped to FIPS 203 / 204 / 205
├── simulator.js    # What-If PQC upgrade simulator & dependent compatibility analyzer
├── app.js          # Main controller, routing, Chart.js rendering, CRUD validation, CSV export
└── README.md       # Documentation and local launch instructions
```

## Implemented Sections

1. **Dashboard** — Dynamic KPIs, readiness percentage, Risk Distribution & PQC Readiness charts, Top 5 highest-risk suppliers, local audit activity feed, and quick navigation actions.
2. **Suppliers** — Search, risk/status filtering, full Add/Edit/Delete CRUD with form validation, dependency linking, detail modal, and LocalStorage persistence.
3. **Network Map** — Interactive Cytoscape.js dependency graph. Default "Hierarchical Dependency" view is a tiered layout: suppliers nobody depends on sit at the top, foundational providers at the bottom, and every arrow `A → B` (Supplier A depends on Supplier B) points downward. Supplier names are printed inside the node so labels never overlap. Hover a node to preview its links; click it to see upstream dependencies (blue) and the downstream blast radius (red). Also includes risk color coding, zoom/pan/fit controls, and 4 layout options.
4. **Risk Assessment** — Transparent weighted formula (`0.30 × Crypto Vulnerability + 0.25 × Data Lifetime + 0.25 × Business Criticality + 0.20 × Migration Difficulty`) with per-factor breakdowns, RSA/ECC vs. AES nuance, and suggested actions.
5. **Evidence & Confidence** — Separate 0–100% confidence scoring (Completeness, Verification Status, Recency), missing-data pills, and warnings when low-risk or ready claims lack verification.
6. **PQC Migration Planner** — Automatically prioritized queue recommending **ML-KEM (FIPS 203)**, **ML-DSA (FIPS 204)**, **SLH-DSA (FIPS 205)**, or **AES-256 + ML-KEM** depending on cryptographic use case, with inline status updates.
7. **Impact Simulator** — What-If projection comparing baseline vs. post-PQC scores across all factors and highlighting direct/transitive dependent suppliers needing compatibility testing.
8. **Reports** — Executive readiness summary, risk distribution, high-risk list, migration summary, print/PDF styling, and RFC-4180 CSV export.

## Running Locally

Because Q-MAP uses classic browser scripts (`defer`) with no build step, you can run it locally using any static HTTP server (recommended) or by opening `Q-Map/index.html` directly in a modern browser.

Using Python (recommended):

```bash
cd Q-Map
python -m http.server 8080
```

Then open `http://localhost:8080` in Chrome, Edge, or Firefox.
