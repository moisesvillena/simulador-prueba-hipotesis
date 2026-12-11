/**
 * ============================================================================
 * BACKEND SEGURO — PRUEBAS DE HIPÓTESIS Y ANOVA (GOOGLE APPS SCRIPT)
 * ============================================================================
 * 1. Genera 10 problemas de Pruebas de Hipótesis y ANOVA 100% aleatorios EN EL SERVIDOR.
 * 2. Cero respuestas en el navegador (inmune a F12).
 * 3. Guarda las notas en Google Sheets ("Resultados - Simulador de Prueba de Hipótesis"),
 *    compila un PDF oficial en LaTeX (pdflatex, con tablas ANOVA profesionales) y lo
 *    envía adjunto a mvillena@ecotec.edu.ec.
 */

const CONFIG = {
  DOCENTE_EMAIL: 'mvillena@ecotec.edu.ec',
  EXAM_QUESTION_COUNT: 10,
  EXAM_DURATION_MINUTES: 35,
  PASSING_SCORE_PERCENT: 60,
  SPREADSHEET_NAME: 'Resultados - Simulador de Prueba de Hipótesis',
  SPREADSHEET_ID: ''
};

// ---------------- Motor Paramétrico de Pruebas de Hipótesis y ANOVA ----------------
const __engineScope = {};
(function (root) {


  function secureRandom() {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const arr = new Uint32Array(1);
      crypto.getRandomValues(arr);
      return arr[0] / (0xFFFFFFFF + 1);
    }
    return Math.random();
  }

  function randInt(min, max) {
    return min + Math.floor(secureRandom() * (max - min + 1));
  }

  function randChoice(arr) {
    return arr[Math.floor(secureRandom() * arr.length)];
  }

  function secureShuffle(array) {
    const arr = array.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(secureRandom() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function round(val, dec) {
    const p = Math.pow(10, dec);
    return Math.round((val + Number.EPSILON) * p) / p;
  }

  function fmt(val, dec) {
    return round(val, dec).toFixed(dec);
  }

  // Valores críticos Z (1 cola y 2 colas)
  const Z_CRIT = {
    '0.10': { one: 1.282, two: 1.645 },
    '0.05': { one: 1.645, two: 1.960 },
    '0.02': { one: 2.054, two: 2.326 },
    '0.01': { one: 2.326, two: 2.576 }
  };

  // Valores críticos t de Student (1 cola y 2 colas) por grados de libertad gl = n - 1
  const T_CRIT = {
    11: { one05: 1.796, one01: 2.718, two05: 2.201, two01: 3.106 },
    14: { one05: 1.761, one01: 2.624, two05: 2.145, two01: 2.977 },
    15: { one05: 1.753, one01: 2.602, two05: 2.131, two01: 2.947 },
    17: { one05: 1.740, one01: 2.567, two05: 2.110, two01: 2.898 },
    19: { one05: 1.729, one01: 2.539, two05: 2.093, two01: 2.861 },
    23: { one05: 1.714, one01: 2.500, two05: 2.069, two01: 2.807 },
    24: { one05: 1.711, one01: 2.492, two05: 2.064, two01: 2.797 },
    27: { one05: 1.703, one01: 2.473, two05: 2.052, two01: 2.771 }
  };

  // Valores críticos F de Fisher (ANOVA) exactos para gl1 = 2 y gl1 = 3
  const F_CRIT = {
    2: {
      9:  { '0.05': 4.256, '0.01': 8.022 },
      10: { '0.05': 4.103, '0.01': 7.559 },
      11: { '0.05': 3.982, '0.01': 7.206 },
      12: { '0.05': 3.885, '0.01': 6.927 },
      15: { '0.05': 3.682, '0.01': 6.359 },
      18: { '0.05': 3.555, '0.01': 6.013 }
    },
    3: {
      12: { '0.05': 3.490, '0.01': 5.953 },
      16: { '0.05': 3.239, '0.01': 5.292 },
      20: { '0.05': 3.098, '0.01': 4.938 }
    }
  };

  function ensureDistinctOptions(correctStr, candidates) {
    const out = [correctStr];
    for (let i = 0; i < candidates.length && out.length < 4; i++) {
      if (candidates[i] && out.indexOf(candidates[i]) === -1) {
        out.push(candidates[i]);
      }
    }
    return out;
  }

  // Cálculo exacto de ANOVA de un factor para k grupos (acepta tamaños desiguales)
  function computeAnova(groups) {
    const k = groups.length;
    const ns = groups.map((g) => g.length);
    const N = ns.reduce((a, b) => a + b, 0);
    const sums = groups.map((g) => g.reduce((a, b) => a + b, 0));
    const means = sums.map((s, idx) => s / ns[idx]);
    const grandSum = sums.reduce((a, b) => a + b, 0);
    const grandMean = grandSum / N;

    let ssTrat = 0;
    let ssErr = 0;
    for (let i = 0; i < k; i++) {
      ssTrat += ns[i] * Math.pow(means[i] - grandMean, 2);
      for (let j = 0; j < groups[i].length; j++) {
        ssErr += Math.pow(groups[i][j] - means[i], 2);
      }
    }
    const gl1 = k - 1;
    const gl2 = N - k;
    const msTrat = ssTrat / gl1;
    const msErr = ssErr / gl2;
    const F = msTrat / msErr;

    return { k, ns, N, means, grandMean, ssTrat, ssErr, ssTot: ssTrat + ssErr, gl1, gl2, msTrat, msErr, F };
  }

  // Formatea una tabla de grupos de ANOVA como HTML limpio (y convertible a LaTeX en el PDF)
  function formatAnovaGroupsHtml(headers, groups) {
    const maxLen = Math.max.apply(null, groups.map((g) => g.length));
    const ths = headers.map((h) => `<th>${h}</th>`).join('');
    let rows = '';
    for (let r = 0; r < maxLen; r++) {
      const tds = groups.map((g) => `<td>${r < g.length ? g[r] : '&mdash;'}</td>`).join('');
      rows += `<tr>${tds}</tr>`;
    }
    return `<table class="data-table"><thead><tr>${ths}</tr></thead><tbody>${rows}</tbody></table>`;
  }

  // ============ 16 PLANTILLAS PARAMÉTRICAS DE PRUEBAS DE HIPÓTESIS Y ANOVA ============
  const TEMPLATES = [
    // 1. Prueba Z bilateral para media — control de contenido (como Problema 1: latas de pintura)
    {
      id: 'z_media_bilateral_contenido',
      cat: 'Media (Prueba Z)',
      tag: 'tag-media-z',
      generate() {
        const ctx = randChoice([
          { item: 'latas de pintura de un galón', mu0: 1.0, unit: 'galones', sVals: [0.02, 0.025, 0.03], dec: 3 },
          { item: 'botellas de aceite de 1 litro', mu0: 1000, unit: 'ml', sVals: [12, 15, 18], dec: 1 },
          { item: 'paquetes de café de 500 g', mu0: 500, unit: 'g', sVals: [8, 10, 12], dec: 1 }
        ]);
        const n = randChoice([36, 49, 50, 64]);
        const s = randChoice(ctx.sVals);
        const alphaKey = randChoice(['0.05', '0.01']);
        const zCrit = Z_CRIT[alphaKey].two;
        const se = s / Math.sqrt(n);

        // Sortear sin ambigüedad si rechaza o no rechaza H0
        const rechaza = randChoice([true, false]);
        const sign = randChoice([-1, 1]);
        const targetZ = rechaza
          ? sign * (zCrit + 0.55 + secureRandom() * 0.7)
          : sign * (0.45 + secureRandom() * (zCrit - 0.95));
        const xbar = round(ctx.mu0 + targetZ * se, ctx.dec);
        const zCalc = (xbar - ctx.mu0) / se;
        const actualRechaza = Math.abs(zCalc) > zCrit;

        const zWrong = (xbar - ctx.mu0) / s;
        const zOpp = -zCalc;

        const correctOpt = actualRechaza
          ? `$Z = ${fmt(zCalc, 2)}$ (crítico $\\pm ${zCrit}$); <strong>se rechaza $H_0$</strong>: hay evidencia de que la media difiere de $${ctx.mu0}$.`
          : `$Z = ${fmt(zCalc, 2)}$ (crítico $\\pm ${zCrit}$); <strong>NO se rechaza $H_0$</strong>: no hay evidencia de que la media difiera de $${ctx.mu0}$.`;

        const wrongDec = actualRechaza
          ? `$Z = ${fmt(zCalc, 2)}$ (crítico $\\pm ${zCrit}$); <strong>NO se rechaza $H_0$</strong>: no hay evidencia de que la media difiere de $${ctx.mu0}$.`
          : `$Z = ${fmt(zCalc, 2)}$ (crítico $\\pm ${zCrit}$); <strong>se rechaza $H_0$</strong>: hay evidencia de que la media difiere de $${ctx.mu0}$.`;

        const opts = ensureDistinctOptions(correctOpt, [
          wrongDec,
          `$Z = ${fmt(zWrong, 2)}$ (crítico $\\pm ${zCrit}$); <strong>NO se rechaza $H_0$</strong>.`,
          `$Z = ${fmt(zOpp, 2)}$ (crítico $\\pm ${Z_CRIT[alphaKey].one}$); ${actualRechaza ? '<strong>NO se rechaza $H_0$</strong>.' : '<strong>se rechaza $H_0$</strong>.'}`
        ]);

        return {
          q: `Un gerente desea determinar si la cantidad media en ${ctx.item} es efectivamente $${ctx.mu0}$ ${ctx.unit}. Selecciona una muestra de $n = ${n}$ unidades, obteniendo $\\bar{x} = ${fmt(xbar, ctx.dec)}$ ${ctx.unit} y desviación estándar $s = ${s}$ ${ctx.unit}. Con significancia $\\alpha = ${alphaKey}$, ¿existe evidencia de que la media es <strong>diferente</strong> de $${ctx.mu0}$?`,
          opts,
          exp: `Planteamos prueba bilateral: $H_0: \\mu = ${ctx.mu0}$ vs $H_1: \\mu \\neq ${ctx.mu0}$. Con $\\alpha = ${alphaKey}$ y $n = ${n} \\ge 30$, los valores críticos son $z_c = \\pm ${zCrit}$.<br>` +
               `$Z = \\dfrac{${fmt(xbar, ctx.dec)} - ${ctx.mu0}}{${s} / \\sqrt{${n}}} = \\boxed{${fmt(zCalc, 2)}}$.<br>` +
               (actualRechaza
                 ? `Como $|${fmt(zCalc, 2)}| > ${zCrit}$, cae en la región de rechazo: <strong>se rechaza $H_0$</strong>.`
                 : `Como $|${fmt(zCalc, 2)}| \\le ${zCrit}$, cae en la zona de no rechazo: <strong>NO se rechaza $H_0$</strong>.`)
        };
      }
    },

    // 2. Prueba Z bilateral para comisiones / precios / salarios (como Problema 2 del banco)
    {
      id: 'z_media_bilateral_finanzas',
      cat: 'Media (Prueba Z)',
      tag: 'tag-media-z',
      generate() {
        const ctx = randChoice([
          { actor: 'Un banco', metric: 'las comisiones mensuales por operaciones bursátiles', mu0: randChoice([12, 15, 18]), sVals: [3.2, 4.0, 4.3, 4.8] },
          { actor: 'Una cadena de supermercados', metric: 'el gasto promedio por factura', mu0: randChoice([35, 42, 50]), sVals: [6.4, 7.5, 8.2] },
          { actor: 'Una aseguradora', metric: 'el costo promedio mensual de póliza', mu0: randChoice([60, 75, 90]), sVals: [9.5, 11.2, 12.8] }
        ]);
        const n = randChoice([49, 64, 81, 100]);
        const s = randChoice(ctx.sVals);
        const alphaKey = randChoice(['0.05', '0.01']);
        const alphaPct = alphaKey === '0.05' ? 5 : 1;
        const zCrit = Z_CRIT[alphaKey].two;
        const se = s / Math.sqrt(n);

        const rechaza = randChoice([true, false]);
        const sign = randChoice([1, -1]);
        const targetZ = rechaza
          ? sign * (zCrit + 0.55 + secureRandom() * 0.85)
          : sign * (0.4 + secureRandom() * (zCrit - 0.9));
        const xbar = round(ctx.mu0 + targetZ * se, 2);
        const zCalc = (xbar - ctx.mu0) / se;
        const actualRechaza = Math.abs(zCalc) > zCrit;

        const zWrongDen = (xbar - ctx.mu0) / (s / n);
        const altZCrit = Z_CRIT[alphaKey === '0.05' ? '0.01' : '0.05'].two;

        const correctOpt = actualRechaza
          ? `$Z = ${fmt(zCalc, 2)}$; <strong>se rechaza $H_0$</strong> ($|Z| > ${zCrit}$), sí difieren significativamente.`
          : `$Z = ${fmt(zCalc, 2)}$; <strong>NO se rechaza $H_0$</strong> ($|Z| \\le ${zCrit}$), no difieren significativamente.`;

        const wrongDec = actualRechaza
          ? `$Z = ${fmt(zCalc, 2)}$; <strong>NO se rechaza $H_0$</strong> ($|Z| \\le ${zCrit}$), no difieren significativamente.`
          : `$Z = ${fmt(zCalc, 2)}$; <strong>se rechaza $H_0$</strong> ($|Z| > ${zCrit}$), sí difieren significativamente.`;

        const opts = ensureDistinctOptions(correctOpt, [
          wrongDec,
          `$Z = ${fmt(zWrongDen, 2)}$; <strong>se rechaza $H_0$</strong> al dividir por $n$ en lugar de $\\sqrt{n}$.`,
          `$Z = ${fmt(zCalc * 0.5, 2)}$; <strong>NO se rechaza $H_0$</strong> (crítico $\\pm ${altZCrit}$).`
        ]);

        return {
          q: `${ctx.actor} analiza si ${ctx.metric} difieren significativamente de la competencia, cuya media es $\\mu_0 = ${ctx.mu0}$ dólares. Toma una muestra de $n = ${n}$ operaciones y obtiene $\\bar{x} = ${fmt(xbar, 2)}$ dólares con desviación estándar $s = ${s}$ dólares. Realiza la prueba de hipótesis al nivel de significación del $${alphaPct}\\%$.`,
          opts,
          exp: `Hipótesis: $H_0: \\mu = ${ctx.mu0}$ vs $H_1: \\mu \\neq ${ctx.mu0}$ (bilateral, $z_c = \\pm ${zCrit}$).<br>` +
               `$Z = \\dfrac{${fmt(xbar, 2)} - ${ctx.mu0}}{${s} / \\sqrt{${n}}} = \\dfrac{${fmt(xbar - ctx.mu0, 2)}}{${fmt(se, 4)}} = \\boxed{${fmt(zCalc, 2)}}$.<br>` +
               (actualRechaza
                 ? `Como $|${fmt(zCalc, 2)}| > ${zCrit}$, <strong>se rechaza $H_0$</strong>: sí existe diferencia significativa.`
                 : `Como $|${fmt(zCalc, 2)}| \\le ${zCrit}$, <strong>NO se rechaza $H_0$</strong>: no hay evidencia suficiente de diferencia.`)
        };
      }
    },

    // 3. Prueba Z unilateral (izquierda o derecha) para media con n >= 30
    {
      id: 'z_media_unilateral',
      cat: 'Media (Prueba Z)',
      tag: 'tag-media-z',
      generate() {
        const rightTail = randChoice([true, false]);
        const mu0 = randChoice([40, 60, 80, 120]);
        const n = randChoice([36, 49, 64, 100]);
        const s = randChoice([6, 8, 10, 12]);
        const alphaKey = randChoice(['0.05', '0.01']);
        const zCritMag = Z_CRIT[alphaKey].one;
        const zCritSigned = rightTail ? zCritMag : -zCritMag;
        const se = s / Math.sqrt(n);

        const rechaza = randChoice([true, false]);
        const mag = rechaza
          ? zCritMag + 0.5 + secureRandom() * 0.75
          : 0.35 + secureRandom() * (zCritMag - 0.75);
        const xbar = round(mu0 + (rightTail ? 1 : -1) * mag * se, 2);
        const zCalc = (xbar - mu0) / se;
        const actualRechaza = rightTail ? zCalc > zCritMag : zCalc < -zCritMag;

        const dirText = rightTail ? `supera a $${mu0}$` : `es menor a $${mu0}$`;
        const h1Tex = rightTail ? `\\mu > ${mu0}` : `\\mu < ${mu0}`;
        const h0Tex = rightTail ? `\\mu \\le ${mu0}` : `\\mu \\ge ${mu0}`;

        const correctOpt = actualRechaza
          ? `$Z = ${fmt(zCalc, 2)}$ (crítico $${fmt(zCritSigned, 3)}$); <strong>se rechaza $H_0$</strong>.`
          : `$Z = ${fmt(zCalc, 2)}$ (crítico $${fmt(zCritSigned, 3)}$); <strong>NO se rechaza $H_0$</strong>.`;

        const wrongDec = actualRechaza
          ? `$Z = ${fmt(zCalc, 2)}$ (crítico $${fmt(zCritSigned, 3)}$); <strong>NO se rechaza $H_0$</strong>.`
          : `$Z = ${fmt(zCalc, 2)}$ (crítico $${fmt(zCritSigned, 3)}$); <strong>se rechaza $H_0$</strong>.`;

        const opts = ensureDistinctOptions(correctOpt, [
          wrongDec,
          `$Z = ${fmt(-zCalc, 2)}$ (crítico $${fmt(-zCritSigned, 3)}$); ${actualRechaza ? '<strong>NO se rechaza $H_0$</strong>.' : '<strong>se rechaza $H_0$</strong>.'}`,
          `$Z = ${fmt(zCalc, 2)}$ (crítico bilateral $\\pm ${Z_CRIT[alphaKey].two}$); <strong>NO se rechaza $H_0$</strong>.`
        ]);

        return {
          q: `Un investigador desea probar que el promedio poblacional ${dirText}. En una muestra de $n = ${n}$ observaciones obtiene $\\bar{x} = ${fmt(xbar, 2)}$ y $s = ${s}$. Con $\\alpha = ${alphaKey}$, ¿cuál es el resultado de la prueba $Z$?`,
          opts,
          exp: `Prueba unilateral ${rightTail ? 'derecha' : 'izquierda'}: $H_0: ${h0Tex}$ vs $H_1: ${h1Tex}$. Valor crítico con $\\alpha = ${alphaKey}$: $z_c = ${fmt(zCritSigned, 3)}$.<br>` +
               `$Z = \\dfrac{${fmt(xbar, 2)} - ${mu0}}{${s}/\\sqrt{${n}}} = \\boxed{${fmt(zCalc, 2)}}$.<br>` +
               (actualRechaza
                 ? `El estadístico cae en la región de rechazo (${rightTail ? `$${fmt(zCalc, 2)} > ${zCritMag}$` : `$${fmt(zCalc, 2)} < -${zCritMag}$`}): <strong>se rechaza $H_0$</strong>.`
                 : `El estadístico NO cae en la región de rechazo: <strong>NO se rechaza $H_0$</strong>.`)
        };
      }
    },

    // 4. Prueba t unilateral izquierda para media con muestra pequeña (como Problema 3: escuelas de ingeniería)
    {
      id: 't_media_unilateral_izq',
      cat: 'Media (Prueba t)',
      tag: 'tag-media-t',
      generate() {
        const ctx = randChoice([
          { actor: 'Un supervisor', desc: 'el promedio de calificaciones en las escuelas de ingeniería', mu0: randChoice([12, 14, 16]), sVals: [1.2, 1.4, 1.6] },
          { actor: 'Un coordinador', desc: 'el tiempo promedio de ensamblaje (en minutos)', mu0: randChoice([25, 30, 40]), sVals: [2.4, 3.0, 3.6] },
          { actor: 'Un nutricionista', desc: 'el contenido promedio de azúcar (en gramos)', mu0: randChoice([18, 22, 25]), sVals: [1.8, 2.2, 2.6] }
        ]);
        const n = randChoice([12, 16, 20, 25]);
        const gl = n - 1;
        const s = randChoice(ctx.sVals);
        const alphaKey = randChoice(['0.05', '0.01']);
        const tCritMag = alphaKey === '0.05' ? T_CRIT[gl].one05 : T_CRIT[gl].one01;
        const se = s / Math.sqrt(n);

        const rechaza = randChoice([true, false]);
        const mag = rechaza
          ? tCritMag + 0.55 + secureRandom() * 0.8
          : 0.25 + secureRandom() * (tCritMag - 0.7);
        const xbar = round(ctx.mu0 - mag * se, 3);
        const tCalc = (xbar - ctx.mu0) / se;
        const actualRechaza = tCalc < -tCritMag;

        const correctOpt = actualRechaza
          ? `$t = ${fmt(tCalc, 3)}$ ($t_c = -${fmt(tCritMag, 3)}$, $gl = ${gl}$); <strong>se rechaza $H_0$</strong>: sí es menor a $${ctx.mu0}$.`
          : `$t = ${fmt(tCalc, 3)}$ ($t_c = -${fmt(tCritMag, 3)}$, $gl = ${gl}$); <strong>NO se rechaza $H_0$</strong>: no hay evidencia de que sea menor a $${ctx.mu0}$.`;

        const wrongDec = actualRechaza
          ? `$t = ${fmt(tCalc, 3)}$ ($t_c = -${fmt(tCritMag, 3)}$, $gl = ${gl}$); <strong>NO se rechaza $H_0$</strong>: no hay evidencia de que sea menor a $${ctx.mu0}$.`
          : `$t = ${fmt(tCalc, 3)}$ ($t_c = -${fmt(tCritMag, 3)}$, $gl = ${gl}$); <strong>se rechaza $H_0$</strong>: sí es menor a $${ctx.mu0}$.`;

        const tWrongN = (xbar - ctx.mu0) / (s / n);
        const opts = ensureDistinctOptions(correctOpt, [
          wrongDec,
          `$t = ${fmt(tWrongN, 3)}$ ($gl = ${n}$); <strong>se rechaza $H_0$</strong>.`,
          `$t = ${fmt(-tCalc, 3)}$ ($t_c = +${fmt(tCritMag, 3)}$, $gl = ${gl}$); <strong>NO se rechaza $H_0$</strong>.`
        ]);

        return {
          q: `${ctx.actor} desea probar que ${ctx.desc} es <strong>menor a $${ctx.mu0}$</strong>. Selecciona una muestra aleatoria de $n = ${n}$ (población aproximadamente normal) y obtiene $\\bar{x} = ${fmt(xbar, 3)}$ con $s = ${s}$. Con $\\alpha = ${alphaKey}$, ¿qué se concluye?`,
          opts,
          exp: `Como $n = ${n} < 30$ usamos distribución $t$ con $gl = n - 1 = ${gl}$.<br>` +
               `$H_0: \\mu \\ge ${ctx.mu0}$ vs $H_1: \\mu < ${ctx.mu0}$ (cola izquierda, $t_c = -${fmt(tCritMag, 3)}$).<br>` +
               `$t = \\dfrac{${fmt(xbar, 3)} - ${ctx.mu0}}{${s}/\\sqrt{${n}}} = \\boxed{${fmt(tCalc, 3)}}$.<br>` +
               (actualRechaza
                 ? `Como $${fmt(tCalc, 3)} < -${fmt(tCritMag, 3)}$, <strong>se rechaza $H_0$</strong>.`
                 : `Como $${fmt(tCalc, 3)} \\ge -${fmt(tCritMag, 3)}$, <strong>NO se rechaza $H_0$</strong>.`)
        };
      }
    },

    // 5. Prueba t unilateral derecha para media con muestra pequeña
    {
      id: 't_media_unilateral_der',
      cat: 'Media (Prueba t)',
      tag: 'tag-media-t',
      generate() {
        const mu0 = randChoice([50, 75, 100]);
        const n = randChoice([15, 16, 18, 20, 24]);
        const gl = n - 1;
        const s = randChoice([4.5, 5.6, 6.4, 7.2]);
        const alphaKey = randChoice(['0.05', '0.01']);
        const tCrit = alphaKey === '0.05' ? T_CRIT[gl].one05 : T_CRIT[gl].one01;
        const se = s / Math.sqrt(n);

        const rechaza = randChoice([true, false]);
        const mag = rechaza ? tCrit + 0.55 + secureRandom() * 0.75 : 0.35 + secureRandom() * (tCrit - 0.75);
        const xbar = round(mu0 + mag * se, 2);
        const tCalc = (xbar - mu0) / se;
        const actualRechaza = tCalc > tCrit;

        const correctOpt = actualRechaza
          ? `$t = ${fmt(tCalc, 2)}$ ($t_c = +${fmt(tCrit, 3)}$, $gl = ${gl}$); <strong>se rechaza $H_0$</strong>: la media sí supera $${mu0}$.`
          : `$t = ${fmt(tCalc, 2)}$ ($t_c = +${fmt(tCrit, 3)}$, $gl = ${gl}$); <strong>NO se rechaza $H_0$</strong>: no se demuestra que supere $${mu0}$.`;

        const wrongDec = actualRechaza
          ? `$t = ${fmt(tCalc, 2)}$ ($t_c = +${fmt(tCrit, 3)}$, $gl = ${gl}$); <strong>NO se rechaza $H_0$</strong>: no se demuestra que supere $${mu0}$.`
          : `$t = ${fmt(tCalc, 2)}$ ($t_c = +${fmt(tCrit, 3)}$, $gl = ${gl}$); <strong>se rechaza $H_0$</strong>: la media sí supera $${mu0}$.`;

        const opts = ensureDistinctOptions(correctOpt, [
          wrongDec,
          `$t = ${fmt(tCalc * 0.5, 2)}$ ($t_c = +${fmt(tCrit, 3)}$, $gl = ${gl}$); <strong>NO se rechaza $H_0$</strong>.`,
          `$t = ${fmt(-tCalc, 2)}$ ($t_c = -${fmt(tCrit, 3)}$, $gl = ${gl}$); <strong>se rechaza $H_0$</strong>.`
        ]);

        return {
          q: `Una empresa afirma que tras una mejora técnica la productividad media <strong>supera las $${mu0}$ unidades</strong>. En una muestra de $n = ${n}$ jornadas (distribución normal) se obtiene $\\bar{x} = ${fmt(xbar, 2)}$ y $s = ${s}$. Prueba la afirmación con $\\alpha = ${alphaKey}$.`,
          opts,
          exp: `Cola derecha con $n = ${n} < 30$ ($gl = ${gl}$): $H_0: \\mu \\le ${mu0}$ vs $H_1: \\mu > ${mu0}$, $t_c = +${fmt(tCrit, 3)}$.<br>` +
               `$t = \\dfrac{${fmt(xbar, 2)} - ${mu0}}{${s}/\\sqrt{${n}}} = \\boxed{${fmt(tCalc, 2)}}$.<br>` +
               (actualRechaza
                 ? `Como $${fmt(tCalc, 2)} > ${fmt(tCrit, 3)}$, <strong>se rechaza $H_0$</strong>.`
                 : `Como $${fmt(tCalc, 2)} \\le ${fmt(tCrit, 3)}$, <strong>NO se rechaza $H_0$</strong>.`)
        };
      }
    },

    // 6. Prueba t bilateral para muestra pequeña
    {
      id: 't_media_bilateral',
      cat: 'Media (Prueba t)',
      tag: 'tag-media-t',
      generate() {
        const mu0 = randChoice([20, 35, 50]);
        const n = randChoice([12, 16, 18, 25, 28]);
        const gl = n - 1;
        const s = randChoice([2.5, 3.2, 4.0, 4.8]);
        const alphaKey = randChoice(['0.05', '0.01']);
        const tCrit = alphaKey === '0.05' ? T_CRIT[gl].two05 : T_CRIT[gl].two01;
        const se = s / Math.sqrt(n);

        const rechaza = randChoice([true, false]);
        const sign = randChoice([-1, 1]);
        const mag = rechaza ? tCrit + 0.55 + secureRandom() * 0.7 : 0.35 + secureRandom() * (tCrit - 0.8);
        const xbar = round(mu0 + sign * mag * se, 2);
        const tCalc = (xbar - mu0) / se;
        const actualRechaza = Math.abs(tCalc) > tCrit;

        const correctOpt = actualRechaza
          ? `$t = ${fmt(tCalc, 2)}$ ($t_c = \\pm ${fmt(tCrit, 3)}$); <strong>se rechaza $H_0$</strong>.`
          : `$t = ${fmt(tCalc, 2)}$ ($t_c = \\pm ${fmt(tCrit, 3)}$); <strong>NO se rechaza $H_0$</strong>.`;

        const wrongDec = actualRechaza
          ? `$t = ${fmt(tCalc, 2)}$ ($t_c = \\pm ${fmt(tCrit, 3)}$); <strong>NO se rechaza $H_0$</strong>.`
          : `$t = ${fmt(tCalc, 2)}$ ($t_c = \\pm ${fmt(tCrit, 3)}$); <strong>se rechaza $H_0$</strong>.`;

        const oneTailCrit = alphaKey === '0.05' ? T_CRIT[gl].one05 : T_CRIT[gl].one01;
        const opts = ensureDistinctOptions(correctOpt, [
          wrongDec,
          `$t = ${fmt(tCalc, 2)}$ ($t_c = \\pm ${fmt(oneTailCrit, 3)}$); ${actualRechaza ? '<strong>NO se rechaza $H_0$</strong>.' : '<strong>se rechaza $H_0$</strong>.'}`,
          `$t = ${fmt((xbar - mu0) / s, 2)}$ ($t_c = \\pm ${fmt(tCrit, 3)}$); <strong>NO se rechaza $H_0$</strong>.`
        ]);

        return {
          q: `Para verificar si un proceso calibrado en $\\mu_0 = ${mu0}$ ha cambiado (en cualquier dirección), se mide una muestra normal de $n = ${n}$ piezas con $\\bar{x} = ${fmt(xbar, 2)}$ y $s = ${s}$. Con $\\alpha = ${alphaKey}$, determina el estadístico $t$ y la decisión.`,
          opts,
          exp: `Prueba bilateral ($H_0: \\mu = ${mu0}$ vs $H_1: \\mu \\neq ${mu0}$) con $gl = ${gl}$ y $t_c = \\pm ${fmt(tCrit, 3)}$.<br>` +
               `$t = \\dfrac{${fmt(xbar, 2)} - ${mu0}}{${s}/\\sqrt{${n}}} = \\boxed{${fmt(tCalc, 2)}}$.<br>` +
               (actualRechaza
                 ? `Como $|${fmt(tCalc, 2)}| > ${fmt(tCrit, 3)}$, <strong>se rechaza $H_0$</strong>.`
                 : `Como $|${fmt(tCalc, 2)}| \\le ${fmt(tCrit, 3)}$, <strong>NO se rechaza $H_0$</strong>.`)
        };
      }
    },

    // 7. Prueba Z unilateral derecha para proporción (como Problema 4: campaña de aceite comestible!)
    {
      id: 'z_prop_der',
      cat: 'Proporción (Prueba Z)',
      tag: 'tag-proporcion',
      generate() {
        const ctx = randChoice([
          { prod: 'una marca de aceite comestible', verb: 'prefieren el producto' },
          { prod: 'una plataforma educativa', verb: 'se suscriben tras la campaña' },
          { prod: 'una marca de café', verb: 'eligen esta marca' }
        ]);
        const p0 = randChoice([0.20, 0.25, 0.30, 0.40]);
        const n = randChoice([40, 50, 80, 100, 120]);
        const alphaKey = randChoice(['0.05', '0.01']);
        const zCrit = Z_CRIT[alphaKey].one;
        const se = Math.sqrt((p0 * (1 - p0)) / n);

        const rechaza = randChoice([true, false]);
        const targetZ = rechaza ? zCrit + 0.55 + secureRandom() * 0.85 : 0.25 + secureRandom() * (zCrit - 0.7);
        const x = Math.min(n - 2, Math.max(Math.round(n * p0) + 1, Math.round(n * (p0 + targetZ * se))));
        const pHat = x / n;
        const zCalc = (pHat - p0) / se;
        const actualRechaza = zCalc > zCrit;

        const p0Pct = Math.round(p0 * 100);
        const correctOpt = actualRechaza
          ? `$Z = ${fmt(zCalc, 2)}$ ($z_c = +${zCrit}$); <strong>se rechaza $H_0$</strong>: la campaña SÍ tuvo éxito.`
          : `$Z = ${fmt(zCalc, 2)}$ ($z_c = +${zCrit}$); <strong>NO se rechaza $H_0$</strong>: no hay evidencia suficiente de que la campaña haya tenido éxito.`;

        const wrongDec = actualRechaza
          ? `$Z = ${fmt(zCalc, 2)}$ ($z_c = +${zCrit}$); <strong>NO se rechaza $H_0$</strong>: la campaña NO tuvo éxito.`
          : `$Z = ${fmt(zCalc, 2)}$ ($z_c = +${zCrit}$); <strong>se rechaza $H_0$</strong>: la campaña SÍ tuvo éxito.`;

        const zWrongDen = (pHat - p0) / ((p0 * (1 - p0)) / n);
        const opts = ensureDistinctOptions(correctOpt, [
          wrongDec,
          `$Z = ${fmt(zWrongDen, 2)}$ ($z_c = +${zCrit}$); <strong>se rechaza $H_0$</strong>.`,
          `$Z = ${fmt(-zCalc, 2)}$ ($z_c = -${zCrit}$); <strong>NO se rechaza $H_0$</strong>.`
        ]);

        return {
          q: `Actualmente ${ctx.prod} cubre el $${p0Pct}\\%$ del mercado. Tras una campaña publicitaria intensiva para incrementar ventas, se entrevista a $n = ${n}$ consumidores potenciales y $${x}$ ${ctx.verb}. Con $\\alpha = ${alphaKey}$, determina si la campaña tuvo éxito ($p > ${p0}$).`,
          opts,
          exp: `Prueba unilateral derecha: $H_0: p \\le ${p0}$ vs $H_1: p > ${p0}$, con $\\hat{p} = \\dfrac{${x}}{${n}} = ${fmt(pHat, 4)}$ y $z_c = +${zCrit}$.<br>` +
               `$Z = \\dfrac{${fmt(pHat, 4)} - ${p0}}{\\sqrt{\\dfrac{${p0}(${fmt(1 - p0, 2)})}{${n}}}} = \\boxed{${fmt(zCalc, 2)}}$.<br>` +
               (actualRechaza
                 ? `Como $${fmt(zCalc, 2)} > ${zCrit}$, <strong>se rechaza $H_0$</strong>: la campaña sí incrementó significativamente la preferencia.`
                 : `Como $${fmt(zCalc, 2)} \\le ${zCrit}$, <strong>NO se rechaza $H_0$</strong>: no hay evidencia estadística suficiente de éxito.`)
        };
      }
    },

    // 8. Prueba Z bilateral para proporción (como Problema 5: taxistas y cinturón de seguridad!)
    {
      id: 'z_prop_bilateral',
      cat: 'Proporción (Prueba Z)',
      tag: 'tag-proporcion',
      generate() {
        const ctx = randChoice([
          { group: 'taxistas', action: 'utilizan el cinturón de seguridad' },
          { group: 'estudiantes universitarios', action: 'prefieren clases híbridas' },
          { group: 'consumidores encuestados', action: 'reciclan en casa' }
        ]);
        const p0 = randChoice([0.50, 0.40, 0.60]);
        const p0Pct = Math.round(p0 * 100);
        const n = randChoice([200, 250, 300, 400]);
        const alphaKey = randChoice(['0.05', '0.01']);
        const alphaPct = alphaKey === '0.05' ? 5 : 1;
        const zCrit = Z_CRIT[alphaKey].two;
        const se = Math.sqrt((p0 * (1 - p0)) / n);

        const rechaza = randChoice([true, false]);
        const sign = randChoice([-1, 1]);
        const targetZ = rechaza ? sign * (zCrit + 0.55 + secureRandom() * 0.85) : sign * (0.35 + secureRandom() * (zCrit - 0.85));
        const x = Math.round(n * (p0 + targetZ * se));
        const pHat = x / n;
        const zCalc = (pHat - p0) / se;
        const actualRechaza = Math.abs(zCalc) > zCrit;

        const correctOpt = actualRechaza
          ? `$Z = ${fmt(zCalc, 2)}$ (crítico $\\pm ${zCrit}$); <strong>se rechaza $H_0$</strong>: la proporción difiere del $${p0Pct}\\%$.`
          : `$Z = ${fmt(zCalc, 2)}$ (crítico $\\pm ${zCrit}$); <strong>NO se rechaza $H_0$</strong>: es compatible con el $${p0Pct}\\%$.`;

        const wrongDec = actualRechaza
          ? `$Z = ${fmt(zCalc, 2)}$ (crítico $\\pm ${zCrit}$); <strong>NO se rechaza $H_0$</strong>: es compatible con el $${p0Pct}\\%$.`
          : `$Z = ${fmt(zCalc, 2)}$ (crítico $\\pm ${zCrit}$); <strong>se rechaza $H_0$</strong>: la proporción difiere del $${p0Pct}\\%$.`;

        const opts = ensureDistinctOptions(correctOpt, [
          wrongDec,
          `$Z = ${fmt((pHat - p0) / Math.sqrt(p0 * (1 - p0)), 2)}$ (crítico $\\pm ${zCrit}$); <strong>NO se rechaza $H_0$</strong>.`,
          `$Z = ${fmt(-zCalc, 2)}$ (crítico $\\pm ${Z_CRIT[alphaKey].one}$); ${actualRechaza ? '<strong>NO se rechaza $H_0$</strong>.' : '<strong>se rechaza $H_0$</strong>.'}`
        ]);

        return {
          q: `En una encuesta a $n = ${n}$ ${ctx.group}, $${x}$ contestaron que ${ctx.action}. Con un nivel de significación del $${alphaPct}\\%$, ¿podemos concluir que la proporción real es igual al $${p0Pct}\\%$ ($p_0 = ${p0}$)?`,
          opts,
          exp: `Prueba bilateral: $H_0: p = ${p0}$ vs $H_1: p \\neq ${p0}$, con $\\hat{p} = \\dfrac{${x}}{${n}} = ${fmt(pHat, 4)}$ y $z_c = \\pm ${zCrit}$.<br>` +
               `$Z = \\dfrac{${fmt(pHat, 4)} - ${p0}}{\\sqrt{\\dfrac{${p0}(${fmt(1 - p0, 2)})}{${n}}}} = \\boxed{${fmt(zCalc, 2)}}$.<br>` +
               (actualRechaza
                 ? `Como $|${fmt(zCalc, 2)}| > ${zCrit}$, <strong>se rechaza $H_0$</strong>: no se puede sostener que sea $${p0Pct}\\%$.`
                 : `Como $|${fmt(zCalc, 2)}| \\le ${zCrit}$, <strong>NO se rechaza $H_0$</strong>: los datos son compatibles con $p = ${p0}$.`)
        };
      }
    },

    // 9. Prueba Z unilateral izquierda para proporción (como Problema 6: McDonald's 90% a tiempo!)
    {
      id: 'z_prop_izq',
      cat: 'Proporción (Prueba Z)',
      tag: 'tag-proporcion',
      generate() {
        const ctx = randChoice([
          { brand: 'Una cadena de comida rápida', claim: 'de sus órdenes se entregan a tiempo' },
          { brand: 'Una empresa de mensajería', claim: 'de sus paquetes llegan el mismo día' },
          { brand: 'Una aerolínea regional', claim: 'de sus vuelos despegan puntualmente' }
        ]);
        const p0 = randChoice([0.85, 0.90, 0.80]);
        const p0Pct = Math.round(p0 * 100);
        const n = randChoice([100, 120, 150, 200]);
        const alphaKey = randChoice(['0.01', '0.05']);
        const zCrit = Z_CRIT[alphaKey].one;
        const se = Math.sqrt((p0 * (1 - p0)) / n);

        const rechaza = randChoice([true, false]);
        const targetZ = rechaza ? zCrit + 0.45 + secureRandom() * 0.8 : 0.35 + secureRandom() * (zCrit - 0.75);
        const x = Math.max(1, Math.min(n - 1, Math.round(n * (p0 - targetZ * se))));
        const pHat = x / n;
        const zCalc = (pHat - p0) / se;
        const actualRechaza = zCalc < -zCrit;

        const correctOpt = actualRechaza
          ? `$Z = ${fmt(zCalc, 2)}$ ($z_c = -${zCrit}$); <strong>SÍ se concluye</strong> (se rechaza $H_0$) que es menor al $${p0Pct}\\%$.`
          : `$Z = ${fmt(zCalc, 2)}$ ($z_c = -${zCrit}$); <strong>NO se concluye</strong> (no se rechaza $H_0$) que sea menor al $${p0Pct}\\%$.`;

        const wrongDec = actualRechaza
          ? `$Z = ${fmt(zCalc, 2)}$ ($z_c = -${zCrit}$); <strong>NO se concluye</strong> (no se rechaza $H_0$) que sea menor al $${p0Pct}\\%$.`
          : `$Z = ${fmt(zCalc, 2)}$ ($z_c = -${zCrit}$); <strong>SÍ se concluye</strong> (se rechaza $H_0$) que es menor al $${p0Pct}\\%$.`;

        const opts = ensureDistinctOptions(correctOpt, [
          wrongDec,
          `$Z = ${fmt(-zCalc, 2)}$ ($z_c = +${zCrit}$); <strong>NO se rechaza $H_0$</strong>.`,
          `$Z = ${fmt(zCalc * 0.5, 2)}$ ($z_c = -${Z_CRIT[alphaKey].two}$); <strong>NO se rechaza $H_0$</strong>.`
        ]);

        return {
          q: `${ctx.brand} asegura que el $${p0Pct}\\%$ ${ctx.claim}. En una muestra de $n = ${n}$ registros, $${x}$ cumplieron ese lapso. Al nivel de significancia $\\alpha = ${alphaKey}$, ¿puede concluirse que <strong>menos del $${p0Pct}\\%$</strong> cumple a tiempo?`,
          opts,
          exp: `Prueba unilateral izquierda: $H_0: p \\ge ${p0}$ vs $H_1: p < ${p0}$, con $\\hat{p} = \\dfrac{${x}}{${n}} = ${fmt(pHat, 4)}$ y $z_c = -${zCrit}$.<br>` +
               `$Z = \\dfrac{${fmt(pHat, 4)} - ${p0}}{\\sqrt{\\dfrac{${p0}(${fmt(1 - p0, 2)})}{${n}}}} = \\boxed{${fmt(zCalc, 2)}}$.<br>` +
               (actualRechaza
                 ? `Como $${fmt(zCalc, 2)} < -${zCrit}$, <strong>se rechaza $H_0$</strong>: sí hay evidencia de que menos del $${p0Pct}\\%$ cumple.`
                 : `Como $${fmt(zCalc, 2)} \\ge -${zCrit}$, <strong>NO se rechaza $H_0$</strong>: no hay evidencia suficiente al $\\alpha = ${alphaKey}$.`)
        };
      }
    },

    // 10. ANOVA de un factor con datos desbalanceados (como Problema 7: 3 programas de formación, 4-5-5!)
    {
      id: 'anova_desbalanceado',
      cat: 'ANOVA (Prueba F)',
      tag: 'tag-anova',
      generate() {
        const alphaKey = randChoice(['0.05', '0.01']);
        const alphaPct = alphaKey === '0.05' ? 5 : 1;
        const fCrit = F_CRIT[2][11][alphaKey]; // k=3, N=14 -> gl1=2, gl2=11

        const wantReject = randChoice([true, false]);
        let groups, anova, guard = 0;
        do {
          const base = randInt(72, 84);
          const shifts = wantReject ? [0, randInt(1, 3), randInt(8, 12)] : [0, randInt(-1, 1), randInt(0, 2)];
          groups = [
            [0, 1, 2, 3].map(() => base + shifts[0] + randInt(-3, 3)),
            [0, 1, 2, 3, 4].map(() => base + shifts[1] + randInt(-3, 3)),
            [0, 1, 2, 3, 4].map(() => base + shifts[2] + randInt(-3, 3))
          ];
          anova = computeAnova(groups);
          guard++;
        } while (
          guard < 60 &&
          (Math.abs(anova.F - fCrit) < 0.8 || (wantReject ? anova.F <= fCrit : anova.F >= fCrit) || anova.msErr < 1)
        );

        const rechaza = anova.F > fCrit;
        const tableHtml = formatAnovaGroupsHtml(['Programa 1', 'Programa 2', 'Programa 3'], groups);

        const fWrongInv = anova.msErr / anova.msTrat;
        const fWrongSS = anova.ssTrat / anova.ssErr;

        const correctOpt = rechaza
          ? `$F = ${fmt(anova.F, 2)}$ ($F_c = ${fmt(fCrit, 3)}$, $gl = (2,\\,11)$); <strong>se rechaza $H_0$</strong>: sí hay diferencia entre los programas.`
          : `$F = ${fmt(anova.F, 2)}$ ($F_c = ${fmt(fCrit, 3)}$, $gl = (2,\\,11)$); <strong>NO se rechaza $H_0$</strong>: no se aprecia diferencia significativa.`;

        const wrongDec = rechaza
          ? `$F = ${fmt(anova.F, 2)}$ ($F_c = ${fmt(fCrit, 3)}$, $gl = (2,\\,11)$); <strong>NO se rechaza $H_0$</strong>: no se aprecia diferencia significativa.`
          : `$F = ${fmt(anova.F, 2)}$ ($F_c = ${fmt(fCrit, 3)}$, $gl = (2,\\,11)$); <strong>se rechaza $H_0$</strong>: sí hay diferencia entre los programas.`;

        const opts = ensureDistinctOptions(correctOpt, [
          wrongDec,
          `$F = ${fmt(fWrongSS, 2)}$ ($F_c = ${fmt(fCrit, 3)}$); ${rechaza ? '<strong>NO se rechaza $H_0$</strong>.' : '<strong>se rechaza $H_0$</strong>.'}`,
          `$F = ${fmt(fWrongInv, 2)}$ ($F_c = ${fmt(fCrit, 3)}$); <strong>NO se rechaza $H_0$</strong>.`
        ]);

        return {
          q: `Una empresa evalúa $k = 3$ programas de formación asignando $N = 14$ empleados ($n_1=4$, $n_2=5$, $n_3=5$). Las puntuaciones obtenidas se muestran en la tabla:${tableHtml}Con significancia del $${alphaPct}\\%$, ¿existe diferencia significativa entre las medias de los tres programas?`,
          opts,
          exp: `Hipótesis: $H_0: \\mu_1 = \\mu_2 = \\mu_3$ vs $H_1$: al menos una media difiere. Grados de libertad: $gl_1 = k - 1 = 2$, $gl_2 = N - k = 11 \\Rightarrow F_c = ${fmt(fCrit, 3)}$.<br>` +
               `Medias: $\\bar{x}_1 = ${fmt(anova.means[0], 2)}$, $\\bar{x}_2 = ${fmt(anova.means[1], 2)}$, $\\bar{x}_3 = ${fmt(anova.means[2], 2)}$, $\\bar{x}_G = ${fmt(anova.grandMean, 2)}$.<br>` +
               `$SC_{\\text{trat}} = ${fmt(anova.ssTrat, 2)}$, $MC_{\\text{trat}} = ${fmt(anova.msTrat, 2)}$; $SC_{\\text{error}} = ${fmt(anova.ssErr, 2)}$, $MC_{\\text{error}} = ${fmt(anova.msErr, 2)}$.<br>` +
               `$F = \\dfrac{${fmt(anova.msTrat, 2)}}{${fmt(anova.msErr, 2)}} = \\boxed{${fmt(anova.F, 2)}}$. ` +
               (rechaza ? `Como $F > ${fmt(fCrit, 3)}$, <strong>se rechaza $H_0$</strong>.` : `Como $F \\le ${fmt(fCrit, 3)}$, <strong>NO se rechaza $H_0$</strong>.`)
        };
      }
    },

    // 11. ANOVA de un factor balanceada (como Problema 8: equipo ciclista, 3 métodos, 5 c/u, 99%!)
    {
      id: 'anova_balanceado',
      cat: 'ANOVA (Prueba F)',
      tag: 'tag-anova',
      generate() {
        const alphaKey = randChoice(['0.01', '0.05']);
        const confPct = alphaKey === '0.01' ? 99 : 95;
        const fCrit = F_CRIT[2][12][alphaKey]; // k=3, N=15 -> gl1=2, gl2=12

        const wantReject = randChoice([true, false]);
        let groups, anova, guard = 0;
        do {
          const base = randInt(12, 18);
          const shifts = wantReject ? [3, 2, -2] : [0, randChoice([-1, 0, 1]), randChoice([-1, 0, 1])];
          groups = [0, 1, 2].map((idx) =>
            [0, 1, 2, 3, 4].map(() => base + shifts[idx] + randInt(-1, 2))
          );
          anova = computeAnova(groups);
          guard++;
        } while (
          guard < 60 &&
          (Math.abs(anova.F - fCrit) < 0.9 || (wantReject ? anova.F <= fCrit : anova.F >= fCrit) || anova.msErr < 0.5)
        );

        const rechaza = anova.F > fCrit;
        const tableHtml = formatAnovaGroupsHtml(['Método I', 'Método II', 'Método III'], groups);

        const correctOpt = rechaza
          ? `$F = ${fmt(anova.F, 2)}$ ($F_c = ${fmt(fCrit, 3)}$); <strong>se rechaza $H_0$</strong>: los métodos NO son equivalentes.`
          : `$F = ${fmt(anova.F, 2)}$ ($F_c = ${fmt(fCrit, 3)}$); <strong>NO se rechaza $H_0$</strong>: pueden considerarse equivalentes.`;

        const wrongDec = rechaza
          ? `$F = ${fmt(anova.F, 2)}$ ($F_c = ${fmt(fCrit, 3)}$); <strong>NO se rechaza $H_0$</strong>: pueden considerarse equivalentes.`
          : `$F = ${fmt(anova.F, 2)}$ ($F_c = ${fmt(fCrit, 3)}$); <strong>se rechaza $H_0$</strong>: los métodos NO son equivalentes.`;

        const opts = ensureDistinctOptions(correctOpt, [
          wrongDec,
          `$F = ${fmt(anova.ssTrat / anova.ssErr, 2)}$ ($F_c = ${fmt(fCrit, 3)}$); <strong>NO se rechaza $H_0$</strong>.`,
          `$F = ${fmt(anova.F * 0.5, 2)}$ ($F_c = ${fmt(F_CRIT[2][12][alphaKey === '0.01' ? '0.05' : '0.01'], 3)}$); ${rechaza ? '<strong>NO se rechaza $H_0$</strong>.' : '<strong>se rechaza $H_0$</strong>.'}`
        ]);

        return {
          q: `Un equipo ciclista divide al azar a $15$ deportistas en tres métodos de entrenamiento ($5$ por grupo) y registra los tiempos (en minutos) en un recorrido de $9\\text{ km}$:${tableHtml}Con un nivel de confianza del $${confPct}\\%$ ($\\alpha = ${alphaKey}$), ¿producen los tres métodos resultados equivalentes?`,
          opts,
          exp: `ANOVA con $k = 3$, $N = 15$, $gl_1 = 2$, $gl_2 = 12$, $F_c = ${fmt(fCrit, 3)}$.<br>` +
               `Medias: $\\bar{x}_1 = ${fmt(anova.means[0], 2)}$, $\\bar{x}_2 = ${fmt(anova.means[1], 2)}$, $\\bar{x}_3 = ${fmt(anova.means[2], 2)}$.<br>` +
               `$MC_{\\text{trat}} = \\dfrac{${fmt(anova.ssTrat, 2)}}{2} = ${fmt(anova.msTrat, 2)}$ y $MC_{\\text{error}} = \\dfrac{${fmt(anova.ssErr, 2)}}{12} = ${fmt(anova.msErr, 2)}$.<br>` +
               `$F = \\dfrac{${fmt(anova.msTrat, 2)}}{${fmt(anova.msErr, 2)}} = \\boxed{${fmt(anova.F, 2)}}$. ` +
               (rechaza ? `Como $F > ${fmt(fCrit, 3)}$, <strong>se rechaza $H_0$</strong>: hay diferencia significativa entre métodos.` : `Como $F \\le ${fmt(fCrit, 3)}$, <strong>NO se rechaza $H_0$</strong>: los tres métodos son estadísticamente equivalentes.`)
        };
      }
    },

    // 12. Cálculo de F y decisión a partir de sumas de cuadrados de tabla ANOVA
    {
      id: 'anova_tabla_resumen',
      cat: 'ANOVA (Prueba F)',
      tag: 'tag-anova',
      generate() {
        const k = randChoice([3, 4]);
        const gl1 = k - 1;
        const gl2 = k === 3 ? randChoice([12, 15, 18]) : randChoice([12, 16, 20]);
        const N = gl2 + k;
        const alphaKey = randChoice(['0.05', '0.01']);
        const fCrit = F_CRIT[gl1][gl2][alphaKey];

        const rechaza = randChoice([true, false]);
        const msErr = randInt(8, 24);
        const targetF = rechaza ? fCrit + 1.2 + secureRandom() * 2.0 : 0.6 + secureRandom() * (fCrit - 1.3);
        const msTrat = round(targetF * msErr, 2);
        const ssTrat = round(msTrat * gl1, 2);
        const ssErr = round(msErr * gl2, 2);
        const F = (ssTrat / gl1) / (ssErr / gl2);
        const actualRechaza = F > fCrit;

        const correctOpt = actualRechaza
          ? `$F = ${fmt(F, 2)}$ ($F_c = ${fmt(fCrit, 3)}$); <strong>se rechaza $H_0$</strong>.`
          : `$F = ${fmt(F, 2)}$ ($F_c = ${fmt(fCrit, 3)}$); <strong>NO se rechaza $H_0$</strong>.`;

        const wrongDec = actualRechaza
          ? `$F = ${fmt(F, 2)}$ ($F_c = ${fmt(fCrit, 3)}$); <strong>NO se rechaza $H_0$</strong>.`
          : `$F = ${fmt(F, 2)}$ ($F_c = ${fmt(fCrit, 3)}$); <strong>se rechaza $H_0$</strong>.`;

        const opts = ensureDistinctOptions(correctOpt, [
          wrongDec,
          `$F = ${fmt(ssTrat / ssErr, 2)}$ ($F_c = ${fmt(fCrit, 3)}$); <strong>NO se rechaza $H_0$</strong>.`,
          `$F = ${fmt(1 / F, 2)}$ ($F_c = ${fmt(fCrit, 3)}$); <strong>NO se rechaza $H_0$</strong>.`,
          `$F = ${fmt(F + 1.85, 2)}$ ($F_c = ${fmt(fCrit, 3)}$); <strong>se rechaza $H_0$</strong>.`
        ]);

        return {
          q: `En un análisis ANOVA de un factor con $k = ${k}$ tratamientos y $N = ${N}$ observaciones totales, se obtuvo $SC_{\\text{trat}} = ${fmt(ssTrat, 2)}$ y $SC_{\\text{error}} = ${fmt(ssErr, 2)}$. Calcula el estadístico $F$ y toma la decisión al nivel $\\alpha = ${alphaKey}$.`,
          opts,
          exp: `Grados de libertad: $gl_1 = k - 1 = ${gl1}$ y $gl_2 = N - k = ${gl2}$ ($F_c = ${fmt(fCrit, 3)}$).<br>` +
               `$MC_{\\text{trat}} = \\dfrac{${fmt(ssTrat, 2)}}{${gl1}} = ${fmt(ssTrat / gl1, 2)}$ y $MC_{\\text{error}} = \\dfrac{${fmt(ssErr, 2)}}{${gl2}} = ${fmt(ssErr / gl2, 2)}$.<br>` +
               `$F = \\dfrac{${fmt(ssTrat / gl1, 2)}}{${fmt(ssErr / gl2, 2)}} = \\boxed{${fmt(F, 2)}}$. ` +
               (actualRechaza ? `Como $F > ${fmt(fCrit, 3)}$, <strong>se rechaza $H_0$</strong>.` : `Como $F \\le ${fmt(fCrit, 3)}$, <strong>NO se rechaza $H_0$</strong>.`)
        };
      }
    },

    // 13. Grados de libertad y valor crítico F en ANOVA
    {
      id: 'anova_grados_libertad',
      cat: 'ANOVA (Prueba F)',
      tag: 'tag-anova',
      generate() {
        const k = randChoice([3, 4]);
        const gl1 = k - 1;
        const gl2 = k === 3 ? randChoice([9, 11, 12, 15, 18]) : randChoice([12, 16, 20]);
        const N = gl2 + k;
        const alphaKey = randChoice(['0.05', '0.01']);
        const fCrit = F_CRIT[gl1][gl2][alphaKey];
        const fAlt = F_CRIT[gl1][gl2][alphaKey === '0.05' ? '0.01' : '0.05'];

        return {
          q: `En un experimento ANOVA de un factor que compara $k = ${k}$ tratamientos con un total de $N = ${N}$ observaciones y significancia $\\alpha = ${alphaKey}$, ¿cuáles son los grados de libertad $(gl_1,\\, gl_2)$ y el valor crítico $F_c$?`,
          opts: [
            `$gl_1 = ${gl1}$, $gl_2 = ${gl2}$, $F_c = ${fmt(fCrit, 3)}$`,
            `$gl_1 = ${k}$, $gl_2 = ${N - 1}$, $F_c = ${fmt(fCrit, 3)}$`,
            `$gl_1 = ${gl1}$, $gl_2 = ${gl2}$, $F_c = ${fmt(fAlt, 3)}$`,
            `$gl_1 = ${gl2}$, $gl_2 = ${gl1}$, $F_c = ${fmt(fCrit, 3)}$`
          ],
          exp: `En ANOVA de un factor: $gl_1 = k - 1 = ${k} - 1 = ${gl1}$ (numerador/tratamientos) y $gl_2 = N - k = ${N} - ${k} = ${gl2}$ (denominador/error).<br>` +
               `Buscando en la tabla $F$ para $\\alpha = ${alphaKey}$ con $(${gl1},\\,${gl2})$ obtenemos $\\boxed{F_c = ${fmt(fCrit, 3)}}$.`
        };
      }
    },

    // 14. Planteamiento correcto de hipótesis H0 y H1
    {
      id: 'concepto_planteamiento',
      cat: 'Planteamiento y Concepto',
      tag: 'tag-concepto',
      generate() {
        const sc = randChoice([
          {
            txt: 'Un gerente desea verificar si la cantidad media de pintura por lata <strong>difiere</strong> de $1$ galón.',
            ok: '$H_0: \\mu = 1$ vs $H_1: \\mu \\neq 1$ (prueba bilateral / dos colas).',
            w: [
              '$H_0: \\mu \\neq 1$ vs $H_1: \\mu = 1$ (prueba bilateral).',
              '$H_0: \\mu \\le 1$ vs $H_1: \\mu > 1$ (cola derecha).',
              '$H_0: \\mu \\ge 1$ vs $H_1: \\mu < 1$ (cola izquierda).'
            ],
            exp: 'La igualdad siempre va en $H_0$. La palabra "difiere" indica prueba bilateral: $H_0: \\mu = 1$ vs $H_1: \\mu \\neq 1$.'
          },
          {
            txt: 'Un restaurante afirma entregar $90\\%$ de órdenes a tiempo, y un auditor quiere probar si <strong>menos del $90\\%$</strong> cumple.',
            ok: '$H_0: p \\ge 0.90$ vs $H_1: p < 0.90$ (prueba unilateral izquierda).',
            w: [
              '$H_0: p < 0.90$ vs $H_1: p \\ge 0.90$ (prueba unilateral izquierda).',
              '$H_0: p = 0.90$ vs $H_1: p \\neq 0.90$ (prueba bilateral).',
              '$H_0: p \\le 0.90$ vs $H_1: p > 0.90$ (prueba unilateral derecha).'
            ],
            exp: 'La afirmación a probar ("menos del 90%") va en la hipótesis alternativa $H_1: p < 0.90$, generando una prueba de cola izquierda.'
          },
          {
            txt: 'Una empresa compara simultáneamente el rendimiento medio de <strong>cuatro</strong> métodos distintos de capacitación.',
            ok: '$H_0: \\mu_1 = \\mu_2 = \\mu_3 = \\mu_4$ vs $H_1$: al menos una media difiere (ANOVA $F$).',
            w: [
              '$H_0: \\mu_1 \\neq \\mu_2 \\neq \\mu_3 \\neq \\mu_4$ vs $H_1: \\mu_1 = \\mu_2 = \\mu_3 = \\mu_4$.',
              '$H_0: \\mu_1 < \\mu_2 < \\mu_3 < \\mu_4$ vs $H_1: \\mu_1 > \\mu_4$.',
              '$H_0: p_1 = 0.25$ vs $H_1: p_1 \\neq 0.25$ (prueba $Z$ de proporción).'
            ],
            exp: 'Para comparar $k \\ge 3$ medias poblacionales se usa ANOVA: $H_0$ plantea igualdad de todas las medias y $H_1$ que al menos una es diferente.'
          }
        ]);
        return {
          q: `¿Cuál es el planteamiento correcto de hipótesis para el siguiente problema?<br><em>${sc.txt}</em>`,
          opts: [sc.ok, ...sc.w],
          exp: sc.exp
        };
      }
    },

    // 15. Elección correcta del estadístico de prueba (Z media, t media, Z proporción, F ANOVA)
    {
      id: 'concepto_estadistico',
      cat: 'Planteamiento y Concepto',
      tag: 'tag-concepto',
      generate() {
        const sc = randChoice([
          {
            desc: 'Probar si la proporción de clientes que prefieren una marca supera el $20\\%$ usando $n = 80$ entrevistados.',
            ok: 'Prueba $Z$ para una proporción: $Z = \\dfrac{\\hat{p} - p_0}{\\sqrt{p_0(1-p_0)/n}}$.',
            w: [
              'Prueba $t$ de Student con $gl = 79$ porque $\\sigma$ es desconocida.',
              'Prueba $F$ de ANOVA de un factor porque hay dos resultados posibles.',
              'Prueba $Z$ de proporción usando $\\hat{p}(1-\\hat{p})$ en lugar de $p_0(1-p_0)$.'
            ],
            exp: 'En pruebas de hipótesis para una proporción se asume $H_0$ verdadera, por lo que el denominador usa $p_0(1-p_0)$: $Z = \\dfrac{\\hat{p}-p_0}{\\sqrt{p_0(1-p_0)/n}}$.'
          },
          {
            desc: 'Probar si el tiempo medio de entrega es menor a $15$ min en una población normal con $n = 18$, $\\bar{x} = 13.9$ y $s = 2.1$.',
            ok: 'Prueba $t$ de Student ($gl = 17$) unilateral izquierda.',
            w: [
              'Prueba $Z$ normal estándar porque la población es normal.',
              'Prueba $t$ de Student ($gl = 18$) bilateral.',
              'Prueba $F$ de ANOVA con $gl_1 = 1$, $gl_2 = 17$.'
            ],
            exp: 'Con $n = 18 < 30$ y $\\sigma$ desconocida en población normal corresponde la distribución $t$ con $gl = n - 1 = 17$, cola izquierda ("menor a").'
          },
          {
            desc: 'Evaluar si tres fertilizantes distintos producen el mismo rendimiento medio en parcelas agrícolas.',
            ok: 'ANOVA de un factor (distribución $F$ de Fisher, siempre de cola derecha).',
            w: [
              'Prueba $Z$ bilateral comparando el promedio global con cero.',
              'Prueba $t$ de Student de cola izquierda.',
              'Prueba $Z$ para una proporción con $p_0 = 1/3$.'
            ],
            exp: 'Al comparar $k = 3$ medias poblacionales simultáneamente se emplea ANOVA con el estadístico $F = MC_{\\text{trat}}/MC_{\\text{error}}$ (región de rechazo siempre en la cola derecha).'
          }
        ]);
        return {
          q: `¿Qué estadístico de prueba debes utilizar en la siguiente situación?<br><em>${sc.desc}</em>`,
          opts: [sc.ok, ...sc.w],
          exp: sc.exp
        };
      }
    },

    // 16. Errores Tipo I (alpha) y Tipo II (beta) y significado de la decisión
    {
      id: 'concepto_errores',
      cat: 'Planteamiento y Concepto',
      tag: 'tag-concepto',
      generate() {
        const alphaPct = randChoice([1, 5, 10]);
        const askType1 = randChoice([true, false]);
        if (askType1) {
          return {
            q: `En una prueba de hipótesis con nivel de significancia $\\alpha = ${alphaPct}\\%$, ¿qué representa exactamente el <strong>Error Tipo I</strong>?`,
            opts: [
              `Rechazar la hipótesis nula $H_0$ cuando en realidad $H_0$ es verdadera (riesgo máximo fijado en $${alphaPct}\\%$).`,
              `No rechazar la hipótesis nula $H_0$ cuando en realidad $H_0$ es falsa.`,
              `La probabilidad de que la hipótesis nula $H_0$ sea verdadera dado los datos.`,
              `El porcentaje de datos de la muestra que quedan fuera de la región crítica.`
            ],
            exp: `El <strong>Error Tipo I</strong> consiste en rechazar $H_0$ siendo verdadera (falso positivo), y su probabilidad máxima se controla mediante el nivel de significancia $\\alpha = ${alphaPct}\\%$.`
          };
        }
        return {
          q: `Al concluir una prueba de hipótesis al $\\alpha = ${alphaPct}\\%$, el estadístico de prueba <strong>NO</strong> cae en la región de rechazo. ¿Cuál es la interpretación estadísticamente correcta?`,
          opts: [
            `<strong>No se rechaza $H_0$</strong>: los datos muestrales no aportan evidencia suficiente contra $H_0$ al nivel del $${alphaPct}\\%$.`,
            `Se demuestra con $${100 - alphaPct}\\%$ de certeza matemática que $H_0$ es absolutamente verdadera.`,
            `Se acepta $H_1$ porque la diferencia muestral nunca es exactamente cero.`,
            `El experimento falló y debe cambiarse $\\alpha$ hasta lograr rechazar $H_0$.`
          ],
          exp: `En estadística inferencial, cuando el estadístico no cae en la zona crítica se concluye <strong>"no se rechaza $H_0$"</strong> (ausencia de evidencia suficiente en contra), sin afirmar que $H_0$ haya quedado demostrada con certeza absoluta.`
        };
      }
    }
  ];

  function generarConjunto(cantidad) {
    const count = Math.min(cantidad || 10, TEMPLATES.length);

    const byCat = {};
    TEMPLATES.forEach((tpl) => {
      if (!byCat[tpl.cat]) byCat[tpl.cat] = [];
      byCat[tpl.cat].push(tpl);
    });

    const chosen = [];
    const usedIds = new Set();
    const cats = secureShuffle(Object.keys(byCat));

    for (let i = 0; i < cats.length && chosen.length < count; i++) {
      const pick = randChoice(byCat[cats[i]]);
      chosen.push(pick);
      usedIds.add(pick.id);
    }

    const remaining = secureShuffle(TEMPLATES.filter((t) => !usedIds.has(t.id)));
    while (chosen.length < count && remaining.length > 0) {
      chosen.push(remaining.shift());
    }

    const ordered = secureShuffle(chosen);

    return ordered.map((tpl) => {
      const raw = tpl.generate();
      const tagged = raw.opts.map((text, idx) => ({ text, correct: idx === 0 }));
      const shuffled = secureShuffle(tagged);
      const ans = shuffled.findIndex((o) => o.correct);

      return {
        templateId: tpl.id,
        cat: tpl.cat,
        tag: tpl.tag,
        q: raw.q,
        opts: shuffled.map((o) => o.text),
        ans,
        exp: raw.exp
      };
    });
  }

  function generarSessionId() {
    const num = randInt(0, 999999);
    return '#' + String(num).padStart(6, '0');
  }

  const api = {
    Z_CRIT,
    T_CRIT,
    F_CRIT,
    TEMPLATES,
    computeAnova,
    generarConjunto,
    generarSessionId,
    secureRandom,
    secureShuffle
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else if (root) {
    root.HypothesisEngine = api;
  }

})(__engineScope);

const ServerEngine = __engineScope.HypothesisEngine;

// ---------------- Endpoints Web App ----------------
function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return jsonResponse({
    status: 'ok',
    service: 'Simulador de Pruebas de Hipótesis y ANOVA - Servidor Seguro',
    docenteEmail: CONFIG.DOCENTE_EMAIL
  });
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const body = JSON.parse(raw);
    if (body.action === 'start_exam') return jsonResponse(handleStartExam(body));
    if (body.action === 'submit_exam') return jsonResponse(handleSubmitExam(body));
    return jsonResponse({ error: 'Acción no reconocida.' });
  } catch (err) {
    return jsonResponse({ error: err && err.message ? err.message : String(err) });
  }
}

