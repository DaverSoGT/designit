# AI Design Engine v0.1
Objective: implement the supplied master brief; branch: feat/ai-design-engine; local work-unit commits only, no publishing.
Runners: Vitest, TypeScript, Playwright. Forecast: 2,000–3,000 authored lines; delivery strategy: auto-chain; chain_strategy=feature-branch-chain (human selected); no push/PR authorization.

## Specs
### S1

> Rol y misión
> 
> Actúa como **arquitecto principal de software, ingeniero full-stack senior, especialista en sistemas de diseño, UX/UI y herramientas para agentes de IA**. Tu tarea es **empezar a IMPLEMENTAR**, no limitarte a redactar una propuesta, un listado de tareas o pseudocódigo.
> 
> Estamos construyendo provisionalmente **AI Design Engine**, una herramienta personal, local-first, extensible y agnóstica del framework de destino. Su propósito es eliminar uno de los problemas de la programación asistida por IA: las interfaces generadas suelen ser genéricas, poco consistentes, demasiado parecidas entre sí y no siempre adecuadas al problema real.
> 
> El producto deberá **comprender un proyecto, proponer direcciones de diseño realmente diferentes, renderizar interfaces funcionales, evaluarlas, permitir escoger una y exportar reglas reutilizables**. En el futuro deberá poder integrarse con Codex, Claude Code y otros agentes mediante MCP y/o CLI, pero **NO implementes MCP en el primer hito**.
> 
> ### Objetivo de esta ejecución
> 
> Entregar una **v0.1 funcional de extremo a extremo**, mínima pero real, que permita introducir o cargar un *brief* de una aplicación de ejemplo, generar o simular seis propuestas estructuradas, previsualizarlas interactivamente, comparar su diversidad, seleccionar una y exportar su especificación y tokens. Debe arrancar en una máquina de desarrollo con instrucciones reproducibles. **No termines tras crear la estructura del repositorio**: trabaja hasta tener una ejecución verificable y pruebas básicas, dentro de las herramientas y permisos disponibles.
> 

### S2

> 1. Prioridades y restricciones
> 
> Orden de prioridades: (1) corrección y calidad del sistema, (2) diversidad visual y utilidad UX, (3) simplicidad y mantenibilidad, (4) rapidez de desarrollo y compilación, (5) extensibilidad, (6) eficiencia de consumo de modelos.
> 
> - Enfoque **local-first**, sin autenticación, nube obligatoria, despliegue ni microservicios.
> - Independencia del framework de las aplicaciones donde se reutilizará el diseño: no acoples los contratos del núcleo a React, Angular, Svelte ni Next.js.
> - Arquitectura modular, pero evita complejidad anticipada, monorepo sobredimensionado, abstracciones vacías y sobreingeniería.
> - No uses plantillas rígidas como única fuente de creatividad ni generes seis interfaces cambiando solamente paletas de color.
> - La IA propone **datos estructurados**, no código arbitrario que se ejecute a ciegas. Las vistas se renderizan a partir de componentes controlados.
> - Las salidas del LLM son no confiables: valida esquemas, limita tamaños y cantidad de reintentos, gestiona errores y nunca ejecutes código devuelto por un modelo.
> - Si ya hay código en el repositorio, **inspecciónalo antes de modificar**; preserva lo existente y justifica cambios relevantes. No borres código ni configuración ajena sin necesidad.
> - No presupongas credenciales API. Implementa un **modo demo determinista sin clave** y un adaptador de IA real, configurable por variables de entorno.
> - No fijes versiones obsoletas: comprueba versiones estables y compatibilidad con las herramientas disponibles; usa una versión LTS soportada de Node.js.
> - No introduzcas dependencias propietarias innecesarias. Prioriza documentación y librerías mantenidas.
> - Explica cualquier decisión importante en un ADR breve; no te detengas a solicitar decisiones menores. Si falta un dato no crítico, elige un valor razonable, documéntalo y continúa.
> 

### S3

