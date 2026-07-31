/**
 * =========================================================================
 * 🧑‍✈️ PANEL DEL PILOTO - CÓDIGO DEFINITIVO CORREGIDO (VERSIÓN FINAL)
 * =========================================================================
 *
 * MEJORAS Y CORRECCIONES REALIZADAS:
 * 1. COMPARACIÓN ROBUSTA DE CREDENCIALES:
 *    Tanto el usuario como la contraseña ingresados, así como los valores extraídos
 *    de la hoja de cálculo, se convierten explícitamente a String y se limpian de
 *    espacios en blanco (usando .trim()). Esto evita errores de tipo (por ejemplo,
 *    si la contraseña o el usuario son puramente numéricos y se comparan mediante '===')
 *    y descarta espacios invisibles accidentales.
 *
 * 2. CORRECCIÓN DE SEGURIDAD Y CONCURRENCIA (GRAVE):
 *    Se reemplazó 'PropertiesService.getScriptProperties()' por 'PropertiesService.getUserProperties()'.
 *    - El uso de Script Properties es global a nivel de script. Si el piloto 'A' iniciaba sesión,
 *      sobrescribía la sesión de cualquier otro piloto ('B', 'C', etc.) activo en ese momento.
 *    - Al cambiar a User Properties, cada usuario mantiene su propia sesión independiente y segura,
 *      evitando que un piloto acceda a la sesión de otro.
 *
 * 3. CONTROL DE TIPOS ADICIONAL EN LAS HOJAS:
 *    Se añadieron protecciones para que los valores nulos, no definidos o numéricos
 *    se manejen adecuadamente sin arrojar excepciones de ejecución.
 */

const PILOTO_CONFIG = {
  HOJA_USUARIOS: 'Usuarios',
  HOJA_CENTROS: 'CentrosCultivo',
  HOJA_PLANIFICACION: 'PlanificacionDiaria',
  HOJA_BITACORA: 'BitacoraJornadas'
};

// ============================================
// 1. AUTENTICACIÓN (CORREGIDA Y SEGURA)
// ============================================

function loginPiloto(usuario, contraseña) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(PILOTO_CONFIG.HOJA_USUARIOS);
  if (!sheet) return null;

  var data = sheet.getDataRange().getValues();
  if (data.length <= 1) return null;

  // Normalizar credenciales ingresadas por el usuario para evitar fallas por tipo o espacios
  var inputUser = String(usuario || '').trim();
  var inputPass = String(contraseña || '').trim();

  for (var i = 1; i < data.length; i++) {
    // Normalizar credenciales leídas de la hoja de cálculo
    var user = String(data[i][1] || '').trim();
    var pass = String(data[i][2] || '').trim();
    var rol = String(data[i][3] || '').trim();
    var teamId = data[i][4];
    var activo = String(data[i][5] || '').trim();

    if (user === inputUser && pass === inputPass) {
      if (activo !== 'SI') return null;
      if (rol === 'Piloto' || rol === 'Team Leader') {
        var sessionData = {
          usuario: user,
          rol: rol,
          teamId: teamId,
          userId: i,
          loginTime: new Date().getTime()
        };
        // CORRECCIÓN CRUCIAL: Usar getUserProperties en lugar de getScriptProperties
        // para evitar conflictos de concurrencia entre diferentes usuarios.
        PropertiesService.getUserProperties().setProperty('sesionPiloto', JSON.stringify(sessionData));
        return sessionData;
      }
    }
  }
  return null;
}

function logoutPiloto() {
  PropertiesService.getUserProperties().deleteProperty('sesionPiloto');
  return true;
}

function getPilotoActual() {
  var sessionJson = PropertiesService.getUserProperties().getProperty('sesionPiloto');
  if (!sessionJson) return null;
  try {
    var sessionData = JSON.parse(sessionJson);
    if ((new Date().getTime() - sessionData.loginTime) / 1000 > 3600) {
      PropertiesService.getUserProperties().deleteProperty('sesionPiloto');
      return null;
    }
    return sessionData;
  } catch (e) { return null; }
}

function isPilotoLoggedIn() { return getPilotoActual() !== null; }

// ============================================
// 2. CENTROS DEL PILOTO
// ============================================

