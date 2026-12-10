/** Seeded demo data (backend/app/seed.py, backend/README.md). */
export const PASSWORD = process.env.E2E_DEMO_PASSWORD ?? 'DemoPass123!'

export const ACCOUNTS = {
  admin: 'admin@sijil.demo',
  consumer: 'consumer@sijil.demo',
  falconAdmin: 'falcon.admin@sijil.demo',
  falconStaff: 'falcon.staff@sijil.demo',
  oasisStaff: 'oasis.staff@sijil.demo',
  sanddune: 'sanddune.admin@sijil.demo',
} as const
export type Account = keyof typeof ACCOUNTS

export const VINS = {
  clean: 'JTMHX01J5M4012345', // 2021 Toyota Land Cruiser
  flagged: 'JN8AY2NY4K9012345', // 2019 Nissan Patrol, mileage drop
  corrected: 'JTNBK3EK6N3012345', // 2022 Toyota Camry, has a correction
  empty: 'MDHBN7AD0P0012345', // 2023 Nissan Sunny, no history
} as const

const VIN_ALPHABET = 'ABCDEFGHJKLMNPRSTUVWXYZ0123456789'

/** A fresh valid VIN (no I, O, Q) so tests that write records never collide across browsers or reruns. */
export function randomVin(prefix = 'E2E'): string {
  let vin = prefix
  while (vin.length < 17) vin += VIN_ALPHABET[Math.floor(Math.random() * VIN_ALPHABET.length)]
  return vin
}

/** Today's date in the UAE as YYYY-MM-DD (the record form caps service dates at the UAE day). */
export function uaeToday(offsetDays = 0): string {
  const d = new Date(Date.now() + 4 * 3600_000 + offsetDays * 86_400_000)
  return d.toISOString().slice(0, 10)
}
