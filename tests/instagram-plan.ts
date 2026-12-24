import assert from "node:assert/strict";
import { planPublish } from "../src/lib/instagram-publish.server.ts";

const img = { url: "u", mime: "image/jpeg" };
const png = { url: "u", mime: "image/png" };
const mp4 = { url: "u", mime: "video/mp4" };

assert.equal(planPublish("Story", [img]), "STORY");
assert.equal(planPublish("Stories", [mp4]), "STORY");
assert.throws(() => planPublish("Story", [img, img]), /exatamente 1 arquivo/);
assert.throws(() => planPublish("Story", [png]), /JPEG/);
assert.equal(planPublish("Feed", [img]), "IMAGE");
assert.equal(planPublish("Carrossel", [img, img]), "CAROUSEL");
assert.equal(planPublish("Reels", [mp4]), "REELS");
console.log("instagram-plan: ok");
