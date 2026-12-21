/* Simulador ciudadano de jubilación por vejez (IVM) — estimación referencial.
   Reglas y fuentes: sitio/data/simulador.js (generado desde datos/*.csv).
   Las pensiones siguen R/Comparacion_v2.R: valores de cada año (nominales). */
(function () {
  'use strict';
  var S = window.SIM, P = S.param;
  var BASE = P.anio_base, REF = P.inicio_reforma;
  var INF = P.inflacion / 100;
  var G_SBU = (1 + P.crecimiento_sbu / 100) / (1 + INF) - 1; // crecimiento real del SBU
  var EDAD_MAX = 99;

  var ESC = [
    { id: 'actual', nombre: 'Reglas actuales', color: 'var(--s-legal)', hex: '#257de0' },
    { id: 'integral', nombre: 'Reforma integral', color: 'var(--s-reforma_integral)', hex: '#008a17' },
    { id: 'urgente', nombre: 'Reforma urgente', color: 'var(--s-reforma_urgente)', hex: '#6a4ce2' },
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

  // ---------- requisitos de acceso (meses de imposiciones) ----------
  // Tablas oficiales EdadImposiciones*.tsv (edad 55-99, año 2024-2099); vacío = no es posible.
  var ULT_ANIO = 2099;
  function requisito(esc, edad, anio) {
    if (edad < 55) return null;
    var fila = S.meses[esc][Math.min(edad, EDAD_MAX)];
    if (!fila) return null;
    var v = fila[Math.min(anio, ULT_ANIO)];
    return v === undefined ? null : v;
  }

  // ---------- monto de la pensión (mensual, valores de cada año) ----------
  // Igual que R/Comparacion_v2.R (con dos correcciones acordadas: los coeficientes usan años
  // de aporte, floor(meses / 12), y la reforma urgente usa sus propios aportes y edad).
  // Pensión = coeficiente × sueldo; sin décimos, sin mínimos ni máximos y sin transición.
  // El sueldo es el que la persona ingresa; el SBU y la canasta son los nominales de cada año.
  var NOM = S.nominal, ANIOS_NOM = Object.keys(NOM).map(Number);
  var NOM_MIN = Math.min.apply(null, ANIOS_NOM), NOM_MAX = Math.max.apply(null, ANIOS_NOM);
  function sbuNom(anio) { return NOM[clamp(anio, NOM_MIN, NOM_MAX)][0]; }
  function cfbNom(anio) { return NOM[clamp(anio, NOM_MIN, NOM_MAX)][1]; }
  var r4 = function (v) { return Math.round(v * 1e4) / 1e4; };
  // esperanza de vida oficial de pensionistas de vejez (60+); de 55 a 59, extrapolada; sexo T/H/M
  function ext(sexo, edad, anio) {
    var t = (S.ext[sexo] || S.ext.T)[clamp(edad, 55, 100)];
    if (!t) return null;
    var ys = Object.keys(t).map(Number), y = clamp(anio, Math.min.apply(null, ys), Math.max.apply(null, ys));
    return t[y];
  }
  function coefBase(n) {
    if (n <= 35) return 0.4375 + (n - 5) * 0.0125;
    if (n === 36) return 0.8325;
    if (n === 37) return 0.8605;
    if (n === 38) return 0.8970;
    if (n === 39) return 0.9430;
    return 1 + (n - 40) * 0.0125;
  }
  var paramImpo = function (n) { return r4((0.5 + (0.8 - 0.5) / (1 + Math.exp(-0.1385 * (n - 25)))) - 0.5); };
  var paramEdad = function (x) { return r4(0.8 + (1.2 - 0.8) / (1 + Math.exp(-0.4 * (x - 65)))); };
  function ipcNom(anio) { return NOM[clamp(anio, NOM_MIN, NOM_MAX)][2]; }
  var con = function (p, min, max) { return { v: clamp(p, min, max), tope: p > max ? 'máxima' : (p < min ? 'mínima' : '') }; };
  // pensión mínima y máxima vigentes, en sueldos básicos del año de jubilación (Comparacion_v3.R)
  function minSbu(n) { return n <= 10 ? 0.5 : n <= 20 ? 0.6 : n <= 30 ? 0.7 : n <= 35 ? 0.8 : n <= 39 ? 0.9 : 1; }
  function maxSbu(n) { return n <= 14 ? 2.5 : n <= 19 ? 3 : n <= 24 ? 3.5 : n <= 29 ? 4 : n <= 34 ? 4.5 : n <= 39 ? 5 : 5.5; }
  function pensionActual(sueldo, anios, anio) {
    var n = Math.floor(anios), coef = coefBase(n), s = sbuNom(anio);
    var c = con(coef * sueldo, minSbu(n) * s, maxSbu(n) * s);
    return { monto: c.v, coef: coef, base: sueldo, tope: c.tope };
  }
  function pensionIntegral(sueldo, anios, edad, anio) {
    var n = Math.floor(anios), cfbAnt = cfbNom(anio - 1), cfb = cfbNom(anio);
    var ingr = r4(1.2 + (0.8 - 1.2) / (1 + Math.exp(-8 * (Math.floor(20 * sueldo / cfbAnt) / 20 - 1))));
    var sopT = S.soporte_iess || S.soporte, sop = sopT[clamp(anio - 1, 2012, 2100)];
    var rsop = r4(0.8 + (1.2 - 0.8) / (1 + Math.exp(-2 * (Math.floor(10 * sop) / 10 - 4))));
    var coef = Math.min(0.85, paramImpo(n) * paramEdad(edad) * ingr * rsop + 0.5);
    var bcal = clamp(sueldo, 0.25 * cfb, 3 * cfb);
    var c = con(coef * bcal, (bcal >= 0.5 * cfb ? 0.25 : 0.15) * cfb, 2.5 * cfb);
    return { monto: c.v, coef: coef, base: bcal, tope: c.tope };
  }
  function pensionUrgente(sueldo, anios, edad, anio) {
    var n = Math.floor(anios), coef = paramImpo(n) * paramEdad(edad) + 0.5, s = sbuNom(anio);
    var c = con(coef * sueldo, minSbu(n) * s, maxSbu(n) * s);
    return { monto: c.v, coef: coef, base: sueldo, tope: c.tope };
  }
  // mesesHoy: imposiciones que la persona ya tiene; se pagan con las reglas actuales y el resto con las nuevas
  function pensionComision(sueldo, meses, edad, anio, mesesHoy) {
    var n = Math.floor(meses / 12);
    var ex = ext('T', edad, anio), e70 = ext('T', 70, anio);
    var coef = Math.min(0.60, ((n / ex) / (40 / e70)) * 0.60); // hasta 60 % (estudio; el R no lo limita)
    var basica = 0.5 * sbuNom(anio), nueva = coef * sueldo + basica, vieja = pensionActual(sueldo, n, anio).monto; // con mínima y máxima (Comparacion (3).R)
    var hoy = Math.max(mesesHoy, 0), w = meses > 0 ? (meses - hoy) / meses : 1;
    var p = meses > 0 ? (hoy * vieja + (meses - hoy) * nueva) / meses : nueva;
    var max = 2500 * ipcNom(anio) / ipcNom(BASE);
    return { monto: Math.min(p, max), coef: coef, base: sueldo, basica: basica, peso: w, tope: p > max ? 'máxima' : '' };
  }

  // ---------- búsqueda del primer año en que cumple ----------
  // Igual que R/Comparacion.R: desde los 55 años (o la edad actual), suma 12 imposiciones por año
  // hasta que alcanza la tabla del escenario. La pensión usa las reglas de cálculo de cada
  // propuesta desde 2028; antes de ese año, las actuales.
  function reglasPension(esc, anio) { return (esc === 'actual' || anio < REF) ? 'actual' : esc; } // reformas desde 2028
  function credito(d, reglas) { return (reglas === 'integral' && d.sexo === 'M') ? Math.min(d.hijos * P.meses_por_hijo, P.meses_hijos_max) : 0; }
  function simula(d) {
    var mesesHoy = Math.round(d.anios * 12);
    return ESC.map(function (esc) {
      var desde = Math.max(BASE, d.desde || BASE), primero = null;
      for (var y = BASE; d.edad + (y - BASE) <= EDAD_MAX; y++) {
        var edad = d.edad + (y - BASE), meses = mesesHoy + (y - BASE) * 12;
        var reglas = reglasPension(esc.id, y), extra = credito(d, reglas);
        var req = requisito(esc.id, edad, y);
        if (req === null || meses + extra < req) continue;
        var r = { anio: y, edad: edad, meses: meses, req: req, extra: extra, reglas: reglas };
        if (!primero) primero = r;
        if (y >= desde) { r.primero = primero; return calcula(esc, r, d); }
      }
      return { esc: esc, ok: false, primero: primero };
    });
  }
  // para los gráficos: requisito y pensión si se jubilara a cada edad, desde hoy hasta EDAD_GRAF
  var EDAD_GRAF = 80;
  function curvas(d) {
    var mesesHoy = Math.round(d.anios * 12), edades = [];
    for (var e = Math.max(d.edad, 55); e <= Math.max(EDAD_GRAF, d.edad + 5); e++) edades.push(e);
    var propios = edades.map(function (e) { return +((mesesHoy + (e - d.edad) * 12) / 12).toFixed(2); });
    var series = ESC.map(function (esc) {
      var req = [], pen = [];
      edades.forEach(function (edad) {
        var y = BASE + (edad - d.edad), meses = mesesHoy + (y - BASE) * 12;
        var reglas = reglasPension(esc.id, y), extra = credito(d, reglas);
        var rq = requisito(esc.id, edad, y);
        req.push(rq === null ? null : +((rq - extra) / 12).toFixed(2));
        if (rq === null || meses + extra < rq) { pen.push(null); return; }
        pen.push(Math.round(calcula(esc, { anio: y, edad: edad, meses: meses, req: rq, extra: extra, reglas: reglas }, d).p.monto));
      });
      return { esc: esc, req: req, pen: pen };
    });
    return { edades: edades, propios: propios, series: series };
  }
  // ---------- crecimiento del sueldo ----------
  // El sueldo que ingresa la persona es el de su año de jubilación con las reglas actuales.
  // Para otro año se hace crecer (o decrecer) año a año, como en las proyecciones de la DAIE:
  // hasta 1 SBU crece con el SBU; desde 2 SBU, con la inflación; entre 1 y 2 SBU, con la
  // combinación proporcional de ambos crecimientos.
  function anioRef(d) {
    if (d._ref !== undefined) return d._ref;
    var mesesHoy = Math.round(d.anios * 12); d._ref = null;
    for (var y = BASE; d.edad + (y - BASE) <= EDAD_MAX; y++) {
      var req = requisito('actual', d.edad + (y - BASE), y);
      if (req !== null && mesesHoy + (y - BASE) * 12 >= req) { d._ref = y; break; }
    }
    return d._ref;
  }
  function crec(sal, y) { // crecimiento del año y al y+1 para un sueldo 'sal' del año y
    var gS = sbuNom(y + 1) / sbuNom(y) - 1, gI = ipcNom(y + 1) / ipcNom(y) - 1;
    var w = clamp(sal / sbuNom(y) - 1, 0, 1); // 0 hasta 1 SBU, 1 desde 2 SBU
    return (1 - w) * gS + w * gI;
  }
  function sueldoEn(d, anio) {
    if (d.fijo) return d.sueldo; // solo para comparar con el R, que usa el mismo sueldo en todas las propuestas
    var y0 = anioRef(d), s = d.sueldo;
    if (y0 === null || anio === y0) return s;
    if (anio > y0) for (var y = y0; y < anio; y++) s = s * (1 + crec(s, y));
    else for (var y2 = y0; y2 > anio; y2--) { // hacia atrás: se busca el sueldo del año anterior
      var g = crec(s, y2 - 1);
      for (var i = 0; i < 4; i++) g = crec(s / (1 + g), y2 - 1);
      s = s / (1 + g);
    }
    return s;
  }
  function calcula(esc, r, d) {
    var anios = (r.meses + r.extra) / 12, p, sal = sueldoEn(d, r.anio);
    if (r.reglas === 'actual') p = pensionActual(sal, anios, r.anio);
    else if (r.reglas === 'integral') p = pensionIntegral(sal, anios, r.edad, r.anio);
    else if (r.reglas === 'urgente') p = pensionUrgente(sal, anios, r.edad, r.anio);
    else p = pensionComision(sal, r.meses + r.extra, r.edad, r.anio, Math.round(d.anios * 12));
    return { esc: esc, ok: true, r: r, p: p, sal: sal };
  }

  // ---------- interfaz ----------
  var $ = function (id) { return document.getElementById(id); };
  var usd = function (v) { return 'USD ' + Math.round(v).toLocaleString('es-EC'); };

  // ---------- complemento: aportes, mejores años y estado del fondo (estructura Simulador.xlsx) ----------
  var CLAVE_FONDO = { actual: 'base', integral: 'reforma_integral', urgente: 'reforma_urgente', comision: 'reforma_comision' };
  var pct = function (v, dec) { return v.toLocaleString('es-EC', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + '\u00a0%'; };
  // prima vigente en un año: el último valor publicado hasta ese año; antes de la reforma, la actual
  // reforma integral (Comparacion (3).R): prima total por año; el trabajador paga entre el 17,5 % y el 35 %
  // de la prima según su sueldo frente a la canasta, el empleador 8,51 % y el Estado el resto
  var PTOT_I = { 2028: 0.2000, 2029: 0.2010, 2030: 0.2030, 2031: 0.2070, 2032: 0.2130, 2033: 0.2210, 2034: 0.2310 };
  var PARAM_I = { 2028: -1.090314, 2029: -1.116776, 2030: -1.14048, 2031: -1.161479, 2032: -1.18058, 2033: -1.198127, 2034: -1.214439 };
  function primaIntegral(anio, sueldo) {
    var tot = PTOT_I[anio] || 0.2431, par = PARAM_I[anio] || -1.23565;
    var r = Math.floor(20 * Math.max(0.25, sueldo / cfbNom(anio))) / 20;
    var per = r4(tot * (0 + 0.35 / (1 + Math.exp(par * (r - 0.25)))));
    var pat = 0.0851;
    return [per * 100, pat * 100, (tot - per - pat) * 100];
  }
  function prima(escId, anio, sueldo) {
    if (escId === 'integral' && anio >= REF && sueldo) return primaIntegral(anio, sueldo);
    var t = (S.primas || {})[(escId === 'actual' || anio < REF) ? 'base' : CLAVE_FONDO[escId]];
    if (!t) return null;
    var ys = Object.keys(t).map(Number).sort(function (a, b) { return a - b; }), y = ys[0];
    ys.forEach(function (k) { if (k <= anio) y = k; });
    return t[y];
  }
  // años de sueldo que se promedian (mismas reglas que Comparacion.R)
  function mejoresAnios(escId, anio, anios) {
    if (escId === 'actual' || anio < REF) return 5;
    var n;
    if (escId === 'integral') n = anio <= 2027 ? 5 : anio === 2028 ? 10 : anio === 2029 ? 15 : anio === 2030 ? 20 : 25 + (anio - 2031);
    else if (escId === 'urgente') n = 5 + (anio - 2027);
    else n = Math.min(30, 5 + (anio - 2027));
    return Math.max(1, Math.min(n, anios));
  }
  var FIN_FONDO = 2064;
  function fondoEn(clave, anio) {
    var f = ((S.fondo || {})[clave] || {})[anio];
    if (!f) return null;
    return { cubre: f[0] / f[1], reservas: f[2] > 0 ? f[2] / f[1] : 0 };
  }
  function demoEn(anio) { var d = (S.demografia || {})[anio]; return d ? d[0] / d[1] : null; }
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
      desde: null // se jubila en cuanto cumple los requisitos, como en el R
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
    referencial: ['¿Por qué es un cálculo aproximado?', '<p>Para hacer el cálculo suponemos cosas que en la vida real pueden cambiar:</p><ul><li>Que usted aporta al IESS <b>todos los meses</b> desde hoy hasta jubilarse, sin quedarse sin empleo.</li><li>Que el sueldo que usted ingresa es su <b>sueldo promedio</b>. No conocemos toda su historia laboral, así que usamos el sueldo con el que espera jubilarse como si fuera el promedio de sus mejores años. El sueldo básico y la canasta son los proyectados por el IESS para ese año.</li><li>Que las propuestas se aprueban <b>tal como están escritas</b> en el estudio. En la realidad pueden cambiar en la Asamblea.</li></ul><p>El valor oficial solo lo calcula el IESS cuando usted pide su jubilación.</p>'],
    sexo: ['¿Por qué le preguntamos si es mujer u hombre?', '<p>En promedio, las mujeres viven más años que los hombres. Una de las propuestas (la de la Comisión) usa esos años de vida para calcular la pensión.</p><p>Además, la reforma integral reconoce a las madres tiempo de aportes extra por cada hijo.</p>'],
    desde: ['¿Desde qué año quiere jubilarse?', '<p>Si elige <b>"Lo antes posible"</b>, calculamos el primer año en que usted cumpliría los requisitos de cada propuesta.</p><p>Si elige un año, calculamos su jubilación desde ese año, siempre que para entonces ya cumpla los requisitos. Seguir aportando más años puede subir su pensión.</p>'],
    aportes: ['¿Qué son los años de aporte?', '<p>Es el tiempo que usted ha pagado al IESS. Cada mes que trabaja con afiliación, se descuenta un porcentaje de su sueldo para el IESS: eso es un <b>aporte</b> (también se le llama <b>imposición</b>).</p><p>Por ejemplo, 12 meses de aportes = 1 año de aportes. Puede revisar cuántos tiene en su <b>historia laboral</b>, en la página web del IESS, con su número de cédula y clave.</p>'],
    sueldo: ['¿Qué sueldo debo poner?', '<p>Ponga el sueldo mensual promedio con el que <b>espera jubilarse</b>, antes de descuentos.</p><p>La pensión se calcula sobre ese sueldo. Si no sabe cuánto ganará, ponga lo que gana hoy.</p><p>El <b>sueldo básico</b> (SBU) es el sueldo mínimo legal que fija el Gobierno cada año. En 2026 es de USD ' + P.sbu_base + '.</p>'],
    hijos: ['¿Por qué le preguntamos por sus hijos?', '<p>La <b>reforma integral</b> propone reconocer a las madres <b>6 meses de aportes por cada hijo</b> nacido vivo o adoptado, hasta un máximo de 18 meses (3 hijos).</p><p>Esto ayuda a las mujeres que dejaron de trabajar un tiempo para cuidar a sus hijos. Solo cuenta en esa propuesta.</p>'],
    actual: ['Reglas actuales', '<p>Son las reglas vigentes hoy. Usted puede jubilarse si cumple una de estas condiciones:</p><ul><li>60 años de edad y 30 años de aportes.</li><li>65 años de edad y 15 años de aportes.</li><li>70 años de edad y 10 años de aportes.</li><li>Cualquier edad con 40 años de aportes.</li></ul><p>La pensión es un porcentaje del promedio de sus <b>5 mejores años de sueldo</b>: más años de aporte, mayor porcentaje.</p><p>El estudio del IESS muestra que, con estas reglas, el dinero del fondo de pensiones se acabaría en pocos años.</p>'],
    integral: ['Reforma integral', '<p>Es la propuesta principal del IESS para que el fondo de pensiones alcance para pagar a los jubilados de hoy y de mañana.</p><ul><li><b>Más años de aportes:</b> desde 2028 se pediría un poco más de tiempo cada año (1 mes, luego 2, luego 3… hasta 10 meses más por año), porque hoy las personas viven más años y cobran la pensión por más tiempo.</li><li><b>Pensión:</b> entre la mitad (50 %) y el 85 % de su sueldo promedio. Es mayor si aportó más años o se jubila a mayor edad.</li><li><b>Madres:</b> 6 meses de aportes extra por cada hijo, hasta 18 meses.</li></ul>'],
    urgente: ['Reforma urgente', '<p>Es una propuesta más corta del IESS para dar alivio inmediato al fondo de pensiones, mientras se discute una reforma completa.</p><ul><li>También pediría más años de aportes, pero <b>menos</b> que la reforma integral.</li><li>La pensión estaría entre el 50 % y el 85 % de su sueldo promedio.</li></ul>'],
    comision: ['Propuesta de la Comisión', '<p>En 2023, el Gobierno pidió a un grupo de 7 expertos independientes que propusiera cómo reformar las pensiones. El IESS calculó en su estudio qué pasaría con esa propuesta.</p><ul><li><b>Edad:</b> desde los 60 años, igual que hoy (o antes, con 40 años de aportes).</li><li><b>Años de aporte:</b> suben poco a poco hasta 2038 (por ejemplo, 35 años de aportes a los 60, o 25 años a los 65).</li><li><b>Pensión:</b> una parte fija igual para todos (la mitad del sueldo básico) más una parte según lo que usted aportó.</li><li>Quien ya aportaba con las reglas actuales recibe una mezcla de las dos formas de cálculo.</li></ul>'],
    edad: ['Edad de jubilación', '<p>Es la edad que tendría cuando cumpla los requisitos y pueda dejar de trabajar para cobrar su pensión, si sigue aportando todos los meses desde hoy.</p>'],
    requeridos: ['Años de aporte que se piden', '<p>Es el tiempo mínimo de aportes que la regla exige para jubilarse <b>a esa edad y en ese año</b>.</p><p>Con las reformas, este tiempo cambia según su edad: en general, mientras más joven se jubile, más años de aportes se piden.</p>'],
    suyos: ['Sus años de aporte', '<p>Es el tiempo que usted habría aportado al IESS hasta el momento de jubilarse: lo que lleva hoy más lo que aportaría desde ahora.</p><p>Debe ser igual o mayor que los años que se piden.</p>'],
    pension: ['Pensión al mes', '<p>Es el dinero que recibiría cada mes cuando se jubile.</p><ul><li>Se calcula como un porcentaje del sueldo que usted ingresó. En la propuesta de la Comisión se suma además medio sueldo básico del año en que se jubila.</li><li>Además de las 12 pensiones, cada año se pagan la <b>décima tercera</b> (una pensión más en diciembre) y la <b>décima cuarta</b> (un sueldo básico más).</li></ul>'],
    porcentaje: ['¿Qué parte de su sueldo recibiría?', '<p>Compara la pensión con su sueldo de hoy. Por ejemplo, 70 % significa que de cada USD 100 que gana hoy, recibiría USD 70 al mes como jubilado.</p>'],
    minima: ['Pensión mínima y máxima', '<p>Ninguna pensión puede ser menor que un valor mínimo ni mayor que un valor máximo. Si el cálculo da un valor muy bajo, se paga el mínimo; si da uno muy alto, se paga el máximo.</p>'],
    sbu: ['Sueldo y sueldo básico ese año', '<p><b>Su sueldo ese año:</b> el sueldo que usted ingresó es el de su jubilación con las reglas de hoy. Si con una propuesta se jubila más tarde, su sueldo sigue creciendo hasta ese año: hasta 1 sueldo básico crece igual que el sueldo básico; desde 2 sueldos básicos, con la inflación; y entre 1 y 2, con una mezcla proporcional de ambos.</p><p>Son el sueldo mínimo legal (SBU) y la canasta familiar básica proyectados para el año en que se jubilaría con cada propuesta. Con ellos se calculan las pensiones mínimas y máximas.</p><p> El sueldo básico sube cada año, así que el de su año de jubilación será mayor que el de hoy (USD ' + P.sbu_base + ' en 2026).</p><p>Úselo como referencia: el sueldo que ingresa debe ser el que espera tener <b>cuando se jubile</b>, y normalmente no debería ser menor que este valor.</p>'],
    aporte: ['Su aporte al mes', '<p>Es lo que se descuenta de su sueldo cada mes para el seguro de pensiones (IVM), calculado con el porcentaje que tendría el año en que se jubila.</p><ul><li>Su empleador también aporta otro porcentaje.</li><li>En la reforma integral el aporte depende de su sueldo: el total va del 20 % en 2028 al 24,31 % desde 2035. Usted paga entre el 17,5 % y el 35 % de ese total (más mientras más gana frente a la canasta básica), el empleador 8,51 % y el Estado pone el resto. Quien gana menos recibe más ayuda del Estado.</li><li>En la reforma urgente los porcentajes suben de a poco desde 2028.</li></ul>'],
    promedio: ['Años que se promedian', '<p>La pensión se calcula sobre el promedio de sus <b>mejores sueldos</b>. Esta fila dice cuántos años de sueldo entran en ese promedio.</p><p>Hoy son los 5 mejores años. Con las reformas, el número de años aumenta poco a poco, así que el promedio se parece más a su sueldo de toda la vida.</p>'],
    fondo: ['¿Cómo estaría el fondo?', '<p>Las pensiones se pagan con un fondo común del IESS. Esta parte muestra, según las proyecciones del estudio actuarial, cómo estaría ese fondo el año en que usted se jubila y 20 años después.</p><ul><li><b>Lo que entra cubre:</b> qué parte de las pensiones se paga con los aportes y otros ingresos de ese año.</li><li><b>Reservas:</b> para cuántos años de pensiones alcanzaría el dinero ahorrado. Si se acaba, el fondo ya no tendría reservas.</li></ul><p>El estudio proyecta hasta 2064.</p>'],
    transicion: ['Mezcla de reglas (transición)', '<p>En la propuesta de la Comisión, los aportes que usted ya tiene hoy se pagan con las reglas actuales y los años que aporte después, con las nuevas. Su pensión es una mezcla de las dos, según cuántos años aportó en cada etapa.</p>']
  };
  function abreGlosario(term) {
    var g = GL[term]; if (!g) return;
    var dlg = $('glosario');
    $('gl-t').textContent = g[0]; $('gl-c').innerHTML = g[1];
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
  }
  var info = function (term, txt) { return '<button type="button" class="info" data-term="' + term + '" aria-label="Más información: ' + txt + '">?</button>'; };
  var dif = function (v, unidadMas, unidadMenos) { return v > 0 ? unidadMas : unidadMenos; };

  var PREV = {}, VS = 'integral', VS_DATA = null;
  function pintaVS() {
    var box = $('sim-vs'); if (!box || !VS_DATA) return;
    var d = VS_DATA.d, res = VS_DATA.res, b0 = res[0], x = res.find(function (r) { return r.esc.id === VS; }) || res[1];
    document.querySelectorAll('.sim-segb').forEach(function (bt) { var on = bt.dataset.vs === x.esc.id; bt.classList.toggle('on', on); bt.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    if (!x.ok) { box.innerHTML = '<p class="sim-vs-no">Con la ' + x.esc.nombre.toLowerCase() + ' no alcanzaría a jubilarse antes de los ' + EDAD_MAX + ' años.</p>'; return; }
    var cb = function (r) { return Math.round(ext(d.sexo, r.r.edad, r.r.anio)); };
    var fila = function (etq, v0, v1, fmt, menosEsMejor, unidad) {
      var mx = Math.max(v0, v1) || 1, dv = v1 - v0;
      var cls = dv === 0 ? 'igual' : ((dv > 0) === menosEsMejor ? 'peor' : 'mejor');
      var txt = dv === 0 ? 'igual' : (dv > 0 ? '+' : '−') + fmt(Math.abs(dv)) + (unidad || '');
      return '<div class="sim-vs-f"><div class="sim-vs-e">' + etq + '</div><div class="sim-vs-b">' +
        '<div class="sim-vs-l"><span class="sim-vs-n">Hoy</span><span class="sim-vs-t"><i style="--c:#257de0" data-w="' + (v0 / mx * 100) + '"></i></span><b>' + fmt(v0) + (unidad || '') + '</b></div>' +
        '<div class="sim-vs-l"><span class="sim-vs-n">Propuesta</span><span class="sim-vs-t"><i style="--c:' + x.esc.hex + '" data-w="' + (v1 / mx * 100) + '"></i></span><b>' + fmt(v1) + (unidad || '') + '</b></div>' +
        '</div><span class="sim-delta ' + cls + '">' + txt + '</span></div>';
    };
    var n = function (v) { return String(Math.round(v)); };
    box.innerHTML = fila('Edad de jubilación', b0.r.edad, x.r.edad, n, true, ' años') +
      fila('Pensión al mes', Math.round(b0.p.monto), Math.round(x.p.monto), usd, false) +
      fila('Años cobrando pensión (aprox.)', cb(b0), cb(x), n, false, ' años');
    requestAnimationFrame(function () { requestAnimationFrame(function () { box.querySelectorAll('i[data-w]').forEach(function (i) { i.style.width = i.dataset.w + '%'; }); }); });
  }
  function anima(raiz) {
    var red = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    raiz.querySelectorAll('.sim-anima').forEach(function (el) {
      var k = el.dataset.k, to = +el.dataset.v, from = PREV[k] === undefined ? to : PREV[k];
      PREV[k] = to;
      var fmt = el.dataset.usd ? usd : function (v) { return String(Math.round(v)); };
      if (red || from === to) { el.textContent = fmt(to); return; }
      el.classList.add('cambia');
      var t0 = performance.now(), dur = 450;
      (function paso(t) {
        var f = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - f, 3);
        el.textContent = fmt(from + (to - from) * e);
        if (f < 1) requestAnimationFrame(paso); else setTimeout(function () { el.classList.remove('cambia'); }, 250);
      })(t0);
    });
  }
  var CLAVE = null;
  function render() {
    var d = lee(), err = valida(d), out = $('resultado');
    var clave = JSON.stringify(d); if (clave === CLAVE && !err) return; CLAVE = err ? null : clave;
    $('hijos-fila').hidden = d.sexo !== 'M';
    if (err) { out.innerHTML = '<p class="sim-error" role="alert">' + err + '</p>'; return; }
    var res = simula(d), base = res[0];
    var th = function (txt, term) { return '<button type="button" class="th-term" data-term="' + term + '">' + txt + '</button>'; };
    var col = function (x) { return ' data-esc="' + x.esc.id + '" style="--c:' + x.esc.hex + '"'; };
    var chip = function (cls, txt) { return '<span class="sim-delta ' + cls + '">' + txt + '</span>'; };
    var cab = res.map(function (x) {
      return '<th scope="col" class="sim-ccab"' + col(x) + '><button type="button" class="sim-csel" data-esc="' + x.esc.id + '" aria-pressed="false"><span class="esc-dot" style="background:' + x.esc.color + '"></span>' + x.esc.nombre + '</button></th>';
    }).join('');
    var fila = function (etq, celda, cls) {
      return '<tr class="' + (cls || '') + '"><th scope="row" class="sim-cetq">' + etq + '</th>' + res.map(function (x) { return '<td' + col(x) + '>' + celda(x) + '</td>'; }).join('') + '</tr>';
    };
    var no = '<span class="sim-cno">No alcanzaría antes de los ' + EDAD_MAX + ' años</span>';
    var fEdad = fila(th('Edad de jubilación', 'edad'), function (x) {
      if (!x.ok) return no;
      var c = '';
      if (x.esc.id === 'actual') c = '';
      else if (base.ok) { var dy = x.r.edad - base.r.edad; c = dy === 0 ? chip('igual', 'igual que hoy') : chip(dy > 0 ? 'peor' : 'mejor', Math.abs(dy) + (Math.abs(dy) === 1 ? ' año ' : ' años ') + (dy > 0 ? 'más tarde' : 'antes')); }
      return '<b class="sim-cbig"><span class="sim-anima" data-v="' + x.r.edad + '" data-k="edad-' + x.esc.id + '">' + x.r.edad + '</span> <small>años</small></b><span class="sim-csub">en ' + x.r.anio + '</span>' + c;
    }, 'sim-cprin');
    var fReq = fila(th('Años de aporte que se piden', 'requeridos'), function (x) {
      if (!x.ok) return '';
      return '<b class="sim-cmed">' + anosTxt(x.r.req) + '</b><span class="sim-csub">usted tendría ' + anosTxt(x.r.meses + x.r.extra) + '</span>';
    });
    var fPen = fila(th('Pensión al mes', 'pension'), function (x) {
      if (!x.ok) return '';
      var c = '';
      if (x.esc.id === 'actual') c = '';
      // se comparan porcentajes del sueldo: los montos son de años distintos y no se restan
      else if (base.ok) { var dp = Math.round(x.p.monto / x.sal * 100) - Math.round(base.p.monto / base.sal * 100); c = dp === 0 ? chip('igual', 'igual % que hoy') : chip(dp < 0 ? 'peor' : 'mejor', Math.abs(dp) + (Math.abs(dp) === 1 ? ' punto ' : ' puntos ') + (dp < 0 ? 'menos' : 'más')); }
      return '<b class="sim-cbig"><span class="sim-anima" data-v="' + Math.round(x.p.monto) + '" data-k="pen-' + x.esc.id + '" data-usd="1">' + usd(x.p.monto) + '</span></b><span class="sim-csub">' + Math.round(x.p.monto / x.sal * 100) + ' % de su sueldo</span>' + c;
    }, 'sim-cprin');
    var fApo = fila(th('Su aporte al mes', 'aporte'), function (x) {
      if (!x.ok) return '';
      var pr = prima(x.esc.id, x.r.anio, x.sal); if (!pr) return '';
      return '<b class="sim-cmed">' + usd(x.sal * pr[0] / 100) + '</b><span class="sim-csub">' + pct(pr[0], 2) + ' de su sueldo</span>' +
        '<span class="sim-csub">empleador: ' + pct(pr[1], 2) + (pr[2] ? ' · Estado: ' + pct(pr[2], 2) : '') + '</span>';
    });
    var fSbu = fila(th('Sueldo y sueldo básico ese año', 'sbu'), function (x) {
      if (!x.ok) return '';
      var v = sbuNom(x.r.anio);
      return '<b class="sim-cmed">' + usd(v) + '</b><span class="sim-csub">sueldo básico ' + x.r.anio + '</span><span class="sim-csub">su sueldo ese año: ' + usd(x.sal) + '</span><span class="sim-csub">canasta básica: ' + usd(cfbNom(x.r.anio)) + '</span>' + (x.sal < v ? chip('peor', 'su sueldo es menor') : '');
    });
    var hayNotas = false;
    var fNot = fila('Para tener en cuenta', function (x) {
      if (!x.ok) return '';
      var r = x.r, notas = [];
      if (r.extra) notas.push('+' + r.extra + ' meses por hijos.');
      if (r.primero && r.primero.anio < r.anio) notas.push('Podría desde ' + r.primero.anio + ' (' + r.primero.edad + ' años).');
      if (x.p.tope) notas.push('Recibe la pensión ' + x.p.tope + '.');
      if (x.p.peso !== undefined && x.p.peso < 1) notas.push('Mezcla reglas actuales y nuevas.');
      if (x.esc.id !== 'actual' && r.anio < REF) notas.push('Se jubila antes de 2028: aplican las reglas actuales.');
      if (notas.length) hayNotas = true;
      return notas.length ? '<span class="sim-cnota">' + notas.join('<br>') + '</span>' : '<span class="sim-cnada">—</span>';
    }, 'sim-cnotas');
    var tabla = '<div class="sim-cmp-wrap"><table class="sim-cmp"><thead><tr><th class="sim-cvacia"><span class="sr-only">Dato</span></th>' + cab + '</tr></thead><tbody>' +
      fEdad + fReq + fPen + fSbu + fApo + '</tbody></table></div>';
    var movil = '<div class="sim-movil sim-cmp-m">' + res.map(function (x) {
      var t = '<div class="sim-mv-t"><span class="esc-dot" style="background:' + x.esc.color + '"></span>' + x.esc.nombre + '</div>';
      if (!x.ok) return '<div class="sim-mv"' + col(x) + '>' + t + no + '</div>';
      var celda = function (f) { var m = f.match(new RegExp('<td[^>]*data-esc="' + x.esc.id + '"[^>]*>([\\s\\S]*?)</td>')); return m ? m[1].replace(/sim-anima/g, '') : ''; };
      return '<div class="sim-mv"' + col(x) + ' role="button" tabindex="0">' + t + '<div class="sim-mv-g">' +
        '<div><span class="sim-mv-l">Se jubila a los</span>' + celda(fEdad) + '</div>' +
        '<div><span class="sim-mv-l">Pensión al mes</span>' + celda(fPen) + '</div></div>' +
        '<div class="sim-mv-r">Pide ' + anosTxt(x.r.req) + ' de aporte · usted tendría ' + anosTxt(x.r.meses + x.r.extra) + '</div>' +
        (function () { var pr = prima(x.esc.id, x.r.anio, x.sal);
          return pr ? '<div class="sim-mv-r">Su aporte: ' + usd(x.sal * pr[0] / 100) + ' al mes (' + pct(pr[0], 2) + ')</div>' : ''; })() + '</div>';
    }).join('') + '</div>';
    var resumen = '<div class="sim-k4">' + res.map(function (x) {
      var hoy = x.esc.id === 'actual';
      var h = '<button type="button" class="sim-k' + (hoy ? ' hoy' : '') + '" data-esc="' + x.esc.id + '" style="--c:' + x.esc.hex + '"><span class="sim-k-h">' + (hoy ? 'Reglas de hoy' : x.esc.nombre) + '</span>';
      if (!x.ok) return h + '<span class="sim-k-no">No alcanzaría a jubilarse antes de los ' + EDAD_MAX + ' años</span></button>';
      h += '<span class="sim-k-l">Se jubila a los</span><span class="sim-k-v"><span class="sim-anima" data-v="' + x.r.edad + '" data-k="k-edad-' + x.esc.id + '">' + x.r.edad + '</span> años</span>' +
        '<span class="sim-k-l">Pensión al mes</span><span class="sim-k-v"><span class="sim-anima" data-v="' + Math.round(x.p.monto) + '" data-k="k-pen-' + x.esc.id + '" data-usd="1">' + usd(x.p.monto) + '</span></span>';
      if (hoy) h += '<span class="sim-k-s">en ' + x.r.anio + ' · ' + Math.round(x.p.monto / x.sal * 100) + ' % de su sueldo</span>';
      else if (base.ok) {
        var dy = x.r.edad - base.r.edad, dp = Math.round(x.p.monto - base.p.monto);
        h += '<span class="sim-k-d">' + (dy === 0 ? '<span class="sim-delta igual">misma edad</span>' : '<span class="sim-delta ' + (dy > 0 ? 'peor' : 'mejor') + '">' + (dy > 0 ? '+' : '−') + Math.abs(dy) + (Math.abs(dy) === 1 ? ' año' : ' años') + '</span>') +
          (Math.abs(dp) < 1 ? '<span class="sim-delta igual">misma pensión</span>' : '<span class="sim-delta ' + (dp < 0 ? 'peor' : 'mejor') + '">' + (dp < 0 ? '−' : '+') + usd(Math.abs(dp)) + '</span>') + '</span>';
      }
      return h + '</button>';
    }).join('') + '</div>';
    VS_DATA = { d: d, res: res };
    function general() {
      if (!base.ok) return '';
      var ok = res.slice(1).filter(function (x) { return x.ok; });
      var rango = function (arr, f) { var a = Math.min.apply(null, arr), b = Math.max.apply(null, arr); return a === b ? f(a) : 'entre ' + f(a) + ' y ' + f(b); };
      var dys = ok.map(function (x) { return x.r.edad - base.r.edad; }), pcs = ok.map(function (x) { return Math.round(x.p.monto / x.sal * 100); });
      var anos = function (n) { return n + (n === 1 ? ' año' : ' años'); };
      var eMin = Math.min.apply(null, dys), eMax = Math.max.apply(null, dys);
      var tE = eMax <= 0 ? 'a la misma edad o antes' : eMin <= 0 ? 'hasta ' + anos(eMax) + ' más tarde' : (eMin === eMax ? anos(eMax) : 'entre ' + eMin + ' y ' + anos(eMax)) + ' más tarde';
      var pMin = Math.min.apply(null, pcs), pMax = Math.max.apply(null, pcs), pHoy = Math.round(base.p.monto / base.sal * 100);
      var tP = 'recibiría ' + (pMin === pMax ? 'el ' + pMin + ' %' : 'entre el ' + pMin + ' % y el ' + pMax + ' %') + ' de su sueldo (hoy, ' + pHoy + ' %)';
      return '<div class="sim-gen"><div class="sim-gen-hoy"><span class="sim-gen-l">Con las reglas de hoy</span><span class="sim-gen-v">' + base.r.edad + ' años · ' + usd(base.p.monto) + ' al mes</span><span class="sim-gen-s">se jubilaría en ' + base.r.anio + ', con el ' + Math.round(base.p.monto / base.sal * 100) + ' % de su sueldo</span></div>' +
        '<p class="sim-gen-t">Con las propuestas de reforma se jubilaría <b>' + tE + '</b> y <b>' + tP + '</b>.</p></div>';
    }
    function fondo() {
      var filaF = function (etq, celda) {
        return '<tr><th scope="row" class="sim-cetq">' + etq + '</th>' + res.map(function (x) { return '<td' + col(x) + '>' + (x.ok ? celda(x) : '<span class="sim-cnada">—</span>') + '</td>'; }).join('') + '</tr>';
      };
      var fuera = '<span class="sim-cnada">después de ' + FIN_FONDO + '</span>';
      var cuando = function (a0) { return a0 > FIN_FONDO ? 'en ' + FIN_FONDO + ' *' : 'en ' + a0; };
      var hayFuera = res.some(function (x) { return x.ok && x.r.anio + 20 > FIN_FONDO; });
      var cubre = function (dt) { return function (x) {
        var a0 = x.r.anio + dt, a = Math.min(a0, FIN_FONDO), f = fondoEn(CLAVE_FONDO[x.esc.id], a); if (!f) return fuera;
        var c = Math.round(f.cubre * 100);
        return '<b class="sim-cmed' + (c < 100 ? ' sim-malo' : '') + '">' + c + ' %</b><span class="sim-csub">' + cuando(a0) + '</span>';
      }; };
      var reserva = function (dt) { return function (x) {
        var a0 = x.r.anio + dt, a = Math.min(a0, FIN_FONDO), f = fondoEn(CLAVE_FONDO[x.esc.id], a); if (!f) return fuera;
        if (f.reservas <= 0) return '<b class="sim-cmed sim-malo">Sin reservas</b><span class="sim-csub">' + cuando(a0) + '</span>';
        var v = f.reservas.toLocaleString('es-EC', { maximumFractionDigits: 1 });
        return '<b class="sim-cmed">' + v + ' años</b><span class="sim-csub">de pensiones, ' + cuando(a0) + '</span>';
      }; };
      var frase = function (x) {
        if (!x.ok) return '';
        var a20 = Math.min(x.r.anio + 20, FIN_FONDO), pr = prima(x.esc.id, x.r.anio, x.sal), f = fondoEn(CLAVE_FONDO[x.esc.id], a20), t = [];
        if (pr) t.push((x.esc.id === 'actual' || x.r.anio < REF || pr[0] === (prima(x.esc.id, BASE) || [])[0] ? 'Pagaría ' : 'Llegaría a pagar ') + 'el ' + pct(pr[0], 2) + ' de su sueldo.');
        if (f) {
          t.push('En ' + a20 + (x.r.anio + 20 > FIN_FONDO ? ' *' : '') + ', lo que entra al fondo pagaría el ' + Math.round(f.cubre * 100) + ' % de las pensiones.');
          t.push(f.reservas > 0 ? 'El fondo tendría reservas para ' + f.reservas.toLocaleString('es-EC', { maximumFractionDigits: 1 }) + ' años de pensiones.' : 'El fondo ya no tendría reservas.');
        }
        return '<span class="sim-cnota">' + t.join(' ') + '</span>';
      };
      var legal = '';
      if (base.ok) {
        var al = Math.min(base.r.anio, FIN_FONDO), fl = fondoEn('legal', al);
        if (fl) legal = '<p class="sim-fnota">Con las reglas actuales, si el Estado pagara el 40 % de las pensiones que le corresponde por ley, en ' + al + ' lo que entra cubriría el ' + Math.round(fl.cubre * 100) + ' % de las pensiones y ' + (fl.reservas > 0 ? 'habría reservas para ' + fl.reservas.toLocaleString('es-EC', { maximumFractionDigits: 1 }) + ' años.' : 'tampoco habría reservas.') + '</p>';
      }
      var tablaF = '<div class="sim-cmp-wrap"><table class="sim-cmp sim-fondo"><thead><tr><th class="sim-cvacia"><span class="sr-only">Dato</span></th>' + cab + '</tr></thead><tbody>' +
        '<tr class="sim-fgrupo"><th colspan="' + (res.length + 1) + '">El año en que usted se jubila</th></tr>' +
        filaF('Lo que entra cubre', cubre(0)) + filaF('Reservas del fondo', reserva(0)) +
        '<tr class="sim-fgrupo"><th colspan="' + (res.length + 1) + '">20 años después de jubilarse</th></tr>' +
        filaF('Lo que entra cubre', cubre(20)) + filaF('Reservas del fondo', reserva(20)) +
        '<tr class="sim-fgrupo"><th colspan="' + (res.length + 1) + '">En resumen, 20 años después de jubilarse</th></tr>' + filaF('', frase) + '</tbody></table></div>';
      var movilF = '<div class="sim-movil sim-cmp-m">' + res.map(function (x) {
        return '<div class="sim-mv"' + col(x) + '><div class="sim-mv-t"><span class="esc-dot" style="background:' + x.esc.color + '"></span>' + x.esc.nombre + '</div>' + (x.ok ? frase(x) : '<span class="sim-cnada">—</span>') + '</div>';
      }).join('') + '</div>';
      return '<div class="card sim-res-card sim-fondo-card"><h2 class="sim-sec"><span class="paso">3</span> ¿Cómo estaría el fondo de pensiones? ' + info('fondo', 'el fondo de pensiones') + '</h2>' +
        '<p class="sim-fintro">Según las proyecciones del estudio actuarial, que llegan hasta ' + FIN_FONDO + '.</p>' + tablaF + movilF + (hayFuera ? '<p class="sim-fnota">* Las proyecciones del estudio actuarial llegan hasta ' + FIN_FONDO + '. Cuando el año cae después, se muestran los datos de ' + FIN_FONDO + ', el último año disponible.</p>' : '') + legal + '</div>';
    }
    var ref = $('sbu-ref');
    if (ref) ref.innerHTML = base.ok ? 'Use el sueldo que espera tener al jubilarse. Referencia: el sueldo básico sería de <b>' + usd(sbuNom(base.r.anio)) + '</b> en ' + base.r.anio + '.' : 'Use el sueldo que espera tener al jubilarse.';
    var pedido = d.desde && d.desde > BASE ? ' (desde ' + d.desde + ')' : '';
    out.innerHTML = ''+
      '<div class="card sim-res-card"><h2 class="sim-sec"><span class="paso">2</span> Su resultado' + pedido + '</h2>' +
      general() + tabla + movil +
      '</div>' +
      '<p class="sim-supuestos"><strong>Supuestos:</strong> aporta todos los meses hasta jubilarse; edad a diciembre de 2026; el sueldo que ingresa es el que tendrá al jubilarse; el sueldo básico y la canasta son los proyectados para ese año.</p>' +
      fondo();
    anima(out);
    dibuja(d, res);
    if (ACTIVO) resalta(ACTIVO, true);
  }

  // ---------- gráficos interactivos (ECharts) ----------
  var CH = {}, ACTIVO = null, TXT = '#1d2433', TXT2 = '#5a6478', GRID = '#e6eaf1';
  var FONT = '"Open Sans",system-ui,sans-serif';
  function chart(id) {
    if (!window.echarts || !$(id)) return null;
    if (!CH[id]) {
      CH[id] = echarts.init($(id), null, { renderer: 'svg' });
      if (id !== 'g-vida') { CH[id].group = 'sim'; echarts.connect('sim'); }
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
      tooltip: { trigger: 'axis', confine: true, extraCssText: 'max-width:300px;white-space:normal;', backgroundColor: '#fff', borderColor: '#dde3ec', textStyle: { color: TXT, fontFamily: FONT, fontSize: 13 },
        axisPointer: { type: 'line', lineStyle: { color: '#8a94a6', type: 'dashed' } } },
      animationDuration: 500, animationDurationUpdate: 400
    };
  }
  var punto = function (c) { return '<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:' + c + ';margin-right:6px"></span>'; };
  function dibuja(d, res) {
    ULT = { d: d, res: res }; dibujaVida();
    var nv = $('nota-vida'), np = $('nota-pension'), b0 = res[0];
    if (nv && b0.ok) {
      var peor = null;
      res.slice(1).forEach(function (x) { if (x.ok && (!peor || x.r.edad > peor.r.edad)) peor = x; });
      var cb = function (x) { return Math.round(ext(d.sexo, x.r.edad, x.r.anio)); };
      nv.innerHTML = peor && peor.r.edad > b0.r.edad ? '<b>Nota:</b> con la ' + peor.esc.nombre.toLowerCase().replace('propuesta de la comisión', 'propuesta de la Comisión') + ' aportaría ' + (peor.r.edad - b0.r.edad) + ' años más y cobraría pensión unos ' + (cb(b0) - cb(peor)) + ' años menos que hoy.' : '<b>Nota:</b> la parte clara son años aportando; la oscura, años cobrando pensión.';
    }
    if (np) np.innerHTML = '<b>Nota:</b> el punto marca su resultado. Si se jubila más tarde, su pensión sube.';
    var c1 = chart('g-pension'), c2 = chart('g-aportes');
    if (!c1) return;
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
    o1.series.push({ name: 'Su sueldo', type: 'line', data: cv.edades.map(function (e) { return Math.round(sueldoEn(d, BASE + (e - d.edad))); }), symbol: 'none',
      lineStyle: { width: 1.5, type: 'dashed', color: '#8a94a6' }, itemStyle: { color: '#8a94a6' }, silent: true, blur: { lineStyle: { opacity: 1 } } });
    o1.xAxis.data = cats;
    if (c1.getWidth() < 600) o1.grid.top = 78;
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
    if (c2) c2.setOption(o2, true);
  }
  var ULT = null;
  function rgba(h, a) { var n = parseInt(h.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')'; }
  function dibujaVida() {
    var c = chart('g-vida'); if (!c || !ULT) return;
    var d = ULT.d, res = ULT.res.slice().reverse();
    var xmin = Math.floor(d.edad / 5) * 5, xmax = 60, ang = c.getWidth() < 520;
    var cats = res.map(function (x) { return x.esc.nombre; });
    var base = [], trab = [], jub = [];
    res.forEach(function (x, i) {
      var apaga = ACTIVO && ACTIVO !== x.esc.id ? 0.25 : 1;
      base.push(d.edad);
      if (!x.ok) { trab.push({ value: EDAD_MAX - d.edad, itemStyle: { color: '#c9d1dd', opacity: apaga } }); jub.push({ value: 0 }); return; }
      var cobra = Math.round(ext(d.sexo, x.r.edad, x.r.anio));
      xmax = Math.max(xmax, x.r.edad + cobra);
      trab.push({ value: x.r.edad - d.edad, xi: i, itemStyle: { color: rgba(x.esc.hex, 0.3 * apaga), borderRadius: [4, 0, 0, 4] } });
      jub.push({ value: cobra, xi: i, cobra: cobra, itemStyle: { color: apaga < 1 ? rgba(x.esc.hex, 0.25) : x.esc.hex, borderRadius: [0, 4, 4, 0] }, label: { color: apaga < 1 ? TXT2 : '#fff' } });
    });
    var lbl = function (pre) { return { show: true, color: TXT, fontFamily: FONT, fontSize: 12, fontWeight: 600, formatter: function (p) { return p.value >= 3 ? pre(p) : ''; }, fontSize: 12 }; };
    c.setOption({
      animationDurationUpdate: 450,
      grid: { left: ang ? 16 : 8, right: ang ? 12 : 24, top: ang ? 24 : 30, bottom: 44, containLabel: true },
      tooltip: { trigger: 'axis', confine: true, extraCssText: 'max-width:300px;white-space:normal;', axisPointer: { type: 'shadow' }, backgroundColor: '#fff', borderColor: GRID, textStyle: { color: TXT, fontFamily: FONT },
        formatter: function (ps) {
          var p = ps.find(function (q) { return q.data && q.data.xi !== undefined; }); if (!p) return ps[0].name + '<br>No alcanzaría a jubilarse';
          var x = res[p.data.xi], cobra = ps.find(function (q) { return q.seriesName === 'Cobrando'; }).data.cobra;
          return '<b>' + x.esc.nombre + '</b><br>Hoy: ' + d.edad + ' años<br>Aporta ' + (x.r.edad - d.edad) + ' años más, hasta ' + x.r.anio +
            '<br>Se jubila a los <b>' + x.r.edad + ' años</b> con ' + usd(x.p.monto) + ' al mes<br>Cobraría unos <b>' + cobra + ' años</b> (esperanza de vida promedio a esa edad)';
        } },
      xAxis: { type: 'value', min: xmin, max: Math.min(105, Math.ceil(xmax / 5) * 5), interval: ang ? 10 : 5, name: 'Edad', nameLocation: 'middle', nameGap: 28, nameTextStyle: { color: TXT2, fontFamily: FONT },
        axisLabel: { color: TXT2, fontFamily: FONT }, splitLine: { lineStyle: { color: GRID } } },
      yAxis: { type: 'category', data: cats, axisTick: { show: false }, axisLine: { show: false },
        axisLabel: ang ? { inside: true, align: 'left', verticalAlign: 'bottom', padding: [0, 0, 19, 2], color: TXT, fontFamily: FONT, fontSize: 12.5, fontWeight: 700 } : { color: TXT, fontFamily: FONT, fontSize: 12.5, fontWeight: 600, width: 130, overflow: 'break' } },
      series: [
        { name: 'base', type: 'bar', stack: 'v', data: base, itemStyle: { color: 'transparent' }, silent: true, barWidth: ang ? 24 : 30 },
        { name: 'Aportando', type: 'bar', stack: 'v', data: trab, label: Object.assign(lbl(function (p) { return p.data.xi !== undefined ? 'Aporta ' + p.value + ' años' : 'No alcanza'; }), { color: TXT }) },
        { name: 'Cobrando', type: 'bar', stack: 'v', data: jub, label: Object.assign(lbl(function (p) { return 'Cobra ~' + p.value + ' años'; }), { color: '#fff' }) }
      ]
    }, true);
  }
  function resalta(id, silencioso) {
    var esc = ESC.find(function (e) { return e.id === id; });
    var mismo = ACTIVO === id && !silencioso;
    ACTIVO = mismo ? null : id;
    document.querySelectorAll('.sim-cmp [data-esc], .sim-mv[data-esc], .sim-k[data-esc]').forEach(function (c) { c.classList.toggle('activa', c.dataset.esc === ACTIVO); if (c.tagName === 'BUTTON') c.setAttribute('aria-pressed', c.dataset.esc === ACTIVO ? 'true' : 'false'); });
    document.querySelectorAll('.sim-cmp, .sim-movil, .sim-k4').forEach(function (c) { c.classList.toggle('con-activa', !!ACTIVO); });
    Object.keys(CH).forEach(function (k) {
      CH[k].dispatchAction({ type: 'downplay' });
      if (k === 'g-vida') { dibujaVida(); return; }
      if (ACTIVO) CH[k].dispatchAction({ type: 'highlight', seriesName: esc.nombre });
    });
  }

  function init() {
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
    document.querySelectorAll('.sim-tab').forEach(function (t) {
      t.addEventListener('click', function () {
        document.querySelectorAll('.sim-tab').forEach(function (o) { o.setAttribute('aria-selected', o === t ? 'true' : 'false'); });
        document.querySelectorAll('.sim-panel').forEach(function (pn) { pn.hidden = pn.id !== t.dataset.tab; });
        Object.keys(CH).forEach(function (k) { CH[k].resize(); });
      });
    });
    $('resultado').addEventListener('click', function (e) {
      if (e.target.closest('[data-term]')) return;
      var sb = e.target.closest('.sim-segb'); if (sb) { VS = sb.dataset.vs; pintaVS(); resalta(VS, true); return; }
      var c = e.target.closest('.sim-cmp [data-esc], .sim-mv[data-esc], .sim-k[data-esc]'); if (c) resalta(c.dataset.esc);
    });
    var ir = $('ir-resultado');
    if (ir && 'IntersectionObserver' in window) {
      new IntersectionObserver(function (es) { ir.classList.toggle('oculto', es[0].isIntersecting || es[0].boundingClientRect.top < 0); }, { rootMargin: '0px 0px -55% 0px' }).observe($('resultado'));
      ir.addEventListener('click', function () { $('resultado').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
    }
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
