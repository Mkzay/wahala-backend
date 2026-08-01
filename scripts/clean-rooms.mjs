import { createRequire } from "module";
const require = createRequire(import.meta.url);
const { config } = require("dotenv");
const { resolve } = require("path");
config({ path: resolve(import.meta.dirname, "..", ".env") });
const { Pool } = require("pg");

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
console.log("Connecting with DB URL ending:", process.env.DATABASE_URL?.slice(-20));

try {
  await pool.query("DELETE FROM room_players WHERE room_id IN (SELECT id FROM rooms WHERE name LIKE 'E2E%')");
  console.log("Deleted room_players");
  await pool.query("DELETE FROM game_history WHERE game_id IN (SELECT id FROM games WHERE room_id IN (SELECT id FROM rooms WHERE name LIKE 'E2E%'))");
  console.log("Deleted game_history");
  await pool.query("DELETE FROM games WHERE room_id IN (SELECT id FROM rooms WHERE name LIKE 'E2E%')");
  console.log("Deleted games (cascades to game_players, rounds, round_results)");
  const r3 = await pool.query("DELETE FROM rooms WHERE name LIKE 'E2E%'");
  console.log("Deleted rooms:", r3.rowCount);
} catch (e) {
  console.error(e);
} finally {
  await pool.end();
}
