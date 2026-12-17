# Cronómetro de Caminadora (30 min)

Aplicación web progresiva (PWA) pensada para rutinas de caminata por intervalos en caminadora, configurada por defecto en **5 rondas de 3 minutos a paso lento y 3 minutos a paso rápido** (30 minutos en total).

## ¿Cómo funciona?

1. **Configura tu rutina en una sola pantalla (sin scroll):**
   * En la parte superior ves la **duración total** calculada al instante y una **barra visual proporcional** con la secuencia completa de intervalos.
   * Toca **Calentamiento**, **Paso Lento** o **Paso Rápido** para abrir el editor rápido con accesos directos (`Omitir`, `1:00`, `2:00`, `3:00`, `5:00`) o ajustar minutos y segundos con precisión.
   * Ajusta las **Rondas** directamente con `−` y `+`. Tus preferencias se guardan automáticamente en el navegador.

2. **Entrenamiento activo de alta visibilidad:**
   * Pulsa **Comenzar Caminata** para ver un cronómetro circular de gran tamaño, barra superior con el **progreso visual de cada ronda** y controles tipo reproductor (**Anterior · Pausar/Reanudar · Siguiente**) con el botón **Salir** separado arriba a la izquierda para evitar toques accidentales.
   * **Colores por zona de esfuerzo:**
     * **Calentamiento:** Naranja ámbar (preparación inicial).
     * **Paso Lento:** Azul cian (ritmo suave y recuperación).
     * **Paso Rápido:** Coral carmesí (ritmo firme y constante).
     * **Sesión Completada:** Verde esmeralda (meta alcanzada).
   * **Cuenta regresiva armónica:** En los últimos 3 segundos de cada bloque, el anillo emite pulsos visuales con el color de la **siguiente fase** junto con un aviso anticipado del cambio de ritmo.

3. **Alertas, vibración y pantalla siempre encendida:**
   * Tonos diferenciados por fase mediante Web Audio API, opción rápida para probar sonidos o silenciar en cualquier momento y vibración en dispositivos móviles compatibles.
   * Mantiene la pantalla encendida (*Screen Wake Lock*) durante la caminata y sincroniza el tiempo exacto automáticamente si cambias de app o bloqueas el teléfono brevemente.

4. **Instálala como App en Android, iPhone o computadora (funciona sin internet):**
   * Incluye manifiesto PWA completo, iconos adaptativos y caché offline (*Service Worker*) para abrirse al instante incluso en modo avión o sin conexión en el gimnasio.
   * **Android (Chrome):** Toca el botón de **descarga/instalar** en la esquina superior derecha (o el menú **⋮ → Instalar aplicación**) para instalarla en tu cajón de aplicaciones sin barra de navegador.
   * **iPhone / iPad (Safari):** Toca **Compartir** y elige **"Agregar a inicio"**.

---

## Usar en línea

Abre el siguiente enlace desde tu celular o computadora:

https://brauliofv.github.io/cronometro-caminadora/

---

## Apoya este proyecto

Si esta herramienta te resulta útil en tus entrenamientos diarios, puedes apoyar su desarrollo aquí:  
[Apoyar en Ko-fi](https://ko-fi.com/brauliofv)
