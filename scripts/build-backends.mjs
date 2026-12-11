import fs from 'fs';
import path from 'path';

const root = path.resolve(process.cwd());
const engineSource = fs.readFileSync(path.join(root, 'hypothesis-engine.js'), 'utf8');

const engineBody = engineSource
  .replace(/^[\s\S]*?\(function \(root\) \{[\s\S]*?'use strict';/, '')
  .replace(/\}\)\(typeof window !== 'undefined' \? window : globalThis\);\s*$/, '');

const appsScriptCode = `/**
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
${engineBody}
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
      '\\n   Respondido: ' + d.respuestaEstudiante +
      '\\n   Correcta:   ' + d.respuestaCorrecta;
  }).join('\\n');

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
  ].filter(Boolean).join('\\n');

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
      .normalize('NFD').replace(/[\\u0300-\\u036f]/g, '')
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
    .replace(/\\\\/g, '\\\\textbackslash{}')
    .replace(/([#$%&_{}])/g, '\\\\$1')
    .replace(/\\^/g, '\\\\textasciicircum{}')
    .replace(/~/g, '\\\\textasciitilde{}');
}

function htmlTableToLatex(tableHtml) {
  const ths = [];
  const headMatch = tableHtml.match(/<thead>([\\s\\S]*?)<\\/thead>/i);
  if (headMatch) {
    headMatch[1].replace(/<th[^>]*>([\\s\\S]*?)<\\/th>/gi, function (_, inner) {
      ths.push('\\\\textbf{' + escapeLatexText(inner.replace(/<[^>]+>/g, '').trim()) + '}');
    });
  }
  const bodyRows = [];
  const bodyMatch = tableHtml.match(/<tbody>([\\s\\S]*?)<\\/tbody>/i);
  if (bodyMatch) {
    bodyMatch[1].replace(/<tr[^>]*>([\\s\\S]*?)<\\/tr>/gi, function (_, rowHtml) {
      const cells = [];
      rowHtml.replace(/<td[^>]*>([\\s\\S]*?)<\\/td>/gi, function (_, cell) {
        const clean = cell.replace(/&mdash;/gi, '---').replace(/<[^>]+>/g, '').trim();
        cells.push(clean === '---' ? '---' : escapeLatexText(clean));
      });
      if (cells.length) bodyRows.push(cells.join(' & ') + ' \\\\\\\\');
    });
  }
  const cols = ths.length || 3;
  const colSpec = Array(cols + 1).join('c');
  return ' \\\\newline\\\\smallskip\\\\hspace*{1.2cm}\\\\begin{tabular}{' + colSpec + '}\\\\toprule ' +
    ths.join(' & ') + ' \\\\\\\\ \\\\midrule ' +
    bodyRows.join(' ') + ' \\\\bottomrule\\\\end{tabular}\\\\smallskip\\\\newline ';
}

function formatTextSegmentToLatex(seg) {
  let s = String(seg || '');
  const tokens = [];
  s = s.replace(/<table[\\s\\S]*?<\\/table>/gi, function (tbl) {
    tokens.push(htmlTableToLatex(tbl));
    return '@@TOK' + (tokens.length - 1) + '@@';
  });
  s = s.replace(/<br\\s*\\/?>/gi, function () {
    tokens.push(' \\\\newline ');
    return '@@TOK' + (tokens.length - 1) + '@@';
  });
  s = s.replace(/<strong>([\\s\\S]*?)<\\/strong>/gi, function (_, inner) {
    tokens.push('\\\\textbf{' + escapeLatexText(inner) + '}');
    return '@@TOK' + (tokens.length - 1) + '@@';
  });
  s = s.replace(/<em>([\\s\\S]*?)<\\/em>/gi, function (_, inner) {
    tokens.push('\\\\textit{' + escapeLatexText(inner) + '}');
    return '@@TOK' + (tokens.length - 1) + '@@';
  });
  s = s.replace(/<[^>]+>/g, '');
  s = escapeLatexText(s);
  for (let pass = 0; pass < 4 && /@@TOK\\d+@@/.test(s); pass++) {
    s = s.replace(/@@TOK(\\d+)@@/g, function (_, idx) {
      return tokens[Number(idx)] || '';
    });
  }
  return s;
}

function formatMixedToLatex(str) {
  // Primero protegemos <strong> que puedan contener $...$ internamente (ej. <strong>se rechaza $H_0$</strong>)
  const pre = String(str || '').replace(/<strong>([\\s\\S]*?)<\\/strong>/gi, function (_, inner) {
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
      ? '\\\\textcolor{okgreen}{\\\\textbf{$\\\\checkmark$ Correcta}}'
      : '\\\\textcolor{errred}{\\\\textbf{$\\\\times$ Incorrecta}}';
    const borderCol = r.correcta ? 'okgreen' : 'errred';
    const bgCol = r.correcta ? 'okbg' : 'errbg';

    const stuLatex = (r.sel >= 0 && r.opts && r.opts[r.sel])
      ? ('\\\\textbf{' + letters[r.sel] + ')} ' + formatMixedToLatex(r.opts[r.sel]))
      : '\\\\textit{Sin responder}';
    const corrLatex = (r.opts && r.opts[r.ans])
      ? ('\\\\textbf{' + letters[r.ans] + ')} ' + formatMixedToLatex(r.opts[r.ans]))
      : escapeLatexText(r.respuestaCorrecta);

    return [
      '\\\\needspace{7\\\\baselineskip}',
      '\\\\noindent\\\\colorbox{' + bgCol + '}{\\\\parbox{\\\\dimexpr\\\\textwidth-2\\\\fboxsep\\\\relax}{%',
      '  \\\\textbf{Pregunta ' + r.numero + '} \\\\hfill \\\\textcolor{muted}{\\\\small ' + escapeLatexText(r.categoria) + '} \\\\quad ' + badge,
      '}}\\\\par\\\\vspace{4pt}',
      '\\\\noindent\\\\begin{tabular}{!{\\\\color{' + borderCol + '}\\\\vrule width 2.5pt}p{\\\\dimexpr\\\\textwidth-14pt\\\\relax}}',
      '\\\\textbf{Ejercicio:} ' + formatMixedToLatex(r.q) + ' \\\\\\\\[8pt]',
      '\\\\textbf{Respuesta del estudiante:} ' + stuLatex + ' \\\\\\\\[8pt]',
      (!r.correcta ? ('\\\\textbf{Respuesta correcta:} ' + corrLatex + ' \\\\\\\\[8pt]') : ''),
      '{\\\\small\\\\color{slate}\\\\textbf{Procedimiento:} ' + formatMixedToLatex(r.exp) + '}',
      '\\\\end{tabular}\\\\par\\\\vspace{10pt}'
    ].filter(Boolean).join('\\n');
  }).join('\\n\\n');

  const summaryRows = [
    '\\\\rowcolor{cardbg}\\\\textbf{Estudiante:} & ' + escapeLatexText(d.nombreCompleto) + ' \\\\\\\\',
    d.paralelo ? ('\\\\textbf{Paralelo / Curso:} & ' + escapeLatexText(d.paralelo) + ' \\\\\\\\') : null,
    d.emailEstudiante ? ('\\\\textbf{Correo estudiante:} & ' + escapeLatexText(d.emailEstudiante) + ' \\\\\\\\') : null,
    '\\\\rowcolor{cardbg}\\\\textbf{Calificación:} & \\\\textcolor{' + statusColor + '}{\\\\large\\\\textbf{' + d.nota + '\\\\%}} (' + d.correctas + ' de ' + d.total + ' correctas) --- \\\\textcolor{' + statusColor + '}{\\\\textbf{' + escapeLatexText(d.estado) + '}} \\\\\\\\',
    '\\\\textbf{Tiempo empleado:} & ' + escapeLatexText(d.tiempoEmpleado + (d.porTiempoAgotado ? ' (tiempo agotado)' : '')) + ' \\\\\\\\',
    '\\\\rowcolor{cardbg}\\\\textbf{Cambios de pestaña:} & ' + d.tabSwitches + ' \\\\\\\\'
  ].filter(Boolean).join('\\n');

  return [
    '\\\\documentclass[11pt,a4paper]{article}',
    '\\\\usepackage[utf8]{inputenc}',
    '\\\\usepackage[T1]{fontenc}',
    '\\\\usepackage{lmodern}',
    '\\\\usepackage[margin=1.8cm, top=2.1cm, bottom=2.1cm]{geometry}',
    '\\\\usepackage{amsmath, amssymb}',
    '\\\\usepackage[table]{xcolor}',
    '\\\\usepackage{booktabs, fancyhdr, needspace}',
    '',
    '\\\\definecolor{indigodark}{HTML}{1E1B4B}',
    '\\\\definecolor{slate}{HTML}{334155}',
    '\\\\definecolor{muted}{HTML}{64748B}',
    '\\\\definecolor{okgreen}{HTML}{047857}',
    '\\\\definecolor{okbg}{HTML}{ECFDF5}',
    '\\\\definecolor{errred}{HTML}{B91C1C}',
    '\\\\definecolor{errbg}{HTML}{FEF2F2}',
    '\\\\definecolor{cardbg}{HTML}{F8F9FC}',
    '\\\\definecolor{linegray}{HTML}{CBD5E1}',
    '',
    '\\\\pagestyle{fancy}',
    '\\\\fancyhf{}',
    '\\\\lhead{\\\\small\\\\color{muted}Simulador de Pruebas de Hipótesis y ANOVA --- Estadística Inferencial}',
    '\\\\rhead{\\\\small\\\\color{muted}Sesión ' + escapeLatexText(d.sesion) + '}',
    '\\\\cfoot{\\\\small\\\\color{muted}Página \\\\thepage}',
    '\\\\renewcommand{\\\\headrulewidth}{0.4pt}',
    '\\\\setlength{\\\\parindent}{0pt}',
    '',
    '\\\\begin{document}',
    '',
    '\\\\noindent\\\\colorbox{indigodark}{\\\\parbox{\\\\dimexpr\\\\textwidth-2\\\\fboxsep\\\\relax}{%',
    '  \\\\vspace{6pt}',
    '  {\\\\color{white}\\\\Large\\\\textbf{Informe de Examen Final --- Pruebas de Hipótesis y ANOVA}}\\\\\\\\[3pt]',
    '  {\\\\color{linegray}\\\\small Estadística Inferencial $\\\\cdot$ Sesión ' + escapeLatexText(d.sesion) + ' $\\\\cdot$ ' + escapeLatexText(d.fecha) + '}',
    '  \\\\vspace{6pt}',
    '}}\\\\par\\\\vspace{12pt}',
    '',
    '\\\\noindent\\\\renewcommand{\\\\arraystretch}{1.35}',
    '\\\\begin{tabular}{p{4.3cm}p{12.1cm}}',
    '\\\\toprule',
    summaryRows,
    '\\\\bottomrule',
    '\\\\end{tabular}\\\\par\\\\vspace{14pt}',
    '',
    '{\\\\large\\\\bfseries\\\\color{indigodark}Detalle de Ejercicios y Procedimientos}',
    '\\\\vspace{6pt}',
    '\\\\hrule',
    '\\\\vspace{10pt}',
    '',
    questionsTex,
    '',
    '\\\\end{document}'
  ].join('\\n');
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
    const pdfBlob = Utilities.newBlob(pdfHtml, 'text/html', pdfFilename.replace(/\\.pdf$/i, '.html'))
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
    if (tex[i] === '\\\\') {
      const start = i++;
      while (i < tex.length && /[a-zA-Z]/.test(tex[i])) i++;
      return tex.slice(start, i);
    }
    return tex[i++] || '';
  }

  let out = '';
  while (i < tex.length) {
    const ch = tex[i];
    if (ch === '\\\\') {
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
  const pre = String(text || '').replace(/<strong>([\\s\\S]*?)<\\/strong>/gi, function (_, inner) {
    return inner.indexOf('$') !== -1 ? inner : ('<strong>' + inner + '</strong>');
  });
  const parts = pre.split('$');
  let out = '';
  for (let i = 0; i < parts.length; i++) {
    if (i % 2 === 0) {
      let seg = parts[i];
      const tokens = [];
      seg = seg.replace(/<table[\\s\\S]*?<\\/table>/gi, function (tbl) { tokens.push(styleEmailDataTable(tbl)); return '@@T' + (tokens.length - 1) + '@@'; });
      seg = seg.replace(/<br\\s*\\/?>/gi, function () { tokens.push('<br>'); return '@@T' + (tokens.length - 1) + '@@'; });
      seg = seg.replace(/<strong>([\\s\\S]*?)<\\/strong>/gi, function (_, inner) { tokens.push('<strong>' + esc(inner) + '</strong>'); return '@@T' + (tokens.length - 1) + '@@'; });
      seg = seg.replace(/<em>([\\s\\S]*?)<\\/em>/gi, function (_, inner) { tokens.push('<em>' + esc(inner) + '</em>'); return '@@T' + (tokens.length - 1) + '@@'; });
      seg = esc(seg);
      for (let pass = 0; pass < 4 && /@@T\\d+@@/.test(seg); pass++) {
        seg = seg.replace(/@@T(\\d+)@@/g, function (_, idx) { return tokens[Number(idx)] || ''; });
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
  let s = String(texto).replace(/<table[\\s\\S]*?<\\/table>/gi, ' [Tabla de datos ANOVA] ');
  s = s.replace(/<br\\s*\\/?>/gi, ' ').replace(/<[^>]+>/g, '');
  s = s.replace(/\\$\\$/g, '').replace(/\\\\\\$/g, '$').replace(/\\$/g, '');
  s = s.replace(/\\\\left/g, '').replace(/\\\\right/g, '').replace(/\\\\;/g, ' ').replace(/\\\\,/g, ' ');
  s = s.replace(/\\\\cdot/g, ' * ').replace(/\\\\pm/g, ' +- ');
  s = s.replace(/\\\\bar\\{x\\}/g, 'x_barra').replace(/\\\\hat\\{p\\}/g, 'p_hat');
  s = s.replace(/\\\\mu/g, 'mu').replace(/\\\\sigma/g, 'sigma').replace(/\\\\alpha/g, 'alpha');
  s = s.replace(/\\\\ge/g, '>=').replace(/\\\\le/g, '<=').replace(/\\\\neq/g, '!=').replace(/\\\\Rightarrow/g, '=>').replace(/\\\\%/g, '%');
  return s.replace(/\\\\[dt]?frac\\{([^}]+)\\}\\{([^}]+)\\}/g, '($1)/($2)')
    .replace(/\\\\sqrt\\{([^}]+)\\}/g, 'sqrt($1)')
    .replace(/\\\\boxed\\{([^}]+)\\}/g, '$1')
    .replace(/\\\\text\\{([^}]+)\\}/g, '$1')
    .replace(/\\{/g, '(').replace(/\\}/g, ')').replace(/\\s+/g, ' ').trim();
}
`;

fs.mkdirSync(path.join(root, 'backend/google-apps-script'), { recursive: true });
fs.writeFileSync(path.join(root, 'backend/google-apps-script/Code.gs'), appsScriptCode, 'utf8');
console.log('Generated backend/google-apps-script/Code.gs successfully!');
