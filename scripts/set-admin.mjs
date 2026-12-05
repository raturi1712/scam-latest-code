/**
 * Grant (or revoke) moderator access to the admin report queue.
 *
 *   node --env-file=.env.local scripts/set-admin.mjs someone@example.com
 *   node --env-file=.env.local scripts/set-admin.mjs someone@example.com --revoke
 *
 * Sets the Firebase custom claim `admin: true` on that account. Run it on your own machine with the
 * Firebase Admin credentials; it is not part of the deployed app. The person must sign out and in again
 * (or wait up to an hour) before the claim appears in their ID token.
 */
import { cert, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

const [email, flag] = process.argv.slice(2);
if (!email) {
  console.error("Usage: node --env-file=.env.local scripts/set-admin.mjs <email> [--revoke]");
  process.exit(1);
}

let privateKey = (process.env.FIREBASE_ADMIN_PRIVATE_KEY || "").trim();
if (/^(['"]).*\1$/s.test(privateKey)) privateKey = privateKey.slice(1, -1);
privateKey = privateKey.replace(/\n/g, "\n");

initializeApp({
  credential: cert({
    projectId: process.env.FIREBASE_ADMIN_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
    privateKey,
  }),
});

const auth = getAuth();
const user = await auth.getUserByEmail(email);
const claims = { ...(user.customClaims || {}) };
if (flag === "--revoke") delete claims.admin;
else claims.admin = true;
await auth.setCustomUserClaims(user.uid, claims);
console.log(`${flag === "--revoke" ? "Removed admin from" : "Granted admin to"} ${email} (${user.uid}).`);