function getCentrosPiloto() {
  if (!isPilotoLoggedIn()) throw new Error('No autorizado');
  var piloto = getPilotoActual();

  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(PILOTO_CONFIG.HOJA_CENTROS);
  if (!sheet) return [];

  var data = sheet.getDataRange().getValues();
  if (data.length <= 1) return [];

  var rows = data.slice(1);
  var resultado = [];

  for (var i = 0; i < rows.length; i++) {
    if (rows[i][1] == piloto.teamId && rows[i][6] === 'Activo') {
      resultado.push({
        id: rows[i][0],
        nombre: rows[i][2],
        empresa: rows[i][3]
      });
    }
  }
  return resultado;
}

// ============================================
// 3. PLANIFICACIÓN DEL DÍA
// ============================================

function getPlanificacionPiloto(centroId) {
  if (!isPilotoLoggedIn()) throw new Error('No autorizado');

  var hoy = new Date();
  var fechaHoy = formatDatePiloto(hoy);

  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(PILOTO_CONFIG.HOJA_PLANIFICACION);
  if (!sheet) return [];

  var data = sheet.getDataRange().getValues();
  if (data.length <= 1) return [];

  var rows = data.slice(1);
  var resultado = [];

  for (var i = 0; i < rows.length; i++) {
    if (rows[i][2] == centroId && rows[i][3] === fechaHoy) {
      resultado.push({
        id: rows[i][0],
        tarea: rows[i][1],
        piloto: rows[i][4],
        estado: rows[i][5] || 'Pendiente',
        completado: rows[i][6] || 0,
        justificacion: rows[i][7] || ''
      });
    }
  }
  return resultado;
}

// ============================================
// 4. GUARDAR AVANCE
// ============================================

function guardarAvancePiloto(tareaId, estado, completado, justificacion) {
  if (!isPilotoLoggedIn()) throw new Error('No autorizado');

  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(PILOTO_CONFIG.HOJA_PLANIFICACION);
  if (!sheet) return false;

  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (data[i][0] == tareaId) {
      sheet.getRange(i + 1, 5).setValue(estado);
      sheet.getRange(i + 1, 6).setValue(completado || 0);
      sheet.getRange(i + 1, 7).setValue(justificacion || '');
      return true;
    }
  }
  return false;
}

// ============================================
// 5. BITÁCORA
// ============================================

function guardarBitacora(centroId, fecha, jornada, inicio, fin, suspensiones) {
  if (!isPilotoLoggedIn()) throw new Error('No autorizado');

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(PILOTO_CONFIG.HOJA_BITACORA);
  if (!sheet) {
    sheet = ss.insertSheet(PILOTO_CONFIG.HOJA_BITACORA);
    sheet.getRange(1, 1, 1, 6).setValues([['CENTRO_ID', 'FECHA', 'JORNADA', 'INICIO', 'FIN', 'SUSPENSIONES']]);
    sheet.getRange(1, 1, 1, 6).setFontWeight('bold');
  }

  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (data[i][0] == centroId && data[i][1] === fecha && data[i][2] === jornada) {
      sheet.getRange(i + 1, 4).setValue(inicio || '');
      sheet.getRange(i + 1, 5).setValue(fin || '');
      sheet.getRange(i + 1, 6).setValue(suspensiones || '');
      return true;
    }
  }

  var ultimaFila = sheet.getLastRow();
  sheet.getRange(ultimaFila + 1, 1, 1, 6).setValues([[centroId, fecha, jornada, inicio || '', fin || '', suspensiones || '']]);
  return true;
}

function getBitacoraPiloto(centroId, fecha) {
  if (!isPilotoLoggedIn()) throw new Error('No autorizado');

  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(PILOTO_CONFIG.HOJA_BITACORA);
  if (!sheet) return { am: null, pm: null };

  var data = sheet.getDataRange().getValues();
  var resultado = { am: null, pm: null };

  for (var i = 1; i < data.length; i++) {
    if (data[i][0] == centroId && data[i][1] === fecha) {
      if (data[i][2] === 'AM') {
        resultado.am = { inicio: data[i][3], fin: data[i][4], suspensiones: data[i][5] };
      } else if (data[i][2] === 'PM') {
        resultado.pm = { inicio: data[i][3], fin: data[i][4], suspensiones: data[i][5] };
      }
    }
  }
  return resultado;
}

// ============================================
// 6. UTILIDADES
// ============================================

function formatDatePiloto(date) {
  var day = String(date.getDate()).padStart(2, '0');
  var month = String(date.getMonth() + 1).padStart(2, '0');
  var year = date.getFullYear();
  return day + '/' + month + '/' + year;
}
