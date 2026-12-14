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
    { id: 'actual', nombre: 'Reglas actuales', color: 'var(--s-legal)' },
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
    if (d.anios > d.edad - 15) return 'Los años de aporte no pueden ser más que los años que han pasado desde que usted tenía 15 años.';
    if (d.sueldo === null || d.sueldo <= 0) return 'Ingrese cuánto gana al mes.';
    return '';
  }
  // ---------- glosario: textos de las ventanas de "más información" ----------
  var GL = {
    referencial: ['¿Por qué es un cálculo aproximado?', '<p>Para hacer el cálculo suponemos cosas que en la vida real pueden cambiar:</p><ul><li>Que usted aporta al IESS <b>todos los meses</b> desde hoy hasta jubilarse, sin quedarse sin empleo.</li><li>Que su sueldo <b>alcanza para comprar lo mismo</b> que hoy durante toda su vida laboral.</li><li>Que las propuestas se aprueban <b>tal como están escritas</b> en el estudio. En la realidad pueden cambiar en la Asamblea.</li></ul><p>El valor oficial solo lo calcula el IESS cuando usted pide su jubilación.</p>'],
    sexo: ['¿Por qué le preguntamos si es mujer u hombre?', '<p>En promedio, las mujeres viven más años que los hombres. Una de las propuestas (la de la Comisión) usa esos años de vida para calcular la pensión.</p><p>Además, la reforma integral reconoce a las madres tiempo de aportes extra por cada hijo.</p>'],
    aportes: ['¿Qué son los años de aporte?', '<p>Es el tiempo que usted ha pagado al IESS. Cada mes que trabaja con afiliación, se descuenta un porcentaje de su sueldo para el IESS: eso es un <b>aporte</b> (también se le llama <b>imposición</b>).</p><p>Por ejemplo, 12 meses de aportes = 1 año de aportes. Puede revisar cuántos tiene en su <b>historia laboral</b>, en la página web del IESS, con su número de cédula y clave.</p>'],
    sueldo: ['¿Qué sueldo debo poner?', '<p>Ponga el sueldo mensual con el que normalmente aporta al IESS, <b>antes de descuentos</b>.</p><p>Si su sueldo ha cambiado mucho, ponga un promedio de sus últimos años de trabajo, en dólares de hoy.</p><p>El <b>sueldo básico</b> (SBU) es el sueldo mínimo legal que fija el Gobierno cada año. En 2026 es de USD ' + P.sbu_base + '.</p>'],
    hijos: ['¿Por qué le preguntamos por sus hijos?', '<p>La <b>reforma integral</b> propone reconocer a las madres <b>6 meses de aportes por cada hijo</b> nacido vivo o adoptado, hasta un máximo de 18 meses (3 hijos).</p><p>Esto ayuda a las mujeres que dejaron de trabajar un tiempo para cuidar a sus hijos. Solo cuenta en esa propuesta.</p>'],
    actual: ['Reglas actuales', '<p>Son las reglas vigentes hoy. Usted puede jubilarse si cumple una de estas condiciones:</p><ul><li>60 años de edad y 30 años de aportes.</li><li>65 años de edad y 15 años de aportes.</li><li>70 años de edad y 10 años de aportes.</li><li>Cualquier edad con 40 años de aportes.</li></ul><p>La pensión es un porcentaje del promedio de sus <b>5 mejores años de sueldo</b>: más años de aporte, mayor porcentaje.</p><p>El estudio del IESS muestra que, con estas reglas, el dinero del fondo de pensiones se acabaría en pocos años.</p>'],
    integral: ['Reforma integral', '<p>Es la propuesta principal del IESS para que el fondo de pensiones alcance para pagar a los jubilados de hoy y de mañana.</p><ul><li><b>Más años de aportes:</b> desde 2028 se pediría un poco más de tiempo cada año (1 mes, luego 2, luego 3… hasta 10 meses más por año), porque hoy las personas viven más años y cobran la pensión por más tiempo.</li><li><b>Pensión:</b> entre la mitad (50 %) y el 85 % de su sueldo promedio. Es mayor si aportó más años o se jubila a mayor edad.</li><li><b>Madres:</b> 6 meses de aportes extra por cada hijo, hasta 18 meses.</li></ul>'],
    urgente: ['Reforma urgente', '<p>Es una propuesta más corta del IESS para dar alivio inmediato al fondo de pensiones, mientras se discute una reforma completa.</p><ul><li>También pediría más años de aportes, pero <b>menos</b> que la reforma integral.</li><li>La pensión estaría entre el 50 % y el 85 % de su sueldo promedio.</li></ul><p><b>Aviso:</b> el estudio no publica la tabla exacta de años de aportes de esta propuesta, por eso este resultado es una aproximación (aparece marcado como "aprox.").</p>'],
    comision: ['Propuesta de la Comisión', '<p>En 2023, el Gobierno pidió a un grupo de 7 expertos independientes que propusiera cómo reformar las pensiones. El IESS calculó en su estudio qué pasaría con esa propuesta.</p><ul><li><b>Edad mínima:</b> 60 años, igual que hoy.</li><li><b>Años de aporte:</b> suben poco a poco hasta 2038 (por ejemplo, 35 años de aportes a los 60, o 25 años a los 65).</li><li><b>Pensión:</b> una parte fija igual para todos (la mitad del sueldo básico) más una parte según lo que usted aportó.</li><li>Quien ya aportaba con las reglas actuales recibe una mezcla de las dos formas de cálculo.</li></ul>'],
    edad: ['Edad de jubilación', '<p>Es la edad que tendría cuando cumpla los requisitos y pueda dejar de trabajar para cobrar su pensión, si sigue aportando todos los meses desde hoy.</p>'],
    requeridos: ['Años de aporte que se piden', '<p>Es el tiempo mínimo de aportes que la regla exige para jubilarse <b>a esa edad y en ese año</b>.</p><p>Con las reformas, este tiempo cambia según su edad: en general, mientras más joven se jubile, más años de aportes se piden.</p>'],
    suyos: ['Sus años de aporte', '<p>Es el tiempo que usted habría aportado al IESS hasta el momento de jubilarse: lo que lleva hoy más lo que aportaría desde ahora.</p><p>Debe ser igual o mayor que los años que se piden.</p>'],
    pension: ['Pensión al mes', '<p>Es el dinero que recibiría cada mes cuando se jubile.</p><ul><li>Está en <b>dólares de hoy</b>: es decir, cuánto podría comprar con esa pensión a los precios de 2026. Así puede compararla con su sueldo actual.</li><li>Además de las 12 pensiones, cada año se pagan la <b>décima tercera</b> (una pensión más en diciembre) y la <b>décima cuarta</b> (un sueldo básico más).</li></ul>'],
    porcentaje: ['¿Qué parte de su sueldo recibiría?', '<p>Compara la pensión con su sueldo de hoy. Por ejemplo, 70 % significa que de cada USD 100 que gana hoy, recibiría USD 70 al mes como jubilado.</p>'],
    adquirido: ['Derecho adquirido', '<p>Si usted ya cumple los requisitos de las reglas actuales <b>antes de que empiece una reforma</b> (2028), conserva el derecho a jubilarse con esas reglas aunque se jubile después.</p>'],
    minima: ['Pensión mínima y máxima', '<p>Ninguna pensión puede ser menor que un valor mínimo ni mayor que un valor máximo. Si el cálculo da un valor muy bajo, se paga el mínimo; si da uno muy alto, se paga el máximo.</p>'],
    transicion: ['Mezcla de reglas (transición)', '<p>En la propuesta de la Comisión, los años que usted aportó antes de 2028 se pagan con las reglas actuales y los años que aporte después, con las nuevas. Su pensión es una mezcla de las dos, según cuántos años aportó en cada etapa.</p>']
  };
  function abreGlosario(term) {
    var g = GL[term]; if (!g) return;
    var dlg = $('glosario');
    $('gl-t').textContent = g[0]; $('gl-c').innerHTML = g[1];
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
  }
  var info = function (term, txt) { return '<button type="button" class="info" data-term="' + term + '" aria-label="Más información: ' + txt + '">?</button>'; };
  var dif = function (v, unidadMas, unidadMenos) { return v > 0 ? unidadMas : unidadMenos; };

  function render() {
    var d = lee(), err = valida(d), out = $('resultado');
    $('hijos-fila').hidden = d.sexo !== 'M';
    if (err) { out.innerHTML = '<p class="sim-error" role="alert">' + err + '</p>'; return; }
    var res = simula(d), base = res[0];
    var filas = res.map(function (x) {
      var nom = '<span class="esc-dot" style="background:' + x.esc.color + '"></span><b>' + x.esc.nombre + '</b>' + (x.esc.aprox ? ' <span class="sim-aprox">aprox.</span>' : '') + ' ' + info(x.esc.id, x.esc.nombre);
      if (!x.ok) return '<tr><td class="sim-prop">' + nom + '</td><td colspan="4" class="sim-no">No llegaría a jubilarse: aun aportando todos los meses, no completaría los años que se piden antes de los ' + EDAD_MAX + ' años.</td></tr>';
      var r = x.r, notas = [], comp = '—';
      if (x.esc.id !== 'actual' && base.ok) {
        var dy = x.r.edad - base.r.edad, dp = Math.round(x.p.monto - base.p.monto), partes = [];
        if (dy !== 0) partes.push(Math.abs(dy) + (Math.abs(dy) === 1 ? ' año ' : ' años ') + dif(dy, 'después', 'antes'));
        if (Math.abs(dp) >= 1) partes.push(usd(Math.abs(dp)) + dif(dp, ' más', ' menos') + ' al mes');
        comp = '<span class="sim-comp ' + (dy > 0 || dp < 0 ? 'peor' : 'mejor') + '">' + (partes.length ? partes.join('<br>') : 'Igual') + '</span>';
      }
      if (x.adquirido) notas.push('Como cumple las reglas actuales antes de ' + REF + ', las conserva ' + info('adquirido', 'derecho adquirido'));
      if (r.extra) notas.push('Incluye ' + r.extra + ' meses de aportes extra por sus hijos.');
      if (r.primero && r.primero.anio < r.anio) notas.push('Podría jubilarse antes: desde ' + r.primero.anio + ', a los ' + r.primero.edad + ' años.');
      if (x.p.tope) notas.push('Recibe la pensión ' + x.p.tope + ' ' + info('minima', 'pensión mínima y máxima'));
      if (x.p.peso !== undefined && x.p.peso < 1) notas.push('Su pensión mezcla las reglas actuales y las nuevas ' + info('transicion', 'transición'));
      return '<tr><td class="sim-prop">' + nom + (notas.length ? '<div class="sim-notas">' + notas.join(' ') + '</div>' : '') + '</td>' +
        '<td class="num" data-l="Edad de jubilación"><b class="sim-n">' + r.edad + ' años</b><span class="sim-sub">en ' + r.anio + '</span></td>' +
        '<td class="num" data-l="Años de aporte que se piden">' + anosTxt(r.req) + '<span class="sim-sub">usted tendría ' + anosTxt(r.meses + r.extra) + '</span></td>' +
        '<td class="num" data-l="Pensión al mes"><b class="sim-n">' + usd(x.p.monto) + '</b><span class="sim-sub">' + Math.round(x.p.monto / d.sueldo * 100) + ' % de su sueldo</span></td>' +
        '<td class="num" data-l="Frente a las reglas actuales">' + comp + '</td></tr>';
    }).join('');
    var pedido = d.desde && d.desde > BASE ? ' (desde ' + d.desde + ')' : '';
    out.innerHTML = '<div class="card sim-res-card"><h2><span class="paso">2</span> Su resultado' + pedido + '</h2>' +
      '<div class="tabla-scroll"><table class="datos sim-tabla"><thead><tr>' +
      '<th>Propuesta</th><th class="num">Edad de jubilación ' + info('edad', 'edad de jubilación') + '</th><th class="num">Años de aporte que se piden ' + info('requeridos', 'años de aporte que se piden') + '</th><th class="num">Pensión al mes ' + info('pension', 'pensión al mes') + '</th><th class="num">Frente a las reglas actuales</th>' +
      '</tr></thead><tbody>' + filas + '</tbody></table></div>' +
      '<p class="sim-nota-pie">Los valores están en <b>dólares de hoy</b> ' + info('pension', 'pensión al mes') + ' Suponen que usted aporta todos los meses hasta jubilarse.</p></div>' +
      graficos(res, d);
  }

  // ---------- gráficos (HTML puro: barras de pensión y puntos de edad) ----------
  function graficos(res, d) {
    var ok = res.filter(function (x) { return x.ok; });
    if (!ok.length) return '';
    var maxP = Math.max(d.sueldo, Math.max.apply(null, ok.map(function (x) { return x.p.monto; }))) * 1.25;
    var barras = '<div class="gb-fila gb-sueldo" title="Su sueldo de hoy: ' + usd(d.sueldo) + '"><span class="gb-nom">Su sueldo hoy</span><span class="gb-pista"><span class="gb-barra" style="width:' + (d.sueldo / maxP * 100).toFixed(1) + '%;background:#c3cbd8"></span><span class="gb-val">' + usd(d.sueldo) + '</span></span></div>' + res.map(function (x) {
      var w = x.ok ? x.p.monto / maxP * 100 : 0;
      var val = x.ok ? usd(x.p.monto) : 'No llegaría a jubilarse';
      return '<div class="gb-fila" title="' + x.esc.nombre + ': ' + val + (x.ok ? ' al mes (' + Math.round(x.p.monto / d.sueldo * 100) + ' % de su sueldo)' : '') + '">' +
        '<span class="gb-nom">' + x.esc.nombre + '</span>' +
        '<span class="gb-pista"><span class="gb-barra" style="width:' + w.toFixed(1) + '%;background:' + x.esc.color + '"></span><span class="gb-val">' + val + '</span></span></div>';
    }).join('');
    var edades = ok.map(function (x) { return x.r.edad; });
    var lo = Math.min(d.edad > 0 ? Math.max(55, Math.min.apply(null, edades) - 2) : 55, 60), hi = Math.max.apply(null, edades.concat([70])) + 2;
    var pos = function (e) { return ((e - lo) / (hi - lo) * 100).toFixed(1); };
    var ticks = '';
    for (var t = Math.ceil(lo / 5) * 5; t <= hi; t += 5) ticks += '<span class="ge-tick" style="left:' + pos(t) + '%">' + t + '</span>';
    var puntos = res.map(function (x) {
      return '<div class="ge-fila" title="' + x.esc.nombre + ': ' + (x.ok ? 'a los ' + x.r.edad + ' años, en ' + x.r.anio : 'no llegaría a jubilarse') + '">' +
        '<span class="gb-nom">' + x.esc.nombre + '</span><span class="ge-pista">' +
        (x.ok ? '<span class="ge-linea" style="width:' + pos(x.r.edad) + '%"></span><span class="ge-punto" style="left:' + pos(x.r.edad) + '%;background:' + x.esc.color + '"></span><span class="ge-val" style="left:' + pos(x.r.edad) + '%">' + x.r.edad + ' años</span>' : '<span class="ge-val ge-no">No llegaría</span>') +
        '</span></div>';
    }).join('');
    return '<div class="grid g2 sim-graficos">' +
      '<figure class="card sim-graf"><h3>¿Cuánto recibiría al mes?</h3><p class="gsub">Pensión mensual en dólares de hoy, comparada con su sueldo actual.</p>' +
      '<div class="gb">' + barras + '</div></figure>' +
      '<figure class="card sim-graf"><h3>¿A qué edad podría jubilarse?</h3><p class="gsub">Edad a la que cumpliría los requisitos si aporta todos los meses.</p>' +
      '<div class="ge">' + puntos + '<div class="ge-eje"><span class="gb-nom"></span><span class="ge-pista">' + ticks + '</span></div></div></figure></div>';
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
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-term]'); if (b) { e.preventDefault(); abreGlosario(b.dataset.term); return; }
      var dlg = $('glosario'); if (e.target === dlg) dlg.close(); // clic fuera de la ventana
    });
    render();
  }
  // expuesto para pruebas
  window.SIMULADOR = { simula: simula, requisito: requisito };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
