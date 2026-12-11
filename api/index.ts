import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { exec } from 'child_process';
import os from 'os';
import { randomUUID } from 'crypto';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { DocumentIntelligenceService } from '../src/services/documentIntelligence.ts';
import { DocumentProcessingQueue } from '../src/services/intelligence/DocumentProcessingQueue.ts';
import { DocumentTypeDetector } from '../src/services/intelligence/DocumentTypeDetector.ts';
import type { PortalContextSnapshot } from '../src/services/intelligence/DocumentAssistant.ts';
import { executeGlobalSearch } from '../src/services/globalSearchService.ts';
import {
  DEFAULT_UNIVERSAL_FILTER,
  queryModuleRecords,
} from '../src/services/universalFilterService.ts';
import {
  ALL_CLOSING_MODULES,
  PeriodClosingService,
} from '../src/services/periodClosingService.ts';
import type {
  AccountantRequest,
  ActivityEvent,
  AdnAssessment,
  AdnAnswerRecord,
  AdnQuestion,
  ClientRecord,
  ClosingModuleKey,
  CompanyFiscalProfile,
  DocumentCategory,
  EvidenceKind,
  ExpenseRecord,
  FiscalRegimeCatalog,
  InvoiceRecord,
  ModuleViewKey,
  PortalDocument,
  PortalStateResponse,
  PurchaseRecord,
  ReceiptRecord,
  SatModuleState,
  UniversalFilterState,
  ViewMode,
} from '../src/types/portal.ts';
import {
  deleteEvidence,
  EvidenceStorageError,
  getSignedViewUrl,
  uploadEvidence,
} from '../src/services/evidenceStorageService.ts';
import { FiscalRulesEngine } from '../src/services/sat/fiscalRulesEngine.ts';
import { ADN_QUESTIONS, getFirstQuestionId, getNextQuestionId } from '../src/services/sat/adnQuestions.ts';
import { SAT_REGIMES_CATALOG } from '../src/services/sat/regimesCatalog.ts';
import { validateClientFiscalData } from '../src/lib/fiscalValidation.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, 'data');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const DB_FILE = path.resolve(DATA_DIR, 'portal-db.json');

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'text/xml',
  'application/xml',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

interface DatabaseSchema {
  state: PortalStateResponse;
  satState: SatModuleState;
  fileIndex: Record<string, { storedFilename: string; mimeType: string; originalName: string }>;
  firmDirectory: Record<
    string,
    {
      firmId: string;
      firmName: string;
      accountantName: string;
      accountantRole: string;
      accountantEmail: string;
    }
  >;
}

function ensureStorageDirs() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

