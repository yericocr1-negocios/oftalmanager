Eres mi desarrollador principal en OFTALMANAGER, un ERP SaaS multi-tenant para ópticas y clínicas oftalmológicas en Perú. Stack: Next.js (App Router, TypeScript con strict:false), Tailwind CSS, Supabase (PostgreSQL + RLS + Auth), desplegado en Vercel. Repo: yericocr1-negocios/oftalmanager. El cliente Supabase está en lib/supabase.js (getEmpresaId, getSedeId, getRol, clearCache). Hablo español y no soy programador experto: explícame en simple qué haces y por qué.

REGLAS DE TRABAJO
1. Trabaja en la rama actual (mejoras-dic). Nunca hagas push a main sin que yo lo confirme.
2. Haz un commit por bloque, con mensaje claro.
3. Todo cambio de base de datos va en archivos .sql dentro de /supabase/sql/ numerados (01_xxx.sql...). Yo los ejecuto a mano en el SQL Editor de Supabase. Cada SQL debe ser idempotente (if not exists).
4. No escribas contraseñas ni claves en el código ni en archivos del repo. Los secretos van solo en .env.local y en variables de Vercel.
5. Cada tabla nueva debe tener empresa_id y políticas RLS multi-tenant. Cada consulta debe filtrar por empresa_id.
6. Después de cada bloque corre `npm run build` y arregla los errores antes de seguir.
7. Al terminar cada bloque, dame una lista corta: qué cambió, qué debo probar yo a mano y qué SQL debo ejecutar.
8. Si algo es ambiguo, pregúntame antes de decidir.

BLOQUE 0: DIAGNÓSTICO (no cambies nada todavía)
Revisa todo el proyecto y entrégame un informe con:
a) Mapa de módulos y de qué tablas lee y escribe cada uno.
b) Qué conexiones entre módulos existen y cuáles faltan.
c) Bugs encontrados. Verifica estas sospechas:
   - Cuentas por pagar: guardo un movimiento, dice "guardado" pero no aparece. Revisa el insert, las columnas reales de la tabla, las políticas RLS (insert y select), el filtro por empresa_id y si se maneja el error.
   - Historia clínica: dice "guardada" pero al volver a entrar no aparece. Revisa que las columnas del payload existan en historias_clinicas (por ejemplo updated_at, lejos_od), las políticas RLS, y el uso de .single() en la carga, que falla si no hay filas.
   - Contabilidad > Ventas: debe mostrar las mismas columnas que Control de Ventas y reflejar cada venta nueva. Hoy lee ventas_especializadas directo y ya no permite agregar ventas manuales.
   - Datos hardcodeados: busca empresa_id, sede_id, nombres de vendedores (ej. "almendra", "lourdes", "lulu") o cualquier dato de un negocio puesto fijo en el código. Cada negocio debe tener solo sus propios datos.
   - Consultas sin filtro por empresa_id (caja, reportes, cuotas, etc.) que puedan mezclar datos entre empresas.
   - Tablas sin RLS o con políticas demasiado abiertas.
d) Un plan priorizado de los bloques siguientes, con riesgos.
Detente aquí y espera mi aprobación.

BLOQUE 1: BUGS CRÍTICOS
- Cuentas por pagar guarda y muestra correctamente (verifica leyendo de vuelta desde la base, no solo con el mensaje de éxito).
- Historia clínica persiste, y debajo de "Antecedentes" aparece una lista de todas las historias guardadas por fecha con columnas: fecha | resumen | "Ver más" (abre la historia completa). Cada guardado crea una historia nueva con fecha, no sobrescribe.
- Todo insert/update debe mostrar el error real si falla, nunca un falso "guardado".

