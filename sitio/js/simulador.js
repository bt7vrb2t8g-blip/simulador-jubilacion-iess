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
    { id: 'actual', nombre: 'Reglas actuales', color: 'var(--s-legal)', hex: '#257de0' },
    { id: 'integral', nombre: 'Reforma integral', color: 'var(--s-reforma_integral)', hex: '#008a17' },
    { id: 'urgente', nombre: 'Reforma urgente', color: 'var(--s-reforma_urgente)', hex: '#6a4ce2', aprox: true },
    { id: 'comision', nombre: 'Propuesta de la Comisión', color: 'var(--s-reforma_comision)', hex: '#f2a600' }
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
  // para los gráficos: requisito y pensión si se jubilara a cada edad, desde hoy hasta EDAD_GRAF
  var EDAD_GRAF = 80;
  function curvas(d) {
    var credito = d.sexo === 'M' ? Math.min(d.hijos * P.meses_por_hijo, P.meses_hijos_max) : 0;
    var mesesHoy = Math.round(d.anios * 12), adquirido = null, edades = [];
    for (var y0 = BASE; y0 < REF; y0++) {
      if (mesesHoy + (y0 - BASE) * 12 >= reqActual(d.edad + (y0 - BASE))) { adquirido = y0; break; }
    }
    for (var e = Math.max(d.edad, 55); e <= Math.max(EDAD_GRAF, d.edad + 5); e++) edades.push(e);
    var propios = edades.map(function (e) { return +((mesesHoy + (e - d.edad) * 12) / 12).toFixed(2); });
    var series = ESC.map(function (esc) {
      var req = [], pen = [];
      edades.forEach(function (edad) {
        var y = BASE + (edad - d.edad), meses = mesesHoy + (y - BASE) * 12;
        var reglas = (esc.id === 'actual' || adquirido !== null || y < REF) ? 'actual' : esc.id;
        var extra = reglas === 'integral' ? credito : 0;
        var rq = requisito(reglas, edad, y);
        req.push(rq === null ? null : +((rq - extra) / 12).toFixed(2));
        if (rq === null || meses + extra < rq) { pen.push(null); return; }
        pen.push(Math.round(calcula(esc, { anio: y, edad: edad, meses: meses, req: rq, extra: extra, reglas: reglas }, d, adquirido).p.monto));
      });
      return { esc: esc, req: req, pen: pen };
    });
    return { edades: edades, propios: propios, series: series };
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
      return '<tr data-esc="' + x.esc.id + '" tabindex="0" role="button" aria-pressed="false"><td class="sim-prop">' + nom + (notas.length ? '<div class="sim-notas">' + notas.join(' ') + '</div>' : '') + '</td>' +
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
      '<p class="sim-nota-pie">Los valores están en <b>dólares de hoy</b> ' + info('pension', 'pensión al mes') + ' Suponen que usted aporta todos los meses hasta jubilarse. <span class="sim-tip">Toque una fila para resaltarla en los gráficos.</span></p></div>';
    out.querySelectorAll('tr[data-esc]').forEach(function (tr) {
      tr.addEventListener('click', function (e) { if (!e.target.closest('[data-term]')) resalta(tr.dataset.esc); });
      tr.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); resalta(tr.dataset.esc); } });
    });
    dibuja(d, res);
    if (ACTIVO) resalta(ACTIVO, true);
  }

  // ---------- gráficos interactivos (ECharts) ----------
  var CH = {}, ACTIVO = null, TXT = '#1d2433', TXT2 = '#5a6478', GRID = '#e6eaf1';
  var FONT = '"Open Sans",system-ui,sans-serif';
  function chart(id) {
    if (!window.echarts) return null;
    if (!CH[id]) {
      CH[id] = echarts.init($(id), null, { renderer: 'svg' });
      CH[id].group = 'sim'; echarts.connect('sim');
      window.addEventListener('resize', function () { CH[id].resize(); });
    }
    return CH[id];
  }
  function ejes(xNombre, yNombre, yFmt) {
    return {
      grid: { left: 8, right: 18, top: 52, bottom: 34, containLabel: true },
      legend: { top: 0, left: 0, icon: 'roundRect', itemWidth: 14, itemHeight: 4, textStyle: { color: TXT, fontFamily: FONT, fontSize: 12.5 } },
      xAxis: { type: 'category', boundaryGap: false, name: xNombre, nameLocation: 'middle', nameGap: 26, nameTextStyle: { color: TXT2, fontFamily: FONT },
        axisLine: { lineStyle: { color: '#b8c2d1' } }, axisTick: { show: false }, axisLabel: { color: TXT2, fontFamily: FONT, interval: function (i, v) { return +v % 5 === 0; } } },
      yAxis: { type: 'value', name: yNombre, nameTextStyle: { color: TXT2, fontFamily: FONT, align: 'left' }, splitLine: { lineStyle: { color: GRID } },
        axisLabel: { color: TXT2, fontFamily: FONT, formatter: yFmt } },
      tooltip: { trigger: 'axis', confine: true, backgroundColor: '#fff', borderColor: '#dde3ec', textStyle: { color: TXT, fontFamily: FONT, fontSize: 13 },
        axisPointer: { type: 'line', lineStyle: { color: '#8a94a6', type: 'dashed' } } },
      animationDuration: 500, animationDurationUpdate: 400
    };
  }
  var punto = function (c) { return '<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:' + c + ';margin-right:6px"></span>'; };
  function dibuja(d, res) {
    var c1 = chart('g-pension'), c2 = chart('g-aportes');
    if (!c1 || !c2) return;
    var cv = curvas(d), cats = cv.edades.map(String), anioDe = function (e) { return BASE + (e - d.edad); };
    // 1. pensión según la edad a la que se jubile
    var o1 = ejes('Edad a la que se jubila', 'USD al mes', function (v) { return v.toLocaleString('es-EC'); });
    o1.tooltip.formatter = function (ps) {
      var e = +ps[0].axisValue, h = '<b>Si se jubila a los ' + e + ' años</b> <span style="color:' + TXT2 + '">(' + anioDe(e) + ')</span><br>';
      return h + ps.map(function (p) { return punto(p.color) + p.seriesName + ': <b>' + (p.value == null || p.value === '-' ? 'aún no cumple' : usd(p.value)) + '</b>'; }).join('<br>');
    };
    o1.series = cv.series.map(function (sr, i) {
      var r = res[i];
      return { name: sr.esc.nombre, type: 'line', data: sr.pen, connectNulls: false, symbol: 'circle', symbolSize: 7, showSymbol: false,
        lineStyle: { width: 2.5, color: sr.esc.hex }, itemStyle: { color: sr.esc.hex, borderColor: '#fff', borderWidth: 2 },
        emphasis: { focus: 'series', lineStyle: { width: 4 } }, blur: { lineStyle: { opacity: 0.15 } },
        markPoint: r.ok ? { symbol: 'circle', symbolSize: 13, itemStyle: { color: sr.esc.hex, borderColor: '#fff', borderWidth: 2 },
          label: { show: false }, data: [{ coord: [String(r.r.edad), Math.round(r.p.monto)] }] } : undefined };
    });
    o1.series.push({ name: 'Su sueldo hoy', type: 'line', data: cv.edades.map(function () { return Math.round(d.sueldo); }), symbol: 'none',
      lineStyle: { width: 1.5, type: 'dashed', color: '#8a94a6' }, itemStyle: { color: '#8a94a6' }, silent: true, blur: { lineStyle: { opacity: 1 } } });
    o1.xAxis.data = cats;
    c1.setOption(o1, true);
    // 2. sus años de aporte frente a los que pide cada propuesta
    var o2 = ejes('Su edad', 'Años de aporte', function (v) { return v; });
    o2.tooltip.formatter = function (ps) {
      var e = +ps[0].axisValue, h = '<b>A los ' + e + ' años</b> <span style="color:' + TXT2 + '">(' + anioDe(e) + ')</span><br>', mios = null;
      ps.forEach(function (p) { if (p.seriesName === 'Sus años de aporte') mios = p.value; });
      return h + ps.map(function (p) {
        if (p.seriesName === 'Sus años de aporte') return punto(p.color) + 'Usted tendría: <b>' + anosTxt(p.value * 12) + '</b>';
        if (p.value == null || p.value === '-') return punto(p.color) + p.seriesName + ': <span style="color:' + TXT2 + '">no se puede a esta edad</span>';
        return punto(p.color) + p.seriesName + ': pide ' + anosTxt(p.value * 12) + (mios >= p.value - 1e-9 ? ' <b style="color:#0a7a32">✓ cumple</b>' : '');
      }).join('<br>');
    };
    o2.series = [{ name: 'Sus años de aporte', type: 'line', data: cv.propios, symbol: 'none', z: 5,
      lineStyle: { width: 4, color: '#233351' }, itemStyle: { color: '#233351' }, areaStyle: { color: 'rgba(35,51,81,.06)' }, blur: { lineStyle: { opacity: 1 }, areaStyle: { opacity: 1 } } }]
      .concat(cv.series.map(function (sr) {
        return { name: sr.esc.nombre, type: 'line', step: 'middle', data: sr.req, connectNulls: false, symbol: 'none',
          lineStyle: { width: 2, color: sr.esc.hex }, itemStyle: { color: sr.esc.hex },
          emphasis: { focus: 'series', lineStyle: { width: 3.5 } }, blur: { lineStyle: { opacity: 0.15 } } };
      }));
    o2.legend.data = ['Sus años de aporte'].concat(ESC.map(function (e) { return e.nombre; }));
    o2.xAxis.data = cats;
    c2.setOption(o2, true);
  }
  function resalta(id, silencioso) {
    var esc = ESC.find(function (e) { return e.id === id; });
    var mismo = ACTIVO === id && !silencioso;
    ACTIVO = mismo ? null : id;
    document.querySelectorAll('tr[data-esc]').forEach(function (tr) { tr.classList.toggle('activa', tr.dataset.esc === ACTIVO); tr.setAttribute('aria-pressed', tr.dataset.esc === ACTIVO ? 'true' : 'false'); });
    Object.keys(CH).forEach(function (k) {
      CH[k].dispatchAction({ type: 'downplay' });
      if (ACTIVO) CH[k].dispatchAction({ type: 'highlight', seriesName: esc.nombre });
    });
  }

  function init() {
    var sel = $('desde');
    sel.innerHTML = '<option value="">Lo antes posible</option>';
    for (var y = BASE; y <= 2075; y++) sel.innerHTML += '<option value="' + y + '">' + y + '</option>';
    $('sbu-hoy').textContent = 'USD ' + P.sbu_base;
    // barras deslizables sincronizadas con las casillas numéricas
    ['edad', 'anios', 'sueldo'].forEach(function (id) {
      var n = $(id), r = $(id + '-r');
      var pinta = function () { var p = (r.value - r.min) / (r.max - r.min) * 100; r.style.setProperty('--p', p + '%'); };
      r.addEventListener('input', function () { n.value = r.value; pinta(); render(); });
      n.addEventListener('input', function () { if (n.value !== '') { r.value = n.value; pinta(); } });
      r.value = n.value; pinta();
    });
    document.querySelectorAll('#form-sim input:not([type=range]), #form-sim select').forEach(function (el) {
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
