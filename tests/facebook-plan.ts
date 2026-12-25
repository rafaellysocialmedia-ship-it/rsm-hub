import assert from "node:assert/strict";
import { planFacebook } from "@/lib/facebook-pages.server";
const img = { mime: "image/jpeg" }, png = { mime: "image/png" }, vid = { mime: "video/mp4" };
assert.equal(planFacebook("Feed", [img]), "PHOTO");
assert.equal(planFacebook("Feed", [png]), "PHOTO"); // Facebook aceita PNG
assert.equal(planFacebook("Carrossel", [img, png, img]), "ALBUM");
assert.equal(planFacebook("Reels", [vid]), "VIDEO");
assert.equal(planFacebook("Stories", [img]), "STORY_PHOTO");
assert.equal(planFacebook("Story", [vid]), "STORY_VIDEO");
assert.throws(() => planFacebook("Feed", []), /não tem arte/);
assert.throws(() => planFacebook("Carrossel", [img, vid]), /misturando/);
assert.throws(() => planFacebook("Stories", [img, img]), /exatamente 1/);
assert.throws(() => planFacebook("Feed", [{ mime: "application/pdf" }]), /nem vídeo/);
console.log("facebook-plan: ok");
