"""Genera sitio/data/simulador.js a partir de datos/*.csv.

Uso (desde la raíz del repositorio):  python3 extraccion/simulador.py

Además de copiar las tablas del estudio IVM, este script prepara:

1. Esperanza de vida por edad simple: se ajusta una ley de Gompertz a las esperanzas de
   vida a los 60, 65 y 70 años de la tabla 10.1 (p. 429). El ajuste reproduce los tres
   valores publicados. Para hombres y mujeres se mantiene la pendiente y se calibra el
   nivel con la esperanza de vida a los 60 años de la tabla 1.4 (p. 59).
2. Los meses de imposiciones requeridos por edad (55 a 99) y año (2024 a 2099) de los
   cuatro escenarios vienen de las tablas EdadImposiciones*.tsv de la Dirección Actuarial
   (mismas tablas que usa R/Comparacion.R). Celda vacía = a esa edad y en ese año no es
   posible jubilarse.
"""
import csv, json, math, os

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIR = os.path.join(RAIZ, 'datos')


def lee(nombre):
    with open(os.path.join(DIR, nombre), encoding='utf-8') as f:
        return list(csv.DictReader(f))


P = {r['clave']: float(r['valor']) for r in lee('parametros.csv')}
FUENTES = {r['clave']: {'descripcion': r['descripcion'], 'fuente': r['fuente']} for r in lee('parametros.csv')}

# ---------- Esperanza de vida (Gompertz) ----------
def ev(a, b, x, dt=0.02):
    s, t, h = 0.0, 0.0, a / b * math.exp(b * x)
    while t < 70:
        s += math.exp(-h * (math.exp(b * (t + dt / 2)) - 1)) * dt
        t += dt
    return s


def biseccion(f, lo, hi, n=60):
    flo = f(lo)
    for _ in range(n):
        m = (lo + hi) / 2
        fm = f(m)
        if (fm > 0) == (flo > 0):
            lo, flo = m, fm
        else:
            hi = m
    return (lo + hi) / 2


def a_para(b, x, objetivo):
    return math.exp(biseccion(lambda la: ev(math.exp(la), b, x) - objetivo, -25, 0))


B = biseccion(lambda b: ev(a_para(b, 60, P['ev60']), b, 70) - P['ev70'], 0.03, 0.2, 40)
A = {'T': a_para(B, 60, P['ev60']), 'H': a_para(B, 60, P['ev60_hombres']), 'M': a_para(B, 60, P['ev60_mujeres'])}
EDADES = range(40, 101)
EV = {k: {x: round(ev(a, B, x), 2) for x in EDADES} for k, a in A.items()}
assert abs(EV['T'][65] - P['ev65']) < 0.1, EV['T'][65]

# ---------- Requisitos (meses de imposiciones) ----------
def tabla_tsv(nombre):
    with open(os.path.join(DIR, nombre), encoding='utf-8') as f:
        filas = list(csv.reader(f, delimiter='\t'))
    anios = [int(h) for h in filas[0][1:] if h.strip()]
    t = {}
    for r in filas[1:]:
        if not r or not r[0].strip():
            continue
        t[int(r[0])] = {a: int(float(v)) for a, v in zip(anios, r[1:]) if v.strip()}
    return t


MESES = {k: tabla_tsv('EdadImposiciones%s.tsv' % n) for k, n in
         (('actual', 'Base'), ('integral', 'Integral'), ('urgente', 'Urgente'), ('comision', 'Comision'))}


def tramos(nombre, desde, hasta):
    return [[float(r[desde]), float(r[hasta]) if r[hasta] else None, float(r['coeficiente'])] for r in lee(nombre)]


vig = lee('reglas_vigentes.csv')
datos = {
    'generado': 'extraccion/simulador.py',
    'param': P,
    'fuentes_param': FUENTES,
    'vigente': {
        'coeficientes': {int(r['anios_aporte']): float(r['coeficiente']) for r in lee('coeficientes_vigentes.csv')},
        'minima_sbu': [[int(r['desde']), int(r['hasta']), float(r['valor'])] for r in vig if r['regla'] == 'pension_minima_sbu'],
        'maxima_sbu': [[int(r['desde']), int(r['hasta']), float(r['valor'])] for r in vig if r['regla'] == 'pension_maxima_sbu'],
    },
    'meses': MESES,
    'integral': {
        'coef_aportes': {int(r['anios_aporte']): float(r['coeficiente']) for r in lee('integral_coef_aportes.csv')},
        'coef_edad': {int(r['edad']): float(r['coeficiente']) for r in lee('integral_coef_edad.csv')},
        'coef_ingreso': tramos('integral_coef_ingreso.csv', 'bc_cfbc_desde', 'bc_cfbc_hasta'),
        'coef_demografico': tramos('integral_coef_demografico.csv', 'soporte_desde', 'soporte_hasta'),
    },
    'soporte': {int(r['anio']): float(r['poblacion_20_64_sobre_65_mas']) for r in lee('soporte_ecuador_onu.csv')},
    'ev': EV,
    'gompertz': {'b': B, 'a': A},
    # Complemento (estructura Simulador.xlsx): fondo, demografía y primas por escenario
    'fondo': {},
    'demografia': {int(r['anio']): [int(r['afiliados']), int(r['pensionistas'])] for r in lee('demografia_ivm.csv')},
    'primas': {},
}
# Esperanza de vida oficial (tabla dinámica IESS, SGO): pensionistas de vejez desde 60 años;
# de 55 a 59 años, extrapolada: log(qx) lineal ajustado a 60-69 y e_x = (1-q_x)(1+e_{x+1}) + q_x/2. ext[sexo][edad] = {año: años}
datos['ext'] = {}
for r in lee('esperanza_vida_iess.csv'):
    datos['ext'].setdefault(r['sexo'], {}).setdefault(int(r['edad']), {})[int(r['anio'])] = round(float(r['ext']), 4)
# Sueldo básico y canasta familiar nominales por año (salarios.RData), como en Comparacion.R
datos['nominal'] = {int(r['anio']): [float(r['sbu']), float(r['cfb']), float(r['ipc'])] for r in lee('sbu_cfb_nominal.csv')}
# Relación de soporte de la DAIE: Poblacion (salarios.RData), edades 20-64 sobre 65-100
datos['soporte_iess'] = {int(r['anio']): float(r['relacion_20_64_sobre_65_mas']) for r in lee('soporte_iess.csv')}
for r in lee('fondo_ivm.csv'):
    datos['fondo'].setdefault(r['escenario'], {})[int(r['anio'])] = [
        round(float(r['ingresos_usd'])), round(float(r['egresos_usd'])), round(float(r['reserva_usd']))]
for r in lee('primas_ivm.csv'):
    datos['primas'].setdefault(r['escenario'], {})[int(r['anio'])] = [
        float(r['trabajador']), float(r['empleador']), float(r['estado']) if r['estado'] else None]

salida = os.path.join(RAIZ, 'sitio', 'data', 'simulador.js')
with open(salida, 'w', encoding='utf-8') as f:
    f.write('/* Generado por extraccion/simulador.py desde datos/*.csv. No editar a mano. */\n')
    f.write('window.SIM = ' + json.dumps(datos, ensure_ascii=False, separators=(',', ':')) + ';\n')
print('Escrito', salida, os.path.getsize(salida), 'bytes')
for k, t in MESES.items():
    print(k, [t[e].get(2040) for e in (55, 60, 65, 70)])
