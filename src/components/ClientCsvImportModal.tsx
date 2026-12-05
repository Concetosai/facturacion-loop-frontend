import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import type { ClientRecord } from '../types/portal';
import {
  escapeCsvCell,
  SAT_REGIMENES_FISCALES,
  SAT_USOS_CFDI,
  validateClientFiscalData,
} from '../lib/fiscalValidation';
import { portalApi } from '../lib/api';

interface ClientCsvImportModalProps {
  existingClients: ClientRecord[];
  onClose: () => void;
  onImported: (result: { createdCount: number; skippedDuplicates: number }) => void;
}

interface EditableImportRow {
  rowIndex: number;
  tipoPersona: 'Física' | 'Moral';
  nombreRazonSocial: string;
  nombreComercial: string;
  rfc: string;
  regimenFiscal: string;
  codigoPostalFiscal: string;
  usoCfdiHabitual: string;
  correoFacturacion: string;
  telefono: string;
  esReceptorFiscal: boolean;
  include: boolean;
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function normalizePersona(raw?: string, rfc?: string): 'Física' | 'Moral' {
  const lower = (raw || '').toLowerCase();
  if (lower.includes('moral')) return 'Moral';
  if (lower.includes('física') || lower.includes('fisica')) return 'Física';
  const cleanRfc = (rfc || '').trim().toUpperCase();
  if (/^[A-ZÑ&]{3}\d{6}/.test(cleanRfc)) return 'Moral';
  return 'Física';
}

export const ClientCsvImportModal: React.FC<ClientCsvImportModalProps> = ({
  existingClients,
  onClose,
  onImported,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<EditableImportRow[]>([]);
  const [fileName, setFileName] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [importing, setImporting] = useState(false);

  const existingRfcs = useMemo(() => {
    const set = new Set<string>();
    existingClients.forEach((c) => {
      if (c.rfc) set.add(c.rfc.trim().toUpperCase());
    });
    return set;
  }, [existingClients]);

  const downloadTemplate = () => {
    const headers = [
      'tipo_persona',
      'nombre_razon_social',
      'nombre_comercial',
      'rfc',
      'regimen_fiscal',
      'codigo_postal_fiscal',
      'uso_cfdi',
      'correo_facturacion',
      'telefono',
    ];
    const sample1 = [
      'Moral',
      'Servicios Técnicos del Pacífico S.A. de C.V.',
      'TecPacífico',
      'STP180512KL4',
      '601 - General de Ley Personas Morales',
      '44100',
      'G03 - Gastos en general',
      'facturas@tecpacifico.mx',
      '+52 33 1420 9900',
    ];
    const sample2 = [
      'Física',
      'Mariana Sofía Aguilar López',
      'Consultoría Aguilar',
      'AULM900315TR2',
      '612 - Personas Físicas con Actividades Empresariales y Profesionales',
      '76030',
      'G03 - Gastos en general',
      'mariana.aguilar@correo.mx',
      '+52 442 380 1122',
    ];
    const csvContent =
      '\uFEFF' +
      [headers, sample1, sample2]
        .map((line) => line.map(escapeCsvCell).join(','))
        .join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'plantilla_clientes_receptores_facturacionloop.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleFileSelected = async (file?: File) => {
    if (!file) return;
    setErrorMsg('');
    if (!file.name.toLowerCase().match(/\.(csv|txt)$/)) {
      setErrorMsg(
        'Sube un archivo en formato CSV (.csv) generado desde Excel, Google Sheets o nuestra plantilla.'
      );
      return;
    }
    try {
      const text = await file.text();
      const lines = text
        .replace(/^\uFEFF/, '')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length < 2) {
        setErrorMsg('El archivo CSV debe incluir encabezados y al menos una fila de datos.');
        return;
      }

      const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/\s+/g, '_'));
      const findCol = (aliases: string[]) =>
        headers.findIndex((h) => aliases.some((a) => h.includes(a)));

      const idxTipo = findCol(['tipo', 'persona']);
      const idxNombre = findCol(['razon_social', 'nombre_razon', 'nombre']);
      const idxComercial = findCol(['comercial', 'alias']);
      const idxRfc = findCol(['rfc']);
      const idxRegimen = findCol(['regimen']);
      const idxCp = findCol(['codigo_postal', 'cp']);
      const idxUso = findCol(['uso_cfdi', 'uso']);
      const idxCorreo = findCol(['correo', 'email', 'facturacion']);
      const idxTel = findCol(['telefono', 'tel']);

      const parsed: EditableImportRow[] = lines.slice(1, 201).map((line, i) => {
        const cols = parseCsvLine(line);
        const rawRfc = (idxRfc >= 0 ? cols[idxRfc] : '').toUpperCase().replace(/[^A-ZÑ&0-9]/g, '');
        const rawNombre =
          (idxNombre >= 0 ? cols[idxNombre] : cols[0] || '').replace(/^[=+\-@\t\r]+/, '').trim();
        const rawRegimen = idxRegimen >= 0 ? cols[idxRegimen] : '';
        const matchedReg = SAT_REGIMENES_FISCALES.find(
          (r) => rawRegimen && (r.code === rawRegimen.trim() || rawRegimen.startsWith(r.code))
        );
        const rawUso = idxUso >= 0 ? cols[idxUso] : '';
        const matchedUso = SAT_USOS_CFDI.find(
          (u) => rawUso && (u.code === rawUso.trim() || rawUso.startsWith(u.code))
        );

        return {
          rowIndex: i + 2,
          tipoPersona: normalizePersona(idxTipo >= 0 ? cols[idxTipo] : '', rawRfc),
          nombreRazonSocial: rawNombre,
          nombreComercial: idxComercial >= 0 ? cols[idxComercial] : '',
          rfc: rawRfc,
          regimenFiscal: matchedReg ? matchedReg.label : rawRegimen,
          codigoPostalFiscal: (idxCp >= 0 ? cols[idxCp] : '').replace(/\D/g, '').slice(0, 5),
          usoCfdiHabitual: matchedUso ? matchedUso.label : rawUso || 'G03 - Gastos en general',
          correoFacturacion: idxCorreo >= 0 ? cols[idxCorreo] : '',
          telefono: idxTel >= 0 ? cols[idxTel] : '',
          esReceptorFiscal: Boolean(rawRfc),
          include: Boolean(rawNombre),
        };
      });

      setFileName(file.name);
      setRows(parsed);
    } catch {
      setErrorMsg('No fue posible leer el archivo CSV. Verifica la codificación UTF-8.');
    }
  };

  const evaluatedRows = useMemo(() => {
    const seenInFile = new Set<string>();
    return rows.map((r) => {
      const rfcUpper = r.rfc.trim().toUpperCase();
      const isGeneric = rfcUpper === 'XAXX010101000' || rfcUpper === 'XEXX010101000';
      const duplicateInCatalog = Boolean(rfcUpper && !isGeneric && existingRfcs.has(rfcUpper));
      const duplicateInCsv = Boolean(rfcUpper && !isGeneric && seenInFile.has(rfcUpper));
      if (rfcUpper && !isGeneric) seenInFile.add(rfcUpper);

      const validation = validateClientFiscalData({
        tipoPersona: r.tipoPersona,
        nombreRazonSocial: r.nombreRazonSocial,
        rfc: rfcUpper,
        regimenFiscal: r.regimenFiscal,
        codigoPostalFiscal: r.codigoPostalFiscal,
        usoCfdiHabitual: r.usoCfdiHabitual,
        correoFacturacion: r.correoFacturacion,
        esReceptorFiscal: r.esReceptorFiscal,
      });

      return {
        row: r,
        duplicateInCatalog,
        duplicateInCsv,
        validation,
      };
    });
  }, [rows, existingRfcs]);

  const updateRow = (idx: number, patch: Partial<EditableImportRow>) => {
    setRows((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const validSelected = evaluatedRows.filter(
    (e) =>
      e.row.include &&
      e.row.nombreRazonSocial.trim().length > 0 &&
      !e.duplicateInCatalog &&
      !e.duplicateInCsv
  );

  const handleConfirmImport = async () => {
    if (validSelected.length === 0) {
      setErrorMsg('Selecciona al menos un registro válido sin RFC duplicado para importar.');
      return;
    }
    try {
      setImporting(true);
      setErrorMsg('');
      const payload = validSelected.map(({ row }) => ({
        tipoPersona: row.tipoPersona,
        nombreRazonSocial: row.nombreRazonSocial.trim(),
        nombreComercial: row.nombreComercial.trim() || undefined,
        telefono: row.telefono.trim() || undefined,
        correo: row.correoFacturacion.trim() || undefined,
        correoFacturacion: row.correoFacturacion.trim() || undefined,
        codigoPostal: row.codigoPostalFiscal.trim() || undefined,
        codigoPostalFiscal: row.codigoPostalFiscal.trim() || undefined,
        rfc: row.rfc.trim().toUpperCase() || undefined,
        regimenFiscal: row.regimenFiscal || undefined,
        usoCfdiHabitual: row.usoCfdiHabitual || undefined,
        esReceptorFiscal: Boolean(row.rfc.trim()),
        activo: true,
      }));
      const res = await portalApi.importClientsBulk(payload);
      onImported({
        createdCount: res.created.length,
        skippedDuplicates: res.skippedDuplicates,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Ocurrió un error al importar el catálogo.'
      );
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#071A19]/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full sm:max-w-5xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] text-[#071A19] dark:text-[#F2F7F5] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#D9E8E2] dark:border-[#1E4440]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#00D9C0]/15 flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5 text-[#0E7A5F] dark:text-[#00D9C0]" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold">
                Importar catálogo de clientes y receptores
              </h2>
              <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">
                Sube un archivo CSV compatible con Excel, corrige campos en vista previa y valida RFC duplicados antes de guardar.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-[#D9E8E2]/60 dark:hover:bg-[#071A19]/60"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4 overflow-y-auto flex-1">
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-white dark:bg-[#071A19]/65 border border-[#D9E8E2] dark:border-[#244B47]">
            <div className="text-xs space-y-1">
              <p className="font-semibold text-sm">1. Prepara o descarga la plantilla oficial CSV</p>
              <p className="text-[#172322]/65 dark:text-[#D9E8E2]/65">
                Incluye columnas para Persona Física/Moral, Razón Social, RFC, Régimen Fiscal, CP y Uso CFDI.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={downloadTemplate}
                className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-xs font-semibold hover:border-[#00D9C0]"
              >
                <Download className="w-4 h-4 text-[#0E7A5F] dark:text-[#55D6B0]" />
                <span>Descargar plantilla CSV</span>
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,.txt,text/csv"
                onChange={(e) => handleFileSelected(e.target.files?.[0])}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#00D9C0] text-[#071A19] text-xs font-semibold hover:bg-[#55D6B0]"
              >
                <Upload className="w-4 h-4" />
                <span>{fileName ? `Cambiar archivo (${fileName})` : 'Seleccionar CSV'}</span>
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="flex items-center gap-2.5 p-3.5 rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/30 text-xs text-[#B91C1C] dark:text-[#F87171]">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {evaluatedRows.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold">
                  Vista previa editable ({evaluatedRows.length} fila(s) detectadas · {validSelected.length} listas para importar)
                </span>
                <span className="text-[#172322]/65 dark:text-[#D9E8E2]/65">
                  Puedes corregir cualquier RFC, código postal o régimen directamente en la tabla.
                </span>
              </div>

              <div className="rounded-xl border border-[#D9E8E2] dark:border-[#244B47] bg-white dark:bg-[#071A19]/70 overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#D9E8E2] dark:border-[#1E4440] text-[#172322]/65 dark:text-[#D9E8E2]/65">
                      <th className="py-2.5 px-3">Incluir</th>
                      <th className="py-2.5 px-3">Tipo</th>
                      <th className="py-2.5 px-3">Nombre / Razón social</th>
                      <th className="py-2.5 px-3">RFC</th>
                      <th className="py-2.5 px-3">CP</th>
                      <th className="py-2.5 px-3">Régimen fiscal</th>
                      <th className="py-2.5 px-3">Validación</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D9E8E2] dark:divide-[#1E4440]">
                    {evaluatedRows.map(({ row, duplicateInCatalog, duplicateInCsv, validation }, idx) => {
                      const hasConflict = duplicateInCatalog || duplicateInCsv;
                      return (
                        <tr key={row.rowIndex} className="align-top">
                          <td className="py-2.5 px-3">
                            <input
                              type="checkbox"
                              checked={row.include && !hasConflict}
                              disabled={hasConflict}
                              onChange={(e) => updateRow(idx, { include: e.target.checked })}
                              className="w-4 h-4 accent-[#00D9C0] mt-1"
                            />
                          </td>
                          <td className="py-2.5 px-3">
                            <select
                              value={row.tipoPersona}
                              onChange={(e) =>
                                updateRow(idx, {
                                  tipoPersona: e.target.value as 'Física' | 'Moral',
                                })
                              }
                              className="px-2 py-1 rounded-lg bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47]"
                            >
                              <option value="Física">Física</option>
                              <option value="Moral">Moral</option>
                            </select>
                          </td>
                          <td className="py-2.5 px-3 min-w-[200px]">
                            <input
                              type="text"
                              value={row.nombreRazonSocial}
                              onChange={(e) =>
                                updateRow(idx, { nombreRazonSocial: e.target.value })
                              }
                              className="w-full px-2 py-1 rounded-lg bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47]"
                            />
                          </td>
                          <td className="py-2.5 px-3 min-w-[140px]">
                            <input
                              type="text"
                              value={row.rfc}
                              onChange={(e) =>
                                updateRow(idx, {
                                  rfc: e.target.value.toUpperCase(),
                                  esReceptorFiscal: Boolean(e.target.value.trim()),
                                })
                              }
                              placeholder="Opcional"
                              className="w-full font-mono-tabular px-2 py-1 rounded-lg bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47]"
                            />
                          </td>
                          <td className="py-2.5 px-3 w-[84px]">
                            <input
                              type="text"
                              maxLength={5}
                              value={row.codigoPostalFiscal}
                              onChange={(e) =>
                                updateRow(idx, {
                                  codigoPostalFiscal: e.target.value.replace(/\D/g, ''),
                                })
                              }
                              placeholder="5 díg."
                              className="w-full font-mono-tabular px-2 py-1 rounded-lg bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47]"
                            />
                          </td>
                          <td className="py-2.5 px-3 min-w-[190px]">
                            <select
                              value={row.regimenFiscal}
                              onChange={(e) => updateRow(idx, { regimenFiscal: e.target.value })}
                              className="w-full px-2 py-1 rounded-lg bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47]"
                            >
                              <option value="">Sin régimen</option>
                              {SAT_REGIMENES_FISCALES.filter((reg) =>
                                reg.appliesTo.includes(row.tipoPersona)
                              ).map((reg) => (
                                <option key={reg.code} value={reg.label}>
                                  {reg.label}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2.5 px-3 min-w-[200px]">
                            {hasConflict ? (
                              <span className="inline-flex items-center gap-1 text-[#B91C1C] dark:text-[#F87171] font-medium">
                                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                {duplicateInCatalog
                                  ? 'RFC ya registrado'
                                  : 'RFC repetido en CSV'}
                              </span>
                            ) : validation.errors.length > 0 ? (
                              <span className="inline-flex items-start gap-1 text-[#B91C1C] dark:text-[#F87171]">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                <span>{validation.errors[0]}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[#0E7A5F] dark:text-[#55D6B0] font-medium">
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                {validation.estadoRegistro}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-[#D9E8E2] dark:border-[#1E4440] flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-4 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={importing || validSelected.length === 0}
            onClick={handleConfirmImport}
            className="min-h-[42px] inline-flex items-center gap-2 px-5 rounded-xl bg-[#00D9C0] text-[#071A19] text-xs font-semibold hover:bg-[#55D6B0] disabled:opacity-50"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>
              {importing
                ? 'Importando...'
                : `Importar ${validSelected.length} registro(s)`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