function handleStartExam(body) {
  const nombre = String(body.nombre || '').trim().slice(0, 60);
  const apellido = String(body.apellido || '').trim().slice(0, 60);
  const email = String(body.email || '').trim().slice(0, 100);
  const paralelo = String(body.paralelo || '').trim().slice(0, 40);

  if (nombre.length < 2 || apellido.length < 2) {
    throw new Error('Nombre y apellido son obligatorios.');
  }

  const generated = ServerEngine.generarConjunto(CONFIG.EXAM_QUESTION_COUNT);
  const sesion = ServerEngine.generarSessionId();
  const examToken = Utilities.getUuid().replace(/-/g, '') + '-' + Date.now();
  const durationSeconds = CONFIG.EXAM_DURATION_MINUTES * 60;
  const startedAt = Date.now();
  const expiresAt = startedAt + durationSeconds * 1000;

  const sessionRecord = {
    examToken: examToken,
    sesion: sesion,
    nombre: nombre,
    apellido: apellido,
    email: email,
    paralelo: paralelo,
    startedAt: startedAt,
    expiresAt: expiresAt,
    items: generated
  };

  CacheService.getScriptCache().put('ph_exam_' + examToken, JSON.stringify(sessionRecord), 7200);

  const publicQuestions = generated.map(function (item) {
    return { cat: item.cat, tag: item.tag, q: item.q, opts: item.opts };
  });

  return {
    examToken: examToken,
    sesion: sesion,
    durationSeconds: durationSeconds,
    expiresAt: expiresAt,
    questions: publicQuestions
  };
}