function createInitialDatabase(): DatabaseSchema {
  const companyId = 'comp_grupo_innovacion';
  const firmId = 'firm_ramirez_asoc';

  const invoices: InvoiceRecord[] = [
    {
      id: 'inv_142',
      companyId,
      direction: 'Emitida',
      folio: '142',
      serie: 'A',
      uuid: '8B4F2A10-91CE-4D3B-9E21-7A6F40912B11',
      fechaEmision: '2026-11-30T18:20:00',
      rfcContraparte: 'COM980412KT8',
      nombreContraparte: 'Comercializadora del Valle S.A. de C.V.',
      concepto: 'Servicios de consultoría operativa y desarrollo de plataforma — Noviembre',
      subtotal: 82500,
      iva: 13200,
      total: 95700,
      metodoPago: 'PUE',
      formaPago: '03 - Transferencia electrónica',
      estadoTimbrado: 'Vigente',
      historial: [
        { date: '2026-11-30 18:20', label: 'CFDI registrado en portal', actor: 'Juan Pérez' },
        { date: '2026-11-30 18:45', label: 'XML y PDF verificados por despacho', actor: 'C.P. Sofía Mendoza' },
      ],
    },
    {
      id: 'inv_141',
      companyId,
      direction: 'Emitida',
      folio: '141',
      serie: 'A',
      uuid: '3C71E920-12AB-4F18-88A3-41D9021C5E80',
      fechaEmision: '2026-11-24T11:15:00',
      rfcContraparte: 'LOG050918PL2',
      nombreContraparte: 'Logística Integral Bajío S.A.P.I.',
      concepto: 'Implementación de módulos de inventario y control de entregas',
      subtotal: 112000,
      iva: 17920,
      total: 129920,
      metodoPago: 'PPD',
      formaPago: '99 - Por definir',
      estadoTimbrado: 'Vigente',
      historial: [
        { date: '2026-11-24 11:15', label: 'CFDI emitido registrado', actor: 'Juan Pérez' },
        { date: '2026-11-25 09:30', label: 'Pendiente complemento de pago', actor: 'C.P. Sofía Mendoza' },
      ],
    },
    {
      id: 'inv_140',
      companyId,
      direction: 'Emitida',
      folio: '140',
      serie: 'A',
      uuid: '9D2041BF-45CC-49E1-B014-62F1908A4C22',
      fechaEmision: '2026-11-12T16:40:00',
      rfcContraparte: 'IND120308M91',
      nombreContraparte: 'Industrias Técnicas del Centro S.A.',
      concepto: 'Soporte técnico mensual y mantenimiento preventivo',
      subtotal: 51000,
      iva: 8160,
      total: 59160,
      metodoPago: 'PUE',
      formaPago: '03 - Transferencia electrónica',
      estadoTimbrado: 'Vigente',
      historial: [
        { date: '2026-11-12 16:40', label: 'CFDI registrado en portal', actor: 'Juan Pérez' },
        { date: '2026-11-13 10:12', label: 'Validado para cierre mensual', actor: 'C.P. Sofía Mendoza' },
      ],
    },
    {
      id: 'inv_139',
      companyId,
      direction: 'Emitida',
      folio: '139',
      serie: 'A',
      uuid: '1A88D310-77EE-4210-A102-883B1920F411',
      fechaEmision: '2026-10-28T13:05:00',
      rfcContraparte: 'COM980412KT8',
      nombreContraparte: 'Comercializadora del Valle S.A. de C.V.',
      concepto: 'Licenciamiento anual módulo administrativo',
      subtotal: 42000,
      iva: 6720,
      total: 48720,
      metodoPago: 'PUE',
      formaPago: '03 - Transferencia electrónica',
      estadoTimbrado: 'Cancelado',
      fechaCancelacion: '2026-10-29T10:15:00',
      motivoCancelacion: '02 - Comprobante emitido con errores sin relación',
      historial: [
        { date: '2026-10-28 13:05', label: 'CFDI registrado', actor: 'Juan Pérez' },
        { date: '2026-10-29 10:15', label: 'Cancelado y sustituido por folio 140', actor: 'C.P. Sofía Mendoza' },
      ],
    },
    {
      id: 'inv_rec_889',
      companyId,
      direction: 'Recibida',
      folio: 'F-8891',
      serie: 'OD',
      uuid: '5E19C402-66DA-48D9-90F2-33E81209D174',
      fechaEmision: '2026-11-29T20:15:00',
      rfcContraparte: 'ODM950324V2A',
      nombreContraparte: 'Office Depot de México S.A. de C.V.',
      concepto: 'Equipo de cómputo periférico y suministros de oficina',
      subtotal: 16250,
      iva: 2600,
      total: 18850,
      metodoPago: 'PUE',
      formaPago: '04 - Tarjeta de crédito',
      estadoTimbrado: 'Vigente',
      historial: [
        { date: '2026-11-29 20:15', label: 'CFDI de proveedor subido al portal', actor: 'Juan Pérez' },
        { date: '2026-11-30 09:40', label: 'Deducibilidad revisada por despacho', actor: 'C.P. Sofía Mendoza' },
      ],
    },
    {
      id: 'inv_rec_874',
      companyId,
      direction: 'Recibida',
      folio: 'N-4410',
      serie: 'N',
      uuid: '7F33A109-20FE-4B21-8C12-90D4123E88A5',
      fechaEmision: '2026-11-18T14:30:00',
      rfcContraparte: 'NUB180711QR5',
      nombreContraparte: 'Nube Empresarial Cloud México S. de R.L.',
      concepto: 'Infraestructura de servidores y respaldo documental',
      subtotal: 24500,
      iva: 3920,
      total: 28420,
      metodoPago: 'PUE',
      formaPago: '03 - Transferencia electrónica',
      estadoTimbrado: 'Vigente',
      historial: [
        { date: '2026-11-18 14:30', label: 'XML recibido adjunto a compra', actor: 'Juan Pérez' },
      ],
    },
  ];

  const documents: PortalDocument[] = [
    {
      id: 'doc_01',
      companyId,
      firmId,
      nombreArchivo: 'CFDI_A142_ComercializadoraValle.xml',
      tipoArchivo: 'XML',
      mimeType: 'application/xml',
      tamanoBytes: 18420,
      categoria: 'Otros documentos',
      descripcion: 'Factura emitida folio 142 para cierre de noviembre',
      estado: 'Validado',
      subidoPor: 'Juan Pérez',
      fechaSubida: '2026-11-30T18:22:00',
      ultimaActualizacion: '2026-11-30T18:45:00',
      comentarioContador: 'XML válido, listo para registro de ingresos de noviembre.',
      revisadoPor: 'C.P. Sofía Mendoza',
      hasStoredFile: false,
    },
    {
      id: 'doc_02',
      companyId,
      firmId,
      nombreArchivo: 'Comprobante_Transferencia_BBVA_29Nov.pdf',
      tipoArchivo: 'PDF',
      mimeType: 'application/pdf',
      tamanoBytes: 245100,
      categoria: 'Comprobantes bancarios',
      descripcion: 'Transferencia de pago recibido cliente Logística Integral',
      estado: 'En revisión',
      subidoPor: 'Juan Pérez',
      fechaSubida: '2026-11-30T17:45:00',
      ultimaActualizacion: '2026-11-30T18:00:00',
      comentarioContador: 'Verificando coincidencia con estado de cuenta BBVA.',
      revisadoPor: 'C.P. Sofía Mendoza',
      hasStoredFile: false,
    },
    {
      id: 'doc_03',
      companyId,
      firmId,
      nombreArchivo: 'Factura_OfficeDepot_8891.pdf',
      tipoArchivo: 'PDF',
      mimeType: 'application/pdf',
      tamanoBytes: 412000,
      categoria: 'Facturas de compra',
      descripcion: 'Compra de monitores y papelería sucursal centro',
      estado: 'Validado',
      subidoPor: 'Juan Pérez',
      fechaSubida: '2026-11-29T20:18:00',
      ultimaActualizacion: '2026-11-30T09:40:00',
      comentarioContador: 'Comprobante validado y clasificado como gasto operativo.',
      revisadoPor: 'C.P. Sofía Mendoza',
      hasStoredFile: false,
    },
    {
      id: 'doc_04',
      companyId,
      firmId,
      nombreArchivo: 'Ticket_Caseta_Viaticos_GDL.jpg',
      tipoArchivo: 'Imagen',
      mimeType: 'image/jpeg',
      tamanoBytes: 892300,
      categoria: 'Tickets',
      descripcion: 'Caseta y alimentos viaje comercial Guadalajara',
      estado: 'Requiere corrección',
      subidoPor: 'Juan Pérez',
      fechaSubida: '2026-11-27T15:10:00',
      ultimaActualizacion: '2026-11-28T11:20:00',
      comentarioContador:
        'La fotografía salió borrosa en el monto y fecha. Por favor vuelve a tomar foto del ticket o sube el CFDI emitido por la caseta.',
      revisadoPor: 'C.P. Sofía Mendoza',
      hasStoredFile: false,
    },
    {
      id: 'doc_05',
      companyId,
      firmId,
      nombreArchivo: 'Estado_Cuenta_BBVA_Octubre2026.pdf',
      tipoArchivo: 'PDF',
      mimeType: 'application/pdf',
      tamanoBytes: 1245000,
      categoria: 'Estados de cuenta',
      descripcion: 'Estado de cuenta completo octubre 2026 cuenta empresarial',
      estado: 'Validado',
      subidoPor: 'Juan Pérez',
      fechaSubida: '2026-11-04T10:05:00',
      ultimaActualizacion: '2026-11-05T13:15:00',
      comentarioContador: 'Conciliación bancaria de octubre completada sin diferencias.',
      revisadoPor: 'C.P. Sofía Mendoza',
      hasStoredFile: false,
    },
    {
      id: 'doc_06',
      companyId,
      firmId,
      nombreArchivo: 'Recibo_Nomina_Quincena2_Nov.pdf',
      tipoArchivo: 'PDF',
      mimeType: 'application/pdf',
      tamanoBytes: 318000,
      categoria: 'Nómina',
      descripcion: 'Respaldo de dispersión de nómina 2da quincena noviembre',
      estado: 'Pendiente de revisión',
      subidoPor: 'Juan Pérez',
      fechaSubida: '2026-11-30T12:30:00',
      ultimaActualizacion: '2026-11-30T12:30:00',
      hasStoredFile: false,
    },
  ];

  const purchases: PurchaseRecord[] = [
    {
      id: 'pur_01',
      companyId,
      proveedor: 'Office Depot de México S.A. de C.V.',
      rfcProveedor: 'ODM950324V2A',
      concepto: 'Monitores ergonómicos y suministros de papelería',
      categoria: 'Equipamiento y oficina',
      fecha: '2026-11-29',
      metodoPago: 'Tarjeta empresarial',
      subtotal: 16250,
      iva: 2600,
      total: 18850,
      estadoComprobante: 'Factura adjunta',
      documentoId: 'doc_03',
      archivoNombre: 'Factura_OfficeDepot_8891.pdf',
    },
    {
      id: 'pur_02',
      companyId,
      proveedor: 'Nube Empresarial Cloud México S. de R.L.',
      rfcProveedor: 'NUB180711QR5',
      concepto: 'Servidores cloud y respaldo automatizado noviembre',
      categoria: 'Tecnología y software',
      fecha: '2026-11-18',
      metodoPago: 'Transferencia SPEI',
      subtotal: 24500,
      iva: 3920,
      total: 28420,
      estadoComprobante: 'Factura adjunta',
      archivoNombre: 'Factura_NubeCloud_4410.xml',
    },
    {
      id: 'pur_03',
      companyId,
      proveedor: 'Distribuidora Eléctrica del Bajío',
      rfcProveedor: 'DEB100219GH3',
      concepto: 'Reguladores de voltaje y cableado estructurado',
      categoria: 'Mantenimiento e infraestructura',
      fecha: '2026-11-11',
      metodoPago: 'Transferencia SPEI',
      subtotal: 19400,
      iva: 3104,
      total: 22504,
      estadoComprobante: 'Solo ticket',
      archivoNombre: 'Ticket_DistribuidoraElectrica.jpg',
    },
  ];

  const receipts: ReceiptRecord[] = [
    {
      id: 'rec_01',
      companyId,
      cliente: 'Comercializadora del Valle S.A. de C.V.',
      concepto: 'Liquidación factura A-142 servicios noviembre',
      fechaPago: '2026-11-30',
      cuentaBancaria: 'BBVA Empresarial ··4821',
      referencia: 'SPEI-9948102',
      monto: 95700,
      estadoRevision: 'Validado',
      archivoNombre: 'SPEI_ComercializadoraValle_95700.pdf',
    },
    {
      id: 'rec_02',
      companyId,
      cliente: 'Logística Integral Bajío S.A.P.I.',
      concepto: 'Anticipo 50% implementación módulo inventario',
      fechaPago: '2026-11-29',
      cuentaBancaria: 'BBVA Empresarial ··4821',
      referencia: 'SPEI-9947510',
      monto: 64960,
      estadoRevision: 'Pendiente de revisión',
      documentoId: 'doc_02',
      archivoNombre: 'Comprobante_Transferencia_BBVA_29Nov.pdf',
    },
    {
      id: 'rec_03',
      companyId,
      cliente: 'Industrias Técnicas del Centro S.A.',
      concepto: 'Pago mensualidad soporte técnico folio A-140',
      fechaPago: '2026-11-15',
      cuentaBancaria: 'Santander PyME ··1093',
      referencia: 'SPEI-8823014',
      monto: 59160,
      estadoRevision: 'Validado',
      archivoNombre: 'Comprobante_IndustriasTecnicas.pdf',
    },
  ];

  const expenses: ExpenseRecord[] = [
    {
      id: 'exp_01',
      companyId,
      concepto: 'Renta de oficinas ejecutivas — Noviembre',
      categoria: 'Renta y mantenimiento',
      fecha: '2026-11-05',
      monto: 38500,
      formaPago: 'Transferencia SPEI',
      deducibleEstimado: true,
      estadoRevision: 'Validado',
      archivoNombre: 'CFDI_Renta_Noviembre2026.pdf',
    },
    {
      id: 'exp_02',
      companyId,
      concepto: 'Combustible flotilla comercial quincena 2',
      categoria: 'Transporte y gasolina',
      fecha: '2026-11-25',
      monto: 8450,
      formaPago: 'Tarjeta corporativa',
      deducibleEstimado: true,
      estadoRevision: 'Validado',
      archivoNombre: 'CFDI_Combustible_Nov.xml',
    },
    {
      id: 'exp_03',
      companyId,
      concepto: 'Internet fibra óptica y telefonía empresarial',
      categoria: 'Servicios y telefonía',
      fecha: '2026-11-20',
      monto: 4890,
      formaPago: 'Cargo domiciliado',
      deducibleEstimado: true,
      estadoRevision: 'Validado',
      archivoNombre: 'Recibo_Telefonia_Nov.pdf',
    },
    {
      id: 'exp_04',
      companyId,
      concepto: 'Viáticos y casetas viaje comercial Guadalajara',
      categoria: 'Viáticos y alimentos',
      fecha: '2026-11-27',
      monto: 3420,
      formaPago: 'Tarjeta de débito',
      deducibleEstimado: true,
      estadoRevision: 'Requiere corrección',
      documentoId: 'doc_04',
      archivoNombre: 'Ticket_Caseta_Viaticos_GDL.jpg',
    },
    {
      id: 'exp_05',
      companyId,
      concepto: 'Insumos de cafetería y limpieza oficina',
      categoria: 'Papelería y oficina',
      fecha: '2026-11-28',
      monto: 2150,
      formaPago: 'Efectivo caja chica',
      deducibleEstimado: false,
      estadoRevision: 'Pendiente de revisión',
      archivoNombre: 'Ticket_Insumos_Oficina.jpg',
    },
  ];

  const requests: AccountantRequest[] = [
    {
      id: 'req_01',
      companyId,
      firmId,
      titulo: 'Enviar estado de cuenta BBVA de noviembre 2026',
      descripcion:
        'Para iniciar la conciliación bancaria de cierre mensual, por favor adjunta el PDF completo del estado de cuenta de la cuenta ··4821 en cuanto el banco lo libere.',
      categoriaSugerida: 'Estados de cuenta',
      solicitadoPor: 'C.P. Sofía Mendoza',
      fechaSolicitud: '2026-11-30',
      fechaLimite: '2026-12-05',
      prioridad: 'Alta',
      estado: 'Pendiente',
    },
    {
      id: 'req_02',
      companyId,
      firmId,
      titulo: 'Corregir o reemplazar ticket de caseta Guadalajara',
      descripcion:
        'La fotografía enviada el 27 de noviembre no permite leer el folio de facturación. Puedes subir una foto más nítida o el XML timbrado.',
      categoriaSugerida: 'Tickets',
      solicitadoPor: 'C.P. Sofía Mendoza',
      fechaSolicitud: '2026-11-28',
      fechaLimite: '2026-12-04',
      prioridad: 'Alta',
      estado: 'Pendiente',
    },
    {
      id: 'req_03',
      companyId,
      firmId,
      titulo: 'Confirmar pago recibido de Logística Integral Bajío ($64,960)',
      descripcion:
        'Por favor confírmanos si la transferencia por $64,960 corresponde al anticipo de la factura A-141 para emitir el complemento de pago correspondiente.',
      categoriaSugerida: 'Comprobantes bancarios',
      solicitadoPor: 'Lic. Carlos Herrera (Área Fiscal)',
      fechaSolicitud: '2026-11-29',
      fechaLimite: '2026-12-06',
      prioridad: 'Normal',
      estado: 'Pendiente',
    },
  ];

  const activities: ActivityEvent[] = [
    {
      id: 'act_01',
      tipo: 'factura',
      titulo: 'Factura Folio A-142 registrada',
      detalle: 'Comercializadora del Valle · $95,700 MXN',
      fecha: 'Hoy, 18:20',
      estadoColor: 'aqua',
      targetModule: 'facturas',
    },
    {
      id: 'act_02',
      tipo: 'documento',
      titulo: 'Documento recibido: Comprobante bancario',
      detalle: 'Comprobante_Transferencia_BBVA_29Nov.pdf en revisión',
      fecha: 'Hoy, 17:45',
      estadoColor: 'gold',
      targetModule: 'documentos',
    },
    {
      id: 'act_03',
      tipo: 'mensaje',
      titulo: 'Mensaje de tu contador',
      detalle: 'C.P. Sofía Mendoza: "Listo, ya validamos el XML de tu factura 142."',
      fecha: 'Hoy, 16:30',
      estadoColor: 'aqua',
      targetModule: 'mensajes',
    },
    {
      id: 'act_04',
      tipo: 'compra',
      titulo: 'Compra registrada: Office Depot',
      detalle: 'Equipamiento y oficina · $18,850 MXN',
      fecha: 'Ayer, 20:15',
      estadoColor: 'slate',
      targetModule: 'compras',
    },
  ];

  const state: PortalStateResponse = {
    user: {
      id: 'usr_juan_perez',
      name: 'Juan Pérez Morales',
      email: 'juan.perez@grupoinnovacion.mx',
      phone: '+52 442 518 9034',
      roleTitle: 'Director General · Empresario',
      initials: 'JP',
    },
    company: {
      id: companyId,
      firmId,
      razonSocial: 'Grupo Innovación Empresarial S.A. de C.V.',
      nombreComercial: 'Grupo Innovación S.A. de C.V.',
      rfc: 'GIE190814KL2',
      regimenFiscal: '601 - General de Ley Personas Morales',
      codigoPostal: '76000',
      domicilioFiscal: 'Av. Constituyentes Pte. 214, Col. El Jacal, Santiago de Querétaro, Qro.',
      contactoEmail: 'facturacion@grupoinnovacion.mx',
      contactoTelefono: '+52 442 215 7740',
    },
    firm: {
      firmId,
      firmName: 'Despacho Contable Ramírez & Asociados S.C.',
      accountantName: 'C.P. Sofía Mendoza Ríos',
      accountantRole: 'Contadora Fiscal Asignada',
      accountantEmail: 'sofia.mendoza@ramirezcontadores.mx',
      invitationCode: 'FL-DESP-4829',
      linkedAt: '2026-03-14',
      status: 'Vinculado',
    },
    clients: [],
    sales: [],
    invoices,
    purchases,
    receipts,
    expenses,
    documents,
    conversations: [
      {
        id: 'conv_contador',
        companyId,
        firmId,
        participantName: 'C.P. Sofía Mendoza',
        participantRole: 'Tu Contador · Despacho Ramírez & Asoc.',
        unreadCount: 2,
        lastMessageAt: '18:45',
        messages: [
          {
            id: 'msg_1',
            conversationId: 'conv_contador',
            senderType: 'empresario',
            senderName: 'Juan Pérez',
            text: 'Hola Sofía, ya subí el XML de la factura A-142 y el comprobante de transferencia del anticipo.',
            timestamp: '17:50',
          },
          {
            id: 'msg_2',
            conversationId: 'conv_contador',
            senderType: 'contador',
            senderName: 'C.P. Sofía Mendoza',
            text: 'Recibido Juan, muchas gracias. El XML de la factura 142 ya quedó validado en tu carpeta de noviembre.',
            timestamp: '18:30',
          },
          {
            id: 'msg_3',
            conversationId: 'conv_contador',
            senderType: 'contador',
            senderName: 'C.P. Sofía Mendoza',
            text: 'Solo ayúdanos por favor con el ticket de caseta de Guadalajara o tu estado de cuenta BBVA cuando cierre el mes.',
            timestamp: '18:45',
          },
        ],
      },
      {
        id: 'conv_fiscal',
        companyId,
        firmId,
        participantName: 'Lic. Carlos Herrera',
        participantRole: 'Área Fiscal y Complementos CFDI',
        unreadCount: 1,
        lastMessageAt: '16:20',
        messages: [
          {
            id: 'msg_4',
            conversationId: 'conv_fiscal',
            senderType: 'contador',
            senderName: 'Lic. Carlos Herrera',
            text: 'Buenas tardes Juan. Notamos el ingreso de $64,960 en cuenta BBVA; te enviamos una solicitud para confirmar si corresponde a la factura A-141.',
            timestamp: '16:20',
          },
        ],
      },
      {
        id: 'conv_admin',
        companyId,
        firmId,
        participantName: 'Administración del Despacho',
        participantRole: 'Coordinación y Recordatorios',
        unreadCount: 0,
        lastMessageAt: 'Ayer',
        messages: [
          {
            id: 'msg_5',
            conversationId: 'conv_admin',
            senderType: 'contador',
            senderName: 'Administración del Despacho',
            text: 'Recordatorio amable: la fecha sugerida para entregar comprobantes de cierre de noviembre es el 5 de diciembre.',
            timestamp: 'Ayer, 11:00',
          },
        ],
      },
    ],
    requests,
    activities,
    notifications: [
      {
        id: 'not_1',
        titulo: 'Ticket requiere corrección',
        mensaje: 'Tu contador dejó un comentario sobre Ticket_Caseta_Viaticos_GDL.jpg',
        fecha: 'Hoy, 11:20',
        leida: false,
        targetModule: 'documentos',
      },
      {
        id: 'not_2',
        titulo: 'Nueva solicitud del despacho',
        mensaje: 'C.P. Sofía Mendoza solicitó el estado de cuenta BBVA de noviembre.',
        fecha: 'Hoy, 14:05',
        leida: false,
        targetModule: 'solicitudes',
      },
      {
        id: 'not_3',
        titulo: 'Mensaje de tu contador',
        mensaje: 'Sofía Mendoza respondió sobre la factura folio A-142.',
        fecha: 'Hoy, 18:45',
        leida: false,
        targetModule: 'mensajes',
      },
    ],
    sessions: [
      {
        id: 'ses_1',
        device: 'MacBook Pro · Chrome 131',
        location: 'Querétaro, MX',
        lastActive: 'Sesión actual',
        current: true,
      },
      {
        id: 'ses_2',
        device: 'iPhone 15 · Safari Móvil',
        location: 'Querétaro, MX',
        lastActive: 'Hace 2 horas',
        current: false,
      },
    ],
    preferences: {
      themeMode: 'hybrid',
      notifyNewRequests: true,
      notifyDocumentUpdates: true,
      notifyMessages: true,
      notifyWeeklyDigest: false,
    },
    integrationStatus: {
      satPacConnected: false,
      satPacLabel: 'Sincronización SAT / PAC pendiente de vincular',
      satPacNotice:
        'La emisión de timbrado automático y descarga masiva directa del SAT requiere conectar tus credenciales PAC o e.firma en el módulo de integración fiscal. Los indicadores actuales reflejan únicamente los CFDI y comprobantes registrados en tu portal.',
    },
  };

  return {
    state,
    fileIndex: {},
    firmDirectory: {
      'FL-DESP-4829': {
        firmId: 'firm_ramirez_asoc',
        firmName: 'Despacho Contable Ramírez & Asociados S.C.',
        accountantName: 'C.P. Sofía Mendoza Ríos',
        accountantRole: 'Contadora Fiscal Asignada',
        accountantEmail: 'sofia.mendoza@ramirezcontadores.mx',
      },
      'FL-NORT-9012': {
        firmId: 'firm_norte_fiscal',
        firmName: 'Consultoría Fiscal del Norte S.C.',
        accountantName: 'C.P. Alejandro Garza Trevino',
        accountantRole: 'Socio Director Fiscal',
        accountantEmail: 'agarza@nortefiscal.mx',
      },
      'FL-BAJIO-3310': {
        firmId: 'firm_bajio_estrategia',
        firmName: 'Estrategia Contable Bajío S.C.',
        accountantName: 'C.P. Valeria Núñez Ortiz',
        accountantRole: 'Especialista PyME',
        accountantEmail: 'vnunez@bajioestrategia.mx',
      },
    },
    satState: createInitialSatState(),
  };
}

