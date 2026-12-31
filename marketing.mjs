// Puro, sin red, Firebase ni datos personales: normaliza atribución y exporta.
export const MARCAS = ['Desconocida','AcrilGrup','Proacril','Acril Studio'];
export const CANALES = ['Desconocido','Instagram','WhatsApp','Web','Mercado Libre','Mercado Público','Venta directa','Otro'];
export const FUENTES = ['Desconocida','Pagada','Orgánica','Referido','Recompra','Otro'];
const pick=(values,v)=>values.includes(v)?v:values[0];
const ref=(v)=>typeof v==='string' && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,119}$/.test(v.trim())?v.trim():'';
const date=(v)=>typeof v==='string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v?v:'';
const money=(v)=>v===null||v===undefined||v===''?null:(Number.isSafeInteger(Number(v))&&Number(v)>=0?Number(v):null);
export function normalizeMarketing(raw={}) {
  if(!raw || typeof raw!=='object') raw={};
  const fuente=pick(FUENTES,raw.fuente);
  return {
    marca:pick(MARCAS,raw.marca),canal:pick(CANALES,raw.canal),fuente,
    hilo:ref(raw.hilo),fechaContacto:date(raw.fechaContacto),
    campanaId:fuente==='Pagada'?ref(raw.campanaId):'',
    anuncioId:fuente==='Pagada'?ref(raw.anuncioId):'',
    publicacion:fuente==='Pagada'?ref(raw.publicacion):''
  };
}
export function attributionLabel(raw) {
  const m=normalizeMarketing(raw);
  if(m.fuente!=='Pagada') return m.fuente;
  return m.campanaId && m.anuncioId ? 'Pagada · anuncio identificado' : m.publicacion ? 'Pagada · publicación identificada' : 'Pagada · campaña sin identificar';
}
export function sameOpportunity(a,b) {
  const x=normalizeMarketing(a),y=normalizeMarketing(b);
  return !!x.hilo && x.marca!=='Desconocida' && x.canal!=='Desconocido' && x.marca===y.marca && x.canal===y.canal && x.hilo===y.hilo;
}
export function orderGross(p) {
  const gross=money(p.totalConIva);
  if(gross!==null) return gross;
  const total=money(p.total), iva=money(p.ivaMonto);
  return total!==null && iva!==null ? total+iva : null;
}
// La marca de conciliación no altera abonos, saldo, fechas, estado ni datos de factura.
export function canVerifyFullPayment(p,amount) {
  if(!p || !['Agendado','En diseño','En producción','En traslado','Entregado','Retirado','Completado'].includes(p.estado)) return false;
  const gross=orderGross(p),saldo=money(p.saldo);
  return gross!==null && gross>0 && saldo===0 && money(amount)===gross;
}
export function paymentStatus(p) {
  if(p.estado==='Cotización') return 'cotizacion';
  if(p.estado==='Cancelado') return 'cancelado';
  const v=p.marketingPagoVerificado;
  if(v && typeof v.fecha==='string' && !Number.isNaN(Date.parse(v.fecha)) && canVerifyFullPayment(p,v.monto)) return 'pagado_conciliado_manualmente';
  const saldo=money(p.saldo),abono=money(p.abono);
  if(saldo===0) return 'saldo_cero_no_conciliado';
  if(abono!==null && abono>0) return 'abono_registrado_no_conciliado';
  return 'sin_conciliacion';
}
export const COLUMNS=['folio_pedido','folio_cotizacion','fecha_ingreso','estado','marca','canal','fuente','id_conversacion','fecha_primer_contacto','campana_id','anuncio_id','publicacion','atribucion','subtotal_productos_neto','descuento_neto','entrega_neta','total_neto','iva','total_bruto','abono_registrado','saldo_registrado','estado_pago_marketing','monto_pago_conciliado','fecha_pago_conciliado'];
const safeStates=['Cotización','Agendado','En diseño','En producción','En traslado','Entregado','Retirado','Completado','Cancelado'];
const folio=v=>Number.isSafeInteger(Number(v))&&Number(v)>0?String(v):'';
const fmt=v=>v===null||v===undefined?'':String(v);
export function marketingRows(orders) {
 const seen=new Map(), rows=[];
 for(const p of orders||[]) {
  if(!p || typeof p!=='object') continue;
  const f=folio(p.numeroPedido);
  if(!f) continue;
  const m=normalizeMarketing(p.origenComercial),estadoPago=paymentStatus(p);
  const paid=estadoPago==='pagado_conciliado_manualmente';
  const row=[f,folio(p.numeroCotizacion),date(p.fechaIngreso),pick(['Desconocido',...safeStates],p.estado),m.marca,m.canal,m.fuente,m.hilo,m.fechaContacto,m.campanaId,m.anuncioId,m.publicacion,attributionLabel(m),money(p.valorPedido),money(p.descuento),money(p.valorDelivery),money(p.total),money(p.ivaMonto),orderGross(p),money(p.abono),money(p.saldo),estadoPago,paid?money(p.marketingPagoVerificado.monto):'',paid?date(p.marketingPagoVerificado.fecha.slice(0,10)):''].map(fmt);
  if(seen.has(f)){if(JSON.stringify(seen.get(f))!==JSON.stringify(row)) throw new Error('Datos de marketing incompatibles para el folio '+f+'; conciliar antes de exportar.');continue;}
  seen.set(f,row);rows.push(row);
 }
 return rows;
}
function csvCell(s){let v=String(s??'');if(/^[\s]*[=+\-@\t\r]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"';}
export function marketingCsv(orders) {return '\ufeff'+[COLUMNS,...marketingRows(orders)].map(r=>r.map(csvCell).join(';')).join('\r\n')+'\r\n';}