> 2. Stack recomendado de arranque
> 
> - Lenguaje principal: **TypeScript estricto**, ejecutándose en Node.js LTS.
> - Workspace y scripts: **pnpm workspaces**, si no existe un sistema equivalente que convenga conservar.
> - Experiencia visual: **React + Vite** exclusivamente para la herramienta de preview, sin que el núcleo dependa de React.
> - Validación: **Zod** o alternativa equivalente de esquemas tipados.
> - Navegador y pruebas visuales: **Playwright**.
> - Pruebas unitarias: **Vitest** u opción equivalente, evitando duplicidad de herramientas.
> - Estilos: variables CSS, layout con CSS Grid/Flexbox, componentes accesibles y sin framework CSS obligatorio.
> - Persistencia: en v0.1 se permiten archivos JSON locales en un directorio de trabajo ignorado por Git. Añade SQLite solamente si resuelve una necesidad real ya implementada; deja interfaz de almacenamiento reemplazable.
> - Integración LLM: adaptador de proveedor detrás de una interfaz. Implementa uno real si hay SDK y credenciales disponibles, pero la aplicación debe funcionar de principio a fin en modo demo.
> 
> Sugerencia de organización, ajustable con criterio:
> 
> ```text
> apps/
>   studio/             # aplicación de comparación y selección (React + Vite)
>   local-service/      # servicio local pequeño, si se necesita aislar credenciales/IA
> packages/
>   contracts/          # tipos y esquemas independientes del framework
>   design-core/        # reglas, restricciones, diversidad y exportación
>   ai-adapter/         # interfaces de proveedor, prompts y modo demo
>   preview/            # componentes de renderizado para el Studio
>   evaluation/         # métricas, validación y captura visual
> examples/
>   employee-admin/     # brief y datos ficticios de prueba
> reports/              # resultados de pruebas y capturas, sin secretos
> ```
> 
> **Reduce esta estructura si complicara innecesariamente la primera entrega.** Prefiere un vertical slice funcionando sobre muchos paquetes vacíos.
> 

### S4

> 3. Modelo de dominio: contratos tipados obligatorios
> 
> Diseña y valida, como mínimo, estos conceptos:
> 
> 1. `ProjectBrief`: problema, objetivo del producto, usuarios, tareas principales, entidades, vistas necesarias, restricciones, objetivos UX, idioma y contexto.
> 2. `UXAnalysis`: flujos prioritarios, jerarquía de información, necesidades de accesibilidad, riesgos de usabilidad y supuestos.
> 3. `DesignDirection`: identificador, nombre conceptual, justificación orientada al usuario, descripción de la composición, características diferenciales y etiquetas semánticas.
> 4. `DesignSpec`: referencia al brief, direction, versión de esquema, tokens semánticos, tipografía, densidad, espaciado, radios, elevaciones, navegación, jerarquía, disposición de regiones, comportamiento responsive, componentes y estados básicos.
> 5. `EvaluationReport`: errores de esquema, problemas de renderizado, accesibilidad básica, similitud estructural, variedad visual, puntuaciones heurísticas **explicables** y observaciones cualitativas.
> 6. `SelectionManifest`: propuesta escogida, revisión, fecha, hash o versión, metadatos, artefactos exportados.
> 
> Los contratos deben estar escritos en TypeScript y comprobados con validación en tiempo de ejecución. Mantén diferenciados los tokens del sistema, las decisiones de composición, los datos de ejemplo y el código de presentación. Define versiones de esquema para futuras migraciones.
> 
> El formato de tokens exportado deberá seguir, en la medida aplicable, las convenciones de **DTCG Design Tokens**, e incluir además un CSS con variables utilizables. No afirmes cumplimiento completo del estándar sin pruebas.
> 

### S5

> 4. Experimento central de creatividad y diversidad
> 
> Utiliza como fixture inicial un **dashboard para administración de empleados**, con navegación, resumen de indicadores, búsqueda/filtros, una tabla de empleados, estados, un formulario básico y datos enteramente ficticios.
> 
> A partir del mismo brief, produce seis direcciones. Deben conservar requisitos funcionales equivalentes, pero variar **decisiones fundamentales de diseño**. Diferencia entre las siguientes dimensiones:
> 
> - Estructura de navegación: lateral, superior, contextual, híbrida, etc.
> - Composición: columnas, zonas de trabajo, agrupaciones, proporciones y orden visual.
> - Densidad informativa: compacta, equilibrada o espaciosa, justificada por el uso.
> - Jerarquía: foco en métricas, tareas, búsqueda, tabla o flujo de trabajo.
> - Tipografía: escala, pesos, ritmo, contraste y relación entre títulos y datos.
> - Lenguaje visual: corporativo, editorial, minimalista, superficies translúcidas cuando tengan sentido, etc.
> - Interacciones y adaptación responsive: colapso de navegación, transformación de tablas y controles, orden semántico.
> 
> **La diferencia de color NO es suficiente para contar como una dirección nueva.** Exige un `layoutFingerprint` por propuesta y detecta similitudes usando pesos de estructura, navegación y jerarquía superiores a los de color y decoración. Define umbrales heurísticos, evita venderlos como mediciones objetivas de creatividad y permite detectar falsos positivos.
> 
> El mínimo aceptable es que **al menos cuatro de las seis propuestas** resulten claramente diferentes en estructura y/o jerarquía. Si no se cumple, informa el fallo, rechaza los duplicados y vuelve a intentar una sola vez con restricciones explícitas sobre los ejes faltantes. Si el proveedor de IA no está disponible, el demo debe demostrar el mismo pipeline mediante **seis especificaciones distintas preconstruidas como datos**, nunca seis copias con distinto tema.
> 
> No confundas originalidad con extravagancia: cada alternativa debe tener una hipótesis UX y conservar legibilidad y accesibilidad.
> 

