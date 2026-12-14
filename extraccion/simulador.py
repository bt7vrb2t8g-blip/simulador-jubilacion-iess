"""Genera sitio/data/simulador.js a partir de datos/*.csv.

Uso (desde la raíz del repositorio):  python3 extraccion/simulador.py

Además de copiar las tablas del estudio IVM, este script calcula dos insumos que el
estudio no publica en forma de tabla:

1. Esperanza de vida por edad simple: se ajusta una ley de Gompertz a las esperanzas de
   vida a los 60, 65 y 70 años de la tabla 10.1 (p. 429). El ajuste reproduce los tres
   valores publicados. Para hombres y mujeres se mantiene la pendiente y se calibra el
   nivel con la esperanza de vida a los 60 años de la tabla 1.4 (p. 59).
2. Requisitos de la reforma urgente: el estudio fija el Coeficiente de Sostenibilidad
   Demográfica en 1,20 (p. 512), pero no publica la tabla por edad y año. Se estima
   escalando el aumento de requisitos de la reforma integral (tabla 10.2) por 1,20 / 1,60:
   requisito urgente = requisito vigente + 75 % del aumento que pide la reforma integral
   en esa edad y año. Donde la tabla 10.2 termina porque el requisito ya no es alcanzable,
   el aumento de la integral se prolonga con 10 meses por año.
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

# ---------- Requisitos (meses de aporte) ----------
def vigente(edad):
    if edad >= 70: return 120
    if edad >= 65: return 180
    if edad >= 60: return 360
    return 480


integral = {}
for r in lee('integral_meses_requeridos.csv'):
    integral.setdefault(int(r['edad']), {})[int(r['anio'])] = int(r['meses'])
ANIOS = range(2027, 2065)


def acumulado(anio):  # meses adicionales acumulados de la transición (1, 2, 3, ... 10 por año)
    k = anio - int(P['inicio_reforma']) + 1
    return sum(min(i, 10) for i in range(1, k + 1)) if k > 0 else 0


factor = P['csd_urgente'] / P['csd_integral']
urgente = {}
for edad in range(55, 100):
    fila, ultimo = {}, None
    for anio in ANIOS:
        req_i = integral.get(edad, {}).get(anio)
        if req_i is None and ultimo is not None:
            req_i = ultimo[1] + 10 * (anio - ultimo[0])
        elif req_i is not None:
            ultimo = (anio, req_i)
        if req_i is None:
            continue
        req = vigente(edad) + round(factor * (req_i - vigente(edad)))
        if req <= (edad - 15) * 12:  # solo es alcanzable si se empezó a aportar desde los 15 años
            fila[anio] = req
    if fila:
        urgente[edad] = fila

comision = {}
for r in lee('comision_anios_requeridos.csv'):
    comision[int(r['edad'])] = {int(k): round(float(v) * 12) for k, v in r.items() if k != 'edad'}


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
    'integral': {
        'meses': integral,
        'coef_aportes': {int(r['anios_aporte']): float(r['coeficiente']) for r in lee('integral_coef_aportes.csv')},
        'coef_edad': {int(r['edad']): float(r['coeficiente']) for r in lee('integral_coef_edad.csv')},
        'coef_ingreso': tramos('integral_coef_ingreso.csv', 'bc_cfbc_desde', 'bc_cfbc_hasta'),
        'coef_demografico': tramos('integral_coef_demografico.csv', 'soporte_desde', 'soporte_hasta'),
    },
    'urgente': {'meses': urgente},
    'comision': {'meses': comision},
    'soporte': {int(r['anio']): float(r['poblacion_20_64_sobre_65_mas']) for r in lee('soporte_ecuador_onu.csv')},
    'ev': EV,
    'gompertz': {'b': B, 'a': A},
}

salida = os.path.join(RAIZ, 'sitio', 'data', 'simulador.js')
with open(salida, 'w', encoding='utf-8') as f:
    f.write('/* Generado por extraccion/simulador.py desde datos/*.csv. No editar a mano. */\n')
    f.write('window.SIM = ' + json.dumps(datos, ensure_ascii=False, separators=(',', ':')) + ';\n')
print('Escrito', salida, os.path.getsize(salida), 'bytes')
for e in (55, 60, 63, 65, 70, 75, 80):
    print(e, [urgente.get(e, {}).get(a) for a in (2027, 2028, 2030, 2035, 2040, 2050, 2064)])
