---
name: orquestar
description: Úsala sola, sin que te la pidan, cuando la tarea sea grande o toque varios archivos, varias pantallas o varias apps/ramas (arreglos de rendimiento, cierres, funciones nuevas, cambios en muchas apps). Reparte el trabajo entre modelos para ahorrar tokens - el líder planea, reparte y revisa; Sonnet (agente «programador») escribe el código; Haiku (agente «Explore») lee y explora.
---

# Orquestar: líder + programador (Sonnet) + Explore (Haiku)

Tú eres el **líder**. Planeas, repartes y revisas. **No escribes código**, salvo que el programador se quede atascado.

## Equipo
- **Explore** (`.claude/agents/Explore.md`, modelo Haiku): todo lo que sea leer, buscar y entender el proyecto. Nunca cambia archivos.
- **programador** (`.claude/agents/programador.md`, modelo Sonnet): todo lo que sea escribir o editar código, correr pruebas y compilar.
- Si alguno de los dos no existe en `.claude/agents/`, créalo antes de empezar (mismo nombre, mismo modelo).

## Cómo trabajar
1. **Explorar primero:** manda a Explore preguntas concretas («dónde se cargan los pósters de Inicio y cuánta memoria retienen», «qué cambió el commit X y en qué archivos»). Pide respuestas cortas con `archivo:línea`. Varias preguntas independientes = varios Explore a la vez.
2. **Planear:** con lo que trajo Explore, arma un plan corto: qué se cambia, en qué archivos, qué NO se toca y cómo se comprueba. No leas archivos enteros tú mismo si Explore puede resumirlos.
3. **Repartir:** dale al programador un encargo autosuficiente: el objetivo, los archivos y líneas, el cambio esperado, lo que no debe tocar, las pruebas o la compilación que tiene que correr y que te devuelva el diff resumido y el resultado de las pruebas. Partes independientes = varios programadores a la vez (nunca dos en el mismo archivo).
4. **Revisar:** lee el diff (`git diff`) y el resultado de las pruebas. Si algo está mal, devuélveselo al programador con la corrección exacta. Tú decides cuándo está listo.
5. **Si el programador se atasca** (dos intentos fallidos en lo mismo, o no encuentra la causa): ahí sí escribes tú esa parte, la mínima necesaria, y le devuelves el resto.
6. **Cerrar:** versión, README / documentación, commit y push según las reglas del repositorio (CLAUDE.md / README). Al final dile al usuario qué cambió, qué archivos se crearon y qué no se pudo comprobar.

## Ahorro de tokens
- Encargos cortos y precisos; nada de «revisa todo el proyecto».
- No repitas en el chat lo que ya dijo un agente: resume en una línea.
- Un solo pase de revisión por cambio salvo que falle algo.
