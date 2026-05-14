import { describe, expect, it, vi } from 'vitest'
import {
    afterQueryCache,
    beforeQueryCache,
    hasModifyingStatement,
} from './index'
import type { DataSource } from '../types'

function createExternalDataSource(overrides: Partial<DataSource> = {}) {
    return {
        source: 'external',
        external: { dialect: 'sqlite' },
        cache: true,
        cacheTTL: 45,
        rpc: {
            executeQuery: vi.fn(),
        },
        ...overrides,
    } as DataSource
}

describe('cache edge cases', () => {
    it('does not read cache for internal Durable Object queries', async () => {
        const dataSource = createExternalDataSource({
            source: 'internal',
            rpc: { executeQuery: vi.fn() },
        } as any)

        const result = await beforeQueryCache({
            sql: 'SELECT * FROM users',
            params: [],
            dataSource,
        })

        expect(result).toBeNull()
        expect(dataSource.rpc.executeQuery).not.toHaveBeenCalled()
    })

    it('does not write cache for internal Durable Object queries', async () => {
        const dataSource = createExternalDataSource({
            source: 'internal',
            rpc: { executeQuery: vi.fn() },
        } as any)

        await afterQueryCache({
            sql: 'SELECT * FROM users',
            params: [],
            result: [{ id: 1 }],
            dataSource,
        })

        expect(dataSource.rpc.executeQuery).not.toHaveBeenCalled()
    })

    it('uses the configured cache TTL when inserting a new cache entry', async () => {
        const dataSource = createExternalDataSource()
        vi.mocked(dataSource.rpc.executeQuery).mockResolvedValue([])

        await afterQueryCache({
            sql: 'SELECT * FROM invoices',
            params: [],
            result: [{ id: 1, total: 20 }],
            dataSource,
        })

        expect(dataSource.rpc.executeQuery).toHaveBeenLastCalledWith({
            sql: 'INSERT INTO tmp_cache (timestamp, ttl, query, results) VALUES (?, ?, ?, ?)',
            params: [
                expect.any(Number),
                45,
                'SELECT * FROM invoices',
                JSON.stringify([{ id: 1, total: 20 }]),
            ],
        })
    })

    it('treats modifying subqueries as unsafe to cache', () => {
        const ast = {
            type: 'select',
            from: [
                {
                    expr: {
                        ast: {
                            type: 'update',
                            table: [{ table: 'users' }],
                        },
                    },
                },
            ],
        }

        expect(hasModifyingStatement(ast)).toBe(true)
    })
})
