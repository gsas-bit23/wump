import { test } from "node:test";
import assert from "node:assert/strict";
import { clientIpHash, rateLimitSubject } from "../src/lib/client-ip.ts";

test("IPv4 is kept as is", () => {
  assert.equal(rateLimitSubject("104.28.241.178"), "104.28.241.178");
  assert.equal(rateLimitSubject("::ffff:104.28.241.178"), "104.28.241.178");
});

test("IPv6 addresses in the same /64 share one rate-limit subject", () => {
  const a = rateLimitSubject("2a09:bac5:503f:db9::15e:ee");
  const b = rateLimitSubject("2a09:bac5:503f:db9:1:2:3:4");
  assert.equal(a, "2a09:bac5:503f:db9::/64");
  assert.equal(a, b);
  assert.notEqual(a, rateLimitSubject("2a09:bac5:5039:32aa::50c:22"));
  assert.equal(rateLimitSubject("2001:db8::1"), "2001:db8:0:0::/64");
  assert.equal(rateLimitSubject("[2001:0db8:0000:0001::1]"), "2001:db8:0:1::/64");
});

test("hash uses the first x-forwarded-for entry and the salt", () => {
  const h = (xff: string, salt = "wump") => clientIpHash(new Headers({ "x-forwarded-for": xff }), salt);
  assert.equal(h("2a09:bac5:503f:db9::1, 10.0.0.1"), h("2a09:bac5:503f:db9::ffff"));
  assert.notEqual(h("1.2.3.4"), h("1.2.3.4", "wump-mcp"));
  assert.match(h("1.2.3.4"), /^[0-9a-f]{16}$/);
});
