import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseCsv, toUdiboRecords } from "./clerk-to-udibo.ts";

const rows = parseCsv(readFileSync(new URL("./testdata/clerk-export.csv", import.meta.url), "utf8"));

test("a verified primary email, names, username and a bcrypt digest carry over", () => {
  assert.deepEqual(toUdiboRecords(rows).records[0], {
    email: "ada@example.com",
    emailVerified: true,
    username: "ada",
    firstName: "Ada",
    lastName: "Lovelace",
    legacyCredential: "$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy",
  });
});

test("a digest Udibo cannot check, a TOTP secret, backup codes, phones and unverified emails are left out and counted", () => {
  const { records, skipped } = toUdiboRecords(rows);
  assert.deepEqual(records[1], { email: "grace@example.com", emailVerified: false, firstName: "Grace", lastName: "Hopper, Jr" });
  assert.deepEqual(skipped, { unsupportedHashers: 1, totpSecrets: 1, backupCodes: 1, phoneNumbers: 1, unverifiedEmails: 1, noApiUser: 0 });
});

test("a user without a password imports without a credential", () => {
  assert.deepEqual(toUdiboRecords(rows).records[2], { email: "lin@example.com", emailVerified: true, username: "lin" });
});

test("Backend API users add social accounts, without the oauth_ prefix, and public metadata", () => {
  const { records, skipped } = toUdiboRecords(rows, [
    {
      id: "user_2synthAda",
      external_accounts: [{ provider: "oauth_google", provider_user_id: "1234567890", email_address: "Ada@Example.com" }],
      public_metadata: { plan: "pro" },
    },
    { id: "user_2synthLin", external_accounts: [], public_metadata: {} },
  ]);
  assert.deepEqual(records[0].identities, [{ provider: "google", subject: "1234567890", email: "ada@example.com" }]);
  assert.deepEqual(records[0].metadata, { plan: "pro" });
  assert.equal(records[2].identities, undefined);
  assert.equal(records[2].metadata, undefined);
  assert.equal(skipped.noApiUser, 1);
});

test("quoted CSV fields keep commas, doubled quotes and line breaks", () => {
  assert.deepEqual(parseCsv('﻿a,b\r\n"x, ""y""","line\nbreak"\r\n'), [{ a: 'x, "y"', b: "line\nbreak" }]);
});
