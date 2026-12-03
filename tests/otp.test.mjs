// Run with: node tests/otp.test.mjs
// Checks the code generator against the official RFC 6238 / RFC 4226 test vectors.
import { createRequire } from "node:module";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const OTP = require("../js/otp.js");
const QR = require("../js/qr.js");

const b32 = s => QR.base32Encode(new TextEncoder().encode(s));
const seeds = {
  SHA1: b32("12345678901234567890"),
  SHA256: b32("12345678901234567890123456789012"),
  SHA512: b32("1234567890123456789012345678901234567890123456789012345678901234"),
};

// RFC 6238, Appendix B
const vectors = [
  [59, "94287082", "46119246", "90693936"],
  [1111111109, "07081804", "68084774", "25091201"],
  [1111111111, "14050471", "67062674", "99943326"],
  [1234567890, "89005924", "91819424", "93441116"],
  [2000000000, "69279037", "90698825", "38618901"],
  [20000000000, "65353130", "77737706", "47863826"],
];

let n = 0;
for (const [time, sha1, sha256, sha512] of vectors) {
  for (const [algo, want] of [["SHA1", sha1], ["SHA256", sha256], ["SHA512", sha512]]) {
    const got = await OTP.generate({ secret: seeds[algo], algo, digits: 8, period: 30 }, time * 1000);
    assert.equal(got, want, `TOTP ${algo} @ ${time}`);
    n++;
  }
}

// RFC 4226, Appendix D (HOTP)
const hotp = ["755224", "287082", "359152", "969429", "338314", "254676", "287922", "162583", "399871", "520489"];
for (let c = 0; c < hotp.length; c++) {
  assert.equal(await OTP.generate({ type: "hotp", secret: seeds.SHA1, counter: c }), hotp[c], `HOTP counter ${c}`);
  n++;
}

// Steam codes: 5 characters from Steam's alphabet
const steam = await OTP.generate({ type: "steam", secret: seeds.SHA1 }, 59000);
assert.match(steam, /^[23456789BCDFGHJKMNPQRTVWXY]{5}$/);
n++;

// otpauth:// parsing
const p = OTP.parseUri("otpauth://totp/Discord:raven%40mail.com?secret=JBSWY3DPEHPK3PXP&issuer=Discord&digits=6");
assert.deepEqual([p.issuer, p.user, p.secret, p.type], ["Discord", "raven@mail.com", "JBSWY3DPEHPK3PXP", "totp"]);
assert.equal(OTP.parseUri(OTP.buildUri(p)).secret, p.secret);
n += 2;

console.log(`OK: ${n} checks passed`);