function handleSubmitExam(body) {
  const examToken = String(body.examToken || '').trim();
  const answers = Array.isArray(body.answers) ? body.answers : [];
  const tabSwitches = Math.max(0, Number(body.tabSwitches) || 0);
  const porTiempoAgotado = Boolean(body.porTiempoAgotado);

  if (!examToken) throw new Error('Token de examen inválido.');

  const cache = CacheService.getScriptCache();
  const rawSession = cache.get('ph_exam_' + examToken);
  if (!rawSession) {
    throw new Error('La sesión del examen expiró o ya fue enviada anteriormente.');
  }
  cache.remove('ph_exam_' + examToken);

  const session = JSON.parse(rawSession);
  const letters = ['A', 'B', 'C', 'D'];
  let correctas = 0;

  const review = session.items.map(function (ex, idx) {
    const sel = typeof answers[idx] === 'number' ? answers[idx] : -1;
    const ok = sel === ex.ans;
    if (ok) correctas++;
    return {
      numero: idx + 1,
      categoria: ex.cat,
      q: ex.q,
      opts: ex.opts,
      sel: sel,
      ans: ex.ans,
      exp: ex.exp,
      pregunta: latexATextoPlano(ex.q),
      respuestaEstudiante: (sel >= 0 && sel < ex.opts.length)
        ? (letters[sel] + ') ' + latexATextoPlano(ex.opts[sel]))
        : 'Sin responder',
      respuestaCorrecta: letters[ex.ans] + ') ' + latexATextoPlano(ex.opts[ex.ans]),
      correcta: ok
    };
  });

  const total = session.items.length;
  const nota = Math.round((correctas / total) * 100);
  const aprobado = nota >= CONFIG.PASSING_SCORE_PERCENT;
  const estado = aprobado ? 'APROBADO' : 'REPROBADO';

  const maxSec = CONFIG.EXAM_DURATION_MINUTES * 60;
  const elapsedSec = Math.min(maxSec, Math.max(1, Math.round((Date.now() - session.startedAt) / 1000)));
  const tiempoEmpleado = Math.floor(elapsedSec / 60) + ' min ' + String(elapsedSec % 60).padStart(2, '0') + ' s';
  const fecha = Utilities.formatDate(new Date(), 'America/Guayaquil', 'dd/MM/yyyy HH:mm');
  const nombreCompleto = session.nombre + ' ' + session.apellido;

  const detalleTexto = review.map(function (d) {
    return d.numero + '. [' + (d.correcta ? 'OK' : 'X') + '] (' + d.categoria + ') ' + d.pregunta +
      '\n   Respondido: ' + d.respuestaEstudiante +
      '\n   Correcta:   ' + d.respuestaCorrecta;
  }).join('\n');

  const asunto = 'Informe Prueba de Hipótesis y ANOVA - ' + nombreCompleto + ' (' + nota + '%)';
  const cuerpoPlano = [
    'INFORME DE EXAMEN FINAL - PRUEBAS DE HIPÓTESIS Y ANOVA',
    '====================================================',
    'Estudiante:           ' + nombreCompleto,
    session.paralelo ? ('Paralelo / Curso:     ' + session.paralelo) : null,
    session.email ? ('Correo estudiante:    ' + session.email) : null,
    'Calificación:         ' + nota + '% (' + correctas + ' de ' + total + ' correctas)',
    'Estado:               ' + estado,
    'Tiempo empleado:      ' + tiempoEmpleado + (porTiempoAgotado ? ' (tiempo agotado)' : ''),
    'Cambios de pestaña:   ' + tabSwitches,
    'ID de sesión:         ' + session.sesion,
    'Fecha y hora:         ' + fecha,
    '',
    'Se adjunta el informe oficial en PDF compilado con LaTeX.'
  ].filter(Boolean).join('\n');

  // 1. Guardar en Google Sheets
  try {
    saveResultToSheet({
      fecha: fecha,
      sesion: session.sesion,
      nombre: session.nombre,
      apellido: session.apellido,
      paralelo: session.paralelo,
      email: session.email,
      nota: nota,
      correctas: correctas + '/' + total,
      estado: estado,
      tiempoEmpleado: tiempoEmpleado,
      tabSwitches: tabSwitches,
      detalleTexto: detalleTexto
    });
  } catch (sheetErr) {
    Logger.log('Error guardando en Sheets: ' + sheetErr);
  }

  // 2. Generar PDF en LaTeX real (con respaldo automático) y enviar correo
  let emailSent = false;
  let emailError = '';
  let pdfMethod = 'none';
  try {
    const safeName = (session.nombre + '_' + session.apellido)
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '') || 'Estudiante';
    const safeSes = String(session.sesion || '').replace(/[^a-zA-Z0-9]/g, '');
    const pdfFilename = 'Informe_PH_' + safeName + '_' + safeSes + '.pdf';

    const reportModel = {
      nombreCompleto: nombreCompleto,
      paralelo: session.paralelo,
      emailEstudiante: session.email,
      nota: nota,
      correctas: correctas,
      total: total,
      estado: estado,
      aprobado: aprobado,
      tiempoEmpleado: tiempoEmpleado,
      porTiempoAgotado: porTiempoAgotado,
      tabSwitches: tabSwitches,
      sesion: session.sesion,
      fecha: fecha,
      review: review
    };

    const pdfResult = generateExamPdfAttachment(reportModel, pdfFilename);
    pdfMethod = pdfResult.method;
    const htmlBody = buildHtmlEmail(reportModel, Boolean(pdfResult.blob));

    const mailOptions = {
      to: CONFIG.DOCENTE_EMAIL,
      subject: asunto,
      body: cuerpoPlano,
      htmlBody: htmlBody,
      name: 'Simulador de Pruebas de Hipótesis'
    };
    if (session.email) mailOptions.replyTo = session.email;
    if (pdfResult.blob) mailOptions.attachments = [pdfResult.blob];

    MailApp.sendEmail(mailOptions);
    emailSent = true;
  } catch (mailErr) {
    emailError = mailErr && mailErr.message ? mailErr.message : String(mailErr);
  }

  return {
    nombre: session.nombre,
    apellido: session.apellido,
    nombreCompleto: nombreCompleto,
    paralelo: session.paralelo,
    emailEstudiante: session.email,
    correctas: correctas,
    total: total,
    nota: nota,
    aprobado: aprobado,
    estado: estado,
    tiempoEmpleado: tiempoEmpleado,
    tabSwitches: tabSwitches,
    sesion: session.sesion,
    fecha: fecha,
    asunto: asunto,
    cuerpoPlano: cuerpoPlano,
    emailSent: emailSent,
    emailError: emailError,
    pdfMethod: pdfMethod,
    review: review
  };
}

