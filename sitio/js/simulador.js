/* Simulador ciudadano de jubilación por vejez (IVM) — estimación referencial.
   Reglas y fuentes: sitio/data/simulador.js (generado desde datos/*.csv).
   Todos los montos se expresan en dólares del año base (2026), es decir, sin inflación. */
(function () {
  'use strict';
  var S = window.SIM, P = S.param;
  var BASE = P.anio_base, REF = P.inicio_reforma;
  var INF = P.inflacion / 100;
  var G_SBU = (1 + P.crecimiento_sbu / 100) / (1 + INF) - 1; // crecimiento real del SBU
  var CFBC = P.cfbc_base; // la canasta se mueve con la inflación: constante en dólares de 2026
  var ULT_TABLA = 2064, EDAD_MAX = 99;

  var ESC = [
    { id: 'actual', nombre: 'Normativa actual', color: 'var(--s-legal)' },
    { id: 'integral', nombre: 'Reforma integral', color: 'var(--s-reforma_integral)' },
    { id: 'urgente', nombre: 'Reforma urgente', color: 'var(--s-reforma_urgente)', aprox: true },
    { id: 'comision', nombre: 'Propuesta de la Comisión', color: 'var(--s-reforma_comision)' }
  ];

  // ---------- utilidades ----------
  function sbu(anio) { return P.sbu_base * Math.pow(1 + G_SBU, anio - BASE); }
  function tramo(lista, v) { // [[desde, hasta, valor]] con desde exclusivo salvo el primero
    for (var i = 0; i < lista.length; i++) {
      var t = lista[i];
      if ((i === 0 || v > t[0]) && (t[1] === null || v <= t[1])) return t[2];
    }
    return lista[lista.length - 1][2];
  }
  function tramoAnios(lista, n) { // [[desde, hasta, valor]] con años enteros
    for (var i = 0; i < lista.length; i++) if (n >= lista[i][0] && n <= lista[i][1]) return lista[i][2];
    return lista[lista.length - 1][2];
  }
  function tabla(obj, clave, min, max) { var k = Math.max(min, Math.min(max, clave)); return obj[k]; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  // ---------- requisitos de acceso (meses de aporte) ----------
  function reqActual(edad) {
    var r = [480];
    if (edad >= 60) r.push(360);
    if (edad >= 65) r.push(180);
    if (edad >= 70) r.push(120);
    return Math.min.apply(null, r);
  }
  function reqTabla(t, edad, anio) {
    if (edad < 55) return null;
    var fila = t[Math.min(edad, EDAD_MAX)];
    if (!fila) return null;
    var v = fila[Math.min(anio, ULT_TABLA)];
    return v === undefined ? null : v;
  }
  function reqComision(edad, anio) {
    if (edad < 60) return null;
    var fila = S.comision.meses[Math.min(edad, 70)];
    return fila[clamp(anio, 2028, 2038)];
  }
  // meses requeridos para jubilarse a esa edad en ese año (null = no es posible a esa edad)
  function requisito(esc, edad, anio) {
    if (esc === 'actual' || anio < REF) return reqActual(edad);
    if (esc === 'integral') return reqTabla(S.integral.meses, edad, anio);
    if (esc === 'urgente') return reqTabla(S.urgente.meses, edad, anio);
    return reqComision(edad, anio);
  }

  // ---------- monto de la pensión (mensual, dólares de 2026) ----------
  function pensionActual(sueldo, anios, anio) {
    var n = Math.floor(anios);
    var coef = tabla(S.vigente.coeficientes, n, 5, 40);
    var p = sueldo * coef, s = sbu(anio);
    var min = tramoAnios(S.vigente.minima_sbu, n) * s, max = tramoAnios(S.vigente.maxima_sbu, n) * s;
    return { monto: clamp(p, min, max), coef: coef, base: sueldo, tope: p > max ? 'máxima' : (p < min ? 'mínima' : '') };
  }
  // base de cálculo de las reformas IESS: incluye décimo tercero (1 sueldo) y décimo cuarto (1 SBU), dividido para 14
  function baseConDecimos(sueldo, anio) { return (13 * sueldo + sbu(anio)) / 14; }

  function pensionIntegral(sueldo, anios, edad, anio) {
    var bc = clamp(baseConDecimos(sueldo, anio), 0.25 * CFBC, 3 * CFBC);
    var ca = tabla(S.integral.coef_aportes, Math.floor(anios), 0, 50);
    var ce = tabla(S.integral.coef_edad, edad, 40, 90);
    var ci = tramo(S.integral.coef_ingreso, bc / CFBC);
    var sop = S.soporte[clamp(anio, 2024, 2100)];
    var cd = tramo(S.integral.coef_demografico.slice().reverse(), sop);
    var coef = Math.min(0.85, ca * ce * ci * cd + 0.5);
    var p = bc * coef;
    var min = (bc >= 0.5 * CFBC ? 0.25 : 0.15) * CFBC, max = 2.5 * CFBC;
    return { monto: clamp(p, min, max), coef: coef, base: bc, tope: p > max ? 'máxima' : (p < min ? 'mínima' : '') };
  }
  function pensionUrgente(sueldo, anios, edad, anio) {
    var bc = baseConDecimos(sueldo, anio);
    var ca = tabla(S.integral.coef_aportes, Math.floor(anios), 0, 50);
    var ce = tabla(S.integral.coef_edad, edad, 40, 90);
    var coef = Math.min(0.85, ca * ce + 0.5);
    var p = bc * coef, n = Math.floor(anios), s = sbu(anio);
    // el estudio no cambia los mínimos y máximos en este escenario: se mantienen los vigentes
    var min = tramoAnios(S.vigente.minima_sbu, n) * s, max = tramoAnios(S.vigente.maxima_sbu, n) * s;
    return { monto: clamp(p, min, max), coef: coef, base: bc, tope: p > max ? 'máxima' : (p < min ? 'mínima' : '') };
  }
  function pensionComision(sueldo, anios, edad, anio, sexo, aniosTrasReforma) {
    var ev = S.ev[sexo] || S.ev.T;
    var evj = ev[clamp(edad, 40, 100)], ev70 = ev[70];
    var tr = Math.min(P.comision_tr_max, (anios / evj) / (40 / ev70) * P.comision_tr_max);
    var basica = P.comision_basica_sbu * sbu(REF);               // 50 % del SBU de 2028, ajustada con inflación
    var max = P.comision_pension_max_2028 / Math.pow(1 + INF, REF - BASE);
    var nueva = Math.min(max, basica + tr * sueldo);
    var vieja = pensionActual(sueldo, anios, anio).monto;
    var w = anios > 0 ? clamp(aniosTrasReforma / anios, 0, 1) : 1; // promedio ponderado por años en cada esquema
    var p = (1 - w) * vieja + w * nueva;
    return { monto: p, coef: tr, base: sueldo, peso: w, basica: basica, tope: nueva >= max ? 'máxima' : '' };
  }

  // ---------- búsqueda del primer año en que cumple ----------
  function simula(d) {
    var credito = d.sexo === 'M' ? Math.min(d.hijos * P.meses_por_hijo, P.meses_hijos_max) : 0;
    var mesesHoy = Math.round(d.anios * 12);
    // derecho adquirido: si cumple las reglas actuales antes de la reforma, las conserva
    var adquirido = null;
    for (var y0 = BASE; y0 < REF; y0++) {
      var e0 = d.edad + (y0 - BASE), m0 = mesesHoy + (y0 - BASE) * 12;
      if (m0 >= reqActual(e0)) { adquirido = y0; break; }
    }
    return ESC.map(function (esc) {
      var desde = Math.max(BASE, d.desde || BASE), primero = null;
      for (var y = BASE; d.edad + (y - BASE) <= EDAD_MAX; y++) {
        var edad = d.edad + (y - BASE), meses = mesesHoy + (y - BASE) * 12;
        var reglas = (esc.id === 'actual' || adquirido !== null || y < REF) ? 'actual' : esc.id;
        var extra = reglas === 'integral' ? credito : 0;
        var req = requisito(reglas, edad, y);
        if (req === null || meses + extra < req) continue;
        var r = { anio: y, edad: edad, meses: meses, req: req, extra: extra, reglas: reglas };
        if (!primero) primero = r;
        if (y >= desde) { r.primero = primero; return calcula(esc, r, d, adquirido); }
      }
      return { esc: esc, ok: false, primero: primero };
    });
  }
  function calcula(esc, r, d, adquirido) {
    var anios = (r.meses + r.extra) / 12, p;
    if (r.reglas === 'actual') p = pensionActual(d.sueldo, anios, r.anio);
    else if (r.reglas === 'integral') p = pensionIntegral(d.sueldo, anios, r.edad, r.anio);
    else if (r.reglas === 'urgente') p = pensionUrgente(d.sueldo, anios, r.edad, r.anio);
    else p = pensionComision(d.sueldo, anios, r.edad, r.anio, d.sexo, Math.max(0, r.anio - REF));
    return { esc: esc, ok: true, r: r, p: p, adquirido: adquirido !== null && esc.id !== 'actual' };
  }

  // ---------- interfaz ----------
  var $ = function (id) { return document.getElementById(id); };
  var usd = function (v) { return 'USD ' + Math.round(v).toLocaleString('es-EC'); };
  var anosTxt = function (m) {
    var a = Math.floor(m / 12), r = Math.round(m - a * 12);
    if (r === 12) { a++; r = 0; }
    return a + (a === 1 ? ' año' : ' años') + (r ? ' y ' + r + (r === 1 ? ' mes' : ' meses') : '');
  };
  function lee() {
    var num = function (id) { var v = parseFloat(String($(id).value).replace(',', '.')); return isNaN(v) ? null : v; };
    return {
      sexo: document.querySelector('input[name=sexo]:checked').value,
      edad: Math.round(num('edad')), anios: num('anios'), sueldo: num('sueldo'),
      hijos: parseInt($('hijos').value, 10) || 0,
      desde: $('desde').value ? parseInt($('desde').value, 10) : null
    };
  }
  function valida(d) {
    if (d.edad === null || d.edad < 18 || d.edad > 90) return 'Ingrese una edad entre 18 y 90 años.';
    if (d.anios === null || d.anios < 0) return 'Ingrese los años que ha aportado (puede ser 0).';
    if (d.anios > d.edad - 15) return 'Los años de aporte no pueden superar los años transcurridos desde los 15 años de edad.';
    if (d.sueldo === null || d.sueldo <= 0) return 'Ingrese su sueldo promedio mensual.';
    return '';
  }
  function render() {
    var d = lee(), err = valida(d), out = $('resultado');
    $('hijos-fila').hidden = d.sexo !== 'M';
    if (err) { out.innerHTML = '<p class="sim-error" role="alert">' + err + '</p>'; return; }
    var res = simula(d);
    var cards = res.map(function (x) {
      var cab = '<div class="sim-esc"><i style="background:' + x.esc.color + '"></i>' + x.esc.nombre + (x.esc.aprox ? ' <span class="sim-aprox" title="El estudio no publica la tabla de requisitos de este escenario: es una aproximación">aprox.</span>' : '') + '</div>';
      if (!x.ok) return '<div class="card sim-card no" style="border-top-color:' + x.esc.color + '">' + cab + '<div class="sim-big">No alcanza</div><div class="sim-det">Con aportes continuos no cumpliría los requisitos antes de los ' + EDAD_MAX + ' años.</div></div>';
      return '<div class="card sim-card" style="border-top-color:' + x.esc.color + '">' + cab +
        '<div class="sim-big">' + usd(x.p.monto) + '<small> al mes</small></div>' +
        '<div class="sim-det">Jubilación en <b>' + x.r.anio + '</b>, a los <b>' + x.r.edad + ' años</b></div></div>';
    }).join('');
    var filas = res.map(function (x) {
      if (!x.ok) return '<tr><td><span class="esc-dot" style="background:' + x.esc.color + '"></span>' + x.esc.nombre + '</td><td colspan="5">No cumpliría los requisitos antes de los ' + EDAD_MAX + ' años con aportes continuos.</td></tr>';
      var r = x.r, notas = [];
      if (x.adquirido) notas.push('Cumple las reglas actuales antes de ' + REF + ' y las conserva (derecho adquirido).');
      if (r.extra) notas.push('Incluye ' + r.extra + ' meses reconocidos por hijos.');
      if (r.primero && r.primero.anio < r.anio) notas.push('Podría jubilarse desde ' + r.primero.anio + ' (a los ' + r.primero.edad + ' años).');
      if (x.p.tope) notas.push('Se aplica la pensión ' + x.p.tope + '.');
      if (x.p.peso !== undefined && x.p.peso < 1) notas.push(Math.round(x.p.peso * 100) + ' % de la pensión con reglas de la Comisión y el resto con las actuales (transición).');
      return '<tr><td><span class="esc-dot" style="background:' + x.esc.color + '"></span>' + x.esc.nombre + (x.esc.aprox ? ' <span class="sim-aprox">aprox.</span>' : '') + '</td>' +
        '<td class="num">' + r.edad + ' años</td><td class="num">' + r.anio + '</td>' +
        '<td class="num">' + anosTxt(r.req) + '</td><td class="num">' + anosTxt(r.meses + r.extra) + '</td>' +
        '<td class="num"><b>' + usd(x.p.monto) + '</b><br><span class="sim-pct">' + Math.round(x.p.monto / d.sueldo * 100) + ' % de su sueldo</span></td>' +
        '</tr>' + (notas.length ? '<tr class="sim-nota"><td></td><td colspan="5">' + notas.join(' ') + '</td></tr>' : '');
    }).join('');
    var pedido = d.desde && d.desde > BASE ? ' desde ' + d.desde : ' lo antes posible';
    out.innerHTML = '<h2 class="section-t">Su jubilación' + pedido + ', según cada escenario</h2>' +
      '<div class="grid g4 sim-cards">' + cards + '</div>' +
      '<div class="card" style="margin-top:16px"><div class="tabla-scroll"><table class="datos sim-tabla"><thead><tr>' +
      '<th>Escenario</th><th class="num">Edad de jubilación</th><th class="num">Año</th><th class="num">Aportes requeridos a esa edad</th><th class="num">Sus aportes a esa fecha</th><th class="num">Pensión mensual estimada</th>' +
      '</tr></thead><tbody>' + filas + '</tbody></table></div>' +
      '<p class="fuente">Montos en dólares de ' + BASE + ' (sin inflación), por 12 pensiones al año; además se pagan la décima tercera y la décima cuarta pensión. Supone que aporta todos los meses desde hoy hasta jubilarse y que su sueldo se mantiene en términos reales.</p></div>';
  }

  function init() {
    var sel = $('desde');
    sel.innerHTML = '<option value="">Lo antes posible</option>';
    for (var y = BASE; y <= 2075; y++) sel.innerHTML += '<option value="' + y + '">' + y + '</option>';
    $('sbu-hoy').textContent = 'USD ' + P.sbu_base;
    document.querySelectorAll('#form-sim input, #form-sim select').forEach(function (el) {
      el.addEventListener('input', render); el.addEventListener('change', render);
    });
    $('form-sim').addEventListener('submit', function (e) { e.preventDefault(); render(); });
    render();
  }
  // expuesto para pruebas
  window.SIMULADOR = { simula: simula, requisito: requisito };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
