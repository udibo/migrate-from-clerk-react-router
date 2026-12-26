import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseCsv, toUdiboRecords } from "./clerk-to-udibo.ts";

const rows = parseCsv(readFileSync(new URL("./testdata/clerk-export.csv", import.meta.url), "utf8"));

const users = rows.map(({ id }) => ({ id, banned: false, locked: false }));

test("a verified primary email, names, username and a bcrypt digest carry over", () => {
  assert.deepEqual(toUdiboRecords(rows, users).records[0], {
    email: "ada@example.com",
    emailVerified: true,
    username: "ada",
    firstName: "Ada",
    lastName: "Lovelace",
    legacyCredential: "$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy",
  });
});

test("a digest Udibo cannot check, a TOTP secret, backup codes, phones and unverified emails are left out and counted", () => {
  const { records, skipped } = toUdiboRecords(rows, users);
  assert.deepEqual(records[1], { email: "grace@example.com", emailVerified: false, firstName: "Grace", lastName: "Hopper, Jr" });
  assert.deepEqual(skipped, { unsupportedHashers: 1, totpSecrets: 1, backupCodes: 1, phoneNumbers: 1, unverifiedEmails: 1 });
});

test("a user without a password imports without a credential", () => {
  assert.deepEqual(toUdiboRecords(rows, users).records[2], { email: "lin@example.com", emailVerified: true, username: "lin" });
});

test("Backend API users add social accounts, without the oauth_ prefix, and public metadata", () => {
  const { records } = toUdiboRecords(rows, [
    {
      ...users[0],
      external_accounts: [{ provider: "oauth_google", provider_user_id: "1234567890", email_address: "Ada@Example.com" }],
      public_metadata: { plan: "pro" },
    },
    users[1],
    { ...users[2], external_accounts: [], public_metadata: {} },
  ]);
  assert.deepEqual(records[0].identities, [{ provider: "google", subject: "1234567890", email: "ada@example.com" }]);
  assert.deepEqual(records[0].metadata, { plan: "pro" });
  assert.equal(records[2].identities, undefined);
  assert.equal(records[2].metadata, undefined);

});

test("quoted CSV fields keep commas, doubled quotes and line breaks", () => {
  assert.deepEqual(parseCsv('﻿a,b\r\n"x, ""y""","line\nbreak"\r\n'), [{ a: 'x, "y"', b: "line\nbreak" }]);
});

test("match by ID and preserve bans and locks independently", () => {
  const { records } = toUdiboRecords(rows, [users[2], { ...users[1], locked: true }, { ...users[0], banned: true }]);
  assert.deepEqual(records.map(r => r.disabled), [true, true, undefined]);
  assert.equal(records[0].email, "ada@example.com");
});

test("stop for missing, invalid or ambiguous status before returning any records", () => {
  for (const source of [undefined, users.slice(0, 2), [...users, users[0]], [users[0], users[1], { id: rows[2].id }]]) {
    assert.throws(() => toUdiboRecords(rows, source), /\?/);
  }
  assert.throws(() => toUdiboRecords(rows, [{ ...users[0], locked: JSON.parse('"false"') }, ...users.slice(1)]), /\?/);
  assert.throws(() => toUdiboRecords([...rows, rows[0]], users), /\?/);
  assert.throws(() => toUdiboRecords([rows[0], { ...rows[1], primary_email_address: rows[0].primary_email_address }], users), /duplicate primary email/);
});

test("an unverified primary address is retained, not counted as dropped", () => {
  const { records, skipped } = toUdiboRecords([{ ...rows[1], unverified_email_addresses: rows[1].primary_email_address }], users);
  assert.equal(records[0].emailVerified, false);
  assert.equal(skipped.unverifiedEmails, 0);
});

test("ambiguous CSV columns cannot silently change the matched ID", () => {
  assert.throws(() => parseCsv("id, id \nrestricted,active"), /unique headers/);
  assert.throws(() => parseCsv("id,name\nrestricted,extra,name"), /column counts/);
  assert.throws(() => parseCsv('id,name\nrestricted,"name'), /quoting/);
});