function getOrCreateSpreadsheet() {
  const props = PropertiesService.getScriptProperties();
  let ssId = CONFIG.SPREADSHEET_ID || props.getProperty('AUTO_PH_SPREADSHEET_ID');
  let ss = null;
  if (ssId) {
    try { ss = SpreadsheetApp.openById(ssId); } catch (_) { ss = null; }
  }
  if (!ss) {
    ss = SpreadsheetApp.create(CONFIG.SPREADSHEET_NAME);
    props.setProperty('AUTO_PH_SPREADSHEET_ID', ss.getId());
  }
  let sheet = ss.getSheetByName('Resultados_Examenes');
  if (!sheet) {
    sheet = ss.getSheets()[0];
    sheet.setName('Resultados_Examenes');
    sheet.appendRow([
      'Fecha y Hora', 'Sesión', 'Nombre', 'Apellido', 'Paralelo',
      'Correo Estudiante', 'Nota (%)', 'Correctas', 'Estado',
      'Tiempo Empleado', 'Cambios de Pestaña', 'Detalle de Respuestas'
    ]);
    sheet.getRange(1, 1, 1, 12).setFontWeight('bold').setBackground('#1e1b4b').setFontColor('#ffffff');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function saveResultToSheet(row) {
  const sheet = getOrCreateSpreadsheet();
  sheet.appendRow([
    row.fecha, row.sesion, row.nombre, row.apellido, row.paralelo,
    row.email, row.nota, row.correctas, row.estado,
    row.tiempoEmpleado, row.tabSwitches, row.detalleTexto
  ]);
}

function esc(str) {
  return String(str || '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ---------------- Generador de PDF en LaTeX Real (con soporte de tablas ANOVA) ----------------
function escapeLatexText(str) {
  return String(str || '')
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/([#$%&_{}])/g, '\\$1')
    .replace(/\^/g, '\\textasciicircum{}')
    .replace(/~/g, '\\textasciitilde{}');
}

function htmlTableToLatex(tableHtml) {
  const ths = [];
  const headMatch = tableHtml.match(/<thead>([\s\S]*?)<\/thead>/i);
  if (headMatch) {
    headMatch[1].replace(/<th[^>]*>([\s\S]*?)<\/th>/gi, function (_, inner) {
      ths.push('\\textbf{' + escapeLatexText(inner.replace(/<[^>]+>/g, '').trim()) + '}');
    });
  }
  const bodyRows = [];
  const bodyMatch = tableHtml.match(/<tbody>([\s\S]*?)<\/tbody>/i);
  if (bodyMatch) {
    bodyMatch[1].replace(/<tr[^>]*>([\s\S]*?)<\/tr>/gi, function (_, rowHtml) {
      const cells = [];
      rowHtml.replace(/<td[^>]*>([\s\S]*?)<\/td>/gi, function (_, cell) {
        const clean = cell.replace(/&mdash;/gi, '---').replace(/<[^>]+>/g, '').trim();
        cells.push(clean === '---' ? '---' : escapeLatexText(clean));
      });
      if (cells.length) bodyRows.push(cells.join(' & ') + ' \\\\');
    });
  }
  const cols = ths.length || 3;
  const colSpec = Array(cols + 1).join('c');
  return ' \\newline\\smallskip\\hspace*{1.2cm}\\begin{tabular}{' + colSpec + '}\\toprule ' +
    ths.join(' & ') + ' \\\\ \\midrule ' +
    bodyRows.join(' ') + ' \\bottomrule\\end{tabular}\\smallskip\\newline ';
}

function formatTextSegmentToLatex(seg) {
  let s = String(seg || '');
  const tokens = [];
  s = s.replace(/<table[\s\S]*?<\/table>/gi, function (tbl) {
    tokens.push(htmlTableToLatex(tbl));
    return '@@TOK' + (tokens.length - 1) + '@@';
  });
  s = s.replace(/<br\s*\/?>/gi, function () {
    tokens.push(' \\newline ');
    return '@@TOK' + (tokens.length - 1) + '@@';
  });
  s = s.replace(/<strong>([\s\S]*?)<\/strong>/gi, function (_, inner) {
    tokens.push('\\textbf{' + escapeLatexText(inner) + '}');
    return '@@TOK' + (tokens.length - 1) + '@@';
  });
  s = s.replace(/<em>([\s\S]*?)<\/em>/gi, function (_, inner) {
    tokens.push('\\textit{' + escapeLatexText(inner) + '}');
    return '@@TOK' + (tokens.length - 1) + '@@';
  });
  s = s.replace(/<[^>]+>/g, '');
  s = escapeLatexText(s);
  for (let pass = 0; pass < 4 && /@@TOK\d+@@/.test(s); pass++) {
    s = s.replace(/@@TOK(\d+)@@/g, function (_, idx) {
      return tokens[Number(idx)] || '';
    });
  }
  return s;
}

function formatMixedToLatex(str) {
  // Primero protegemos <strong> que puedan contener $...$ internamente (ej. <strong>se rechaza $H_0$</strong>)
  const pre = String(str || '').replace(/<strong>([\s\S]*?)<\/strong>/gi, function (_, inner) {
    if (inner.indexOf('$') !== -1) {
      return inner; // Evita romper el split por $; la claridad ya está en el texto
    }
    return '<strong>' + inner + '</strong>';
  });
  const parts = pre.split('$');
  let out = '';
  for (let i = 0; i < parts.length; i++) {
    if (i % 2 === 0) out += formatTextSegmentToLatex(parts[i]);
    else out += '$' + parts[i] + '$';
  }
  return out;
}

function buildLatexDocument(d) {
  const letters = ['A', 'B', 'C', 'D'];
  const statusColor = d.aprobado ? 'okgreen' : 'errred';

  const questionsTex = d.review.map(function (r) {
    const badge = r.correcta
      ? '\\textcolor{okgreen}{\\textbf{$\\checkmark$ Correcta}}'
      : '\\textcolor{errred}{\\textbf{$\\times$ Incorrecta}}';
    const borderCol = r.correcta ? 'okgreen' : 'errred';
    const bgCol = r.correcta ? 'okbg' : 'errbg';

    const stuLatex = (r.sel >= 0 && r.opts && r.opts[r.sel])
      ? ('\\textbf{' + letters[r.sel] + ')} ' + formatMixedToLatex(r.opts[r.sel]))
      : '\\textit{Sin responder}';
    const corrLatex = (r.opts && r.opts[r.ans])
      ? ('\\textbf{' + letters[r.ans] + ')} ' + formatMixedToLatex(r.opts[r.ans]))
      : escapeLatexText(r.respuestaCorrecta);

    return [
      '\\needspace{7\\baselineskip}',
      '\\noindent\\colorbox{' + bgCol + '}{\\parbox{\\dimexpr\\textwidth-2\\fboxsep\\relax}{%',
      '  \\textbf{Pregunta ' + r.numero + '} \\hfill \\textcolor{muted}{\\small ' + escapeLatexText(r.categoria) + '} \\quad ' + badge,
      '}}\\par\\vspace{4pt}',
      '\\noindent\\begin{tabular}{!{\\color{' + borderCol + '}\\vrule width 2.5pt}p{\\dimexpr\\textwidth-14pt\\relax}}',
      '\\textbf{Ejercicio:} ' + formatMixedToLatex(r.q) + ' \\\\[8pt]',
      '\\textbf{Respuesta del estudiante:} ' + stuLatex + ' \\\\[8pt]',
      (!r.correcta ? ('\\textbf{Respuesta correcta:} ' + corrLatex + ' \\\\[8pt]') : ''),
      '{\\small\\color{slate}\\textbf{Procedimiento:} ' + formatMixedToLatex(r.exp) + '}',
      '\\end{tabular}\\par\\vspace{10pt}'
    ].filter(Boolean).join('\n');
  }).join('\n\n');

  const summaryRows = [
    '\\rowcolor{cardbg}\\textbf{Estudiante:} & ' + escapeLatexText(d.nombreCompleto) + ' \\\\',
    d.paralelo ? ('\\textbf{Paralelo / Curso:} & ' + escapeLatexText(d.paralelo) + ' \\\\') : null,
    d.emailEstudiante ? ('\\textbf{Correo estudiante:} & ' + escapeLatexText(d.emailEstudiante) + ' \\\\') : null,
    '\\rowcolor{cardbg}\\textbf{Calificación:} & \\textcolor{' + statusColor + '}{\\large\\textbf{' + d.nota + '\\%}} (' + d.correctas + ' de ' + d.total + ' correctas) --- \\textcolor{' + statusColor + '}{\\textbf{' + escapeLatexText(d.estado) + '}} \\\\',
    '\\textbf{Tiempo empleado:} & ' + escapeLatexText(d.tiempoEmpleado + (d.porTiempoAgotado ? ' (tiempo agotado)' : '')) + ' \\\\',
    '\\rowcolor{cardbg}\\textbf{Cambios de pestaña:} & ' + d.tabSwitches + ' \\\\'
  ].filter(Boolean).join('\n');

  return [
    '\\documentclass[11pt,a4paper]{article}',
    '\\usepackage[utf8]{inputenc}',
    '\\usepackage[T1]{fontenc}',
    '\\usepackage{lmodern}',
    '\\usepackage[margin=1.8cm, top=2.1cm, bottom=2.1cm]{geometry}',
    '\\usepackage{amsmath, amssymb}',
    '\\usepackage[table]{xcolor}',
    '\\usepackage{booktabs, fancyhdr, needspace}',
    '',
    '\\definecolor{indigodark}{HTML}{1E1B4B}',
    '\\definecolor{slate}{HTML}{334155}',
    '\\definecolor{muted}{HTML}{64748B}',
    '\\definecolor{okgreen}{HTML}{047857}',
    '\\definecolor{okbg}{HTML}{ECFDF5}',
    '\\definecolor{errred}{HTML}{B91C1C}',
    '\\definecolor{errbg}{HTML}{FEF2F2}',
    '\\definecolor{cardbg}{HTML}{F8F9FC}',
    '\\definecolor{linegray}{HTML}{CBD5E1}',
    '',
    '\\pagestyle{fancy}',
    '\\fancyhf{}',
    '\\lhead{\\small\\color{muted}Simulador de Pruebas de Hipótesis y ANOVA --- Estadística Inferencial}',
    '\\rhead{\\small\\color{muted}Sesión ' + escapeLatexText(d.sesion) + '}',
    '\\cfoot{\\small\\color{muted}Página \\thepage}',
    '\\renewcommand{\\headrulewidth}{0.4pt}',
    '\\setlength{\\parindent}{0pt}',
    '',
    '\\begin{document}',
    '',
    '\\noindent\\colorbox{indigodark}{\\parbox{\\dimexpr\\textwidth-2\\fboxsep\\relax}{%',
    '  \\vspace{6pt}',
    '  {\\color{white}\\Large\\textbf{Informe de Examen Final --- Pruebas de Hipótesis y ANOVA}}\\\\[3pt]',
    '  {\\color{linegray}\\small Estadística Inferencial $\\cdot$ Sesión ' + escapeLatexText(d.sesion) + ' $\\cdot$ ' + escapeLatexText(d.fecha) + '}',
    '  \\vspace{6pt}',
    '}}\\par\\vspace{12pt}',
    '',
    '\\noindent\\renewcommand{\\arraystretch}{1.35}',
    '\\begin{tabular}{p{4.3cm}p{12.1cm}}',
    '\\toprule',
    summaryRows,
    '\\bottomrule',
    '\\end{tabular}\\par\\vspace{14pt}',
    '',
    '{\\large\\bfseries\\color{indigodark}Detalle de Ejercicios y Procedimientos}',
    '\\vspace{6pt}',
    '\\hrule',
    '\\vspace{10pt}',
    '',
    questionsTex,
    '',
    '\\end{document}'
  ].join('\n');
}

function generateExamPdfAttachment(d, pdfFilename) {
  try {
    const texSource = buildLatexDocument(d);
    const resp = UrlFetchApp.fetch('https://latex.ytotech.com/builds/sync', {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({
        compiler: 'pdflatex',
        resources: [{ main: true, content: texSource }]
      }),
      muteHttpExceptions: true
    });
    const code = resp.getResponseCode();
    if (code >= 200 && code < 300) {
      const bytes = resp.getContent();
      if (bytes && bytes.length > 100 && bytes[0] === 37 && bytes[1] === 80 && bytes[2] === 68 && bytes[3] === 70) {
        return {
          blob: resp.getBlob().setName(pdfFilename).setContentType('application/pdf'),
          method: 'pdflatex'
        };
      }
    }
  } catch (texErr) {
    Logger.log('Aviso pdflatex remoto, usando respaldo PDF HTML: ' + texErr);
  }

  try {
    const pdfHtml = buildVisualPdfHtml(d);
    const pdfBlob = Utilities.newBlob(pdfHtml, 'text/html', pdfFilename.replace(/\.pdf$/i, '.html'))
      .getAs('application/pdf')
      .setName(pdfFilename);
    return { blob: pdfBlob, method: 'html_pdf_fallback' };
  } catch (pdfErr) {
    Logger.log('Error generando PDF respaldo: ' + pdfErr);
    return { blob: null, method: 'none' };
  }
}

// ---------------- Renderizador Visual HTML para Correo y PDF Respaldo ----------------
function parseLatexToVisualHtml(tex) {
  let i = 0;
  function readGroup() {
    while (i < tex.length && tex[i] === ' ') i++;
    if (tex[i] === '{') {
      i++;
      let depth = 1, start = i;
      while (i < tex.length && depth > 0) {
        if (tex[i] === '{') depth++;
        else if (tex[i] === '}') depth--;
        i++;
      }
      return tex.slice(start, i - 1);
    }
    if (tex[i] === '\\') {
      const start = i++;
      while (i < tex.length && /[a-zA-Z]/.test(tex[i])) i++;
      return tex.slice(start, i);
    }
    return tex[i++] || '';
  }

  let out = '';
  while (i < tex.length) {
    const ch = tex[i];
    if (ch === '\\') {
      i++;
      if (tex[i] === '%' || tex[i] === '$' || tex[i] === ';' || tex[i] === ',') {
        out += (tex[i] === ';' || tex[i] === ',') ? '&nbsp;' : esc(tex[i]);
        i++;
        continue;
      }
      let cmd = '';
      while (i < tex.length && /[a-zA-Z]/.test(tex[i])) cmd += tex[i++];
      if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac') {
        const num = readGroup();
        const den = readGroup();
        out += '<table cellpadding="0" cellspacing="0" style="display:inline-table;vertical-align:middle;margin:0 3px;border-collapse:collapse;line-height:1.15;">' +
          '<tr><td style="text-align:center;border-bottom:1.2px solid #0f172a;padding:0 4px 2px;font-size:0.9em;">' + parseLatexToVisualHtml(num) + '</td></tr>' +
          '<tr><td style="text-align:center;padding:2px 4px 0;font-size:0.9em;">' + parseLatexToVisualHtml(den) + '</td></tr>' +
          '</table>';
      } else if (cmd === 'sqrt') {
        const body = readGroup();
        out += '<span style="white-space:nowrap;">&radic;<span style="border-top:1.2px solid #0f172a;padding:1px 3px 0 2px;display:inline-block;">' + parseLatexToVisualHtml(body) + '</span></span>';
      } else if (cmd === 'boxed') {
        out += '<span style="border:1.3px solid #0f172a;padding:2px 6px;border-radius:4px;display:inline-block;background:#ffffff;">' + parseLatexToVisualHtml(readGroup()) + '</span>';
      } else if (cmd === 'bar') {
        out += '<span style="border-top:1.2px solid currentColor;padding-top:1px;">' + parseLatexToVisualHtml(readGroup()) + '</span>';
      } else if (cmd === 'hat') {
        out += esc(readGroup()) + '&#770;';
      } else if (cmd === 'text') {
        out += '<span style="font-style:normal;">' + esc(readGroup()) + '</span>';
      } else if (cmd === 'cdot') { out += ' &middot; ';
      } else if (cmd === 'pm') { out += ' &plusmn; ';
      } else if (cmd === 'mu') { out += '&mu;';
      } else if (cmd === 'sigma') { out += '&sigma;';
      } else if (cmd === 'alpha') { out += '&alpha;';
      } else if (cmd === 'ge') { out += ' &ge; ';
      } else if (cmd === 'le') { out += ' &le; ';
      } else if (cmd === 'neq') { out += ' &ne; ';
      } else if (cmd === 'Rightarrow') { out += ' &rArr; ';
      } else if (cmd === 'left' || cmd === 'right') {
        // omit
      } else if (cmd) {
        out += esc(cmd);
      }
    } else if (ch === '^') {
      i++;
      out += '<sup style="font-size:0.74em;">' + parseLatexToVisualHtml(readGroup()) + '</sup>';
    } else if (ch === '_') {
      i++;
      out += '<sub style="font-size:0.74em;">' + parseLatexToVisualHtml(readGroup()) + '</sub>';
    } else if (ch === '{' || ch === '}') {
      i++;
    } else {
      out += esc(ch);
      i++;
    }
  }
  return out;
}

function styleEmailDataTable(tbl) {
  return tbl
    .replace(/<table[^>]*>/gi, '<table style="border-collapse:collapse;margin:10px 0;font-size:12.5px;width:auto;min-width:260px;">')
    .replace(/<th[^>]*>/gi, '<th style="background:#312e81;color:#ffffff;padding:6px 12px;border:1px solid #312e81;text-align:center;">')
    .replace(/<td[^>]*>/gi, '<td style="padding:5px 12px;border:1px solid #cbd5e1;text-align:center;font-family:monospace;">');
}

function renderMixedMathHtml(text) {
  const pre = String(text || '').replace(/<strong>([\s\S]*?)<\/strong>/gi, function (_, inner) {
    return inner.indexOf('$') !== -1 ? inner : ('<strong>' + inner + '</strong>');
  });
  const parts = pre.split('$');
  let out = '';
  for (let i = 0; i < parts.length; i++) {
    if (i % 2 === 0) {
      let seg = parts[i];
      const tokens = [];
      seg = seg.replace(/<table[\s\S]*?<\/table>/gi, function (tbl) { tokens.push(styleEmailDataTable(tbl)); return '@@T' + (tokens.length - 1) + '@@'; });
      seg = seg.replace(/<br\s*\/?>/gi, function () { tokens.push('<br>'); return '@@T' + (tokens.length - 1) + '@@'; });
      seg = seg.replace(/<strong>([\s\S]*?)<\/strong>/gi, function (_, inner) { tokens.push('<strong>' + esc(inner) + '</strong>'); return '@@T' + (tokens.length - 1) + '@@'; });
      seg = seg.replace(/<em>([\s\S]*?)<\/em>/gi, function (_, inner) { tokens.push('<em>' + esc(inner) + '</em>'); return '@@T' + (tokens.length - 1) + '@@'; });
      seg = esc(seg);
      for (let pass = 0; pass < 4 && /@@T\d+@@/.test(seg); pass++) {
        seg = seg.replace(/@@T(\d+)@@/g, function (_, idx) { return tokens[Number(idx)] || ''; });
      }
      out += seg;
    } else {
      out += '<span style="font-family:Cambria Math,Georgia,Times New Roman,serif;font-size:1.05em;color:#111827;">' +
        parseLatexToVisualHtml(parts[i]) + '</span>';
    }
  }
  return out;
}

function buildQuestionCardsHtml(d) {
  const letters = ['A', 'B', 'C', 'D'];
  return d.review.map(function (r) {
    const borderCol = r.correcta ? '#059669' : '#dc2626';
    const headBg = r.correcta ? '#ecfdf5' : '#fef2f2';
    const badgeText = r.correcta ? '&#10003; Correcta' : '&#10005; Incorrecta';

    const stuHtml = (r.sel >= 0 && r.opts && r.opts[r.sel])
      ? ('<strong>' + letters[r.sel] + ')</strong> ' + renderMixedMathHtml(r.opts[r.sel]))
      : '<em style="color:#64748b;">Sin responder</em>';
    const corrHtml = (r.opts && r.opts[r.ans])
      ? ('<strong>' + letters[r.ans] + ')</strong> ' + renderMixedMathHtml(r.opts[r.ans]))
      : esc(r.respuestaCorrecta);

    return '<div style="border:1px solid #e5e7eb;border-left:4px solid ' + borderCol + ';border-radius:8px;margin-bottom:14px;overflow:hidden;page-break-inside:avoid;">' +
      '<div style="background:' + headBg + ';padding:8px 14px;border-bottom:1px solid #e5e7eb;font-size:13px;">' +
      '<strong style="color:#111827;">Pregunta ' + r.numero + '</strong>' +
      '<span style="color:#6b7280;margin-left:8px;">&middot; ' + esc(r.categoria) + '</span>' +
      '<span style="float:right;font-weight:700;color:' + borderCol + ';">' + badgeText + '</span>' +
      '</div>' +
      '<div style="padding:12px 14px;background:#ffffff;font-size:13.5px;line-height:1.7;">' +
      '<div style="margin-bottom:8px;"><strong style="color:#374151;">Ejercicio:</strong> ' + renderMixedMathHtml(r.q) + '</div>' +
      '<div style="margin-bottom:6px;"><strong style="color:#374151;">Respondido:</strong> ' + stuHtml + '</div>' +
      (!r.correcta ? ('<div style="margin-bottom:6px;"><strong style="color:#047857;">Respuesta correcta:</strong> ' + corrHtml + '</div>') : '') +
      '<div style="margin-top:8px;padding-top:8px;border-top:1px dashed #cbd5e1;font-size:12.5px;color:#4b5563;">' +
      '<strong>Procedimiento:</strong> ' + renderMixedMathHtml(r.exp) +
      '</div></div></div>';
  }).join('');
}

function buildVisualPdfHtml(d) {
  const badgeColor = d.aprobado ? '#047857' : '#b91c1c';
  return '<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><style>body{font-family:Helvetica,Arial,sans-serif;color:#111827;margin:0;padding:18px 22px;font-size:13px;}</style></head><body>' +
    '<div style="background:#1e1b4b;color:#ffffff;padding:18px 22px;border-radius:8px;margin-bottom:16px;">' +
    '<div style="font-size:19px;font-weight:700;">Informe de Examen Final &middot; Pruebas de Hip&oacute;tesis y ANOVA</div>' +
    '<div style="font-size:12px;opacity:0.85;margin-top:4px;">Estad&iacute;stica Inferencial &middot; Sesi&oacute;n ' + esc(d.sesion) + ' &middot; ' + esc(d.fecha) + '</div>' +
    '</div>' +
    '<table style="width:100%;border-collapse:collapse;margin-bottom:18px;font-size:13px;border:1px solid #e5e7eb;">' +
    '<tr style="background:#f8f9fc;"><td style="padding:8px 12px;color:#4b5563;width:180px;"><strong>Estudiante:</strong></td><td style="padding:8px 12px;">' + esc(d.nombreCompleto) + '</td></tr>' +
    (d.paralelo ? '<tr><td style="padding:8px 12px;color:#4b5563;"><strong>Paralelo / Curso:</strong></td><td style="padding:8px 12px;">' + esc(d.paralelo) + '</td></tr>' : '') +
    (d.emailEstudiante ? '<tr style="background:#f8f9fc;"><td style="padding:8px 12px;color:#4b5563;"><strong>Correo estudiante:</strong></td><td style="padding:8px 12px;">' + esc(d.emailEstudiante) + '</td></tr>' : '') +
    '<tr><td style="padding:8px 12px;color:#4b5563;"><strong>Calificaci&oacute;n:</strong></td><td style="padding:8px 12px;"><strong style="font-size:16px;color:' + badgeColor + ';">' + d.nota + '%</strong> (' + d.correctas + ' de ' + d.total + ' correctas) &mdash; <strong style="color:' + badgeColor + ';">' + esc(d.estado) + '</strong></td></tr>' +
    '<tr style="background:#f8f9fc;"><td style="padding:8px 12px;color:#4b5563;"><strong>Tiempo empleado:</strong></td><td style="padding:8px 12px;">' + esc(d.tiempoEmpleado) + (d.porTiempoAgotado ? ' (tiempo agotado)' : '') + '</td></tr>' +
    '<tr><td style="padding:8px 12px;color:#4b5563;"><strong>Cambios de pesta&ntilde;a:</strong></td><td style="padding:8px 12px;">' + d.tabSwitches + '</td></tr>' +
    '</table>' +
    '<h3 style="margin:0 0 12px;font-size:15px;color:#1e1b4b;">Detalle de ejercicios y procedimientos</h3>' +
    buildQuestionCardsHtml(d) +
    '</body></html>';
}

function buildHtmlEmail(d, hasPdfAttachment) {
  const badgeColor = d.aprobado ? '#047857' : '#b91c1c';
  const badgeBg = d.aprobado ? '#ecfdf5' : '#fef2f2';

  return '<div style="font-family:Segoe UI,Helvetica,Arial,sans-serif;max-width:720px;margin:0 auto;color:#111827;background:#f5f5f9;padding:16px;">' +
    '<div style="background:#1e1b4b;color:#ffffff;padding:22px 26px;border-radius:12px 12px 0 0;">' +
    '<h2 style="margin:0;font-size:20px;font-weight:700;">Informe de Examen Final &middot; Pruebas de Hip&oacute;tesis y ANOVA</h2>' +
    '<p style="margin:5px 0 0;opacity:0.85;font-size:13px;">Estad&iacute;stica Inferencial &middot; Sesi&oacute;n ' + esc(d.sesion) + ' &middot; ' + esc(d.fecha) + '</p>' +
    '</div>' +
    '<div style="border:1px solid #e5e7eb;border-top:none;padding:22px 26px;border-radius:0 0 12px 12px;background:#ffffff;">' +
    '<div style="background:' + badgeBg + ';border:1px solid ' + badgeColor + ';border-radius:10px;padding:14px 18px;margin-bottom:18px;">' +
    '<div style="font-size:13px;color:#4b5563;margin-bottom:2px;">Resultado obtenido por <strong>' + esc(d.nombreCompleto) + '</strong></div>' +
    '<div style="font-size:24px;font-weight:800;color:' + badgeColor + ';">' + d.nota + '% <span style="font-size:15px;font-weight:600;">(' + d.correctas + ' de ' + d.total + ' correctas &mdash; ' + esc(d.estado) + ')</span></div>' +
    '</div>' +
    '<table style="width:100%;border-collapse:collapse;margin-bottom:18px;font-size:13.5px;">' +
    '<tr><td style="padding:6px 0;color:#4b5563;width:170px;"><strong>Estudiante:</strong></td><td>' + esc(d.nombreCompleto) + '</td></tr>' +
    (d.paralelo ? '<tr><td style="padding:6px 0;color:#4b5563;"><strong>Paralelo / Curso:</strong></td><td>' + esc(d.paralelo) + '</td></tr>' : '') +
    (d.emailEstudiante ? '<tr><td style="padding:6px 0;color:#4b5563;"><strong>Correo estudiante:</strong></td><td>' + esc(d.emailEstudiante) + '</td></tr>' : '') +
    '<tr><td style="padding:6px 0;color:#4b5563;"><strong>Tiempo empleado:</strong></td><td>' + esc(d.tiempoEmpleado) + (d.porTiempoAgotado ? ' (tiempo agotado)' : '') + '</td></tr>' +
    '<tr><td style="padding:6px 0;color:#4b5563;"><strong>Cambios de pesta&ntilde;a:</strong></td><td>' + d.tabSwitches + '</td></tr>' +
    '</table>' +
    (hasPdfAttachment
      ? '<div style="background:#eef2ff;border:1px solid #c7d2fe;color:#312e81;border-radius:8px;padding:10px 14px;font-size:13px;margin-bottom:20px;">' +
        '<strong>&#128206; PDF en LaTeX adjunto:</strong> Abre el archivo PDF adjunto en este correo para ver o imprimir el informe oficial con tipograf&iacute;a matem&aacute;tica y tablas ANOVA profesionales.' +
        '</div>'
      : '') +
    '<h3 style="margin:0 0 12px;font-size:15px;color:#1e1b4b;border-bottom:2px solid #e5e7eb;padding-bottom:6px;">Detalle de preguntas y procedimientos</h3>' +
    buildQuestionCardsHtml(d) +
    '</div></div>';
}

function latexATextoPlano(texto) {
  let s = String(texto).replace(/<table[\s\S]*?<\/table>/gi, ' [Tabla de datos ANOVA] ');
  s = s.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '');
  s = s.replace(/\$\$/g, '').replace(/\\\$/g, '$').replace(/\$/g, '');
  s = s.replace(/\\left/g, '').replace(/\\right/g, '').replace(/\\;/g, ' ').replace(/\\,/g, ' ');
  s = s.replace(/\\cdot/g, ' * ').replace(/\\pm/g, ' +- ');
  s = s.replace(/\\bar\{x\}/g, 'x_barra').replace(/\\hat\{p\}/g, 'p_hat');
  s = s.replace(/\\mu/g, 'mu').replace(/\\sigma/g, 'sigma').replace(/\\alpha/g, 'alpha');
  s = s.replace(/\\ge/g, '>=').replace(/\\le/g, '<=').replace(/\\neq/g, '!=').replace(/\\Rightarrow/g, '=>').replace(/\\%/g, '%');
  return s.replace(/\\[dt]?frac\{([^}]+)\}\{([^}]+)\}/g, '($1)/($2)')
    .replace(/\\sqrt\{([^}]+)\}/g, 'sqrt($1)')
    .replace(/\\boxed\{([^}]+)\}/g, '$1')
    .replace(/\\text\{([^}]+)\}/g, '$1')
    .replace(/\{/g, '(').replace(/\}/g, ')').replace(/\s+/g, ' ').trim();
}
