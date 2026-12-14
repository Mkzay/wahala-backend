// Explicit maintenance only. Dry-run by default; preserves matches, accounts and rewards.
import 'dotenv/config'
import pg from 'pg'
import { mkdir, writeFile } from 'node:fs/promises'

const apply = process.argv.includes('--apply')
const includeRecent = process.argv.includes('--include-recent')
const client = new pg.Client({ connectionString: process.env.DATABASE_URL?.replace('sslmode=require', 'sslmode=verify-full') })
await client.connect()
try {
  await client.query('BEGIN')
  const { rows } = await client.query(`
    SELECT r.id,r.name,r.status,r.updated_at FROM rooms r JOIN users u ON u.id=r.host_id
    WHERE r.status IN ('waiting','in_progress') AND ($1::boolean OR r.created_at < now() - interval '30 minutes')
      AND ((r.name ~ '^E2E Test Room [0-9]+$' AND u.username ~ '^e2e_[0-9]+_0$')
        OR (r.name ~ '^QA (Verified Powers|Recovery Four Player|Four Player Review) [0-9]+$'
          AND u.username ~ '^(Retesthost|QAHost)[0-9]+$'))
    ORDER BY r.created_at FOR UPDATE OF r
  `, [includeRecent])
  console.log(JSON.stringify({ mode: apply ? 'archive' : 'dry-run', count: rows.length, rooms: rows.map(({ id, name }) => ({ id, name })) }))
  if (apply && rows.length) {
    const directory = new URL('../../design/maintenance/', import.meta.url)
    await mkdir(directory, { recursive: true })
    const file = new URL(`room-archive-${Date.now()}.json`, directory)
    await writeFile(file, JSON.stringify({ archivedAt: new Date().toISOString(), rooms: rows }, null, 2), { flag: 'wx' })
    const result = await client.query("UPDATE rooms SET status='disbanded', updated_at=now() WHERE id=ANY($1::uuid[])", [rows.map(row => row.id)])
    await client.query('COMMIT')
    console.log(JSON.stringify({ archived: result.rowCount, recoveryManifest: file.pathname }))
  } else await client.query('ROLLBACK')
} catch (error) {
  await client.query('ROLLBACK')
  throw error
} finally { await client.end() }