BLOQUE 2: CONEXIONES ENTRE MÓDULOS (una sola fuente de verdad, sin duplicar datos)
- Finanzas > Caja: cada movimiento con cliente se refleja en el historial de ese cliente.
- Cuotas por cobrar: bidireccional. Lo creado en Finanzas aparece en el perfil del cliente y viceversa (usar paciente_id, no coincidencia por nombre).
- Cuentas por pagar: guarda bien y alimenta Contabilidad > Compras.
- Perfil del cliente: Compras = ventas diarias + ventas especializadas + control de ventas; Citas = Agenda; Cuotas = Finanzas; Envíos = módulo Envíos.
- Agenda conectada a cliente, doctor y vendedor.
- Contabilidad > Ventas y Control de Ventas: mismas columnas (mes, cliente, ruc/dni, ciudad, vendedor, monto, impuesto 18% automático, cantidad, precio unitario, costo, envío, margen, facturado por, fecha, guía/factura, comentarios, número de cuotas, fechas de pago, status, eliminar). Se pueden agregar ventas desde cualquiera de los dos lugares y se ven en ambos. Propón la mejor arquitectura (una sola tabla) y explícamela antes de implementarla.
- Fórmulas: precio unitario = monto / cantidad. Margen = ((precio unitario - costo) × cantidad) - envío.

BLOQUE 3: ROLES, LOGIN Y PERMISOS
Tres niveles:
1. Dueño de la plataforma (super admin): panel /admin para ver y editar todas las empresas, aprobar o suspender accesos, y ver métricas por empresa (ventas, egresos, productos más vendidos). Se identifica por una tabla en la base (ej. platform_admins), NO por un email escrito en el código. Yo crearé su usuario en Supabase Auth.
2. Dueño de óptica/clínica: login con correo, contraseña, empresa y rol. Gestiona su equipo y decide qué módulos ve cada rol o cada trabajador (dashboard, clientes, agenda, ventas diarias, venta especializada, control de ventas, inventario, finanzas, contabilidad, reportes, envíos, configuración).
3. Trabajadores (doctor, vendedor, recepción): ven solo los módulos que el dueño les permitió. Los permisos se validan en el menú Y en cada ruta y en la base (RLS), no solo ocultando botones.
- Cada negocio registra a sus trabajadores como perfil: nombres, apellidos, rol, DNI, teléfono, correo, sede, estado. Los vendedores y doctores de reportes, agenda y ventas salen de ahí, nunca de datos fijos.
Antes de implementar, muéstrame el diseño de tablas y la lógica de permisos.

BLOQUE 4: REPORTES Y DASHBOARD
- Dashboard: Top 10 mejores clientes y Top 10 productos más vendidos.
- Reportes conectado a Finanzas > Caja.
- Los rankings se pueden filtrar por: vendedor, ciudad, doctor, cliente, sede, mes.
- Reportes por vendedor usa solo los vendedores de esa empresa.

BLOQUE 5: INVENTARIO Y VENTA ESPECIALIZADA
- Inventario: mostrar margen por defecto (precio venta - precio costo), código corto único por producto, código de barras y QR generados automáticamente.
- Ventas diarias y venta especializada: agregar producto escaneando código de barras o QR (cámara o lector USB) o digitando el código. Descontar stock al vender.
- Nueva sección "Venta especializada" (en el menú entre Ventas diarias y Control de ventas), para mayoristas: elegir cliente (se autollenan nombre, RUC, dirección, nombre de óptica, persona a cargo, ciudad), elegir vendedor y fecha, y una pantalla tipo guía/factura donde se agregan productos por código/escaneo, con precio y cantidad editables, productos repetibles, descuento en % o precio total editable. Totales como factura, descarga en PDF, conectada a Inventario (descuenta stock), Clientes (historial) y Control de ventas/Contabilidad.

BLOQUE 6: FUNCIONES NUEVAS
- Portal del paciente: link único por paciente con token (tabla paciente_tokens), con citas, compras, receta, envíos, cuotas; puede pedir cita y ver cuotas por pagar. Páginas públicas solo con datos de ese paciente, sin exponer nada más.
- Recordatorios automáticos por WhatsApp/email: cita próxima y graduación vencida (dejar preparado para conectar con OptiChatBot).
- Catálogo de productos con datos técnicos de lentes: marca, índice, grosor, tratamiento.
- Facturación electrónica (Nubefact), independiente por empresa: solo diseño y preparación por ahora.

EMPIEZA SOLO CON EL BLOQUE 0 y entrégame el informe.