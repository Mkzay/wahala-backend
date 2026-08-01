import { Pool } from "pg";
import { config } from "dotenv";
import { fileURLToPath } from "url";
import { dirname, resolve } from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
config({ path: resolve(__dirname, "..", ".env") });

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const r1 = await pool.query(
    "DELETE FROM room_players WHERE room_id IN (SELECT id FROM rooms WHERE name LIKE 'E2E%')"
  );
  console.log("Deleted room_players:", r1.rowCount);
  const r2 = await pool.query(
    "DELETE FROM rooms WHERE name LIKE 'E2E%'"
  );
  console.log("Deleted rooms:", r2.rowCount);
  await pool.end();
}
main();
