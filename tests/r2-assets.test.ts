import { expect, it } from 'vitest'
import { readR2Destination, r2ObjectKey, r2PublicUrl } from '../src/shared/r2-assets'

const raw = {
  account: 'ABCDEFABCDEFABCDEFABCDEFABCDEFAB',
  bucket: 'production-assets',
  prefix: '/WORK/C01/N1/',
  publicBase: 'https://images.example.com/'
}

it('generates asset keys and display URLs from the agreed project folder layout', () => {
  const destination = readR2Destination(raw)
  expect(destination?.account).toBe(raw.account.toLowerCase())
  const key = r2ObjectKey(destination!, '01A.webp')
  expect(key).toBe('WORK/C01/N1/01A.webp')
  expect(r2PublicUrl(destination!, key)).toBe('https://images.example.com/WORK/C01/N1/01A.webp')
})

it('rejects mixed endpoint inputs, traversal-like keys and non-HTTPS public bases', () => {
  expect(readR2Destination({ ...raw, account: 'https://example.com' })).toBeNull()
  expect(readR2Destination({ ...raw, prefix: 'WORK/../C01' })).toBeNull()
  expect(readR2Destination({ ...raw, publicBase: 'http://images.example.com' })).toBeNull()
  expect(readR2Destination({ ...raw, publicBase: 'https://user:pass@example.com' })).toBeNull()
})
