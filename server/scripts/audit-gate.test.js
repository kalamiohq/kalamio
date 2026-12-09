import { describe, expect, it } from 'vitest'
import { ALLOWED, checkAudit } from './audit-gate.js'

const advisory = (id, severity = 'critical', name = 'mongodb') => ({
    source: 1,
    name,
    title: `Advisory ${id}`,
    url: `https://github.com/advisories/${id}`,
    severity,
    range: '<9.9.9',
})

// Shaped like `npm audit --json` (npm 7 and later).
const report = (vulnerabilities) => ({ auditReportVersion: 2, vulnerabilities })

const allowed = [{ id: 'GHSA-aaaa-aaaa-aaaa', until: '2027-01-31', reason: 'waiting on a major upgrade' }]

describe('checkAudit', () => {
    it('passes an allowed advisory, and the package that only depends on it, before the date', () => {
        const { blocking, allowedNow } = checkAudit(report({
            mongodb: { name: 'mongodb', severity: 'critical', via: [advisory('GHSA-aaaa-aaaa-aaaa')] },
            mongoose: { name: 'mongoose', severity: 'critical', via: ['mongodb'] },
        }), { allowed, today: '2027-01-31' })

        expect(blocking).toEqual([])
        expect(allowedNow).toHaveLength(1)
        expect(allowedNow[0]).toMatchObject({ id: 'GHSA-aaaa-aaaa-aaaa', until: '2027-01-31' })
    })

    it('blocks an allowed advisory after its date', () => {
        const { blocking, allowedNow } = checkAudit(report({
            mongodb: { name: 'mongodb', severity: 'critical', via: [advisory('GHSA-aaaa-aaaa-aaaa')] },
        }), { allowed, today: '2027-02-01' })

        expect(allowedNow).toEqual([])
        expect(blocking).toEqual([expect.objectContaining({ id: 'GHSA-aaaa-aaaa-aaaa', expired: '2027-01-31' })])
    })

    it('blocks any other critical advisory', () => {
        const { blocking } = checkAudit(report({
            mongodb: { name: 'mongodb', severity: 'critical', via: [advisory('GHSA-aaaa-aaaa-aaaa')] },
            ws: { name: 'ws', severity: 'critical', via: [advisory('GHSA-bbbb-bbbb-bbbb', 'critical', 'ws')] },
        }), { allowed, today: '2026-12-10' })

        expect(blocking.map(a => a.id)).toEqual(['GHSA-bbbb-bbbb-bbbb'])
    })

    it('ignores advisories below critical, as --audit-level=critical did', () => {
        const { blocking, allowedNow } = checkAudit(report({
            ws: { name: 'ws', severity: 'high', via: [advisory('GHSA-bbbb-bbbb-bbbb', 'high', 'ws')] },
        }), { allowed, today: '2026-12-10' })

        expect(blocking).toEqual([])
        expect(allowedNow).toEqual([])
    })

    it('counts an advisory listed under several packages once', () => {
        const shared = advisory('GHSA-bbbb-bbbb-bbbb', 'critical', 'ws')
        const { blocking } = checkAudit(report({
            'engine.io': { name: 'engine.io', severity: 'critical', via: [shared] },
            ws: { name: 'ws', severity: 'critical', via: [shared] },
        }), { allowed, today: '2026-12-10' })

        expect(blocking).toHaveLength(1)
    })

    it('fails when npm audit reports an error instead of results', () => {
        const { blocking } = checkAudit({ error: { code: 'ENOTFOUND', summary: 'request to the registry failed' } })

        expect(blocking).toEqual([expect.objectContaining({ id: 'npm-audit-error', title: 'request to the registry failed' })])
    })

    it('fails when a package is rated critical without any critical advisory behind it', () => {
        const { blocking } = checkAudit(report({
            mongoose: { name: 'mongoose', severity: 'critical', via: ['mongodb'] },
        }), { allowed, today: '2026-12-10' })

        expect(blocking).toEqual([expect.objectContaining({ id: 'unknown' })])
    })

    it('passes a clean report', () => {
        expect(checkAudit(report({}))).toEqual({ blocking: [], allowedNow: [] })
    })
})

describe('ALLOWED', () => {
    it('gives every entry an advisory id, an end date and a reason', () => {
        for (const entry of ALLOWED) {
            expect(entry.id).toMatch(/^GHSA-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}$/)
            expect(entry.until).toMatch(/^\d{4}-\d{2}-\d{2}$/)
            expect(Number.isNaN(Date.parse(entry.until))).toBe(false)
            expect(entry.reason.length).toBeGreaterThan(20)
        }
    })
})
