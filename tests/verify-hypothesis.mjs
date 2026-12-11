import { createRequire } from 'module';
import assert from 'assert';
const require = createRequire(import.meta.url);
const Engine = require('../hypothesis-engine.js');

// 1. Exact textbook check on Image 4 (Problema 8: Equipo ciclista)
const p8 = Engine.computeAnova([
  [15, 16, 14, 15, 17],
  [14, 13, 15, 16, 15],
  [13, 12, 11, 14, 11]
]);
assert.strictEqual(p8.gl1, 2);
assert.strictEqual(p8.gl2, 12);
assert.ok(Math.abs(p8.ssTrat - 27.7333) < 0.01, `Unexpected ssTrat=${p8.ssTrat}`);
assert.ok(Math.abs(p8.ssErr - 17.2) < 0.01, `Unexpected ssErr=${p8.ssErr}`);
assert.ok(Math.abs(p8.F - 9.6744) < 0.01, `Unexpected F=${p8.F}`);

// 2. Exact textbook check on Image 3 (Problema 7: 3 programas de formación, 4-5-5)
const p7 = Engine.computeAnova([
  [85, 72, 83, 80],
  [80, 84, 81, 78, 82],
  [82, 80, 85, 90, 88]
]);
assert.strictEqual(p7.gl1, 2);
assert.strictEqual(p7.gl2, 11);
assert.ok(Math.abs(p7.F - 1.94316) < 0.001, `Unexpected p7 F=${p7.F}`);

// 3. Stress-test all 16 parametric templates x 300 iterations = 4,800 problems
const ITERATIONS = 300;
let totalChecked = 0;
const failures = [];

for (const tpl of Engine.TEMPLATES) {
  for (let i = 0; i < ITERATIONS; i++) {
    const item = tpl.generate();
    totalChecked++;

    const allStrings = [item.q, item.exp, ...item.opts];
    for (const s of allStrings) {
      if (typeof s !== 'string' || s.includes('NaN') || s.includes('undefined') || s.includes('Infinity')) {
        failures.push(`[${tpl.id}] Invalid token in string: ${s}`);
      }
      const unescaped = s.replace(/\\\$/g, '');
      const dollarCount = (unescaped.match(/\$/g) || []).length;
      if (dollarCount % 2 !== 0) {
        failures.push(`[${tpl.id}] Unbalanced $ delimiter (${dollarCount}): ${s}`);
      }
    }

    if (item.opts.length !== 4) {
      failures.push(`[${tpl.id}] Expected 4 options, got ${item.opts.length}`);
    }
    const uniqueOpts = new Set(item.opts);
    if (uniqueOpts.size !== 4) {
      failures.push(`[${tpl.id}] Duplicate options: ${JSON.stringify(item.opts)}`);
    }
  }
}

const examA = Engine.generarConjunto(10);
const examB = Engine.generarConjunto(10);
const overlap = examA.filter((a) => examB.some((b) => b.q === a.q)).length;

console.log(`Checked ${totalChecked} generated problems across ${Engine.TEMPLATES.length} templates.`);
console.log(`Verified Image 3 ANOVA F=${p7.F.toFixed(3)}, Image 4 ANOVA F=${p8.F.toFixed(3)}`);
console.log(`Sample examA vs examB exact question overlap: ${overlap}/10`);

if (failures.length > 0) {
  console.error(`FAILED with ${failures.length} issues. First 10:`);
  failures.slice(0, 10).forEach((f) => console.error(' -', f));
  process.exit(1);
} else {
  console.log('ALL 4,800 RANDOMIZED HYPOTHESIS TESTING & ANOVA PROBLEMS PASSED!');
}
