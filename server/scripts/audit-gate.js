// Security gate for the API deploys (cloudbuild-api-dev.yaml and cloudbuild-api-prod.yaml).
//
// Runs `npm audit --omit=dev` and fails on any critical advisory in a production dependency,
// like `npm audit --audit-level=critical` did, except the advisories listed in ALLOWED below,
// each only until its date. Keep the list short, give every entry a reason and an end date,
// and remove an entry as soon as the fix lands.
//
// Run it from server/ after `npm ci --omit=dev`: node scripts/audit-gate.js

import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const ALLOWED = [
    {
        id: 'GHSA-qmhq-mh7j-xr7c',
        until: '2027-01-31',
        reason: 'mongodb driver, used through mongoose 7. The only fixed release needs mongoose 9, '
            + 'which is a migration of its own. Remove this entry when the server moves to mongoose 9.',
    },
];

const advisoryId = (url = '') => url.split('/').pop();

// Takes the JSON from `npm audit --json` and sorts its critical advisories into the ones
// that block the deploy and the ones ALLOWED still covers. `today` is a YYYY-MM-DD string.
export const checkAudit = (report, { allowed = ALLOWED, today = new Date().toISOString().slice(0, 10) } = {}) => {
    if (!report || typeof report !== 'object' || report.error || !report.vulnerabilities) {
        const summary = report?.error?.summary || 'npm audit returned no vulnerability report';
        return { blocking: [{ id: 'npm-audit-error', title: summary }], allowedNow: [] };
    }

    // An advisory shows up under every package it affects, so collect each one once. Packages
    // that are only vulnerable through another package list that package's name in `via`.
    const advisories = new Map();
    for (const vuln of Object.values(report.vulnerabilities)) {
        for (const via of vuln.via || []) {
            if (typeof via !== 'object' || via.severity !== 'critical') continue;
            const id = advisoryId(via.url) || String(via.source);
            if (!advisories.has(id)) {
                advisories.set(id, { id, name: via.name || vuln.name, title: via.title, url: via.url });
            }
        }
    }

    const blocking = [];
    const allowedNow = [];
    for (const advisory of advisories.values()) {
        const entry = allowed.find(a => a.id === advisory.id);
        if (entry && today <= entry.until) {
            allowedNow.push({ ...advisory, until: entry.until, reason: entry.reason });
        } else if (entry) {
            blocking.push({ ...advisory, expired: entry.until });
        } else {
            blocking.push(advisory);
        }
    }

    // Fail closed: a package npm rates critical must be explained by an advisory found above.
    const hasCriticalPackage = Object.values(report.vulnerabilities).some(v => v.severity === 'critical');
    if (hasCriticalPackage && advisories.size === 0) {
        blocking.push({ id: 'unknown', title: 'npm audit rates a package critical but lists no critical advisory' });
    }

    return { blocking, allowedNow };
};

const run = () => {
    const result = spawnSync('npm', ['audit', '--omit=dev', '--json'], {
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
    });
    if (result.error) {
        console.error(`Could not run npm audit: ${result.error.message}`);
        process.exit(1);
    }

    let report;
    try {
        report = JSON.parse(result.stdout);
    } catch {
        console.error('npm audit did not return JSON:');
        console.error(result.stderr || result.stdout);
        process.exit(1);
    }

    const { blocking, allowedNow } = checkAudit(report);

    for (const a of allowedNow) {
        console.warn(`Allowed until ${a.until}: ${a.id} in ${a.name} (${a.title}). ${a.reason}`);
    }

    if (blocking.length) {
        console.error('Critical advisories in production dependencies:');
        for (const a of blocking) {
            const note = a.expired ? ` Its allowance ended on ${a.expired}.` : '';
            console.error(`- ${a.id}${a.name ? ` in ${a.name}` : ''}: ${a.title}${a.url ? ` (${a.url})` : ''}.${note}`);
        }
        process.exit(1);
    }

    console.log('No critical advisories block the deploy.');
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    run();
}