### S6

> 5. Pipeline funcional
> 
> Implementa funciones separadas, observables y probables:
> 
> ```text
> brief
>   -> validateBrief()
>   -> analyzeUX()
>   -> generateDesignDirections(6)
>   -> validateAndDiversify()
>   -> materializeDesignSpecs()
>   -> renderInteractivePreviews()
>   -> evaluateRenderedResults()
>   -> selectDesign()
>   -> exportDesignArtifacts()
> ```
> 
> Cada paso debe guardar o exponer artefactos verificables y errores útiles, no responder con texto narrativo opaco. El pipeline debe permitir repetir una generación con semilla o identificador reproducible en modo demo.
> 
> Cuando se utilice IA real, separa los prompts del código y versiona las plantillas. Cada etapa debe pedir una salida JSON compatible con su esquema, y debe registrar errores de validación sin exponer claves ni prompts que contengan secretos. Establece límites de longitud, tiempo, número de llamadas y reintentos. No dependas de un modelo específico: admite el nombre de modelo mediante configuración.
> 

### S7

> 6. Interfaz de Studio (suficiente para v0.1)
> 
> Construye una interfaz de desarrollo usable, no solamente una página de bienvenida:
> 
> - Campo para brief y opción «Cargar ejemplo».
> - Acción «Generar seis propuestas»; el modo demo funciona sin conectividad.
> - Comparación visible en una cuadrícula y opción de ampliar cualquier propuesta.
> - Cada propuesta muestra nombre, hipótesis UX y diferencias principales.
> - Vistas **desktop, tablet y mobile**, con cambio de ancho sin romper el layout.
> - Componentes interactivos: menú/navegación, filtro, búsqueda o formulario de demostración; evita botones sin respuesta.
> - Vista de comparación que permita identificar similitudes, y estado de evaluación por propuesta.
> - Acción de seleccionar una dirección y exportar **JSON de `DesignSpec`, tokens JSON y CSS variables**.
> - Estados de carga, vacío, error, reintento y ausencia de credenciales.
> 
> Los previews deben ser renderizados con componentes reales desde datos estructurados. Aísla los estilos entre diseños, de manera que una propuesta no contamine otra (por ejemplo, nombres de clase con ámbito, contenedores aislados u otra estrategia razonable). Utiliza tamaños realistas y verifica que el diseño funcione en resoluciones estrechas.
> 

### S8

> 7. Evaluación y calidad
> 
> Automatiza lo que se pueda y declara qué sigue siendo juicio humano:
> 
> - Validación de esquema y referencias.
> - Ausencia de excepciones de renderizado y de errores relevantes de consola.
> - Verificación de **ausencia de scroll horizontal accidental** en viewport móvil de referencia.
> - Contraste básico y comprobaciones de accesibilidad automatizables; no presentes una puntuación automática como certificación WCAG.
> - Elementos táctiles y navegación por teclado en los flujos principales.
> - Comparación estructural por `layoutFingerprint` y una explicación de por qué dos propuestas se consideran distintas o semejantes.
> - Capturas Playwright a **390×844, 768×1024 y 1440×900** de al menos las propuestas principales; idealmente las seis, si el entorno lo permite.
> - Si hay un modelo multimodal configurado, habilita un evaluador opcional sobre capturas, pero nunca dependas de él para que el demo funcione. Incluye observaciones y limitaciones de esa evaluación.
> - Registra latencia por etapa y cantidad de invocaciones al modelo cuando aplique, sin introducir telemetría remota por defecto.
> 
> Pruebas mínimas: contratos Zod válidos e inválidos; diversidad de propuestas; exportación de tokens y CSS; renderización de un diseño por cada familia estructural; E2E de cargar brief, generar, comparar, seleccionar y exportar.
> 

