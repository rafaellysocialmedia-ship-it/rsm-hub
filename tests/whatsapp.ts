import assert from "node:assert/strict";
import { WA_TEMPLATES, waNumber, waParamCount, type WaTemplateName } from "@/lib/whatsapp-templates";
assert.equal(waNumber("(88) 9 9446-8419"), "5588994468419");
assert.equal(waNumber("+55 88 99446-8419"), "5588994468419");
assert.equal(waNumber("8832221111"), "558832221111");
assert.equal(waNumber(""), null);
assert.equal(waNumber("123"), null);
for (const n of Object.keys(WA_TEMPLATES) as WaTemplateName[]) {
  const t = WA_TEMPLATES[n];
  assert.equal(waParamCount(t.body), t.params.length, n + ": número de variáveis");
  assert.equal(t.example.length, t.params.length, n + ": exemplo");
  assert.ok(!/^\{\{|\}\}$/.test(t.body.trim()), n + ": não pode começar/terminar com variável");
  assert.ok(t.body.length <= 1024, n + ": tamanho");
}
console.log("whatsapp: ok");
