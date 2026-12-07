const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

module.exports = function runTesseract(base64Image) {
  return new Promise((resolve, reject) => {
    // Limpiamos el base64 (por si viene con el prefijo data:image/...)
    const base64Data = base64Image.replace(/^data:image\/\w+;base64,/, '');
    const buffer = Buffer.from(base64Data, 'base64');
    
    // Guardamos la imagen temporalmente
    const tempFile = path.join(os.tmpdir(), `ocr-${Date.now()}.jpg`);
    fs.writeFileSync(tempFile, buffer);

    // Ejecutamos Tesseract (español, modo 6 = bloque de texto uniforme)
    exec(`tesseract "${tempFile}" stdout -l spa --psm 6`, (error, stdout, stderr) => {
      // Limpiamos el archivo temporal
      try { fs.unlinkSync(tempFile); } catch (e) {}
      
      if (error) {
        return reject(new Error(`Tesseract falló: ${error.message}`));
      }
      
      resolve(stdout);
    });
  });
};
