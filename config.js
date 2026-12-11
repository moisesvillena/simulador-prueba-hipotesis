/**
 * Configuración del Simulador de Pruebas de Hipótesis y ANOVA
 * -----------------------------------------------------------
 * Para activar el MODO SEGURO (respuestas 100% ocultas del navegador / F12,
 * guardado automático en Google Sheets y envío de informe PDF en LaTeX al docente):
 *
 * 1. Despliega backend/google-apps-script/Code.gs en https://script.google.com
 *    como Aplicación web ("Ejecutar como: Yo", "Quién tiene acceso: Cualquier persona").
 * 2. Pega la URL terminada en /exec en `backendUrl` abajo.
 */
window.SIMULADOR_CONFIG = {
  // Correo institucional del docente que recibe el informe PDF en LaTeX
  docenteEmail: 'mvillena@ecotec.edu.ec',

  // Subtítulo institucional
  institucion: 'Estadística Inferencial · Pruebas de Hipótesis y ANOVA',

  // Tipo de backend: 'apps_script' | 'supabase'
  backendType: 'apps_script',

  // URL del servidor seguro (Google Apps Script Web App)
  backendUrl: 'https://script.google.com/macros/s/AKfycbwFyOFBIc3yqAO8Ufk2vkEgDziB6tZSQ86MNGmG_YNQyCAKvAR-UuLXtQ4yJ7iFQVCa/exec',

  // Solo necesario si backendType === 'supabase'
  supabaseAnonKey: '',

  // Parámetros del examen final
  examQuestionCount: 10,
  examDurationMinutes: 35,
  passingScorePercent: 60
};
