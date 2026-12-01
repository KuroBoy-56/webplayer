# Vega OS 3.1.2 · Navegación y estabilidad en 1 GB

## Incidentes observados

En las referencias, la app vuelve al inicio de Fire TV desde la lista de TV en vivo hacia el segundo 15,4 y desde una ficha de serie hacia el segundo 4,2. En ambos momentos la pantalla muestra el catálogo o la ficha, sin un aviso visible.

El registro de la película corresponde a otra secuencia. El mensaje «se cierra el reproductor» sale también cuando se desmonta de forma controlada para recrearlo. Al segundo 14,1 termina la espera de un segundo y comienza otra apertura. El valor `heap` pasa de 52 a 56 MB y mide el montón de Hermes. El registro no contiene el marcador de reproducción efectiva ni la causa de salida que registró el sistema. La memoria nativa del decodificador, las imágenes y el RSS del proceso se miden en el equipo.

## Cambios

- **Inicio, Películas y Series.** Se montan hasta ocho filas reales alrededor del foco. Dos espacios mantienen la altura y las coordenadas del listado. El desplazamiento dentro de una fila evita repetir el cálculo de scroll y la búsqueda de fondos descarta respuestas de focos ya abandonados.
- **TV en vivo y fichas.** TV en vivo pasa de montar hasta 300 carpetas al abrir a empezar con 16 y añadirlas en lotes de ocho. Las listas de carpetas y canales conservan la pantalla visible y una de margen por lado. Temporadas, episodios y reparto usan ventanas de renderizado más pequeñas. Cada episodio busca su avance en un índice construido una vez por cambio de progreso.
- **Historial.** Se mantienen montadas la raíz y las dos pantallas más recientes. Si se abre el reproductor, se añade sobre estas pantallas. La app conserva el historial para Atrás y reconstruye las pantallas más antiguas si se vuelve a ellas. El padre inmediato sigue disponible con su estado y foco.
- **Catálogo.** La transición entre elegir perfil y entrar a Inicio comparte una sola carga por sesión. La carga anterior se cancela al cerrar sesión. Las categorías grandes se recorren sin pasar todo su contenido como argumentos de una llamada. Explorar ordena posiciones numéricas y guarda hasta dos índices compactos, con un máximo conjunto de 768 KiB. Reutiliza los títulos normalizados al filtrar. Los cambios de bloqueo de categorías invalidan el resultado correspondiente.
- **Imágenes y metadatos.** Los historiales de éxito y fallo de imágenes guardan hasta 256 entradas cada uno, con expulsión de las menos recientes. Un fallo caduca tras dos minutos. Se guardan cadenas de URL para 256 pósteres y 32 fondos, metadatos TMDB para 32 repartos, 128 identificadores y 64 sinopsis, y hasta 200 fondos recuperables del almacenamiento local. Las búsquedas de fondo del mismo título comparten la petición en curso. La escritura de fondos espera una pausa del mando.
- **Presión de memoria.** El aviso del sistema libera índices derivados del catálogo y cachés JavaScript de imágenes y TMDB. El catálogo de la sesión sigue disponible. Las listas más pequeñas también reducen la cantidad de vistas de imagen montadas. La memoria de imágenes decodificadas la administra Vega.
- **Diagnóstico.** Se guardan hasta seis eventos de primer plano con pantalla, sección, profundidad, avisos de memoria y lecturas de Hermes si están disponibles. El rastro nuevo no incluye títulos, URL ni credenciales. Una salida confirmada o pasar al fondo borra la marca activa. Si un nuevo arranque encuentra una sesión abierta, el panel recibe un aviso mediante el canal existente. La caja negra de vídeo conserva su reporte y añade el contexto de navegación. Los reportes pendientes se guardan hasta una respuesta HTTP exitosa, con un límite de siete días.

El diseño, las acciones del mando y el flujo del reproductor conservan sus implementaciones. La rama de trabajo y compilación es `vega-os`.

## Presupuesto de memoria para un equipo de 1 GB

Se usa un Fire TV Stick con 1 GB de RAM total como referencia. La app aplica los mismos límites fijos en todos los equipos. Vega y sus servicios comparten la RAM del equipo con la app. El pico de RAM nativa se verifica en el dispositivo con el catálogo real.

## Cómo verificar

```sh
npm ci
npm run typecheck
node --test --test-force-exit tools/test-*.cjs tools/*.test.js
npm run bundle:check
```

La prueba sintética recorrió 500 filas y conservó su altura total. La versión anterior montó hasta 12 componentes de fila y la 3.1.2 montó hasta ocho. Cada historial JavaScript de imágenes pasó de 512 a 256 entradas en la prueba con 10.000 URL por historial. La prueba de catálogo recorrió una categoría de 180.000 títulos y comprobó el orden, la búsqueda y el presupuesto de índices. Estas pruebas verifican unidades de trabajo y estructuras retenidas.

En un Fire TV Vega, instalar el `.vpkg` de su arquitectura y recorrer con el mando las rutas de los videos. Alternar Películas, TV en vivo, fichas y Atrás durante al menos 15 minutos, incluyendo una categoría amplia y una serie de varias temporadas. Comparar memoria nativa y fluidez con la versión anterior en el mismo equipo y catálogo. Si vuelve al inicio, guardar la hora, el registro nativo de Vega y el aviso del panel al abrir la app otra vez. Probar también una película MP4, Continuar viendo y un canal para comprobar la integración del reproductor.

La compilación de validación se genera en Actions como `LatMpx-Vega-vpkg`. El marcador `[build only]` en el commit conserva la descarga actual de usuarios durante esta validación.
