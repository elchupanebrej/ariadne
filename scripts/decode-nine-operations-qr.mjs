import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright";

const pdf = process.argv[2] ?? "docs/nine_operations_software_ru_v2_album.pdf";
const input = pdf.replace(/\.pdf$/, ".pdf-inspection.json");
const report = JSON.parse(await readFile(input,"utf8"));
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.addScriptTag({url:"https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js"});
  const decoded = [];
  for (const {png,...crop} of report.qrCrops) {
    const result = await page.evaluate(async (data) => {
      const img = new Image();img.src=data;await img.decode();
      const canvas=document.createElement("canvas");canvas.width=img.width;canvas.height=img.height;
      const ctx=canvas.getContext("2d");ctx.drawImage(img,0,0);
      const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
      return jsQR(pixels.data,canvas.width,canvas.height)?.data ?? null;
    },png);
    decoded.push({...crop,decoded:result,matchesAdjacentLink:result===crop.expectedUrl && crop.adjacentPdfAnnotation});
  }
  const {qrCrops,...summary}=report;
  const final={...summary,decoder:"jsQR 1.4.0; actual PDF crops at 288dpi",decoded};
  await writeFile(input,JSON.stringify(final,null,2)+"\n");
  assert.ok(decoded.every(q=>q.decoded && q.matchesAdjacentLink),JSON.stringify(decoded.filter(q=>!q.matchesAdjacentLink)));
  console.log(`Decoded ${decoded.length}/${decoded.length} QR codes from the PDF; every URL matches its adjacent clickable link.`);
} finally {await browser.close();}
