import { exec } from 'child_process';
import fs from 'fs';
import path from 'path';
import os from 'os';

export function runTesseract(base64Image: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const base64Data = base64Image.replace(/^data:image\/\w+;base64,/, '');
    const buffer = Buffer.from(base64Data, 'base64');
    const tempFile = path.join(os.tmpdir(), `ocr-${Date.now()}.jpg`);
    fs.writeFileSync(tempFile, buffer);

    exec(`tesseract "${tempFile}" stdout -l spa --psm 6`, (error, stdout, _stderr) => {
      try { fs.unlinkSync(tempFile); } catch {}
      if (error) return reject(new Error(`Tesseract falló: ${error.message}`));
      resolve(stdout);
    });
  });
}

export function extractReceiptData(text: string) {
  const result: any = {
    concepto: '',
    montoTotal: 0,
    fecha: '',
    rfc: 'NO DISPONIBLE',
    categoria: 'Otros'
  };

  // Monto Total
  const totalMatch = text.match(/(?:TOTAL|PAGADO|IMPORTE)[:\s]*\$?\s*([\d,]+\.?\d*)/i);
  if (totalMatch) result.montoTotal = parseFloat(totalMatch[1].replace(',', ''));

  // Fecha
  const dateMatch = text.match(/(\d{2})[\/\-](\d{2})[\/\-](\d{2,4})/);
  if (dateMatch) {
    const [, d, m, y] = dateMatch;
    const year = y.length === 2 ? '20' + y : y;
    result.fecha = `${year}-${m}-${d}`;
  }

  // RFC
  const rfcMatch = text.match(/([A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3})/);
  if (rfcMatch) result.rfc = rfcMatch[1];

  // Concepto
  const lines = text.split('\n').filter(l => l.trim().length > 3);
  for (const line of lines) {
    if (!/^\d+[\.,]?\d*$/.test(line.trim()) && !line.includes('TOTAL')) {
      result.concepto = line.trim();
      break;
    }
  }

  // Categoría
  const lowerText = text.toLowerCase();
  if (lowerText.includes('gasolina') || lowerText.includes('pemex')) result.categoria = 'Transporte y gasolina';
  else if (lowerText.includes('restaurante') || lowerText.includes('cafe') || lowerText.includes('alimento')) result.categoria = 'Viáticos y alimentos';
  else if (lowerText.includes('papeleria') || lowerText.includes('office')) result.categoria = 'Papelería y oficina';

  return result;
}
