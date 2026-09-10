import 'dotenv/config'
import { signupWithEmail } from '../src/services/authService'

const accounts = [
  { username: 'AgentAlpha', email: 'Ayomikunwahab18@gmail.com', password: 'Wayomikun1234$' },
  { username: 'AgentBravo', email: 'Ayomixel@gmail.com', password: 'Wayomikun1234$' },
  { username: 'AgentCharlie', email: 'ayomikun.charlie@wahala.gg', password: 'Wayomikun1234$' },
  { username: 'AgentDelta', email: 'ayomikun.delta@wahala.gg', password: 'Wayomikun1234$' },
  { username: 'Spectator', email: 'spectator@wahala.gg', password: 'Wayomikun1234$' },
]

async function seed() {
  console.log('🌱 Ensuring all 4 tournament accounts exist in DB...')
  for (const acc of accounts) {
    try {
      const res = await signupWithEmail(acc)
      console.log(`✅ Created ${acc.username} (${acc.email}) -> ID: ${res.user.id}`)
    } catch (err: any) {
      if (err.statusCode === 409 || err.message?.includes('already exists') || err.message?.includes('taken')) {
        console.log(`ℹ️ ${acc.username} (${acc.email}) already registered.`)
      } else {
        console.error(`❌ Failed to register ${acc.username}:`, err.message)
      }
    }
  }
  process.exit(0)
}

seed().catch((err) => {
  console.error(err)
  process.exit(1)
})
