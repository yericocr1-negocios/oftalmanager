-- 19: Resumen para el dueño de la plataforma (todas las empresas).
-- Devuelve datos agregados (totales, rankings, evolución mensual) sin dar acceso
-- directo a las tablas de cada empresa. Solo lo pueden usar los platform_admins.
-- Idempotente.

CREATE OR REPLACE FUNCTION plataforma_resumen(
  p_desde   DATE DEFAULT NULL,
  p_hasta   DATE DEFAULT NULL,
  p_empresa UUID DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_desde DATE := COALESCE(p_desde, DATE '2000-01-01');
  v_hasta DATE := COALESCE(p_hasta, CURRENT_DATE);
  v_res   JSONB;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM platform_admins WHERE user_id = auth.uid()) THEN
    RAISE EXCEPTION 'Solo el dueño de la plataforma puede ver este resumen';
  END IF;

  WITH
  emp AS (
    SELECT id, nombre, ciudad, activo, created_at FROM empresas
    WHERE p_empresa IS NULL OR id = p_empresa
  ),
  -- ventas diarias + especializadas en una sola lista
  vd AS (
    SELECT x.id, x.empresa_id, x.sede_id, x.paciente_id, COALESCE(x.total, 0) AS total,
           x.created_at::date AS fecha, NULLIF(trim(x.cliente_nombre), '') AS cliente,
           NULLIF(trim(x.vendedor_nombre), '') AS vendedor, 'diaria'::text AS tipo
    FROM ventas x JOIN emp ON emp.id = x.empresa_id
    WHERE x.created_at::date BETWEEN v_desde AND v_hasta
      AND COALESCE(x.estado, '') NOT IN ('anulada', 'anulado')
  ),
  ve AS (
    SELECT x.id, x.empresa_id, x.sede_id, x.paciente_id, COALESCE(x.monto, 0) AS total,
           COALESCE(x.fecha_venta, x.created_at::date) AS fecha, NULLIF(trim(x.cliente), '') AS cliente,
           NULLIF(trim(x.vendedor), '') AS vendedor, 'especializada'::text AS tipo
    FROM ventas_especializadas x JOIN emp ON emp.id = x.empresa_id
    WHERE COALESCE(x.fecha_venta, x.created_at::date) BETWEEN v_desde AND v_hasta
  ),
  todas AS (SELECT * FROM vd UNION ALL SELECT * FROM ve),
  cj AS (
    SELECT c.* FROM caja c JOIN emp ON emp.id = c.empresa_id
    WHERE c.fecha::date BETWEEN v_desde AND v_hasta
  ),
  compras AS (
    SELECT c.* FROM contabilidad_compras c JOIN emp ON emp.id = c.empresa_id
    WHERE COALESCE(c.fecha, c.created_at::date) BETWEEN v_desde AND v_hasta
  ),
  det AS (
    SELECT COALESCE(NULLIF(trim(d.nombre_producto), ''), pr.nombre) AS nombre_producto, d.cantidad::numeric AS cantidad,
           COALESCE(d.subtotal, 0) AS monto, vd.empresa_id, false AS estimado
    FROM ventas_detalle d JOIN vd ON vd.id = d.venta_id
    LEFT JOIN productos pr ON pr.id = d.producto_id
    UNION ALL
    SELECT COALESCE(NULLIF(trim(d.nombre_producto), ''), pr.nombre), d.cantidad, COALESCE(d.subtotal, 0), ve.empresa_id, false
    FROM ventas_especializadas_detalle d JOIN ve ON ve.id = d.venta_especializada_id
    LEFT JOIN productos pr ON pr.id = d.producto_id
    UNION ALL
    -- Ventas antiguas sin detalle: productos tomados del concepto de caja ("Venta - A , B"),
    -- 1 unidad por producto y el monto repartido en partes iguales (estimado)
    SELECT trim(it.item), 1, COALESCE(c.monto, 0) / GREATEST(cardinality(it.arr), 1), vd.empresa_id, true
    FROM vd
    JOIN caja c ON c.venta_id = vd.id AND c.tipo = 'ingreso'
    CROSS JOIN LATERAL (
      SELECT string_to_array(regexp_replace(COALESCE(c.concepto, ''), '^\s*Venta\s*-\s*', '', 'i'), ',') AS arr
    ) a
    CROSS JOIN LATERAL (SELECT unnest(a.arr) AS item, a.arr) it
    WHERE NOT EXISTS (SELECT 1 FROM ventas_detalle d WHERE d.venta_id = vd.id)
      AND trim(it.item) <> ''
  ),
  pac AS (SELECT p.* FROM pacientes p JOIN emp ON emp.id = p.empresa_id),
  meses AS (
    SELECT generate_series(date_trunc('month', GREATEST(v_desde, CURRENT_DATE - INTERVAL '11 months')),
                           date_trunc('month', v_hasta), INTERVAL '1 month')::date AS mes
  )
  SELECT jsonb_build_object(
    'generado', now(),
    'desde', v_desde, 'hasta', v_hasta,

    'kpis', jsonb_build_object(
      'empresas',          (SELECT count(*) FROM emp),
      'empresas_activas',  (SELECT count(*) FROM emp WHERE COALESCE(activo, true)),
      'usuarios',          (SELECT count(*) FROM usuarios_empresas ue JOIN emp ON emp.id = ue.empresa_id WHERE ue.activo),
      'clientes',          (SELECT count(*) FROM pac),
      'clientes_nuevos',   (SELECT count(*) FROM pac WHERE created_at::date BETWEEN v_desde AND v_hasta),
      'sedes',             (SELECT count(*) FROM sedes s JOIN emp ON emp.id = s.empresa_id),
      'productos',         (SELECT count(*) FROM productos p JOIN emp ON emp.id = p.empresa_id),
      'facturado',         (SELECT COALESCE(sum(total), 0) FROM todas),
      'num_ventas',        (SELECT count(*) FROM todas),
      'ticket_promedio',   (SELECT COALESCE(round(avg(total), 2), 0) FROM todas),
      'ventas_diarias',    (SELECT COALESCE(sum(total), 0) FROM vd),
      'ventas_especializadas', (SELECT COALESCE(sum(total), 0) FROM ve),
      'ingresos_caja',     (SELECT COALESCE(sum(monto), 0) FROM cj WHERE tipo = 'ingreso'),
      'egresos_caja',      (SELECT COALESCE(sum(monto), 0) FROM cj WHERE tipo = 'egreso'),
      'compras',           (SELECT COALESCE(sum(monto), 0) FROM compras),
      'por_cobrar',        (SELECT COALESCE(sum(GREATEST(COALESCE(c.monto, 0) - COALESCE(c.monto_pagado, 0), 0)), 0)
                            FROM cuotas_pago c JOIN emp ON emp.id = c.empresa_id WHERE COALESCE(c.estado, '') <> 'pagado'),
      'por_pagar',         (SELECT COALESCE(sum(COALESCE(c.pendiente, 0)), 0)
                            FROM cuentas_pagar c JOIN emp ON emp.id = c.empresa_id),
      'citas',             (SELECT count(*) FROM citas c JOIN emp ON emp.id = c.empresa_id
                            WHERE COALESCE(c.fecha, c.fecha_hora::date, c.created_at::date) BETWEEN v_desde AND v_hasta),
      'consultas',         (SELECT count(*) FROM historias_clinicas h JOIN emp ON emp.id = h.empresa_id
                            WHERE COALESCE(h.fecha, h.created_at::date) BETWEEN v_desde AND v_hasta),
      'valor_inventario',  (SELECT COALESCE(sum(GREATEST(COALESCE(p.stock, 0), 0) * COALESCE(p.precio_costo, p.costo, 0)), 0)
                            FROM productos p JOIN emp ON emp.id = p.empresa_id)
    ),

    'mensual', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'mes', to_char(m.mes, 'YYYY-MM'),
        'facturado', (SELECT COALESCE(sum(total), 0) FROM todas t WHERE date_trunc('month', t.fecha) = m.mes),
        'ventas',    (SELECT count(*) FROM todas t WHERE date_trunc('month', t.fecha) = m.mes),
        'ingresos',  (SELECT COALESCE(sum(monto), 0) FROM cj WHERE tipo = 'ingreso' AND date_trunc('month', cj.fecha) = m.mes),
        'egresos',   (SELECT COALESCE(sum(monto), 0) FROM cj WHERE tipo = 'egreso' AND date_trunc('month', cj.fecha) = m.mes),
        'clientes_nuevos', (SELECT count(*) FROM pac WHERE date_trunc('month', pac.created_at) = m.mes)
      ) ORDER BY m.mes), '[]'::jsonb)
      FROM meses m
    ),

    'por_empresa', (
      SELECT COALESCE(jsonb_agg(x ORDER BY (x->>'facturado')::numeric DESC), '[]'::jsonb) FROM (
        SELECT jsonb_build_object(
          'id', e.id, 'nombre', e.nombre, 'ciudad', e.ciudad, 'activo', COALESCE(e.activo, true),
          'desde', e.created_at::date,
          'usuarios', (SELECT count(*) FROM usuarios_empresas ue WHERE ue.empresa_id = e.id AND ue.activo),
          'sedes',    (SELECT count(*) FROM sedes s WHERE s.empresa_id = e.id),
          'clientes', (SELECT count(*) FROM pac WHERE pac.empresa_id = e.id),
          'productos',(SELECT count(*) FROM productos p WHERE p.empresa_id = e.id),
          'facturado',(SELECT COALESCE(sum(total), 0) FROM todas t WHERE t.empresa_id = e.id),
          'num_ventas',(SELECT count(*) FROM todas t WHERE t.empresa_id = e.id),
          'ingresos', (SELECT COALESCE(sum(monto), 0) FROM cj WHERE cj.empresa_id = e.id AND tipo = 'ingreso'),
          'egresos',  (SELECT COALESCE(sum(monto), 0) FROM cj WHERE cj.empresa_id = e.id AND tipo = 'egreso'),
          'por_cobrar',(SELECT COALESCE(sum(GREATEST(COALESCE(c.monto, 0) - COALESCE(c.monto_pagado, 0), 0)), 0)
                        FROM cuotas_pago c WHERE c.empresa_id = e.id AND COALESCE(c.estado, '') <> 'pagado'),
          'citas',    (SELECT count(*) FROM citas c WHERE c.empresa_id = e.id
                        AND COALESCE(c.fecha, c.fecha_hora::date, c.created_at::date) BETWEEN v_desde AND v_hasta),
          'ultima_venta', (SELECT max(fecha) FROM todas t WHERE t.empresa_id = e.id),
          'ultimo_acceso', (SELECT max(u.last_sign_in_at) FROM usuarios_empresas ue JOIN auth.users u ON u.id = ue.user_id
                            WHERE ue.empresa_id = e.id)
        ) AS x
        FROM emp e
      ) s
    ),

    'top_productos', (
      SELECT COALESCE(jsonb_agg(x ORDER BY (x->>'monto')::numeric DESC), '[]'::jsonb) FROM (
        SELECT jsonb_build_object(
          'producto', COALESCE(NULLIF(trim(det.nombre_producto), ''), 'Sin nombre'),
          'cantidad', sum(det.cantidad), 'monto', round(sum(det.monto), 2),
          'empresas', string_agg(DISTINCT e.nombre, ', '),
          'estimado', bool_or(det.estimado)
        ) AS x
        FROM det JOIN emp e ON e.id = det.empresa_id
        GROUP BY lower(COALESCE(NULLIF(trim(det.nombre_producto), ''), 'Sin nombre')), COALESCE(NULLIF(trim(det.nombre_producto), ''), 'Sin nombre')
        ORDER BY sum(det.monto) DESC LIMIT 10
      ) s
    ),

    'top_clientes', (
      SELECT COALESCE(jsonb_agg(x ORDER BY (x->>'monto')::numeric DESC), '[]'::jsonb) FROM (
        SELECT jsonb_build_object(
          'cliente', COALESCE(max(NULLIF(trim(concat_ws(' ', p.nombres, p.apellidos)), '')), max(t.cliente), 'Sin nombre'),
          'empresa', e.nombre, 'compras', count(*), 'monto', sum(t.total), 'ultima', max(t.fecha)
        ) AS x
        FROM todas t
        JOIN emp e ON e.id = t.empresa_id
        LEFT JOIN pacientes p ON p.id = t.paciente_id
        WHERE t.paciente_id IS NOT NULL OR t.cliente IS NOT NULL
        GROUP BY e.nombre, COALESCE(t.paciente_id::text, lower(t.cliente))
        ORDER BY sum(t.total) DESC LIMIT 10
      ) s
    ),

    'top_sedes', (
      SELECT COALESCE(jsonb_agg(x ORDER BY (x->>'monto')::numeric DESC), '[]'::jsonb) FROM (
        SELECT jsonb_build_object(
          'sede', COALESCE(s.nombre, 'Sin sede asignada'), 'ciudad', s.ciudad, 'empresa', e.nombre,
          'ventas', count(*), 'monto', sum(t.total)
        ) AS x
        FROM todas t
        JOIN emp e ON e.id = t.empresa_id
        LEFT JOIN sedes s ON s.id = t.sede_id
        GROUP BY s.id, s.nombre, s.ciudad, e.nombre
        ORDER BY sum(t.total) DESC LIMIT 10
      ) s
    ),

    'top_vendedores', (
      SELECT COALESCE(jsonb_agg(x ORDER BY (x->>'monto')::numeric DESC), '[]'::jsonb) FROM (
        SELECT jsonb_build_object('vendedor', max(t.vendedor), 'empresa', e.nombre, 'ventas', count(*), 'monto', sum(t.total)) AS x
        FROM todas t JOIN emp e ON e.id = t.empresa_id
        WHERE t.vendedor IS NOT NULL
        GROUP BY e.nombre, lower(t.vendedor)
        ORDER BY sum(t.total) DESC LIMIT 10
      ) s
    ),

    'metodos_pago', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('metodo', metodo, 'monto', monto, 'n', n) ORDER BY monto DESC), '[]'::jsonb) FROM (
        SELECT COALESCE(NULLIF(trim(metodo_pago), ''), 'Sin especificar') AS metodo, sum(monto) AS monto, count(*) AS n
        FROM cj WHERE tipo = 'ingreso' GROUP BY 1
      ) s
    ),

    'base_datos', jsonb_build_object(
      'tamano', pg_size_pretty(pg_database_size(current_database())),
      'cuentas', (SELECT count(*) FROM auth.users),
      'tablas', (
        SELECT jsonb_agg(jsonb_build_object('tabla', t, 'filas', n) ORDER BY n DESC) FROM (VALUES
          ('Clientes', (SELECT count(*) FROM pacientes)),
          ('Historias clínicas', (SELECT count(*) FROM historias_clinicas)),
          ('Citas', (SELECT count(*) FROM citas)),
          ('Ventas diarias', (SELECT count(*) FROM ventas)),
          ('Detalle de ventas', (SELECT count(*) FROM ventas_detalle)),
          ('Ventas especializadas', (SELECT count(*) FROM ventas_especializadas)),
          ('Movimientos de caja', (SELECT count(*) FROM caja)),
          ('Cuotas', (SELECT count(*) FROM cuotas_pago)),
          ('Productos', (SELECT count(*) FROM productos)),
          ('Compras', (SELECT count(*) FROM contabilidad_compras)),
          ('Envíos', (SELECT count(*) FROM envios)),
          ('Recordatorios', (SELECT count(*) FROM recordatorios))
        ) v(t, n)
      )
    )
  ) INTO v_res;

  RETURN v_res;
END $$;

REVOKE ALL ON FUNCTION plataforma_resumen(DATE, DATE, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION plataforma_resumen(DATE, DATE, UUID) TO authenticated;
