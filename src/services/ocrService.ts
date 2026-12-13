import { exec } from 'child_process';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { parseReceiptText } from '../lib/receiptParser';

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
  const parsed = parseReceiptText(text);
  return {
    concepto: parsed.concepto,
    montoTotal: parsed.monto ? Number(parsed.monto) : 0,
    fecha: parsed.fecha,
    rfc: parsed.rfc,
    establecimiento: parsed.establecimiento,
    categoria: parsed.categoria,
  };
}
