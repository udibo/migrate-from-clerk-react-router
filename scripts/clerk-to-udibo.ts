/**
 * Turns Clerk's dashboard user export (CSV) into Udibo import records (NDJSON).
 *
 * Usage: node scripts/clerk-to-udibo.ts <clerk-export.csv> --users=<backend-api-users.json> > users.ndjson
 *
 * `--users` takes the JSON that `clerk migrate export clerk` or the Backend API's
 * `GET /v1/users` returns. Only the dashboard CSV carries password digests; only the
 * JSON carries account restrictions. Require both before writing anything.
 * Prints to stderr what it left out, as counts that name no user.
 */
import { readFileSync } from "node:fs";

export interface UdiboImportRecord {
  disabled?: true;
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
  banned?: boolean;
  locked?: boolean;
  external_accounts?: { provider: string; provider_user_id: string; email_address?: string }[];
  public_metadata?: Record<string, unknown>;
}

export interface Skipped {
  unsupportedHashers: number;
  totpSecrets: number;
  backupCodes: number;
  phoneNumbers: number;
  unverifiedEmails: number;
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
  if (quoted || new Set(names).size !== names.length || data.some(cells => cells.length !== names.length)) {
    throw new Error("Can you verify the CSV quoting, column counts and unique headers?");
  }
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
  const skipped: Skipped = { unsupportedHashers: 0, totpSecrets: 0, backupCodes: 0, phoneNumbers: 0, unverifiedEmails: 0 };
  if (!Array.isArray(apiUsers)) throw new Error("Can you provide --users with verified banned and locked flags for every CSV row?");
  const byId = new Map<string, ClerkApiUser>();
  for (const [i, user] of apiUsers.entries()) {
    if (typeof user?.id !== "string" || !user.id.trim() || byId.has(user.id)) {
      throw new Error(`API row ${i + 1}: missing or duplicate ID. Can you verify the source records?`);
    }
    byId.set(user.id, user);
  }
  const seen = new Set<string>();
  const emails = new Set<string>();
  const records = rows.map((row, i) => {
    const user = byId.get(row.id);
    if (seen.has(row.id) || typeof user?.banned !== "boolean" || typeof user.locked !== "boolean") {
      throw new Error(`CSV row ${i + 1}: can you confirm a unique ID match and both banned and locked flags in Clerk?`);
    }
    seen.add(row.id);
    const record: UdiboImportRecord = {};
    const email = row.primary_email_address?.trim().toLowerCase();
    if (user.banned || user.locked) record.disabled = true;
    if (email) {
      if (emails.has(email)) throw new Error(`CSV row ${i + 1}: duplicate primary email. Which account and restrictions should be retained?`);
      emails.add(email);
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
    if (list(row.unverified_email_addresses).some(address => address !== email)) skipped.unverifiedEmails++;

    const identities = (user.external_accounts ?? []).map((account) => ({
      provider: account.provider.replace(/^oauth_/, ""),
      subject: account.provider_user_id,
      ...(account.email_address ? { email: account.email_address.toLowerCase() } : {}),
    }));
    if (identities.length > 0) record.identities = identities;
    if (user.public_metadata && Object.keys(user.public_metadata).length > 0) record.metadata = user.public_metadata;
    return record;
  });
  return { records, skipped };
}

function main(args: string[]): void {
  const csvPath = args.find((arg) => !arg.startsWith("--"));
  const usersPath = args.find((arg) => arg.startsWith("--users="))?.slice("--users=".length);
  if (!csvPath) {
    console.error("Usage: node scripts/clerk-to-udibo.ts <clerk-export.csv> --users=<users.json> > users.ndjson");
    process.exit(2);
  }
  const apiUsers = usersPath ? (JSON.parse(readFileSync(usersPath, "utf8")) as ClerkApiUser[]) : undefined;
  const { records, skipped } = toUdiboRecords(parseCsv(readFileSync(csvPath, "utf8")), apiUsers);
  for (const record of records) process.stdout.write(`${JSON.stringify(record)}\n`);
  console.error(`${records.length} moving, ${records.filter(r => r.disabled).length} disabled, ${records.filter(r => !r.legacyCredential).length} without a transferable password.`);
  if (skipped.unsupportedHashers) console.error(`${skipped.unsupportedHashers} password digests use a hasher Udibo cannot check; those users import without a password.`);
  if (skipped.totpSecrets) console.error(`${skipped.totpSecrets} users had an authenticator app; they enroll again after their first sign-in.`);
  if (skipped.backupCodes) console.error(`${skipped.backupCodes} users had backup codes, which do not transfer.`);
  if (skipped.phoneNumbers) console.error(`${skipped.phoneNumbers} users had phone numbers, which are not imported.`);
  if (skipped.unverifiedEmails) console.error(`${skipped.unverifiedEmails} users had unverified extra email addresses, which are not imported.`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error && error.message.endsWith("?") ? error.message : "Could not read the exports. Can you verify both files?");
    process.exitCode = 1;
  }
}
