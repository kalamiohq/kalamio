import { describe, it, expect, vi } from 'vitest'
import { QueryClient } from '@tanstack/react-query'
import { propagateProfileUpdate } from './propagateProfile'

const user = (id) => ({ _id: id, personal_info: { username: id, profile_img: 'old.png' } })
const patch = { profile_img: 'new.png' }

describe('propagateProfileUpdate', () => {
  it('patches the matching user in nested, array and paged data', () => {
    const client = new QueryClient()
    client.setQueryData(['blogs'], { blogs: [{ _id: 'b1', author: user('me') }] })
    client.setQueryData(['users', 'search'], { pages: [{ users: [user('me')] }] })

    propagateProfileUpdate(client, 'me', patch)

    const expected = { username: 'me', profile_img: 'new.png' }
    expect(client.getQueryData(['blogs']).blogs[0].author.personal_info).toEqual(expected)
    expect(client.getQueryData(['users', 'search']).pages[0].users[0].personal_info).toEqual(expected)
  })

  it('leaves other users and unchanged parts as the same objects', () => {
    const client = new QueryClient()
    client.setQueryData(['blogs'], { mine: user('me'), other: user('you'), meta: { total: 2 } })
    const before = client.getQueryData(['blogs'])

    propagateProfileUpdate(client, 'me', patch)

    const after = client.getQueryData(['blogs'])
    expect(after.other).toBe(before.other)
    expect(after.meta).toBe(before.meta)
    expect(after.other.personal_info.profile_img).toBe('old.png')
  })

  it('does not write to a query without the matching user', () => {
    const client = new QueryClient()
    client.setQueryData(['comments'], [user('you')], { updatedAt: 1000 })

    propagateProfileUpdate(client, 'me', patch)

    expect(client.getQueryState(['comments']).dataUpdatedAt).toBe(1000)
  })

  it('invalidates all seven keys with a patch and only two without', () => {
    const client = new QueryClient()
    const spy = vi.spyOn(client, 'invalidateQueries')
    const keys = () => spy.mock.calls.map(([filters]) => filters.queryKey)

    propagateProfileUpdate(client, 'me', patch)
    expect(keys()).toEqual([
      ['blogs'], ['users'], ['notifications'], ['comments'],
      ['collections'], ['publications'], ['subscribe'],
    ])

    spy.mockClear()
    propagateProfileUpdate(client, 'me')
    expect(keys()).toEqual([['users'], ['blogs']])
  })

  it('does nothing without a queryClient', () => {
    expect(() => propagateProfileUpdate(undefined, 'me', patch)).not.toThrow()
  })
})