# Módulo 7: Cuenta Regresiva — Especificación Funcional

## 1. Objetivo y Problema que Resuelve
Servir como reloj visual de bienvenida y aviso previo para el inicio ordenado de los cultos, transmisiones en vivo, escuelas dominicales y vigilias.
Muestra un cronómetro grande, solemne y elegante que se visualiza con nitidez a larga distancia en el templo, evitando retrasos y manteniendo informada a la congregación.

## 2. Motor de Tiempo sin Desfase (Drift-Free)
- El cálculo del tiempo restante se realiza comparando marcas de tiempo absolutas (`Date.now()` / timestamp meta) en lugar de contadores simples con `setInterval`, lo cual garantiza precisión absoluta de milisegundos sin desfases acumulativos si la CPU entra en alta carga.
- Estado sincronizado en tiempo real por IPC entre la vista del operador y la pantalla congregacional.

## 3. Controles Principales
- **Duración y Preajustes:** Botones rápidos (`5 min`, `10 min`, `15 min`, `30 min`), ajustes de segundos/minutos (`-15 seg`, `+15 seg`, `-1 min`, `+1 min`, `+5 min`) y selector numérico limpio para horas (`0–23`), minutos (`0–59`) y segundos (`0–59`) con edición directa sin bloqueos ni flechas nativas encimadas (`inputmode="numeric"`).
- **Edición en Vivo sin Cortes (`updateSettings`):** Modificar el título superior, el mensaje final o sus tamaños no detiene ni reinicia el reloj activo.
- **Acciones:**
  - Iniciar cuenta regresiva.
  - Pausar en cualquier momento.
  - Reanudar.
  - Reiniciar al tiempo original.
  - Proyectar u ocultar de la pantalla pública.
- **Mensaje de Finalización:** Al llegar a cero (`00:00`), muestra automáticamente un mensaje acogedor (ej. *¡Bienvenidos a la Casa de Dios! El culto ha comenzado*).

## 4. Personalización Visual y Escalado Independiente
- **Formato Inteligente de Horas:** Cuando el tiempo restante es menor a `1 hora`, el reloj omite los ceros de hora (`MM:SS`, p. ej. `05:00`) para mejorar la estética visual y ampliar aún más los dígitos en pantalla; cuando es igual o mayor a `1 hora`, muestra horas (`1:05:00`) con números tabulares de ancho fijo.
- **Tamaños Independientes de Letra:**
  - **Dígitos del Reloj (`fontSize`):** control `A- / A+` desde la barra inferior.
  - **Título Superior (`titleFontSize` / `refFontSize`):** control `A- / A+` (`60%–260%`) junto al campo de título con vista previa en vivo.
  - **Mensaje al Finalizar (`endFontSize`):** control `A- / A+` (`60%–280%`) ampliado y botón **Vista Final** para comprobar su tamaño antes de proyectar.
- Tipografía personalizable y soporte de fondos institucionales o de alabanza.

