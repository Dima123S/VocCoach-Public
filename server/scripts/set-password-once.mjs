import { initDb, query } from "../src/db.js";
import { ensureUserProfile } from "../src/ensureUserProfile.js";
import { hashPassword } from "../src/guard.js";
import { parseNativeLang } from "../src/languages.js";
import { normalizeRoleEmail, roleForEmail } from "../src/roles.js";

const email = normalizeRoleEmail(process.argv[2] || "");
const password = process.argv[3] || "";
if (!email || !password) {
  console.error("Usage: node scripts/set-password-once.mjs <email> <password>");
  process.exit(1);
}

await initDb();
const hash = await hashPassword(password);
const found = await query("SELECT id FROM users WHERE email = $1", [email]);
let userId;
let name;
if (found.rows[0]) {
  userId = found.rows[0].id;
  const row = await query("SELECT name FROM users WHERE id = $1", [userId]);
  name = String(row.rows[0]?.name || email.split("@")[0]);
  await query("UPDATE users SET password_hash = $1, role = $2 WHERE id = $3", [
    hash,
    roleForEmail(email),
    userId,
  ]);
  console.log("Updated password for user", email);
} else {
  name = email.split("@")[0];
  const ins = await query(
    "INSERT INTO users (email, password_hash, name, role) VALUES ($1, $2, $3, $4) RETURNING id",
    [email, hash, name, roleForEmail(email)],
  );
  userId = ins.rows[0].id;
  console.log("Created user", email);
}
await ensureUserProfile(userId, name, parseNativeLang());
console.log("Ensured learner profile for user", email);