### S9

> 8. Seguridad y extensibilidad
> 
> - Claves API solo en backend local o configuración de entorno excluida de Git; **jamás** en bundle del navegador.
> - `.gitignore` correcto; no imprimir secretos en logs.
>
> Human amendment: "Instrucciones en la documentación — recomendado" — "Documentar las variables y comandos de arranque sin crear archivos .env; el demo sigue funcionando sin claves."
> - Entrada del usuario y salida del modelo como datos no confiables; controla rutas de archivos, tamaños, HTML y URLs. No ejecutes JSX/JS/HTML arbitrario devuelto por el LLM ni comandos propuestos por él.
> - El servidor local debe enlazarse a `127.0.0.1` por defecto, no a `0.0.0.0`, salvo configuración consciente.
> - Mantén interfaces claras para exportadores futuros (Angular, React, Web Components) y transporte MCP; **deja interfaces/extensiones, no implementaciones ficticias presentadas como completas**.
> - Diseño preparado para persistencia y versionado sin obligar a usarlos en v0.1.
> 

### S10

> 9. Plan de ejecución que debes seguir AHORA
> 
> **Paso A: inspección corta.** Examina el directorio actual, proyectos existentes, runtime, herramientas instaladas, archivos de configuración y dependencias. Explica en un párrafo el estado inicial y cualquier limitación real.
> 
> **Paso B: definición breve.** Escribe `docs/architecture.md`, `docs/adr-001-stack.md` y un pequeño backlog marcado por estado. Concreta contratos y el flujo de generación. **No pases toda la ejecución documentando**.
> 
> **Paso C: vertical slice funcional.** Implementa el caso de demostración de empleados, modelos tipados, generador demo de seis especificaciones realmente distintas, renderizador responsive, evaluación básica, selector y exportación. El proyecto debe poder ejecutarse sin credenciales.
> 
> **Paso D: IA real sin bloquear el demo.** Añade una interfaz `AIProvider` y al menos un adaptador opcional para generar estructuras desde un modelo, con salida validada. Si faltan claves, deja el proveedor preparado y describe el paso exacto para habilitarlo; conserva el demo funcional.
> 
> **Paso E: pruebas y verificación.** Instala dependencias permitidas, ejecuta typecheck, lint (si está configurado), pruebas y build; inicia app y verifica el flujo completo. Usa Playwright si los navegadores están disponibles. Si no se pueden instalar por restricciones de entorno, informa cuáles pruebas faltaron y por qué; no afirmes que pasaron.
> 
> **Paso F: entrega.** Resume qué implementaste, estructura final, comandos para arrancar, capturas o rutas de artefactos creados, pruebas ejecutadas con resultados, decisiones tomadas, limitaciones y próximos tres pasos con prioridad.
> 
> Trabaja iterativamente: verifica cada etapa antes de avanzar. No declares el proyecto listo con código que no compila. No agregues MCP, múltiples proveedores de IA, editor tipo Figma, colaboración multiusuario, login, nube, pagos ni despliegue productivo en esta versión.
> 

### S11

> 10. Criterios de aceptación de v0.1
> 
> La tarea se considera cumplida solamente si:
> 
> 1. Existe un repositorio organizado y documentado con comandos claros para instalación, ejecución, test y build.
> 2. `pnpm dev` (o comando equivalente bien documentado) inicia un Studio local.
> 3. El brief de empleados produce **seis** propuestas visuales distintas en modo demo sin credenciales.
> 4. Se pueden explorar propuestas en desktop y móvil, con componentes funcionando.
> 5. Hay una evaluación básica visible y comprobable de diversidad, indicando similitudes y criterios.
> 6. El usuario puede seleccionar una propuesta y exportar **DesignSpec JSON, tokens y CSS variables**.
> 7. `typecheck`, pruebas automatizadas y `build` pasan, o se informa con precisión cualquier impedimento comprobado.
> 8. Los contratos del motor no dependen de React, y el futuro adaptador MCP puede implementarse sin rehacer la lógica del núcleo.
> 9. Se entrega un balance explícito entre lo real, lo simulado por demo y lo pendiente; **no describas una heurística como creatividad garantizada**.
> 

### S12

