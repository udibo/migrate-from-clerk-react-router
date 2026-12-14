/**
 * Turns Clerk's dashboard user export (CSV) into Udibo import records (NDJSON).
 *
 * Usage: node scripts/clerk-to-udibo.ts <clerk-export.csv> [--users=<backend-api-users.json>] > users.ndjson
 *
 * `--users` takes the JSON that `clerk migrate export clerk` or the Backend API's
 * `GET /v1/users` returns. Only the dashboard CSV carries password digests; only the
 * JSON carries social accounts and public metadata, so give both to keep both.
 * Prints to stderr what it left out, as counts that name no user.
 */
import { readFileSync } from "node:fs";

export interface UdiboImportRecord {
  email?: string;
  emailVerified?: boolean;
  username?: string;
  firstName?: string;
  lastName?: string;
  legacyCredential?: string;
  identities?: { provider: string; subject: string; email?: string }[];
  metadata?: Record<string, unknown>;
}

export interface ClerkApiUser {
  id: string;
  external_accounts?: { provider: string; provider_user_id: string; email_address?: string }[];
  public_metadata?: Record<string, unknown>;
}

export interface Skipped {
  unsupportedHashers: number;
  totpSecrets: number;
  backupCodes: number;
  phoneNumbers: number;
  unverifiedEmails: number;
  noApiUser: number;
}

const CARRIED_HASHERS = new Set(["bcrypt", "pbkdf2_sha256_django", "pbkdf2_sha1_django"]);

/** Parses RFC 4180 CSV: quoted fields may hold commas, quotes (doubled) and line breaks. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += char;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  const [header, ...data] = rows.filter((r) => r.some((cell) => cell !== ""));
  if (!header) return [];
  const names = header.map((name) => name.replace(/^﻿/, "").trim());
  return data.map((cells) => Object.fromEntries(names.map((name, i) => [name, cells[i] ?? ""])));
}

const list = (cell: string | undefined): string[] =>
  (cell ?? "")
    .split(/[|,]/)
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);

export function toUdiboRecords(
  rows: Record<string, string>[],
  apiUsers?: ClerkApiUser[],
): { records: UdiboImportRecord[]; skipped: Skipped } {
  const skipped: Skipped = { unsupportedHashers: 0, totpSecrets: 0, backupCodes: 0, phoneNumbers: 0, unverifiedEmails: 0, noApiUser: 0 };
  const byId = new Map((apiUsers ?? []).map((user) => [user.id, user]));
  const records = rows.map((row) => {
    const record: UdiboImportRecord = {};
    const email = row.primary_email_address?.trim().toLowerCase();
    if (email) {
      record.email = email;
      record.emailVerified = list(row.verified_email_addresses).includes(email);
    }
    if (row.username?.trim()) record.username = row.username.trim();
    if (row.first_name?.trim()) record.firstName = row.first_name.trim();
    if (row.last_name?.trim()) record.lastName = row.last_name.trim();
    if (row.password_digest) {
      if (CARRIED_HASHERS.has(row.password_hasher)) record.legacyCredential = row.password_digest;
      else skipped.unsupportedHashers++;
    }
    if (row.totp_secret) skipped.totpSecrets++;
    if (row.backup_codes) skipped.backupCodes++;
    if (row.primary_phone_number || row.verified_phone_numbers || row.unverified_phone_numbers) skipped.phoneNumbers++;
    if (list(row.unverified_email_addresses).length > 0) skipped.unverifiedEmails++;
    if (apiUsers) {
      const user = byId.get(row.id);
      if (!user) skipped.noApiUser++;
      const identities = (user?.external_accounts ?? []).map((account) => ({
        provider: account.provider.replace(/^oauth_/, ""),
        subject: account.provider_user_id,
        ...(account.email_address ? { email: account.email_address.toLowerCase() } : {}),
      }));
      if (identities.length > 0) record.identities = identities;
      if (user?.public_metadata && Object.keys(user.public_metadata).length > 0) record.metadata = user.public_metadata;
    }
    return record;
  });
  return { records, skipped };
}

function main(args: string[]): void {
  const csvPath = args.find((arg) => !arg.startsWith("--"));
  const usersPath = args.find((arg) => arg.startsWith("--users="))?.slice("--users=".length);
  if (!csvPath) {
    console.error("Usage: node scripts/clerk-to-udibo.ts <clerk-export.csv> [--users=<users.json>] > users.ndjson");
    process.exit(2);
  }
  const apiUsers = usersPath ? (JSON.parse(readFileSync(usersPath, "utf8")) as ClerkApiUser[]) : undefined;
  const { records, skipped } = toUdiboRecords(parseCsv(readFileSync(csvPath, "utf8")), apiUsers);
  for (const record of records) process.stdout.write(`${JSON.stringify(record)}\n`);
  console.error(`${records.length} records written.`);
  if (skipped.unsupportedHashers) console.error(`${skipped.unsupportedHashers} password digests use a hasher Udibo cannot check; those users import without a password.`);
  if (skipped.totpSecrets) console.error(`${skipped.totpSecrets} users had an authenticator app; they enroll again after their first sign-in.`);
  if (skipped.backupCodes) console.error(`${skipped.backupCodes} users had backup codes, which do not transfer.`);
  if (skipped.phoneNumbers) console.error(`${skipped.phoneNumbers} users had phone numbers, which are not imported.`);
  if (skipped.unverifiedEmails) console.error(`${skipped.unverifiedEmails} users had unverified extra email addresses, which are not imported.`);
  if (skipped.noApiUser) console.error(`${skipped.noApiUser} CSV rows had no matching user in ${usersPath}.`);
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2));
