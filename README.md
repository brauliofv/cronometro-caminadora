# Cronómetro Caminadora & Descansos

![PWA](https://img.shields.io/badge/PWA-Offline--First-30D158?style=flat-square)
![Sin Build](https://img.shields.io/badge/Arquitectura-Sin%20build%20(Vanilla%20JS)-5AC8FA?style=flat-square)
![Licencia MIT](https://img.shields.io/badge/Licencia-MIT-8E8E93?style=flat-square)

Aplicación web progresiva (**PWA**) en español, sin compilación y de funcionamiento **100 % local y sin internet**, que reúne dos herramientas pensadas para entrenar desde el celular con interfaz OLED de alto contraste:

1. **Caminadora:** cronómetro por intervalos con cadencia visual (pisadas `IZQ / DER` + péndulo suave) y audio binario continuo incluso con la **pantalla bloqueada**.
2. **Descansos:** temporizador de recuperación gigante para casa o gimnasio (legible a 2–3 metros), con presets separados para series y ejercicios, alertas por voz y control opcional por **comandos de voz en español (`es-MX`)**.

**Pruébala en línea:** [brauliofv.github.io/cronometro-caminadora](https://brauliofv.github.io/cronometro-caminadora/)

---

## Características principales

### Modo Caminadora (intervalos + cadencia)
* **Configuración rápida en una pantalla:** rutina por defecto de **5 rondas × 3 min paso lento + 3 min paso rápido (30 min)**, con calentamiento opcional y barra proporcional de todos los bloques.
* **Cálculo automático de cadencia 2×:** ajusta tu paso lento (por defecto `60 ppm`) y la app calcula automáticamente el doble para el paso rápido (`120 ppm`).
* **Visualización cómoda sin destellos:** pisadas alternas **`IZQ / DER`** acompañadas de un péndulo armónico que anticipa cada paso sin parpadeos molestos.
* **Audio continuo con pantalla bloqueada:** señal sonora binaria izquierda/derecha generada dinámicamente en el dispositivo (sin archivos MP3 externos) y compatible con controles multimedia (`MediaSession`).
* **Zonas de color de alta visibilidad:**
  * **Calentamiento:** naranja (`#FF9F0A`)
  * **Paso Lento:** azul (`#5AC8FA`)
  * **Paso Rápido:** coral (`#FF375F`)
  * **Completado:** verde (`#30D158`)
* **Anticipación y controles seguros:** pulso visual y aviso en los últimos 3 segundos antes de cambiar de fase, vibración en móviles compatibles y botón **Salir** separado para evitar toques accidentales.

### Modo Descansos (recuperación entre series y ejercicios)
* **Dos modos claros de descanso:**
  * **Descanso entre series:** presets rápidos de `60 s` (1 min) y `120 s` (2 min), además de edición libre.
  * **Descanso entre ejercicios:** presets rápidos de `120 s` (2 min) y `180 s` (3 min), además de edición libre.
* **Enfoque simple:** sin contador de series ni historial, solo temporizadores claros legibles a 2–3 metros.
* **Controles durante la cuenta regresiva:** `−15 s`, `+15 s`, `Reiniciar`, `Saltar`, `Pausar / Reanudar` y cambio rápido entre descanso de serie o ejercicio.
* **Alertas sensoriales configurables:**
  * Campana sintetizada con **Web Audio API**.
  * Aviso progresivo opcional a los **10 segundos** y **3-2-1** antes de terminar.
  * Síntesis de voz (`speechSynthesis`) **offline y personalizable**: por defecto dice *"Siguiente serie"* o *"Siguiente ejercicio"*, pero puedes escribir tus propias frases motivadoras (ej. *"¡Ánimo Luisa, ve por más!"*).
  * Vibración (`navigator.vibrate`) en dispositivos compatibles.
* **Control por voz opcional (`es-MX`):**
  * Reconocimiento continuo con protección anti-doble disparo de `1.5 s`.
  * Comandos configurables por el usuario:
    * *"serie"* / *"descanso"* → inicia descanso entre series.
    * *"ejercicio"* / *"cambio"* → inicia descanso entre ejercicios.
    * *"más quince"* / *"quince"* → suma `+15 s`.
    * *"saltar"* / *"listo"* → finaliza el descanso.
    * *"pausa"* / *"pausar"* / *"reanudar"* → pausa o reanuda.
  * Si niegas el permiso de micrófono o el navegador no soporta voz, la app sigue funcionando sin interrupciones con los controles táctiles.

### Experiencia general
* **Transición fluida** entre **Caminadora** y **Descansos** respetando `prefers-reduced-motion`.
* **Guía animada integrada** (4 pasos): introducción, Caminadora, Descansos y control por voz.
* **Pantalla siempre encendida** (*Screen Wake Lock API*) con reactivación automática al volver a la pestaña.
* **Privacidad total:** todos los ajustes se guardan únicamente en el `localStorage` del navegador. No hay cuentas, seguimiento ni servidores externos.

---

## Instalación como App (PWA)

La app funciona completamente sin conexión después de abrirla una primera vez gracias al *Service Worker*.

* **Android (Chrome):** toca el botón de **instalar** dentro de la app o el menú **⋮ → Instalar aplicación**.
* **iPhone / iPad (Safari):** toca **Compartir** y selecciona **Agregar a pantalla de inicio**.
* **Computadora (Chrome / Edge):** haz clic en el icono de instalación en la barra de direcciones.

---

## Estructura del proyecto

```text
cronometro-caminadora/
├── index.html              # Interfaz completa, estilos OLED y lógica del modo Caminadora
├── rest-timer.js           # Módulo del modo Descansos, voz (es-MX) y guía animada
├── sw.js                   # Service Worker (caché offline y actualización sincronizada)
├── manifest.webmanifest    # Manifiesto PWA con rutas relativas (compatible con GitHub Pages)
├── icons/                  # Iconos SVG, PNG (192/512), maskable y apple-touch-icon
├── server.js               # Servidor Express opcional para desarrollo local
├── package.json            # Scripts de inicio y verificación sintáctica
├── LICENSE                 # Licencia MIT
└── README.md
```

---

## Ejecutar en local

No requiere paso de compilación (*build*) ni variables de entorno.

### Opción 1: Con Node.js / Express (recomendado)
```bash
git clone https://github.com/brauliofv/cronometro-caminadora.git
cd cronometro-caminadora
npm install
npm start
```
Luego abre `http://localhost:3000` en tu navegador.

### Opción 2: Servidor estático
También puedes servir la carpeta raíz con cualquier servidor estático (por ejemplo Live Server de VS Code, `npx serve .` o **GitHub Pages**), ya que todas las rutas de la PWA son relativas (`./`).

> **Nota:** Algunas funciones del navegador (Service Worker, Wake Lock y reconocimiento de voz) requieren `HTTPS` o `localhost`.

---

## Cómo actualizar la caché al hacer cambios

El Service Worker usa estrategia **Network-First** para `index.html`, archivos `.js` y `manifest.webmanifest`, y caché local para iconos y fuentes. Cuando modifiques la interfaz o la lógica:

1. Sube el parámetro de versión en `index.html`:
   ```html
   <script src="./rest-timer.js?v=13" defer></script>
   ```
2. Actualiza `CACHE_NAME` y `PRECACHE_URLS` en `sw.js` para que coincidan con esa misma versión.

---

## Compatibilidad

| Función | Android (Chrome) | iOS (Safari) | Escritorio (Chrome / Edge) |
| --- | :---: | :---: | :---: |
| Cronómetro y cadencia | Sí | Sí | Sí |
| Instalación PWA / Offline | Sí | Sí | Sí |
| Audio continuo bloqueado | Sí | Limitado por iOS | Sí |
| Screen Wake Lock | Sí | iOS 16.4+ | Sí |
| Control por voz (`es-MX`) | Sí | Parcial / limitado | Sí (Chrome) |
| Vibración | Sí | No soportado | No aplica |

---

## Contribuir

¡Las ideas, reportes de errores y mejoras son bienvenidos!

1. Abre un **Issue** describiendo el error (modelo de teléfono, navegador y pasos para reproducirlo) o tu propuesta de mejora.
2. Haz un **Fork** del repositorio y crea una rama descriptiva:
   ```bash
   git checkout -b feature/mi-mejora
   ```
3. Mantén las convenciones del proyecto:
   * Textos de la interfaz en **español**.
   * Sin dependencias pesadas ni paso de build obligatorio.
   * Audios generados en el dispositivo (Web Audio API / PCM), sin depender de servidores externos.
   * Rutas relativas (`./`) para conservar la compatibilidad con GitHub Pages.
4. Verifica la sintaxis antes de abrir el Pull Request:
   ```bash
   npm run lint
   node --check rest-timer.js && node --check sw.js
   ```
5. Envía tu **Pull Request** explicando brevemente qué cambia y cómo lo probaste.

---

## Apoya este proyecto

Si esta herramienta te ayuda en tus entrenamientos diarios, puedes apoyar su desarrollo en:  
[Apoyar en Ko-fi](https://ko-fi.com/brauliofv)

---

## Licencia

Distribuido bajo la licencia **MIT**. Consulta el archivo [LICENSE](LICENSE) para más detalles.