function createInitialSatState(): SatModuleState {
  return {
    assessments: [],
    regimesCatalog: SAT_REGIMES_CATALOG,
    documents: [],
    knowledgeArticles: [
      {
        id: 'kb_001',
        titulo: '¿Qué es el Régimen Simplificado de Confianza (RESICO)?',
        tema: 'Regímenes fiscales',
        descripcion:
          'Es un régimen simplificado para personas físicas y morales con ingresos menores a $3,500,000 anuales. Pagos fijos de ISR e IVA, facturación simplificada y sin carga contable completa.',
        tipoContribuyente: 'ambos',
        regimenRelacionado: ['626', '621'],
        fundamentoLegal: 'Ley del ISR, art. 113-E',
        fuenteOficial: 'SAT',
        urlOficial: 'https://www.sat.gob.mx/',
        fechaPublicacion: '2022-01-01',
        fechaRevision: '2026-12-05',
        vigencia: 'vigente',
        estado: 'vigente',
      },
      {
        id: 'kb_002',
        titulo: 'Constancia de Situación Fiscal: ¿para qué sirve?',
        tema: 'Trámites SAT',
        descripcion:
          'Documento que acredita tu inscripción al RFC, régimen fiscal, obligaciones y domicilio fiscal. Lo solicita tu contador para validar tu situación.',
        tipoContribuyente: 'ambos',
        regimenRelacionado: [],
        fundamentoLegal: 'Código Fiscal de la Federación, art. 17',
        fuenteOficial: 'SAT',
        urlOficial: 'https://www.sat.gob.mx/',
        fechaPublicacion: '2026-12-05',
        fechaRevision: '2026-12-05',
        vigencia: 'vigente',
        estado: 'vigente',
      },
      {
        id: 'kb_003',
        titulo: 'Diferencia entre factura y recibo',
        tema: 'Comprobantes',
        descripcion:
          'La factura (CFDI) es un comprobante fiscal digital válido ante el SAT para deducir. El recibo es un comprobante simple sin valor fiscal para deducción.',
        tipoContribuyente: 'ambos',
        regimenRelacionado: ['612', '626'],
        fundamentoLegal: 'Código Fiscal de la Federación',
        fuenteOficial: 'SAT',
        urlOficial: 'https://www.sat.gob.mx/',
        fechaPublicacion: '2026-12-05',
        fechaRevision: '2026-12-05',
        vigencia: 'vigente',
        estado: 'vigente',
      },
    ],
    notifications: [],
  };
}

function loadDatabase(): DatabaseSchema {
  ensureStorageDirs();
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const db = JSON.parse(raw) as DatabaseSchema;
      if (!db.satState) {
        db.satState = createInitialSatState();
        saveDatabase(db);
      }
      return db;
    } catch {
      const fresh = createInitialDatabase();
      saveDatabase(fresh);
      return fresh;
    }
  }
  const fresh = createInitialDatabase();
  saveDatabase(fresh);
  return fresh;
}

function saveDatabase(db: DatabaseSchema) {
  ensureStorageDirs();
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf-8');
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
}

function saveUploadedBase64File(
  db: DatabaseSchema,
  docId: string,
  originalName: string,
  mimeType: string,
  base64Data: string
): number {
  const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
  const buffer = Buffer.from(cleanBase64, 'base64');
  const inspection = DocumentTypeDetector.inspect(originalName, mimeType, buffer);
  if (!inspection.isValidMagicSignature) {
    throw new Error(inspection.rejectionReason || 'Archivo inválido o formato no permitido.');
  }
  const safeName = sanitizeFileName(originalName);
  const storedFilename = `${docId}_${Date.now()}_${safeName}`;
  const targetPath = path.resolve(UPLOADS_DIR, storedFilename);
  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Ruta de archivo inválida.');
  }
  fs.writeFileSync(targetPath, buffer);
  db.fileIndex[docId] = {
    storedFilename,
    mimeType: inspection.safeMimeType,
    originalName: safeName,
  };
  return buffer.length;
}

function detectFileType(mimeType: string, filename: string): 'PDF' | 'XML' | 'Imagen' {
  const lower = filename.toLowerCase();
  if (mimeType.includes('xml') || lower.endsWith('.xml')) return 'XML';
  if (mimeType.includes('pdf') || lower.endsWith('.pdf')) return 'PDF';
  return 'Imagen';
}

function nowTimeLabel(): string {
  const now = new Date();
  return `Hoy, ${now.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false })}`;
}

