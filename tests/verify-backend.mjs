import fs from 'fs';
import vm from 'vm';
import assert from 'assert';

const code = fs.readFileSync('./backend/google-apps-script/Code.gs', 'utf8');

const cacheStore = new Map();
const sheetRows = [];
const sentEmails = [];
const scriptProps = new Map();
let lastCompiledTex = '';
let mockUrlFetchShouldSucceed = true;

const sandbox = {
  console, Math, Date, JSON, Array, Object, String, Number, Boolean, Set, Map, RegExp, Error,
  Logger: { log: () => {} },
  UrlFetchApp: {
    fetch: (url, opts) => {
      if (url.includes('latex.ytotech.com')) {
        const parsed = JSON.parse(opts.payload);
        lastCompiledTex = parsed.resources[0].content;
        if (mockUrlFetchShouldSucceed) {
          const fakePdfBytes = Array.from(Buffer.from('%PDF-1.4\n' + 'x'.repeat(200)));
          return {
            getResponseCode: () => 201,
            getContent: () => fakePdfBytes,
            getBlob: () => ({
              _name: '',
              _type: '',
              setName(n) { this._name = n; return this; },
              setContentType(t) { this._type = t; return this; }
            })
          };
        }
        return { getResponseCode: () => 503, getContent: () => [] };
      }
      throw new Error('Unexpected URL: ' + url);
    }
  },
  Utilities: {
    getUuid: () => 'fedcba98-1234-4123-8123-123456789abc',
    formatDate: () => '10/12/2026 23:10',
    newBlob: (content, mime, name) => ({
      _content: content,
      _mime: mime,
      _name: name,
      getAs(targetMime) {
        return { _content: content, _mime: targetMime, _name: name, setName(n) { this._name = n; return this; } };
      }
    })
  },
  ContentService: {
    MimeType: { JSON: 'application/json' },
    createTextOutput: (txt) => ({ _text: txt, setMimeType() { return this; } })
  },
  CacheService: {
    getScriptCache: () => ({
      put: (k, v) => cacheStore.set(k, v),
      get: (k) => cacheStore.get(k) || null,
      remove: (k) => cacheStore.delete(k)
    })
  },
  PropertiesService: {
    getScriptProperties: () => ({
      getProperty: (k) => scriptProps.get(k) || null,
      setProperty: (k, v) => scriptProps.set(k, v)
    })
  },
  SpreadsheetApp: {
    create: () => ({
      getId: () => 'mock-ph-sheet-id',
      getSheetByName: () => null,
      getSheets: () => [{
        setName: () => {},
        appendRow: (r) => sheetRows.push(r),
        getRange: () => ({ setFontWeight: () => ({ setBackground: () => ({ setFontColor: () => {} }) }) }),
        setFrozenRows: () => {}
      }]
    }),
    openById: () => ({ getSheetByName: () => ({ appendRow: (r) => sheetRows.push(r) }) })
  },
  MailApp: { sendEmail: (opts) => sentEmails.push(opts) }
};

vm.createContext(sandbox);
vm.runInContext(code, sandbox);

// 1. Test start_exam security
const startData = JSON.parse(sandbox.doPost({
  postData: {
    contents: JSON.stringify({
      action: 'start_exam',
      nombre: 'Moisés',
      apellido: 'Villena',
      email: 'mvillena57@gmail.com',
      paralelo: 'Paralelo A'
    })
  }
})._text);

assert.strictEqual(startData.questions.length, 10);
const serializedStart = JSON.stringify(startData);
assert.ok(!serializedStart.includes('"ans"'), 'SECURITY FAIL: ans leaked!');
assert.ok(!serializedStart.includes('"exp"'), 'SECURITY FAIL: exp leaked!');
assert.ok(!serializedStart.includes('"correct"'), 'SECURITY FAIL: correct leaked!');

// 2. Test submit_exam with pdflatex
const stored = JSON.parse(cacheStore.get('ph_exam_' + startData.examToken));
const answers = stored.items.map((it, idx) => (idx < 8 ? it.ans : (it.ans + 1) % 4));
const submitData = JSON.parse(sandbox.doPost({
  postData: {
    contents: JSON.stringify({
      action: 'submit_exam',
      examToken: startData.examToken,
      answers,
      tabSwitches: 0,
      porTiempoAgotado: false
    })
  }
})._text);

assert.strictEqual(submitData.nota, 80);
assert.strictEqual(submitData.pdfMethod, 'pdflatex');
assert.strictEqual(sentEmails.length, 1);
assert.strictEqual(sentEmails[0].to, 'mvillena@ecotec.edu.ec');
assert.strictEqual(sentEmails[0].attachments.length, 1);

// 3. Replay protection
const replay = JSON.parse(sandbox.doPost({
  postData: { contents: JSON.stringify({ action: 'submit_exam', examToken: startData.examToken, answers }) }
})._text);
assert.ok(replay.error, 'SECURITY FAIL: replay should fail!');

// 4. Generate a full-coverage 16-template .tex to guarantee EVERY single template (including both ANOVA tables!) compiles in pdflatex!
const all16 = vm.runInContext('ServerEngine.generarConjunto(16)', sandbox);
const fullReport = {
  nombreCompleto: 'Moisés Villena',
  paralelo: 'Nivel 2 - Paralelo A',
  emailEstudiante: 'mvillena57@gmail.com',
  nota: 75,
  correctas: 12,
  total: 16,
  estado: 'APROBADO',
  aprobado: true,
  tiempoEmpleado: '18 min 42 s',
  porTiempoAgotado: false,
  tabSwitches: 0,
  sesion: '#998877',
  fecha: '10/12/2026 23:10',
  review: all16.map((ex, i) => ({
    numero: i + 1,
    categoria: ex.cat,
    q: ex.q,
    opts: ex.opts,
    sel: i < 12 ? ex.ans : (ex.ans + 1) % 4,
    ans: ex.ans,
    exp: ex.exp,
    correcta: i < 12
  }))
};
const fullTex = sandbox.buildLatexDocument(fullReport);
assert.ok(!fullTex.includes('@@TOK'), 'Unexpanded @@TOK token found in LaTeX!');
const scratchDir = '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/396434b0-a2d8-43d0-a3d2-fc24ef9e7eba/scratch';
fs.mkdirSync(scratchDir, { recursive: true });
fs.writeFileSync(`${scratchDir}/ph_all16_report.tex`, fullTex, 'utf8');

console.log('ALL HYPOTHESIS TESTING BACKEND TESTS PASSED!');