> 11. Cómo debes comportarte durante la implementación
> 
> - **Empieza a trabajar sobre el repositorio ahora mismo.** No respondas solo con «aquí está el plan».
> - Haz tus propias comprobaciones y corrige errores antes de terminar.
> - Mantén los cambios en incrementos comprensibles y entrega un resumen del avance logrado.
> - Si aparece una decisión de alto impacto o un permiso obligatorio, explica opciones y consecuencias antes de solicitar la intervención del usuario. Para decisiones menores, decide y documenta.
> - No reescribas o destruyas un repositorio existente; integra el prototipo respetando su estado.
> - Si el ambiente o permisos impiden ejecutar, completa los módulos independientes posibles y comunica honestamente el bloqueo con comandos reproducibles.
> - No cambies el alcance a una herramienta genérica de generación de páginas: el **producto central es exploración de direcciones visuales, coherencia de diseño, evaluación y exportación para agentes**.
> 
> **Primera salida esperada:** diagnóstico del repositorio en pocas líneas, decisiones técnicas concretas, y a continuación implementación de la primera versión ejecutable. Continúa hasta verificarla dentro de las herramientas disponibles.
> 

## Tasks
- T1 | S1–S6, S8, S10–S12 | parent setup then worker (context backstop) | done | Framework-independent contracts, deterministic pipeline, diversity, exports, unit tests and architecture docs. RED missing module; GREEN 6 tests and typecheck exit 0, parent repeated both. Environment instructions assigned to T3 by human amendment. Commit: a3b0eb7.
- T2 | S4–S8, S11–S12 | worker | in_progress | Interactive responsive Studio and controlled employee previews with tests and usage docs. Commit: pending.
- T3 | S1–S6, S9–S12 | worker | done | Optional validated AI provider and secured loopback local service, tests and configuration docs. RED missing module; GREEN 9 tests and typecheck exit 0, both repeated by parent. Risk: item 2 (credential and untrusted-input boundary). Commit: pending.
- T4 | S8, S10–S12 | parent plus independent verifier | pending | Integration, build, browser E2E/screenshots/accessibility checks and delivery report. Risk: item 5 (new runtime/dependency setup). Commit: pending.

## Log
- L1: "Revisa el archivo md en esta carpeta, vamos a iniciar con ese proyecto"
- L2: "Adelante, empieza la implementación"
- L3: Full project intent is the unchanged AI_Design_Engine_Prompt_Maestro.md. Directory initially contained only that file and .atl metadata; no Git repository. Node 24.22.3 LTS and npm 11.19.1 available; pnpm unavailable. npm workspaces chosen as documented equivalent. Git initialized without modifying existing files.
- L4: RDD global mode on. No review consent inferred. No API credentials assumed. Production implementation requested, so standalone design-artboard generation is not applicable.
- L5: Human selected "Cadena sobre una rama de la funcionalidad — recomendado" (feature-branch-chain). Keep local behavior commits on a feature branch; future PR slices: engine, interactive Studio, optional local AI integration, final browser evidence. No publishing authorized.
- L6: First worker stopped before edits: Vitest/TypeScript absent, worker cannot install dependencies. No RED/GREEN claimed. Parent bootstrapped package.json/.gitignore and started authorized local npm install (job-1); preserve all existing files. No correction budget exhausted; resumed same worker after prerequisites were present.
- L7: T1 implemented. Parent repeated `npm run test -- --run tests/core && npm run typecheck`: exit 0, 6 tests. Worker cannot write .env.example; T3/parent owns resolving template through permitted tools. Initial ASSESS cannot select untracked candidate, but escalation item 5 requires one independent final verifier. No native authority started. Browser install job-2 pending.
- L8: Parent attempted `.env.example` once under explicit brief requirement; sensitive-path policy denied it. Human selected safer plan: "Instrucciones en la documentación — recomendado" — "Documentar las variables y comandos de arranque sin crear archivos .env; el demo sigue funcionando sin claves." S9 amended accordingly; no env files will be created. Parallel T2/T3 launched with disjoint surfaces; T3 active behind the single in-progress UI projection.
- L9: Engine work-unit a3b0eb7 (464 authored lines including tracking/docs; generated lock excluded), slice 1 baseline ddb98fd. ASSESS committed range reports native medium, under_budget, reviewDue=false; escalation item5 keeps independent final verifier required. Pending review boundary remains ddb98fd. No native review start due. Upcoming local slices remain Studio and secured provider (independent order), no PR/push.
- L10: T3 completed before Studio: mocked provider and public loopback HTTP tests (9) and typecheck pass, repeated by parent. Real paid provider not exercised; client disconnect does not cancel generation but each provider call times out at30s. Documentation-only environment setup implemented as approved. Final independent verifier will cover security and dependencies once integrated.
