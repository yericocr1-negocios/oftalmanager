// Genera el PDF de una guía / venta especializada (tipo factura).
// Precios incluyen IGV: Op. gravada = Total / 1.18 ; IGV = Total - Op. gravada.

const f2 = (n: number) => (Number(n) || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export async function descargarGuiaPDF(venta: any, items: any[], empresa: any) {
  const { jsPDF } = await import('jspdf')
  const autoTable = (await import('jspdf-autotable')).default
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const W = doc.internal.pageSize.getWidth()

  // Encabezado empresa
  doc.setFontSize(15); doc.setFont('helvetica', 'bold')
  doc.text(String(empresa?.nombre || 'Empresa'), 14, 18)
  doc.setFontSize(9); doc.setFont('helvetica', 'normal')
  const lineasEmp = [
    empresa?.ruc ? 'RUC: ' + empresa.ruc : '',
    empresa?.direccion || '',
    [empresa?.telefono, empresa?.email].filter(Boolean).join(' · '),
  ].filter(Boolean)
  lineasEmp.forEach((l, i) => doc.text(l, 14, 24 + i * 4.5))

  // Recuadro número de guía
  doc.setDrawColor(60); doc.rect(W - 74, 10, 60, 22)
  doc.setFontSize(10); doc.setFont('helvetica', 'bold')
  doc.text('GUÍA DE VENTA', W - 44, 17, { align: 'center' })
  doc.setFontSize(12)
  doc.text(String(venta.guia_factura || '-'), W - 44, 25, { align: 'center' })

  // Datos del cliente
  let y = 42
  doc.setFontSize(9)
  const campos: [string, any][] = [
    ['Cliente', venta.cliente], ['RUC/DNI', venta.ruc_dni],
    ['Óptica', venta.nombre_optica], ['Persona a cargo', venta.encargado],
    ['Dirección', venta.direccion], ['Ciudad', venta.ciudad],
    ['Fecha', venta.fecha_venta], ['Vendedor', venta.vendedor],
    ['Forma de pago', venta.tipo_pago === 'credito' ? `Crédito (${venta.num_cuotas || 0} cuotas)` : 'Contado'],
  ]
  campos.forEach(([k, v], i) => {
    const col = i % 2, x = col === 0 ? 14 : W / 2 + 4
    if (col === 0 && i > 0) y += 5
    doc.setFont('helvetica', 'bold'); doc.text(k + ':', x, y)
    doc.setFont('helvetica', 'normal'); doc.text(String(v || '-'), x + 28, y, { maxWidth: W / 2 - 36 })
  })

  // Tabla de productos
  autoTable(doc, {
    startY: y + 8,
    head: [['#', 'Código', 'Descripción', 'Cant.', 'P. Unit.', 'Importe']],
    body: items.map((it, i) => [
      i + 1, it.codigo || '', it.nombre_producto || it.nombre || '',
      it.cantidad, f2(it.precio_unitario), f2(it.subtotal ?? it.cantidad * it.precio_unitario),
    ]),
    styles: { fontSize: 9 },
    headStyles: { fillColor: [37, 99, 235] },
    columnStyles: { 0: { cellWidth: 8 }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' } },
  })

  // Totales
  const total = Number(venta.monto) || 0
  const subtotal = Number(venta.subtotal) || total
  const descuento = subtotal - total
  const gravada = total / 1.18
  const igv = total - gravada
  let ty = (doc as any).lastAutoTable.finalY + 8
  const filaTotal = (k: string, v: string, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(bold ? 11 : 9)
    doc.text(k, W - 70, ty); doc.text(v, W - 14, ty, { align: 'right' }); ty += bold ? 7 : 5
  }
  filaTotal('Subtotal', 'S/ ' + f2(subtotal))
  if (descuento > 0.004) filaTotal(`Descuento (${f2(Number(venta.descuento_pct) || 0)}%)`, '- S/ ' + f2(descuento))
  filaTotal('Op. gravada', 'S/ ' + f2(gravada))
  filaTotal('IGV 18%', 'S/ ' + f2(igv))
  filaTotal('TOTAL', 'S/ ' + f2(total), true)

  if (venta.tipo_pago === 'credito' && venta.fechas_pago) {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9)
    doc.text('Fechas de pago: ' + venta.fechas_pago, 14, ty + 2, { maxWidth: W - 28 }); ty += 8
  }
  if (venta.comentarios) {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9)
    doc.text('Comentarios: ' + venta.comentarios, 14, ty + 2, { maxWidth: W - 28 })
  }

  doc.save(`guia-${venta.guia_factura || 'venta'}.pdf`)
}
