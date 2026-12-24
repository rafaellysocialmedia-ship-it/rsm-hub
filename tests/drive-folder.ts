import assert from "node:assert/strict";
import { checkDriveFolderUrl } from "../src/lib/drive-folder.ts";

const ok = (raw: string, expected: string) => {
  const r = checkDriveFolderUrl(raw);
  assert.ok(r.ok, `deveria aceitar: ${raw}`);
  if (r.ok) assert.equal(r.url, expected);
};
const bad = (raw: string, part: string) => {
  const r = checkDriveFolderUrl(raw);
  assert.ok(!r.ok, `deveria recusar: ${raw}`);
  if (!r.ok) assert.ok(r.error.includes(part), `${raw} → ${r.error}`);
};

const ID = "1yZNdGzde5cEACMgQAvRdVSscHWMHeSO2";
const CLEAN = `https://drive.google.com/drive/folders/${ID}`;

ok(CLEAN, CLEAN);
ok(`  ${CLEAN}  `, CLEAN);
ok(`${CLEAN}?usp=sharing`, CLEAN);
ok(`${CLEAN}/`, CLEAN);
ok(`https://drive.google.com/drive/u/0/folders/${ID}`, CLEAN);
ok(`https://drive.google.com/drive/u/2/folders/${ID}?usp=drive_link`, CLEAN);
ok(`https://drive.google.com/drive/mobile/folders/${ID}`, CLEAN);
ok(`${CLEAN}?resourcekey=0-abc_DEF`, `${CLEAN}?resourcekey=0-abc_DEF`);

bad("", "Cole o link");
bad("pasta do cliente", "não parece um link");
bad(`http://drive.google.com/drive/folders/${ID}`, "Google Drive");
bad(`https://docs.google.com/drive/folders/${ID}`, "Google Drive");
bad(`https://drive.google.com.evil.com/drive/folders/${ID}`, "Google Drive");
bad(`https://drive.google.com/file/d/${ID}/view`, "arquivo");
bad(`https://drive.google.com/open?id=${ID}`, "arquivo");
bad("https://drive.google.com/drive/my-drive", "/drive/folders/");
bad("https://drive.google.com/drive/folders/", "/drive/folders/");
bad(`https://drive.google.com/drive/folders/${ID}/outra`, "/drive/folders/");

// Os sete links da Rafa
for (const id of [
  "1yZNdGzde5cEACMgQAvRdVSscHWMHeSO2",
  "1iNAHzVk3eJmZ_pffvfaOeO7ASdgEt3hf",
  "18l2hRnsWZK25mDebTx2HzQYUxFJHSW9V",
  "11uMxqksgTMpKp-wG45SSipwz0zDjI4VY",
  "1G8v-Ol74q2u3Aa_TZg_UjhQu0-l3_XRp",
  "1CDhHjvOHpFJ7dEig6Vm2JoErzV-sbYYM",
  "1RYW4cbUiJKUKCxfKpPFxxJZhUFBMN8zI",
]) ok(`https://drive.google.com/drive/folders/${id}`, `https://drive.google.com/drive/folders/${id}`);

console.log("drive-folder: ok");

import { cleanFolderName, creativeMonths, monthFolderName } from "../src/lib/drive-folder.ts";
assert.deepEqual(creativeMonths(new Date("2026-12-24T05:00:00Z")), { year: 2026, months: [12] });
assert.deepEqual(creativeMonths(new Date("2027-01-01T02:59:00Z")), { year: 2026, months: [12] }); // ainda 31/12 em Fortaleza
assert.deepEqual(creativeMonths(new Date("2027-01-01T03:00:00Z")).months.length, 12);
assert.deepEqual(creativeMonths(new Date("2027-07-10T12:00:00Z")), { year: 2027, months: [7, 8, 9, 10, 11, 12] });
assert.equal(monthFolderName(12), "12. DEZEMBRO");
assert.equal(monthFolderName(3), "03. MARÇO");
assert.equal(cleanFolderName("  Amélia   Rosa / Escritório "), "Amélia Rosa - Escritório");
console.log("drive-folder (pastas): ok");
