import { initDb, query } from "../src/db.js";
import { ensureUserProfile } from "../src/ensureUserProfile.js";
import { parseNativeLang } from "../src/languages.js";
import { normalizeRoleEmail } from "../src/roles.js";

const email = normalizeRoleEmail(process.argv[2] || "");
if (!email) {
  console.error("Usage: node scripts/ensure-profile-once.mjs <email>");
  process.exit(1);
}

await initDb();
const found = await query("SELECT id, name FROM users WHERE email = $1", [email]);
const user = found.rows[0];
if (!user) {
  console.error("User not found:", email);
  process.exit(1);
}
await ensureUserProfile(user.id, String(user.name || email.split("@")[0]), parseNativeLang());
console.log("Learner profile ready for", email);
