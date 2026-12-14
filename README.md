# Simulador ciudadano de jubilación (IESS · IVM)

Página web estática para que la ciudadanía estime **cuándo podría jubilarse y cuánto recibiría**
bajo la normativa actual y las tres propuestas de reforma analizadas en el estudio actuarial del
Seguro de Invalidez, Vejez y Muerte (IVM) con corte al 31-dic-2024: reforma integral, reforma
urgente y propuesta de la Comisión Interdisciplinaria. Es una **estimación referencial**, no un
cálculo oficial. Prototipo no oficial.

## Cómo funciona

```
datos/*.csv  ──►  extraccion/simulador.py  ──►  sitio/data/simulador.js  ──►  sitio/ (HTML + JS)
```

- `datos/`: reglas de cada escenario en CSV; cada archivo cita la página del PDF del
  estudio IVM de donde sale (requisitos de edad y aportes, coeficientes, mínimos y máximos).
- `datos/EdadImposiciones*.tsv`: meses de imposiciones requeridos por edad (55–99) y año
  (2024–2099) en cada escenario, elaborados por la DAIE. `R/Comparacion.R` es el cálculo de
  referencia de la edad de jubilación; el simulador aplica el mismo algoritmo en `sitio/js/simulador.js`.
- `extraccion/simulador.py` (Python 3, sin dependencias) arma `sitio/data/simulador.js` y estima
  la esperanza de vida por edad (ajuste de Gompertz a la tabla 10.1, que reproduce sus tres valores).
- La relación de soporte de Ecuador (20–64 / 65+) viene de ONU, World Population Prospects 2024.
- `sitio/`: la página (gráficos con ECharts incluido en `sitio/js/vendor/`, licencia Apache 2.0). No contiene cifras propias: todo lo lee de `sitio/data/simulador.js`.
- GitHub Actions publica `sitio/` en GitHub Pages en cada cambio a `main`.

Después de cambiar un CSV: `python3 extraccion/simulador.py` y hacer *commit*.

## Probar en la computadora

Abrir `sitio/index.html` en el navegador.
