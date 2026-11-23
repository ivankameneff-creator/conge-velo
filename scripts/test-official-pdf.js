const fs = require('fs');
const path = require('path');
const { PDFDocument, rgb, StandardFonts } = require('pdf-lib');

const jsPath = path.join(__dirname, '..', 'assets', 'attestation-template.js');
const jsContent = fs.readFileSync(jsPath, 'utf8');
const match = jsContent.match(/window\.ATTESTATION_PDF_BASE64\s*=\s*"([^"]+)"/);
if (!match) {
  console.error('Failed to extract base64 from attestation-template.js');
  process.exit(1);
}

const templateBuf = Buffer.from(match[1], 'base64');
console.log('Decoded template buffer size:', templateBuf.length);

async function testExportSimulation() {
  const pdfDoc = await PDFDocument.load(templateBuf);
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const pages = pdfDoc.getPages();
  const H = 842;

  const monthLayout = [
    { page: 0, rows: [442.5, 458.3, 474.0, 489.8], totalY: 505.5, totalPage: 0 },
    { page: 0, rows: [583.5, 599.3, 615.0, 630.8], totalY: 646.5, totalPage: 0 },
    { customRows: [{ page: 0, y: 724.5 }, { page: 0, y: 740.3 }, { page: 0, y: 756.0 }, { page: 1, y: 78.8 }], totalY: 94.5, totalPage: 1 },
    { page: 1, rows: [172.5, 188.3, 204.0, 219.8], totalY: 235.5, totalPage: 1 },
    { page: 1, rows: [313.5, 329.3, 345.0, 360.8], totalY: 376.5, totalPage: 1 },
    { page: 1, rows: [454.5, 470.3, 486.0, 501.8], totalY: 517.5, totalPage: 1 },
    { page: 1, rows: [595.5, 611.3, 627.0, 642.8], totalY: 658.5, totalPage: 1 },
    { customRows: [{ page: 1, y: 736.5 }, { page: 1, y: 752.3 }, { page: 2, y: 78.8 }, { page: 2, y: 94.5 }], totalY: 110.3, totalPage: 2 },
    { page: 2, rows: [188.3, 204.0, 219.8, 235.5], totalY: 251.3, totalPage: 2 },
    { page: 2, rows: [329.3, 345.0, 360.8, 376.5], totalY: 392.3, totalPage: 2 },
    { page: 2, rows: [470.3, 486.0, 501.8, 517.5], totalY: 533.3, totalPage: 2 },
    { page: 2, rows: [611.3, 627.0, 642.8, 658.5], totalY: 674.3, totalPage: 2 }
  ];

  function drawCentered(page, text, x, y, width, f, size, color) {
    const textWidth = f.widthOfTextAtSize(text, size);
    const drawX = x + (width - textWidth) / 2;
    page.drawText(text, { x: drawX, y, size, font: f, color });
  }

  const userName = 'DUPONT Jean';
  const userCity = 'Colomiers';
  const todayStr = '23/11/2026';
  const year = 2026;

  // Mock days
  const mockDays = {};
  // Janvier: 10 AR trips = 20 simples
  for (let d = 5; d <= 16; d++) {
    mockDays['2026-01-' + String(d).padStart(2, '0')] = { velo: true, veloTrip: 'AR' };
  }
  // Fevrier: 5 ALLER = 5 simples, 5 RETOUR = 5 simples => 10 simples
  for (let d = 2; d <= 6; d++) {
    mockDays['2026-02-' + String(d).padStart(2, '0')] = { velo: true, veloTrip: 'ALLER' };
    mockDays['2026-02-' + String(d+7).padStart(2, '0')] = { velo: true, veloTrip: 'RETOUR' };
  }

  // Draw Page 1 Name
  pages[0].drawText(userName, { x: 100, y: H - 234, size: 11, font: fontBold, color: rgb(0.07, 0.09, 0.15) });

  let grandTotal = 0;
  for (let m = 0; m < 12; m++) {
    const layout = monthLayout[m];
    const prefix = `${year}-${String(m + 1).padStart(2, '0')}-`;
    const keys = Object.keys(mockDays).filter(k => k.startsWith(prefix) && mockDays[k].velo).sort();
    let monthTotal = 0;

    keys.forEach((key, idx) => {
      if (idx >= 24) return;
      const d = mockDays[key];
      const count = (d.veloTrip === 'ALLER' || d.veloTrip === 'RETOUR') ? 1 : 2;
      monthTotal += count;

      const rowIdx = Math.floor(idx / 6);
      const colIdx = idx % 6;
      let pIdx = layout.customRows ? layout.customRows[rowIdx].page : layout.page;
      let skiaY = layout.customRows ? layout.customRows[rowIdx].y : layout.rows[rowIdx];
      const targetPage = pages[pIdx];
      const yPdf = H - skiaY - 9.5;
      const dateCellX = 22.2 + colIdx * 91.5;
      const nbCellX = dateCellX + 45.75;
      const cellW = 45.0;

      const dayNum = key.split('-')[2];
      const monthNum = key.split('-')[1];
      drawCentered(targetPage, `${dayNum}/${monthNum}`, dateCellX, yPdf, cellW, font, 7.5, rgb(0.1, 0.1, 0.1));
      drawCentered(targetPage, String(count), nbCellX, yPdf, cellW, fontBold, 8, rgb(0.05, 0.45, 0.15));
    });

    grandTotal += monthTotal;
    const totalPage = pages[layout.totalPage];
    const totalYPdf = H - layout.totalY - 9.5;
    totalPage.drawText(String(monthTotal) + (monthTotal > 1 ? ' trajets' : ' trajet'), {
      x: 235,
      y: totalYPdf,
      size: 8.5,
      font: fontBold,
      color: rgb(0.07, 0.09, 0.15)
    });
  }

  pages[2].drawText(userCity, { x: 135, y: 88, size: 10, font: fontBold, color: rgb(0.07, 0.09, 0.15) });
  pages[2].drawText(todayStr, { x: 100, y: 70, size: 10, font: fontBold, color: rgb(0.07, 0.09, 0.15) });

  const finalBytes = await pdfDoc.save();
  console.log('✅ Simulation export complete, bytes:', finalBytes.length, 'Grand total trips:', grandTotal);
  if (grandTotal !== 34) {
    console.error('Expected 34 grand total trips (24 in Jan, 10 in Feb), got:', grandTotal);
    process.exit(1);
  }
  console.log('✅ All assertions passed successfully!');
}

testExportSimulation();