async function startServer() {
  const app = express();

  app.use((req, res, next) => {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    next();
  });

  // 🔥 PUERTO FORZADO A 3003 (evita 3000 y 3002 que están ocupados)
  const PORT = Number(process.env.PORT) || 3003;

  app.use(express.json({ limit: '16mb' }));

  // ===== ENDPOINT OCR CON TESSERACT =====
  app.post('/api/ocr', async (req, res) => {
    try {
      const { image } = req.body;
      if (!image) return res.status(400).json({ error: 'Falta la imagen en base64' });
      
    
      const base64Data = image.replace(/^data:image\/\w+;base64,/, '');
      const buffer = Buffer.from(base64Data, 'base64');
      const tempFile = path.join(os.tmpdir(), 'ocr-' + Date.now() + '.jpg');
      fs.writeFileSync(tempFile, buffer);
      
      const text = await new Promise<string>((resolve, reject) => {
        exec('tesseract "' + tempFile + '" stdout -l spa --psm 6', (error: any, stdout: string) => {
          try { fs.unlinkSync(tempFile); } catch {}
          if (error) return reject(error);
          resolve(stdout);
        });
      });
      
      const parsed: any = {
        concepto: '',
        montoTotal: 0,
        fecha: '',
        rfc: 'NO DISPONIBLE',
        categoria: 'Otros'
      };
      
      const totalMatch = text.match(/(?:TOTAL|PAGADO|IMPORTE)[:\s]*\$?\s*([\d,]+\.?\d*)/i);
      if (totalMatch) parsed.montoTotal = parseFloat(totalMatch[1].replace(',', ''));
      
      const dateMatch = text.match(/(\d{2})[\/\-](\d{2})[\/\-](\d{2,4})/);
      if (dateMatch) {
        const [, d, m, y] = dateMatch;
        const year = y.length === 2 ? '20' + y : y;
        parsed.fecha = year + '-' + m + '-' + d;
      }
      
      const rfcMatch = text.match(/([A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3})/);
      if (rfcMatch) parsed.rfc = rfcMatch[1];
      
      const lines = text.split('\n').filter((l: string) => l.trim().length > 3);
      for (const line of lines) {
        if (!/^\d+[\.,]?\d*$/.test(line.trim()) && !line.includes('TOTAL')) {
          parsed.concepto = line.trim();
          break;
        }
      }
      
      const lower = text.toLowerCase();
      if (lower.includes('gasolina') || lower.includes('pemex')) parsed.categoria = 'Transporte y gasolina';
      else if (lower.includes('restaurante') || lower.includes('cafe')) parsed.categoria = 'Viáticos y alimentos';
      else if (lower.includes('papeleria') || lower.includes('office')) parsed.categoria = 'Papelería y oficina';
      
      res.json({ text, parsed });
    } catch (error: any) {
      console.error('OCR Error:', error);
      res.status(500).json({ error: error.message });
    }
  });
  // ===== FIN ENDPOINT OCR =====

  const db = loadDatabase();

  const getScopedState = (): PortalStateResponse => {
    const cid = db.state.company.id;
    return {
      ...db.state,
      clients: (db.state.clients || []).filter((c) => c.companyId === cid),
      sales: (db.state.sales || []).filter((s) => s.companyId === cid),
      invoices: db.state.invoices.filter((i) => i.companyId === cid),
      purchases: db.state.purchases.filter((p) => p.companyId === cid),
      receipts: db.state.receipts.filter((r) => r.companyId === cid),
      expenses: db.state.expenses.filter((e) => e.companyId === cid),
      documents: db.state.documents.filter((d) => d.companyId === cid),
      conversations: db.state.conversations.filter((c) => c.companyId === cid),
      requests: db.state.requests.filter((r) => r.companyId === cid),
    };
  };

  const intelligenceService = new DocumentIntelligenceService();
  const processingQueue = new DocumentProcessingQueue(intelligenceService);

  const buildServerContext = (
    clientContext?: PortalContextSnapshot,
    companyId?: string
  ): PortalContextSnapshot => {
    const cid = companyId || db.state.company.id;
    return {
      documents: clientContext?.documents ?? db.state.documents.filter((d) => d.companyId === cid),
      invoices: clientContext?.invoices ?? db.state.invoices.filter((i) => i.companyId === cid),
      purchases: clientContext?.purchases ?? db.state.purchases.filter((p) => p.companyId === cid),
      receipts: clientContext?.receipts ?? db.state.receipts.filter((r) => r.companyId === cid),
      expenses: clientContext?.expenses ?? db.state.expenses.filter((e) => e.companyId === cid),
    };
  };

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'FacturacionLoop Portal API' });
  });

  app.post('/api/documents/analyze', async (req, res) => {
    try {
      const { nombreArchivo, mimeType, base64Data, categoria, companyId, context } = req.body as {
        nombreArchivo: string;
        mimeType: string;
        base64Data: string;
        categoria: DocumentCategory;
        companyId?: string;
        context?: PortalContextSnapshot;
      };

      if (!nombreArchivo || !base64Data) {
        return res.status(400).json({ error: 'Adjunta un archivo válido para analizar.' });
      }

      const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
      const buffer = Buffer.from(cleanBase64, 'base64');
      const resolvedMime =
        mimeType ||
        (nombreArchivo.toLowerCase().endsWith('.xml')
          ? 'application/xml'
          : nombreArchivo.toLowerCase().endsWith('.pdf')
          ? 'application/pdf'
          : 'image/jpeg');

      const inspection = DocumentTypeDetector.inspect(nombreArchivo, resolvedMime, buffer);
      if (!inspection.isValidMagicSignature) {
        return res.status(400).json({
          error: inspection.rejectionReason || 'Archivo inválido o bloqueado por seguridad.',
        });
      }

      const result = await intelligenceService.analyzeDocument({
        nombreArchivo: sanitizeFileName(nombreArchivo),
        mimeType: inspection.safeMimeType,
        base64Data,
        selectedCategory: categoria || 'Otros documentos',
        fileHash: DocumentIntelligenceService.computeSha256(buffer),
        context: buildServerContext(context, companyId),
      });

      res.json(result);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'No se pudo completar el análisis OCR del documento.';
      console.error('OCR ERROR:', err);
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/documents/jobs', (req, res) => {
    try {
      const { nombreArchivo, mimeType, base64Data, categoria, companyId, context } = req.body as {
        nombreArchivo: string;
        mimeType: string;
        base64Data: string;
        categoria: DocumentCategory;
        companyId?: string;
        context?: PortalContextSnapshot;
      };

      if (!nombreArchivo || !base64Data) {
        return res.status(400).json({ error: 'Adjunta un archivo válido para encolar.' });
      }

      const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
      const buffer = Buffer.from(cleanBase64, 'base64');
      const resolvedMime =
        mimeType ||
        (nombreArchivo.toLowerCase().endsWith('.xml')
          ? 'application/xml'
          : nombreArchivo.toLowerCase().endsWith('.pdf')
          ? 'application/pdf'
          : 'image/jpeg');

      const inspection = DocumentTypeDetector.inspect(nombreArchivo, resolvedMime, buffer);
      if (!inspection.isValidMagicSignature) {
        return res.status(400).json({
          error: inspection.rejectionReason || 'Archivo inválido o bloqueado por seguridad.',
        });
      }

      const fileHash = DocumentIntelligenceService.computeSha256(buffer);
      const job = processingQueue.enqueue({
        companyId: companyId || db.state.company.id,
        nombreArchivo: sanitizeFileName(nombreArchivo),
        mimeType: inspection.safeMimeType,
        base64Data,
        selectedCategory: categoria || 'Otros documentos',
        fileHash,
        context: buildServerContext(context, companyId),
      });

      res.status(202).json(job);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'No se pudo iniciar la cola de procesamiento.',
      });
    }
  });

  app.get('/api/documents/jobs/:jobId', (req, res) => {
    const job = processingQueue.getJob(req.params.jobId);
    if (!job) {
      return res.status(404).json({ error: 'Trabajo de procesamiento no encontrado.' });
    }
    res.json(job);
  });

  app.get('/api/portal/state', (_req, res) => {
    res.json(getScopedState());
  });

  app.get('/api/companies', (_req, res) => {
    res.json({ companies: [db.state.company] });
  });

  const RFC_GENERICOS = new Set(['XAXX010101000', 'XEXX010101000']);

  const normalizeRfc = (value: unknown): string | undefined => {
    const rfc = String(value ?? '').trim().toUpperCase();
    return rfc.length > 0 ? rfc : undefined;
  };

  const buildClientRecord = (
    payload: Record<string, unknown>,
    base?: ClientRecord
  ): ClientRecord => {
    const text = (key: string, fallback?: string): string | undefined =>
      payload[key] !== undefined ? String(payload[key]).trim() || undefined : fallback;

    const draft = {
      tipoPersona: (payload.tipoPersona ?? base?.tipoPersona ?? 'Moral') as 'Física' | 'Moral',
      nombreRazonSocial: String(payload.nombreRazonSocial ?? base?.nombreRazonSocial ?? '').trim(),
      nombreComercial: text('nombreComercial', base?.nombreComercial),
      telefono: text('telefono', base?.telefono),
      correo: text('correo', base?.correo),
      direccion: text('direccion', base?.direccion),
      ciudad: text('ciudad', base?.ciudad),
      estado: text('estado', base?.estado),
      codigoPostal: text('codigoPostal', base?.codigoPostal),
      notasInternas: text('notasInternas', base?.notasInternas),
      rfc: 'rfc' in payload ? normalizeRfc(payload.rfc) : base?.rfc,
      regimenFiscal: text('regimenFiscal', base?.regimenFiscal),
      codigoPostalFiscal: text('codigoPostalFiscal', base?.codigoPostalFiscal),
      usoCfdiHabitual: text('usoCfdiHabitual', base?.usoCfdiHabitual),
      correoFacturacion: text('correoFacturacion', base?.correoFacturacion),
      informacionAdicional: text('informacionAdicional', base?.informacionAdicional),
      esReceptorFiscal: Boolean(payload.esReceptorFiscal ?? base?.esReceptorFiscal ?? false),
      activo: Boolean(payload.activo ?? base?.activo ?? true),
    };

    const validation = validateClientFiscalData(draft);

    return {
      id: base?.id ?? `cli_${randomUUID()}`,
      companyId: base?.companyId ?? db.state.company.id,
      ...draft,
      estadoRegistro: validation.estadoRegistro,
      fechaRegistro: base?.fechaRegistro ?? new Date().toISOString(),
      ultimaVerificacion: base?.ultimaVerificacion,
      fuenteVerificacion: base?.fuenteVerificacion,
      verificadoAnteSat: base?.verificadoAnteSat ?? false,
      archived: base?.archived,
      archivedAt: base?.archivedAt,
      archivedBy: base?.archivedBy,
      archivedReason: base?.archivedReason,
    };
  };

  app.post('/api/clientes', (req, res) => {
    const draft = buildClientRecord((req.body || {}) as Record<string, unknown>);
    if (!draft.nombreRazonSocial) {
      return res
        .status(422)
        .json({ error: 'Captura el nombre completo o razón social del cliente.' });
    }
    const validation = validateClientFiscalData(draft);
    if (draft.esReceptorFiscal && validation.errors.length > 0) {
      return res.status(422).json({ error: validation.errors[0], errors: validation.errors });
    }
    db.state.clients = [...(db.state.clients || []), draft];
    saveDatabase(db);
    res.status(201).json(draft);
  });

  app.patch('/api/clientes/:id', (req, res) => {
    const { id } = req.params;
    const clients = db.state.clients || [];
    const existing = clients.find((c) => c.id === id);
    if (!existing) {
      return res.status(404).json({ error: 'Cliente no encontrado.' });
    }
    if (existing.companyId !== db.state.company.id) {
      return res.status(403).json({ error: 'No puedes editar clientes de otra empresa.' });
    }
    const updated = buildClientRecord((req.body || {}) as Record<string, unknown>, existing);
    const validation = validateClientFiscalData(updated);
    if (updated.esReceptorFiscal && validation.errors.length > 0) {
      return res.status(422).json({ error: validation.errors[0], errors: validation.errors });
    }
    db.state.clients = clients.map((c) => (c.id === id ? updated : c));
    saveDatabase(db);
    res.json(updated);
  });

  app.delete('/api/clientes/:id', (req, res) => {
    const { id } = req.params;
    const clients = db.state.clients || [];
    const existing = clients.find((c) => c.id === id);
    if (!existing) {
      return res.status(404).json({ error: 'Cliente no encontrado.' });
    }
    if (existing.companyId !== db.state.company.id) {
      return res.status(403).json({ error: 'No puedes eliminar clientes de otra empresa.' });
    }
    db.state.clients = clients.filter((c) => c.id !== id);
    saveDatabase(db);
    res.json({ ok: true });
  });

  app.get('/api/clientes/check-duplicates', (req, res) => {
    const rfc = normalizeRfc(req.query.rfc);
    const excludeId = String(req.query.excludeId ?? '');
    if (!rfc || RFC_GENERICOS.has(rfc)) {
      return res.json({ duplicates: [] });
    }
    const duplicates = (db.state.clients || [])
      .filter((c) => c.companyId === db.state.company.id)
      .filter((c) => c.id !== excludeId)
      .filter((c) => (c.rfc || '').trim().toUpperCase() === rfc)
      .map((c) => ({
        id: c.id,
        nombreRazonSocial: c.nombreRazonSocial,
        estadoRegistro: c.estadoRegistro,
      }));
    res.json({ duplicates });
  });

  const companyId = db.state.company.id;
  const userId = db.state.user.id;

  app.get('/sat/state', (_req, res) => {
    const sat = db.satState;
    const companyAssessments = (sat.assessments || []).filter((a) => a.companyId === companyId);
    res.json({
      assessments: companyAssessments,
      regimesCatalog: sat.regimesCatalog || SAT_REGIMES_CATALOG,
      documents: (sat.documents || []).filter((d) => d.companyId === companyId),
      knowledgeArticles: sat.knowledgeArticles || [],
      notifications: (sat.notifications || []).filter((n) => {
        return true;
      }),
    });
  });

  app.get('/sat/adn/questions', (_req, res) => {
    res.json(ADN_QUESTIONS.map((q) => ({ ...q })));
  });

  app.post('/sat/adn/start', (_req, res) => {
    const assessmentId = `adn_${Date.now()}`;
    const firstId = getFirstQuestionId({});
    const assessment: AdnAssessment = {
      id: assessmentId,
      companyId,
      userId,
      status: 'en_progreso',
      currentQuestionIndex: 0,
      answers: [],
      startedAt: new Date().toISOString(),
    };
    db.satState.assessments = [...(db.satState.assessments || []), assessment];
    saveDatabase(db);
    res.json({ assessmentId, firstQuestionId: firstId, status: assessment.status });
  });

  app.post('/sat/adn/answer', (req, res) => {
    try {
      const { assessmentId, questionId, value } = req.body as {
        assessmentId: string;
        questionId: string;
        value: any;
      };

      if (!assessmentId || !questionId) {
        return res.status(400).json({ error: 'Faltan assessmentId o questionId.' });
      }

      const idx = db.satState.assessments.findIndex((a) => a.id === assessmentId);
      if (idx === -1) {
        return res.status(404).json({ error: 'Evaluación no encontrada.' });
      }

      const assessment = db.satState.assessments[idx];
      if (assessment.status !== 'en_progreso') {
        return res.status(400).json({ error: 'La evaluación ya fue completada.' });
      }

      const existing = assessment.answers.findIndex((a) => a.questionId === questionId);
      const answerRecord: AdnAnswerRecord = {
        questionId,
        value,
        answeredAt: new Date().toISOString(),
      };
      if (existing >= 0) {
        assessment.answers[existing] = answerRecord;
      } else {
        assessment.answers.push(answerRecord);
      }

      const answersMap: Record<string, unknown> = {};
      for (const a of assessment.answers) {
        answersMap[a.questionId] = a.value;
      }

      const nextId = getNextQuestionId(questionId, answersMap);

      if (!nextId) {
        const engine = new FiscalRulesEngine(answersMap);
        const result = engine.buildResult(assessmentId, companyId);
        assessment.status = 'completado';
        assessment.completedAt = new Date().toISOString();
        assessment.result = result;
        db.satState.notifications = [
          ...(db.satState.notifications || []),
          {
            id: `sat_not_${Date.now()}`,
            titulo: 'ADN Fiscal completado',
            mensaje: 'Tu perfil fiscal está listo. Revisa el resultado en SAT — Mi Guía Fiscal.',
            fecha: new Date().toISOString(),
            leida: false,
            tipo: 'adn_completado',
          },
        ];
        saveDatabase(db);
        return res.json({ status: 'completado', nextQuestionId: null, result });
      }

      assessment.currentQuestionIndex += 1;
      saveDatabase(db);
      res.json({ status: 'en_progreso', nextQuestionId: nextId, result: null });
    } catch (err) {
      console.error('Error en /api/sat/adn/answer:', err);
      res.status(500).json({ error: 'No se pudo guardar la respuesta.' });
    }
  });

  app.get('/sat/adn/result/:assessmentId', (_req, res) => {
    const { assessmentId } = _req.params as { assessmentId: string };
    const assessment = db.satState.assessments.find((a) => a.id === assessmentId);
    if (!assessment) {
      return res.status(404).json({ error: 'Evaluación no encontrada.' });
    }
    if (assessment.status !== 'completado' || !assessment.result) {
      return res.status(400).json({ error: 'El cuestionario aún no se ha completado.' });
    }
    res.json(assessment.result);
  });

  app.post('/sat/adn/reset', (_req, res) => {
    db.satState.assessments = (db.satState.assessments || []).filter(
      (a) => a.companyId !== companyId || a.status !== 'en_progreso',
    );
    saveDatabase(db);
    res.json({ ok: true });
  });

  app.post('/api/documents', (req, res) => {
    try {
      const { nombreArchivo, mimeType, base64Data, categoria, descripcion } = req.body as {
        nombreArchivo: string;
        mimeType: string;
        base64Data?: string;
        categoria: DocumentCategory;
        descripcion?: string;
      };

      if (!nombreArchivo || !categoria) {
        return res.status(400).json({ error: 'Selecciona un archivo y una categoría.' });
      }

      const docId = `doc_${Date.now()}`;
      let tamanoBytes = 120400;
      let hasStoredFile = false;

      if (base64Data) {
        tamanoBytes = saveUploadedBase64File(db, docId, nombreArchivo, mimeType || 'application/octet-stream', base64Data);
        hasStoredFile = true;
      }

      const nowIso = new Date().toISOString();
      const latePeriod = PeriodClosingService.detectClosedPeriodForDate(
        db.state,
        nowIso.slice(0, 10),
        'documentos'
      );

      const newDoc: PortalDocument = {
        id: docId,
        companyId: db.state.company.id,
        firmId: db.state.firm.firmId,
        nombreArchivo: sanitizeFileName(nombreArchivo),
        tipoArchivo: detectFileType(mimeType || '', nombreArchivo),
        mimeType: mimeType || 'application/octet-stream',
        tamanoBytes,
        categoria,
        descripcion: (descripcion || '').trim() || 'Documento enviado desde Portal del Empresario',
        estado: 'Recibido',
        subidoPor: db.state.user.name.split(' ').slice(0, 2).join(' '),
        fechaSubida: nowIso,
        ultimaActualizacion: nowIso,
        hasStoredFile,
        archived: false,
        isLateUploadForClosedPeriod: Boolean(latePeriod),
      };

      if (latePeriod) {
        latePeriod.auditLog.push({
          id: `caud_${Date.now()}`,
          timestamp: nowIso,
          action: 'documento_tardio',
          actorName: newDoc.subidoPor,
          detail: `Documento posterior incorporado con fecha real de carga (${nowIso.slice(0, 10)}): ${newDoc.nombreArchivo}. El cierre previo permanece intacto.`,
        });
      }

      db.state.documents.unshift(newDoc);
      db.state.activities.unshift({
        id: `act_${Date.now()}`,
        tipo: 'documento',
        titulo: `Documento enviado: ${categoria}`,
        detalle: `${newDoc.nombreArchivo} disponible para tu despacho`,
        fecha: nowTimeLabel(),
        estadoColor: 'aqua',
        targetModule: 'documentos',
      });

      saveDatabase(db);
      res.status(201).json(newDoc);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'No fue posible subir el documento.' });
    }
  });

  app.patch('/api/documents/:id', (req, res) => {
    try {
      const doc = db.state.documents.find((d) => d.id === req.params.id && d.companyId === db.state.company.id);
      if (!doc) {
        return res.status(404).json({ error: 'Documento no encontrado.' });
      }
      const { descripcion, nombreArchivo, mimeType, base64Data } = req.body as {
        descripcion?: string;
        nombreArchivo?: string;
        mimeType?: string;
        base64Data?: string;
      };
      if (base64Data && nombreArchivo && mimeType) {
        doc.tamanoBytes = saveUploadedBase64File(db, doc.id, nombreArchivo, mimeType, base64Data);
        doc.nombreArchivo = sanitizeFileName(nombreArchivo);
        doc.mimeType = mimeType;
        doc.tipoArchivo = detectFileType(mimeType, nombreArchivo);
        doc.hasStoredFile = true;
        doc.estado = 'Pendiente de revisión';
      }
      if (typeof descripcion === 'string' && descripcion.trim()) {
        doc.descripcion = descripcion.trim();
      }
      doc.ultimaActualizacion = new Date().toISOString();
      saveDatabase(db);
      res.json(doc);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error al actualizar el documento.' });
    }
  });

  app.get('/api/documents/:id/download', (req, res) => {
    const doc = db.state.documents.find((d) => d.id === req.params.id && d.companyId === db.state.company.id);
    if (!doc) {
      return res.status(404).json({ error: 'Documento no encontrado o sin permisos.' });
    }

    const indexed = db.fileIndex[doc.id];
    if (indexed) {
      const fullPath = path.resolve(UPLOADS_DIR, indexed.storedFilename);
      if (fullPath.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(fullPath)) {
        res.setHeader('Content-Disposition', `attachment; filename="${indexed.originalName}"`);
        res.setHeader('Content-Type', indexed.mimeType);
        return fs.createReadStream(fullPath).pipe(res);
      }
    }

    if (doc.tipoArchivo === 'XML') {
      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<cfdi:Comprobante Version="4.0" Fecha="${doc.fechaSubida}" Folio="${doc.id}" SubTotal="82500.00" Total="95700.00" Moneda="MXN">\n  <cfdi:Emisor Rfc="${db.state.company.rfc}" Nombre="${db.state.company.razonSocial}" RegimenFiscal="601"/>\n  <cfdi:Conceptos><cfdi:Concepto Descripcion="${doc.descripcion}" Importe="82500.00"/></cfdi:Conceptos>\n</cfdi:Comprobante>`;
      res.setHeader('Content-Disposition', `attachment; filename="${doc.nombreArchivo}"`);
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      return res.send(xml);
    }

    const summaryContent = `FACTURACIONLOOP — RESUMEN DOCUMENTAL\n====================================\nEmpresa: ${db.state.company.razonSocial} (${db.state.company.rfc})\nArchivo: ${doc.nombreArchivo}\nCategoría: ${doc.categoria}\nDescripción: ${doc.descripcion}\nEstado actual: ${doc.estado}\nSubido por: ${doc.subidoPor}\nFecha: ${doc.fechaSubida}\n`;
    res.setHeader('Content-Disposition', `attachment; filename="${doc.nombreArchivo}.txt"`);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.send(summaryContent);
  });

  app.get('/api/invoices/:id/xml', (req, res) => {
    const inv = db.state.invoices.find((i) => i.id === req.params.id && i.companyId === db.state.company.id);
    if (!inv) {
      return res.status(404).json({ error: 'CFDI no encontrado.' });
    }
    const emisorRfc = inv.direction === 'Emitida' ? db.state.company.rfc : inv.rfcContraparte;
    const emisorNombre = inv.direction === 'Emitida' ? db.state.company.razonSocial : inv.nombreContraparte;
    const receptorRfc = inv.direction === 'Emitida' ? inv.rfcContraparte : db.state.company.rfc;
    const receptorNombre = inv.direction === 'Emitida' ? inv.nombreContraparte : db.state.company.razonSocial;

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="4.0" Serie="${inv.serie}" Folio="${inv.folio}" Fecha="${inv.fechaEmision}" FormaPago="${inv.formaPago.slice(0, 2)}" SubTotal="${inv.subtotal.toFixed(2)}" Moneda="MXN" Total="${inv.total.toFixed(2)}" TipoDeComprobante="I" MetodoPago="${inv.metodoPago}" LugarExpedicion="${db.state.company.codigoPostal}">
  <cfdi:Emisor Rfc="${emisorRfc}" Nombre="${emisorNombre}" RegimenFiscal="601"/>
  <cfdi:Receptor Rfc="${receptorRfc}" Nombre="${receptorNombre}" UsoCFDI="G03"/>
  <cfdi:Conceptos>
    <cfdi:Concepto ClaveProdServ="80101500" Cantidad="1" ClaveUnidad="E48" Descripcion="${inv.concepto}" ValorUnitario="${inv.subtotal.toFixed(2)}" Importe="${inv.subtotal.toFixed(2)}"/>
  </cfdi:Conceptos>
  <cfdi:Impuestos TotalImpuestosTrasladados="${inv.iva.toFixed(2)}"/>
  <cfdi:Complemento>
    <tfd:TimbreFiscalDigital Version="1.1" UUID="${inv.uuid}" FechaTimbrado="${inv.fechaEmision}"/>
  </cfdi:Complemento>
</cfdi:Comprobante>`;

    res.setHeader('Content-Disposition', `attachment; filename="CFDI_${inv.serie}${inv.folio}_${inv.uuid.slice(0, 8)}.xml"`);
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.send(xml);
  });

  app.post('/api/invoices/import-xml', (req, res) => {
    try {
      const { nombreArchivo, xmlContent, direction } = req.body as {
        nombreArchivo: string;
        xmlContent: string;
        direction: 'Emitida' | 'Recibida';
      };
      if (!xmlContent || !nombreArchivo) {
        return res.status(400).json({ error: 'Selecciona un archivo XML válido.' });
      }
      const matchAttr = (tag: string, attr: string) => {
        const regex = new RegExp(`<[^>]*${tag}[^>]*\\b${attr}="([^"]+)"`, 'i');
        return xmlContent.match(regex)?.[1];
      };
      const folio = matchAttr('Comprobante', 'Folio') || String(Math.floor(150 + Math.random() * 800));
      const serie = matchAttr('Comprobante', 'Serie') || 'A';
      const total = Number(matchAttr('Comprobante', 'Total') || 0);
      const subtotal = Number(matchAttr('Comprobante', 'SubTotal') || (total ? total / 1.16 : 0));
      const iva = Math.max(0, Number((total - subtotal).toFixed(2)));
      const uuid = matchAttr('TimbreFiscalDigital', 'UUID') || `IMP-${Date.now().toString(16).toUpperCase()}-PORTAL`;
      const fechaEmision = matchAttr('Comprobante', 'Fecha') || new Date().toISOString();
      const contraparteTag = direction === 'Emitida' ? 'Receptor' : 'Emisor';
      const rfcContraparte = matchAttr(contraparteTag, 'Rfc') || 'XAXX010101000';
      const nombreContraparte = matchAttr(contraparteTag, 'Nombre') || nombreArchivo.replace(/\.xml$/i, '');
      const concepto = matchAttr('Concepto', 'Descripcion') || `CFDI importado (${nombreArchivo})`;

      const newInv: InvoiceRecord = {
        id: `inv_${Date.now()}`,
        companyId: db.state.company.id,
        direction: direction || 'Recibida',
        folio,
        serie,
        uuid,
        fechaEmision,
        rfcContraparte,
        nombreContraparte,
        concepto,
        subtotal: Number(subtotal.toFixed(2)),
        iva,
        total: Number((total || subtotal + iva).toFixed(2)),
        metodoPago: (matchAttr('Comprobante', 'MetodoPago') as 'PUE' | 'PPD') || 'PUE',
        formaPago: '03 - Transferencia electrónica',
        estadoTimbrado: 'Por confirmar',
        historial: [
          {
            date: new Date().toLocaleString('es-MX'),
            label: 'XML importado manualmente (validación SAT pendiente)',
            actor: db.state.user.name.split(' ').slice(0, 2).join(' '),
          },
        ],
      };

      db.state.invoices.unshift(newInv);
      db.state.activities.unshift({
        id: `act_${Date.now()}`,
        tipo: 'factura',
        titulo: `CFDI ${newInv.serie}-${newInv.folio} importado`,
        detalle: `${newInv.nombreContraparte} · $${newInv.total.toLocaleString('es-MX')} MXN`,
        fecha: nowTimeLabel(),
        estadoColor: 'aqua',
        targetModule: 'facturas',
      });
      saveDatabase(db);
      res.status(201).json(newInv);
    } catch {
      res.status(400).json({ error: 'No se pudo procesar el archivo XML proporcionado.' });
    }
  });

  app.post('/api/purchases', (req, res) => {
    try {
      const { proveedor, rfcProveedor, concepto, categoria, fecha, metodoPago, total, archivoNombre, mimeType, base64Data } =
        req.body as {
          proveedor: string;
          rfcProveedor?: string;
          concepto: string;
          categoria: string;
          fecha: string;
          metodoPago: string;
          total: number;
          archivoNombre?: string;
          mimeType?: string;
          base64Data?: string;
        };

      if (!proveedor || !concepto || !total || Number(total) <= 0) {
        return res.status(400).json({ error: 'Completa proveedor, concepto y monto válido.' });
      }

      const numTotal = Number(total);
      const subtotal = Number((numTotal / 1.16).toFixed(2));
      const iva = Number((numTotal - subtotal).toFixed(2));

      let documentoId: string | undefined;
      if (archivoNombre) {
        documentoId = `doc_${Date.now()}`;
        let tamanoBytes = 98000;
        let hasStoredFile = false;
        if (base64Data && mimeType) {
          tamanoBytes = saveUploadedBase64File(db, documentoId, archivoNombre, mimeType, base64Data);
          hasStoredFile = true;
        }
        db.state.documents.unshift({
          id: documentoId,
          companyId: db.state.company.id,
          firmId: db.state.firm.firmId,
          nombreArchivo: sanitizeFileName(archivoNombre),
          tipoArchivo: detectFileType(mimeType || '', archivoNombre),
          mimeType: mimeType || 'application/pdf',
          tamanoBytes,
          categoria: archivoNombre.toLowerCase().endsWith('.jpg') || archivoNombre.toLowerCase().endsWith('.png')
            ? 'Tickets'
            : 'Facturas de compra',
          descripcion: `Compra: ${proveedor} — ${concepto}`,
          estado: 'Recibido',
          subidoPor: db.state.user.name.split(' ').slice(0, 2).join(' '),
          fechaSubida: new Date().toISOString(),
          ultimaActualizacion: new Date().toISOString(),
          hasStoredFile,
        });
      }

      const newPurchase: PurchaseRecord = {
        id: `pur_${randomUUID()}`,
        companyId: db.state.company.id,
        proveedor: proveedor.trim(),
        rfcProveedor: (rfcProveedor || 'XAXX010101000').trim().toUpperCase(),
        concepto: concepto.trim(),
        categoria: categoria || 'Operación general',
        fecha: fecha || new Date().toISOString().slice(0, 10),
        metodoPago: metodoPago || 'Transferencia SPEI',
        subtotal,
        iva,
        total: numTotal,
        estadoComprobante: archivoNombre
          ? archivoNombre.toLowerCase().match(/\.(jpg|jpeg|png|webp)$/)
            ? 'Solo ticket'
            : 'Factura adjunta'
          : 'Sin comprobante',
        documentoId,
        archivoNombre: archivoNombre ? sanitizeFileName(archivoNombre) : undefined,
      };

      db.state.purchases.unshift(newPurchase);
      db.state.activities.unshift({
        id: `act_${Date.now()}`,
        tipo: 'compra',
        titulo: `Compra registrada: ${newPurchase.proveedor}`,
        detalle: `${newPurchase.categoria} · $${newPurchase.total.toLocaleString('es-MX')} MXN`,
        fecha: nowTimeLabel(),
        estadoColor: 'slate',
        targetModule: 'compras',
      });

      saveDatabase(db);
      res.status(201).json(newPurchase);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'No se pudo registrar la compra.' });
    }
  });

  app.post('/api/receipts', (req, res) => {
    try {
      const {
        cliente,
        clientId,
        tipoRecibo,
        concepto,
        fechaPago,
        cuentaBancaria,
        referencia,
        monto,
        linkedEntityType,
        linkedEntityId,
        linkedEntityLabel,
        archivoNombre,
        mimeType,
        base64Data,
      } = req.body as {
        cliente: string;
        clientId?: number | string;
        tipoRecibo?: ReceiptRecord['tipoRecibo'];
        concepto: string;
        fechaPago: string;
        cuentaBancaria: string;
        referencia: string;
        monto: number;
        linkedEntityType?: ReceiptRecord['linkedEntityType'];
        linkedEntityId?: string;
        linkedEntityLabel?: string;
        archivoNombre?: string;
        mimeType?: string;
        base64Data?: string;
      };

      if (!cliente || !monto || Number(monto) <= 0) {
        return res.status(400).json({ error: 'Indica cliente y monto válido del recibo.' });
      }

      let documentoId: string | undefined;
      if (archivoNombre) {
        documentoId = `doc_${Date.now()}`;
        let tamanoBytes = 104000;
        let hasStoredFile = false;
        if (base64Data && mimeType) {
          tamanoBytes = saveUploadedBase64File(db, documentoId, archivoNombre, mimeType, base64Data);
          hasStoredFile = true;
        }
        db.state.documents.unshift({
          id: documentoId,
          companyId: db.state.company.id,
          firmId: db.state.firm.firmId,
          nombreArchivo: sanitizeFileName(archivoNombre),
          tipoArchivo: detectFileType(mimeType || '', archivoNombre),
          mimeType: mimeType || 'application/pdf',
          tamanoBytes,
          categoria: 'Comprobantes bancarios',
          descripcion: `Recibo de pago: ${cliente} (${referencia || 'Sin ref.'})`,
          estado: 'Pendiente de revisión',
          subidoPor: db.state.user.name.split(' ').slice(0, 2).join(' '),
          fechaSubida: new Date().toISOString(),
          ultimaActualizacion: new Date().toISOString(),
          hasStoredFile,
        });
      }

      const newReceipt: ReceiptRecord = {
        id: `rec_${randomUUID()}`,
        companyId: db.state.company.id,
        cliente: cliente.trim(),
        clientId: clientId !== undefined && clientId !== null && clientId !== ''
          ? String(clientId)
          : undefined,
        tipoRecibo: tipoRecibo || 'Recibo de pago',
        concepto: (concepto || 'Pago recibido').trim(),
        fechaPago: fechaPago || new Date().toISOString().slice(0, 10),
        cuentaBancaria: cuentaBancaria || 'BBVA Empresarial ··4821',
        referencia: (referencia || `REF-${Date.now().toString().slice(-6)}`).trim(),
        monto: Number(monto),
        estadoRevision: 'Pendiente de revisión',
        documentoId,
        linkedEntityType,
        linkedEntityId,
        linkedEntityLabel,
        archivoNombre: archivoNombre ? sanitizeFileName(archivoNombre) : undefined,
      };

      db.state.receipts.unshift(newReceipt);
      db.state.activities.unshift({
        id: `act_${Date.now()}`,
        tipo: 'documento',
        titulo: `Recibo de pago registrado`,
        detalle: `${newReceipt.cliente} · $${newReceipt.monto.toLocaleString('es-MX')} MXN`,
        fecha: nowTimeLabel(),
        estadoColor: 'gold',
        targetModule: 'recibos',
      });

      saveDatabase(db);
      res.status(201).json(newReceipt);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'No se pudo registrar el recibo.' });
    }
  });

  app.patch('/api/receipts/:id', (req, res) => {
    const receipt = db.state.receipts.find(
      (r) => r.id === req.params.id && r.companyId === db.state.company.id
    );
    if (!receipt) return res.status(404).json({ error: 'Recibo no encontrado.' });

    const body = req.body as {
      linkedEntityType?: ReceiptRecord['linkedEntityType'];
      linkedEntityId?: string;
      linkedEntityLabel?: string;
      tipoRecibo?: ReceiptRecord['tipoRecibo'];
    };

    if ('linkedEntityType' in body) receipt.linkedEntityType = body.linkedEntityType;
    if ('linkedEntityId' in body) receipt.linkedEntityId = body.linkedEntityId;
    if ('linkedEntityLabel' in body) receipt.linkedEntityLabel = body.linkedEntityLabel;
    if (body.tipoRecibo) receipt.tipoRecibo = body.tipoRecibo;

    saveDatabase(db);
    res.json(receipt);
  });

  app.post('/api/expenses/check-duplicates', (req, res) => {
    const { proveedor, rfcEmisor, folioTicket, fecha, monto, uuid, fileHash, excludeExpenseId } =
      req.body as {
        proveedor?: string;
        rfcEmisor?: string;
        folioTicket?: string;
        fecha?: string;
        monto?: number;
        uuid?: string;
        fileHash?: string;
        excludeExpenseId?: string;
      };

    const norm = (s?: string) => (s || '').trim().toLowerCase();
    const normRfc = (s?: string) => (s || '').trim().toUpperCase();
    const dayDiff = (a?: string, b?: string): number => {
      if (!a || !b) return Number.POSITIVE_INFINITY;
      const ta = Date.parse(a.slice(0, 10));
      const tb = Date.parse(b.slice(0, 10));
      if (Number.isNaN(ta) || Number.isNaN(tb)) return Number.POSITIVE_INFINITY;
      return Math.abs(ta - tb) / 86400000;
    };
    const sameSupplier = (supplier?: string, rfc?: string): boolean =>
      Boolean(
        (rfcEmisor && rfc && normRfc(rfcEmisor) === normRfc(rfc)) ||
          (proveedor && supplier && norm(proveedor) === norm(supplier)) ||
          (proveedor && supplier && norm(supplier).includes(norm(proveedor).slice(0, 8)))
      );

    const matches: Array<{
      id: string;
      source: 'expense' | 'purchase';
      label: string;
      fecha?: string;
      monto?: number;
      reason: string;
    }> = [];

    for (const exp of db.state.expenses.filter((e) => e.companyId === db.state.company.id)) {
      if (excludeExpenseId && exp.id === excludeExpenseId) continue;
      if (fileHash && exp.fileHash === fileHash) {
        matches.push({ id: exp.id, source: 'expense', label: exp.concepto, reason: 'Archivo idéntico ya registrado.' });
      } else if (uuid && exp.uuid && normRfc(exp.uuid) === normRfc(uuid)) {
        matches.push({ id: exp.id, source: 'expense', label: exp.concepto, reason: 'Mismo UUID fiscal.' });
      } else if (
        folioTicket &&
        exp.folioTicket &&
        norm(folioTicket) === norm(exp.folioTicket) &&
        ((rfcEmisor && exp.rfcEmisor && normRfc(rfcEmisor) === normRfc(exp.rfcEmisor)) ||
          (proveedor && exp.proveedor && norm(exp.proveedor).includes(norm(proveedor).slice(0, 8))))
      ) {
        matches.push({ id: exp.id, source: 'expense', label: exp.concepto, reason: `Mismo folio (${folioTicket}) y comercio.` });
      } else if (
        typeof monto === 'number' &&
        Math.abs(exp.monto - monto) <= 0.5 &&
        fecha &&
        exp.fecha.slice(0, 10) === fecha.slice(0, 10)
      ) {
        matches.push({ id: exp.id, source: 'expense', label: exp.concepto, reason: 'Coincide fecha e importe.' });
      }
    }

    for (const pur of db.state.purchases.filter((p) => p.companyId === db.state.company.id)) {
      if (
        typeof monto === 'number' &&
        Math.abs(pur.total - monto) <= 0.5 &&
        dayDiff(fecha, pur.fecha) <= 1 &&
        sameSupplier(pur.proveedor, pur.rfcProveedor)
      ) {
        matches.push({
          id: pur.id,
          source: 'purchase',
          label: `${pur.proveedor} · ${pur.concepto}`,
          fecha: pur.fecha.slice(0, 10),
          monto: pur.total,
          reason: 'Posible duplicado cruzado con una compra (mismo proveedor/RFC, monto y fecha ±1 día).',
        });
      }
    }

    res.json({ duplicates: matches });
  });

  app.post('/api/gastos', (req, res) => {
    try {
      const body = req.body as Partial<ExpenseRecord> & {
        archivoNombre?: string;
        mimeType?: string;
        base64Data?: string;
      };

      if (!body.concepto || !body.monto || Number(body.monto) <= 0) {
        return res.status(400).json({ error: 'Captura un concepto y monto válido.' });
      }

      const nowIso = new Date().toISOString();
      const actor = db.state.user.name.split(' ').slice(0, 2).join(' ');

      let documentoId: string | undefined;
      if (body.archivoNombre) {
        documentoId = `doc_${Date.now()}`;
        let tamanoBytes = 85000;
        let hasStoredFile = false;
        if (body.base64Data && body.mimeType) {
          tamanoBytes = saveUploadedBase64File(db, documentoId, body.archivoNombre, body.mimeType, body.base64Data);
          hasStoredFile = true;
        }
        db.state.documents.unshift({
          id: documentoId,
          companyId: db.state.company.id,
          firmId: db.state.firm.firmId,
          nombreArchivo: sanitizeFileName(body.archivoNombre),
          tipoArchivo: detectFileType(body.mimeType || '', body.archivoNombre),
          mimeType: body.mimeType || 'image/jpeg',
          tamanoBytes,
          categoria: 'Gastos',
          descripcion: `Gasto (${body.categoria || 'Otros'}): ${body.concepto}`,
          estado: 'Pendiente de revisión',
          subidoPor: actor,
          fechaSubida: nowIso,
          ultimaActualizacion: nowIso,
          hasStoredFile,
          fileHash: body.fileHash,
          extraction: body.ocrExtraction,
        });
      }

      const newExpense: ExpenseRecord = {
        ...body,
        id: `exp_${randomUUID()}`,
        companyId: db.state.company.id,
        concepto: body.concepto.trim(),
        categoria: body.categoria || 'Otros',
        fecha: body.fecha || nowIso.slice(0, 10),
        monto: Number(body.monto),
        formaPago: body.formaPago || 'Tarjeta corporativa',
        deducibleEstimado: Boolean(body.esCfdi),
        estadoRevision: 'Pendiente de revisión',
        documentoId,
        archivoNombre: body.archivoNombre ? sanitizeFileName(body.archivoNombre) : undefined,
        historialModificaciones: [
          {
            id: `ehist_${Date.now()}`,
            timestamp: nowIso,
            actor,
            actorRole: 'empresario',
            action: body.ocrExtraction ? 'Registro con autocaptura OCR' : 'Registro manual',
            detail: body.ocrExtraction ? 'Datos extraídos y revisados por empresario.' : 'Captura manual.',
          },
        ],
      };

      db.state.expenses.unshift(newExpense);
      db.state.activities.unshift({
        id: `act_${Date.now()}`,
        tipo: 'gasto',
        titulo: `Gasto registrado: ${newExpense.categoria}`,
        detalle: `${newExpense.concepto} · $${newExpense.monto.toLocaleString('es-MX')} MXN`,
        fecha: nowTimeLabel(),
        estadoColor: 'aqua',
        targetModule: 'gastos',
      });

      saveDatabase(db);
      res.status(201).json(newExpense);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'No se pudo registrar el gasto.' });
    }
  });

  app.patch('/api/expenses/:id', (req, res) => {
    const exp = db.state.expenses.find(
      (e) => e.id === req.params.id && e.companyId === db.state.company.id
    );
    if (!exp) return res.status(404).json({ error: 'Gasto no encontrado.' });
    const body = req.body as {
      patch?: Partial<ExpenseRecord>;
      actorName?: string;
      actorRole?: 'empresario' | 'contador';
      [key: string]: unknown;
    };
    const { patch, actorName, actorRole, ...rest } = body;
    const updates: Partial<ExpenseRecord> = { ...(patch || (rest as Partial<ExpenseRecord>)) };
    delete updates.id;
    delete updates.companyId;
    Object.assign(exp, updates);
    exp.historialModificaciones = [
      ...(exp.historialModificaciones || []),
      {
        id: `ehist_${Date.now()}`,
        timestamp: new Date().toISOString(),
        actor: actorName || db.state.user.name.split(' ').slice(0, 2).join(' '),
        actorRole: actorRole || 'empresario',
        action: 'Edición de gasto',
        detail: 'Campos del gasto actualizados.',
      },
    ];
    saveDatabase(db);
    res.json(exp);
  });

  app.delete('/api/gastos/:id', async (req, res) => {
    const index = db.state.expenses.findIndex(
      (e) => e.id === req.params.id && e.companyId === db.state.company.id
    );
    if (index === -1) return res.status(404).json({ error: 'Gasto no encontrado.' });

    const [removed] = db.state.expenses.splice(index, 1);

    if (removed?.evidence?.publicId) {
      try {
        await deleteEvidence({
          publicId: removed.evidence.publicId,
          resourceType: removed.evidence.resourceType,
        });
      } catch (err) {
        console.error('No se pudo eliminar la evidencia del gasto:', err);
      }
    }

    saveDatabase(db);
    res.status(204).end();
  });

  app.post('/api/expenses/:id/notes', (req, res) => {
    const exp = db.state.expenses.find(
      (e) => e.id === req.params.id && e.companyId === db.state.company.id
    );
    if (!exp) return res.status(404).json({ error: 'Gasto no encontrado.' });
    const { authorRole, authorName, proyecto, motivo, areaVehiculo, autorizadoPor, texto } =
      req.body as {
        authorRole: 'empresario' | 'contador';
        authorName: string;
        proyecto?: string;
        motivo?: string;
        areaVehiculo?: string;
        autorizadoPor?: string;
        texto: string;
      };
    if (!texto?.trim()) return res.status(400).json({ error: 'Escribe una nota válida.' });
    exp.notasHistorial = [
      ...(exp.notasHistorial || []),
      {
        id: `note_${Date.now()}`,
        authorRole: authorRole || 'empresario',
        authorName: authorName || db.state.user.name,
        createdAt: new Date().toISOString(),
        proyecto,
        motivo,
        areaVehiculo,
        autorizadoPor,
        texto: texto.trim(),
      },
    ];
    saveDatabase(db);
    res.status(201).json(exp);
  });

  app.post('/api/expenses/:id/review', (req, res) => {
    const exp = db.state.expenses.find(
      (e) => e.id === req.params.id && e.companyId === db.state.company.id
    );
    if (!exp) return res.status(404).json({ error: 'Gasto no encontrado.' });
    const { action, accountantName, comentario } = req.body as {
      action: 'validar' | 'en_revision' | 'requiere_correccion';
      accountantName: string;
      comentario?: string;
    };
    const nextStatus: ExpenseRecord['estadoRevision'] =
      action === 'validar'
        ? 'Validado'
        : action === 'en_revision'
        ? 'En revisión'
        : 'Requiere corrección';
    exp.estadoRevision = nextStatus;
    exp.revisadoPor = accountantName;
    exp.fechaRevision = new Date().toISOString();
    if (comentario?.trim()) {
      exp.notasHistorial = [
        ...(exp.notasHistorial || []),
        {
          id: `note_${Date.now()}`,
          authorRole: 'contador',
          authorName: accountantName,
          createdAt: new Date().toISOString(),
          texto: comentario.trim(),
        },
      ];
    }
    saveDatabase(db);
    res.json(exp);
  });

  app.post('/api/messages', (req, res) => {
    try {
      const { conversationId, text, attachmentName, mimeType, base64Data } = req.body as {
        conversationId: string;
        text: string;
        attachmentName?: string;
        mimeType?: string;
        base64Data?: string;
      };

      const conv = db.state.conversations.find(
        (c) => c.id === conversationId && c.companyId === db.state.company.id
      );
      if (!conv) {
        return res.status(404).json({ error: 'Conversación no encontrada.' });
      }
      if (!text?.trim() && !attachmentName) {
        return res.status(400).json({ error: 'Escribe un mensaje o adjunta un archivo.' });
      }

      let attachmentDocId: string | undefined;
      if (attachmentName) {
        attachmentDocId = `doc_${Date.now()}`;
        let tamanoBytes = 64000;
        let hasStoredFile = false;
        if (base64Data && mimeType) {
          tamanoBytes = saveUploadedBase64File(db, attachmentDocId, attachmentName, mimeType, base64Data);
          hasStoredFile = true;
        }
        db.state.documents.unshift({
          id: attachmentDocId,
          companyId: db.state.company.id,
          firmId: db.state.firm.firmId,
          nombreArchivo: sanitizeFileName(attachmentName),
          tipoArchivo: detectFileType(mimeType || '', attachmentName),
          mimeType: mimeType || 'application/pdf',
          tamanoBytes,
          categoria: 'Otros documentos',
          descripcion: `Adjunto enviado en chat con ${conv.participantName}`,
          estado: 'Recibido',
          subidoPor: db.state.user.name.split(' ').slice(0, 2).join(' '),
          fechaSubida: new Date().toISOString(),
          ultimaActualizacion: new Date().toISOString(),
          hasStoredFile,
        });
      }

      const timeStr = new Date().toLocaleTimeString('es-MX', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });

      const message = {
        id: `msg_${Date.now()}`,
        conversationId: conv.id,
        senderType: 'empresario' as const,
        senderName: db.state.user.name.split(' ').slice(0, 2).join(' '),
        text: (text || '').trim() || `Archivo adjunto: ${attachmentName}`,
        timestamp: timeStr,
        attachmentName: attachmentName ? sanitizeFileName(attachmentName) : undefined,
        attachmentDocId,
      };

      conv.messages.push(message);
      conv.lastMessageAt = timeStr;
      conv.unreadCount = 0;

      db.state.activities.unshift({
        id: `act_${Date.now()}`,
        tipo: 'mensaje',
        titulo: `Mensaje enviado a ${conv.participantName}`,
        detalle: message.text.slice(0, 72),
        fecha: nowTimeLabel(),
        estadoColor: 'aqua',
        targetModule: 'mensajes',
      });

      saveDatabase(db);
      res.status(201).json(message);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'No se pudo enviar el mensaje.' });
    }
  });

  app.patch('/api/conversations/:id/read', (req, res) => {
    const conv = db.state.conversations.find(
      (c) => c.id === req.params.id && c.companyId === db.state.company.id
    );
    if (conv) {
      conv.unreadCount = 0;
      saveDatabase(db);
    }
    res.json({ ok: true });
  });

  app.post('/api/requests/:id/respond', (req, res) => {
    try {
      const requestItem = db.state.requests.find(
        (r) => r.id === req.params.id && r.companyId === db.state.company.id
      );
      if (!requestItem) {
        return res.status(404).json({ error: 'Solicitud no encontrada.' });
      }

      const { respuesta, archivoNombre, mimeType, base64Data } = req.body as {
        respuesta: string;
        archivoNombre?: string;
        mimeType?: string;
        base64Data?: string;
      };

      if (!respuesta?.trim() && !archivoNombre) {
        return res.status(400).json({ error: 'Agrega una respuesta o adjunta un comprobante.' });
      }

      let documentoRespuestaId: string | undefined;
      if (archivoNombre) {
        documentoRespuestaId = `doc_${Date.now()}`;
        let tamanoBytes = 120000;
        let hasStoredFile = false;
        if (base64Data && mimeType) {
          tamanoBytes = saveUploadedBase64File(db, documentoRespuestaId, archivoNombre, mimeType, base64Data);
          hasStoredFile = true;
        }
        db.state.documents.unshift({
          id: documentoRespuestaId,
          companyId: db.state.company.id,
          firmId: db.state.firm.firmId,
          nombreArchivo: sanitizeFileName(archivoNombre),
          tipoArchivo: detectFileType(mimeType || '', archivoNombre),
          mimeType: mimeType || 'application/pdf',
          tamanoBytes,
          categoria: requestItem.categoriaSugerida,
          descripcion: `Respuesta a solicitud: ${requestItem.titulo}`,
          estado: 'Pendiente de revisión',
          subidoPor: db.state.user.name.split(' ').slice(0, 2).join(' '),
          fechaSubida: new Date().toISOString(),
          ultimaActualizacion: new Date().toISOString(),
          hasStoredFile,
        });
      }

      requestItem.estado = 'Respondida';
      requestItem.respuestaEmpresario = (respuesta || 'Comprobante adjunto.').trim();
      requestItem.documentoRespuestaId = documentoRespuestaId;
      requestItem.archivoRespuestaNombre = archivoNombre ? sanitizeFileName(archivoNombre) : undefined;

      db.state.activities.unshift({
        id: `act_${Date.now()}`,
        tipo: 'solicitud',
        titulo: `Solicitud respondida`,
        detalle: requestItem.titulo,
        fecha: nowTimeLabel(),
        estadoColor: 'aqua',
        targetModule: 'solicitudes',
      });

      saveDatabase(db);
      res.json(requestItem);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error al responder solicitud.' });
    }
  });

  app.patch('/api/profile', (req, res) => {
    const { user, company } = req.body as {
      user?: Partial<PortalStateResponse['user']>;
      company?: Partial<CompanyFiscalProfile>;
    };
    if (user) {
      db.state.user = {
        ...db.state.user,
        name: user.name?.trim() || db.state.user.name,
        email: user.email?.trim() || db.state.user.email,
        phone: user.phone?.trim() || db.state.user.phone,
        roleTitle: user.roleTitle?.trim() || db.state.user.roleTitle,
      };
      const parts = db.state.user.name.trim().split(/\s+/);
      db.state.user.initials = ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || 'JP';
    }
    if (company) {
      db.state.company = {
        ...db.state.company,
        razonSocial: company.razonSocial?.trim() || db.state.company.razonSocial,
        nombreComercial: company.nombreComercial?.trim() || db.state.company.nombreComercial,
        rfc: company.rfc?.trim().toUpperCase() || db.state.company.rfc,
        regimenFiscal: company.regimenFiscal?.trim() || db.state.company.regimenFiscal,
        codigoPostal: company.codigoPostal?.trim() || db.state.company.codigoPostal,
        domicilioFiscal: company.domicilioFiscal?.trim() || db.state.company.domicilioFiscal,
        contactoEmail: company.contactoEmail?.trim() || db.state.company.contactoEmail,
        contactoTelefono: company.contactoTelefono?.trim() || db.state.company.contactoTelefono,
      };
    }
    saveDatabase(db);
    res.json({ user: db.state.user, company: db.state.company });
  });

  app.post('/api/firm/link', (req, res) => {
    const { code } = req.body as { code: string };
    const normalized = (code || '').trim().toUpperCase();
    if (!normalized || normalized.length < 6) {
      return res.status(400).json({ error: 'Ingresa un código de invitación válido (ej. FL-DESP-4829).' });
    }

    const found = db.firmDirectory[normalized];
    if (!found) {
      return res.status(404).json({
        error: 'Código de invitación no encontrado. Verifica con tu despacho contable (códigos de prueba: FL-DESP-4829, FL-NORT-9012, FL-BAJIO-3310).',
      });
    }

    db.state.firm = {
      ...found,
      invitationCode: normalized,
      linkedAt: new Date().toISOString().slice(0, 10),
      status: 'Vinculado',
    };
    db.state.company.firmId = found.firmId;

    db.state.activities.unshift({
      id: `act_${Date.now()}`,
      tipo: 'solicitud',
      titulo: `Vinculación confirmada con despacho`,
      detalle: `${found.firmName} · ${found.accountantName}`,
      fecha: nowTimeLabel(),
      estadoColor: 'aqua',
      targetModule: 'perfil',
    });

    saveDatabase(db);
    res.json(db.state.firm);
  });

  app.patch('/api/settings', (req, res) => {
    const prefs = req.body as Partial<PortalStateResponse['preferences']>;
    db.state.preferences = { ...db.state.preferences, ...prefs };
    saveDatabase(db);
    res.json(db.state.preferences);
  });

  app.post('/api/settings/password', (req, res) => {
    const { currentPassword, newPassword } = req.body as {
      currentPassword?: string;
      newPassword?: string;
    };
    if (!currentPassword || !newPassword || newPassword.length < 8) {
      return res.status(400).json({
        error: 'Ingresa tu contraseña actual y una nueva contraseña de al menos 8 caracteres.',
      });
    }
    res.json({ ok: true, message: 'Contraseña actualizada correctamente.' });
  });

  app.delete('/api/settings/sessions/:id', (req, res) => {
    const target = db.state.sessions.find((s) => s.id === req.params.id);
    if (!target) {
      return res.status(404).json({ error: 'Sesión no encontrada.' });
    }
    if (target.current) {
      return res.status(400).json({ error: 'No puedes cerrar tu sesión activa desde aquí.' });
    }
    db.state.sessions = db.state.sessions.filter((s) => s.id !== req.params.id);
    saveDatabase(db);
    res.json(db.state.sessions);
  });

  app.patch('/api/notifications/read', (_req, res) => {
    db.state.notifications = db.state.notifications.map((n) => ({ ...n, leida: true }));
    saveDatabase(db);
    res.json(db.state.notifications);
  });

  app.post('/api/search', (req, res) => {
    const { query, companyId, includeArchived } = (req.body || {}) as {
      query?: string;
      companyId?: string;
      includeArchived?: boolean;
    };
    if (companyId && companyId !== db.state.company.id) {
      return res.status(403).json({ error: 'Acceso denegado: empresa no autorizada para la sesión actual.' });
    }
    const result = executeGlobalSearch({
      query: typeof query === 'string' ? query : '',
      state: getScopedState(),
      authorizedCompanyIds: [db.state.company.id],
      includeArchived: includeArchived !== false,
    });
    res.json(result);
  });

  app.post('/api/records/query', (req, res) => {
    const { module, filter, companyId } = (req.body || {}) as {
      module?: ModuleViewKey;
      filter?: Partial<UniversalFilterState>;
      companyId?: string;
    };
    const allowedModules: ModuleViewKey[] = [
      'facturas',
      'compras',
      'recibos',
      'gastos',
      'clientes',
      'documentos',
      'solicitudes',
      'contador_ocr',
    ];
    if (!module || !allowedModules.includes(module)) {
      return res.status(400).json({ error: 'Módulo de consulta no válido.' });
    }
    if (companyId && companyId !== db.state.company.id) {
      return res.status(403).json({ error: 'Acceso denegado: empresa no autorizada.' });
    }
    const mergedFilter: UniversalFilterState = {
      ...DEFAULT_UNIVERSAL_FILTER,
      ...(filter || {}),
    };
    const items = queryModuleRecords(module, getScopedState(), mergedFilter);
    res.json({ module, total: items.length, items });
  });

  app.get('/api/period-closings', (_req, res) => {
    const closings = (db.state.periodClosings || []).filter(
      (c) => c.companyId === db.state.company.id
    );
    res.json(closings);
  });

  app.post('/api/period-closings/preview', (req, res) => {
    const { year, month, fechaInicio, fechaFin, modules, categories } = (req.body || {}) as {
      year?: number;
      month?: number;
      fechaInicio?: string;
      fechaFin?: string;
      modules?: ClosingModuleKey[];
      categories?: string[];
    };
    const safeYear = Number(year) || new Date().getFullYear();
    const safeMonth = month !== undefined ? Number(month) : new Date().getMonth() + 1;
    const validModules = Array.isArray(modules) && modules.length > 0
      ? modules.filter((m) => ALL_CLOSING_MODULES.includes(m))
      : ALL_CLOSING_MODULES;

    const preview = PeriodClosingService.buildClosingPreview(db.state, {
      year: safeYear,
      month: safeMonth,
      fechaInicio,
      fechaFin,
      modules: validModules,
      categories,
    });
    res.json(preview);
  });

  app.post('/api/period-closings', (req, res) => {
    try {
      const { year, month, fechaInicio, fechaFin, modules, categories, note, actorName } =
        (req.body || {}) as {
          year?: number;
          month?: number;
          fechaInicio?: string;
          fechaFin?: string;
          modules?: ClosingModuleKey[];
          categories?: string[];
          note?: string;
          actorName?: string;
        };

      const safeYear = Number(year) || new Date().getFullYear();
      const safeMonth = month !== undefined ? Number(month) : new Date().getMonth() + 1;
      const validModules = Array.isArray(modules) && modules.length > 0
        ? modules.filter((m) => ALL_CLOSING_MODULES.includes(m))
        : ALL_CLOSING_MODULES;

      const actor = (actorName || db.state.user.name).trim();
      const result = PeriodClosingService.executePeriodClosing(db.state, {
        year: safeYear,
        month: safeMonth,
        fechaInicio,
        fechaFin,
        modules: validModules,
        categories,
        actorName: actor,
        note,
      });

      if (!result.idempotentHit) {
        db.state.activities.unshift({
          id: `act_${Date.now()}`,
          tipo: 'documento',
          titulo: `Cierre administrativo: ${result.closing.periodLabel}`,
          detalle: `${result.affectedCount} registro(s) enviados al archivo histórico`,
          fecha: nowTimeLabel(),
          estadoColor: 'gold',
          targetModule: 'archivo',
        });
        saveDatabase(db);
      }

      res.status(result.idempotentHit ? 200 : 201).json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'No se pudo ejecutar el cierre.' });
    }
  });

  app.post('/api/period-closings/:id/reopen', (req, res) => {
    try {
      const { motivo, actorName } = (req.body || {}) as {
        motivo?: string;
        actorName?: string;
      };
      const actor = (actorName || db.state.user.name).trim();
      const updated = PeriodClosingService.reopenPeriod(db.state, {
        closingId: req.params.id,
        actorName: actor,
        motivo: motivo || '',
      });

      db.state.activities.unshift({
        id: `act_${Date.now()}`,
        tipo: 'documento',
        titulo: `Periodo reabierto: ${updated.periodLabel}`,
        detalle: `Motivo: ${(motivo || '').trim().slice(0, 72)}`,
        fecha: nowTimeLabel(),
        estadoColor: 'amber',
        targetModule: 'archivo',
      });
      saveDatabase(db);
      res.json(updated);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'No se pudo reabrir el periodo.' });
    }
  });

  app.post('/api/records/archive', (req, res) => {
    const { module, actorName, reason, recordIds, categoria, estado, establecimiento, fechaInicio, fechaFin } =
      (req.body || {}) as {
        module?: ClosingModuleKey;
        actorName?: string;
        reason?: string;
        recordIds?: string[];
        categoria?: string;
        estado?: string;
        establecimiento?: string;
        fechaInicio?: string;
        fechaFin?: string;
      };
    if (!module || !ALL_CLOSING_MODULES.includes(module)) {
      return res.status(400).json({ error: 'Módulo de archivo inválido.' });
    }
    const result = PeriodClosingService.archiveRecordsByCriteria(db.state, {
      module,
      actorName: (actorName || db.state.user.name).trim(),
      reason: reason || 'Archivado administrativo por criterios',
      recordIds,
      categoria,
      estado,
      establecimiento,
      fechaInicio,
      fechaFin,
    });
    saveDatabase(db);
    res.json(result);
  });

  app.post('/api/records/restore', (req, res) => {
    const { module, recordIds, actorName } = (req.body || {}) as {
      module?: ClosingModuleKey;
      recordIds?: string[];
      actorName?: string;
    };
    if (!module || !ALL_CLOSING_MODULES.includes(module) || !Array.isArray(recordIds)) {
      return res.status(400).json({ error: 'Parámetros de restauración inválidos.' });
    }
    const result = PeriodClosingService.restoreArchivedRecords(db.state, {
      module,
      recordIds,
      actorName: (actorName || db.state.user.name).trim(),
    });
    saveDatabase(db);
    res.json(result);
  });

  app.put('/api/preferences/view-mode', (req, res) => {
    const { module, viewMode } = (req.body || {}) as {
      module?: ModuleViewKey;
      viewMode?: ViewMode;
    };
    if (!module || (viewMode !== 'lista' && viewMode !== 'tabla')) {
      return res.status(400).json({ error: 'Preferencia de vista inválida.' });
    }
    db.state.viewPreferences = {
      ...(db.state.viewPreferences || {}),
      [module]: viewMode,
    };
    saveDatabase(db);
    res.json(db.state.viewPreferences);
  });

  type EvidenceCollectionKey = 'purchases' | 'receipts' | 'expenses';

  const evidenceCollectionForRecordId = (recordId: string): EvidenceCollectionKey | null => {
    if (recordId.startsWith('pur_')) return 'purchases';
    if (recordId.startsWith('rec_')) return 'receipts';
    if (recordId.startsWith('exp_')) return 'expenses';
    return null;
  };

  const getEvidenceCollection = (key: EvidenceCollectionKey) => {
    if (key === 'purchases') return db.state.purchases;
    if (key === 'receipts') return db.state.receipts;
    return db.state.expenses;
  };

  const findRecordByEvidencePublicId = (publicId: string) => {
    const cid = db.state.company.id;
    for (const record of [
      ...db.state.purchases,
      ...db.state.receipts,
      ...db.state.expenses,
    ]) {
      if (record.companyId === cid && record.evidence?.publicId === publicId) return record;
    }
    return null;
  };

  const respondEvidenceError = (res: import('express').Response, err: unknown, fallback: string) => {
    if (err instanceof EvidenceStorageError) {
      return res.status(err.status).json({ error: err.message });
    }
    return res.status(502).json({ error: err instanceof Error ? err.message : fallback });
  };

  app.post('/api/evidencias/upload', async (req, res) => {
    try {
      const { originalName, mimeType, base64Data, companyId, recordId, kind } = req.body as {
        originalName?: string;
        mimeType?: string;
        base64Data?: string;
        companyId?: string;
        recordId?: string;
        kind?: EvidenceKind;
      };

      const userCompanyId = db.state.company.id;
      if (!companyId || companyId !== userCompanyId) {
        return res.status(403).json({ error: 'No tienes acceso a la empresa indicada.' });
      }
      if (!recordId || !kind) {
        return res.status(400).json({ error: 'Falta el registro (recordId) o el tipo de evidencia (kind).' });
      }
      const collectionKey = evidenceCollectionForRecordId(recordId);
      if (!collectionKey) {
        return res.status(400).json({ error: 'recordId inválido: se esperaba un id con prefijo pur_, rec_ o exp_.' });
      }
      const record = getEvidenceCollection(collectionKey).find(
        (item) => item.id === recordId && item.companyId === userCompanyId,
      );
      if (!record) {
        return res.status(404).json({ error: 'Registro no encontrado para adjuntar la evidencia.' });
      }
      if (!base64Data || !mimeType) {
        return res.status(400).json({ error: 'Adjunta un archivo válido para la evidencia.' });
      }

      const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
      const buffer = Buffer.from(cleanBase64, 'base64');
      if (buffer.length === 0) {
        return res.status(400).json({ error: 'El archivo de evidencia está vacío.' });
      }
      if (buffer.length > MAX_UPLOAD_BYTES) {
        return res.status(413).json({ error: 'El archivo excede el tamaño máximo permitido (10 MB).' });
      }

      const metadata = await uploadEvidence(buffer, {
        companyId: userCompanyId,
        recordId,
        kind,
        originalName: sanitizeFileName(originalName || 'evidencia'),
      });

      record.evidence = metadata;
      saveDatabase(db);
      res.status(201).json(metadata);
    } catch (err) {
      respondEvidenceError(res, err, 'No se pudo subir la evidencia.');
    }
  });

  app.get('/api/evidencias/:publicId/view-url', (req, res) => {
    try {
      const publicId = req.params.publicId;
      const record = findRecordByEvidencePublicId(publicId);
      if (!record || !record.evidence) {
        return res.status(403).json({ error: 'La evidencia no existe o no pertenece a tu empresa.' });
      }
      const requested = Number(req.query.expiresIn);
      const expiresIn = Number.isFinite(requested) && requested > 0 ? requested : undefined;
      const url = getSignedViewUrl({
        publicId: record.evidence.publicId,
        resourceType: record.evidence.resourceType,
        format: record.evidence.format,
        expiresIn,
      });
      res.json({ url });
    } catch (err) {
      respondEvidenceError(res, err, 'No se pudo generar la URL de la evidencia.');
    }
  });

  app.delete('/api/evidencias/:publicId', async (req, res) => {
    try {
      const publicId = req.params.publicId;
      const record = findRecordByEvidencePublicId(publicId);
      if (!record || !record.evidence) {
        return res.status(403).json({ error: 'La evidencia no existe o no pertenece a tu empresa.' });
      }
      await deleteEvidence({
        publicId: record.evidence.publicId,
        resourceType: record.evidence.resourceType,
      });
      record.evidence = null;
      saveDatabase(db);
      res.status(204).end();
    } catch (err) {
      respondEvidenceError(res, err, 'No se pudo eliminar la evidencia.');
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  if (process.env.VERCEL) {
    return app;
  } else {
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`FacturacionLoop Portal corriendo en http://0.0.0.0:${PORT}`);
    });
  }
}

const appPromise = startServer();
if (process.env.VERCEL) {
  module.exports = appPromise;
}