import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { marked } from "marked";
import QRCode from "qrcode";

// This edition has a separate print layout; the interactive editions keep theirs.
const sourcePath = path.resolve(process.argv[2] ?? "docs/nine_operations_software_ru_v2.md");
const stem = sourcePath.replace(/\.md$/, "");
const outputStem = `${stem}_album`;
const markdown = await readFile(sourcePath, "utf8");
const sourceHash = createHash("sha256").update(markdown).digest("hex");
const escapeHtml = (s) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

// Protect TeX delimiters and Markdown-active characters outside fenced code.
function protectMath(input) {
  const escapeTex = (s) => s.replace(/(?<!\\)([_*~`])/g, "\\$1");
  return input.split(/(^```[^\n]*\n[\s\S]*?^```\s*$)/gm).map((segment) => {
    if (segment.startsWith("```")) return segment;
    return segment
      .replace(/\$`([^`\n]+)`\$/g, (_, s) => `$${s}$`)
      .replace(/\\\(([\s\S]*?)\\\)/g, (_, s) => `\\\\(${escapeTex(s)}\\\\)`)
      .replace(/\\\[([\s\S]*?)\\\]/g, (_, s) => `\\\\[${escapeTex(s)}\\\\]`)
      .replace(/\$\$([^$]+)\$\$/g, (_, s) => `$$${escapeTex(s)}$$`)
      .replace(/(?<!\$)\$([^$\n]+)\$(?!\$)/g, (match, s) => /\\|\^|_/.test(s) ? `$${escapeTex(s)}$` : match);
  }).join("");
}

const diagrams = [];
const slugCounts = new Map();
const renderer = new marked.Renderer();
renderer.heading = function ({ tokens, depth }) {
  const content = this.parser.parseInline(tokens);
  const base = content.replace(/<[^>]*>/g, "").normalize("NFKD").toLowerCase().replace(/[^\p{Letter}\p{Number}\s_-]/gu, "").trim().replace(/\s/g, "-");
  const count = slugCounts.get(base) ?? 0;
  slugCounts.set(base, count + 1);
  return `<h${depth} id="${base}${count ? `-${count}` : ""}">${content}</h${depth}>`;
};
renderer.code = ({ text, lang }) => {
  if (lang === "mermaid") {
    diagrams.push(text);
    return `<figure class="diagram" data-diagram="${diagrams.length}"></figure>`;
  }
  if (lang === "math") return `<div class="math-block">\\[${escapeHtml(text)}\\]</div>`;
  return `<pre><code>${escapeHtml(text)}</code></pre>`;
};
const body = marked.parse(protectMath(markdown), { renderer, gfm: true });
const externalUrls = [...new Set([...body.matchAll(/href="(https?:[^"\s]+)"/g)].map((m) => m[1].replaceAll("&amp;", "&")))];
let references;
if (!process.argv.includes("--diagrams-only")) {
  const manifest=JSON.parse(await readFile(`${stem}.references.json`,"utf8"));
  const scholarly=manifest.references ?? manifest.sources;
  const toolManifest=JSON.parse(await readFile(`${stem}.tools.json`,"utf8"));
  const toolReferences=toolManifest.tools;
  assert.ok(scholarly?.length>0,"A content-checked research reference manifest is required");
  assert.ok(toolReferences?.length>0,"A content-checked tool reference manifest is required");
  references=[...scholarly,...toolReferences];
  assert.ok(references.every(r=>r.validated),"Every reference must have verified destination content");
  assert.deepEqual([...externalUrls].sort(),[...new Set(references.map(r=>r.url))].sort(),"Book links and verified reference URLs must match");
}
const qrData = {};
for (const url of externalUrls) {
  const symbol = QRCode.create(url, { errorCorrectionLevel: "M" });
  const sizeMm = Math.max(22, (symbol.modules.size + 8) * 0.4);
  qrData[url] = { sizeMm, modules: symbol.modules.size, data: await QRCode.toDataURL(url, { errorCorrectionLevel: "M", margin: 4, scale: 8 }) };
}

const css = `
@page { size: A4 landscape; margin: 0; }
* { box-sizing: border-box; }
html,body { margin:0; padding:0; background:white; color:#172635; }
body { font:10.5pt/1.4 'DejaVu Sans',sans-serif; }
#source { width:128mm; }
.page { width:297mm; height:210mm; padding:15mm 14mm 15mm; position:relative; break-after:page; overflow:hidden; background:white; }
.page:last-child { break-after:auto; }
.running-header { position:absolute; left:14mm; right:14mm; top:6mm; border-bottom:0.2mm solid #bfd0d9; padding-bottom:1.5mm; color:#476171; font:8pt/1.2 'DejaVu Sans',sans-serif; white-space:nowrap; overflow:hidden; }
.page-number { position:absolute; bottom:5.5mm; left:14mm; right:14mm; text-align:center; color:#476171; font-size:8pt; }
.columns { height:180mm; display:grid; grid-template-columns:1fr 1fr; gap:9mm; }
.column { min-width:0; height:180mm; display:flow-root; }
.figure-page .columns { display:block; }
.figure-page .column { width:100%; }
.figure-page .column { display:flex; flex-direction:column; justify-content:center; }
h1,h2,h3,h4,h5,h6 { line-height:1.24; margin:3.5mm 0 2mm; color:#173f56; }
h1 { font-size:17pt; border-bottom:0.5mm solid #24758c; padding-bottom:2mm; }
h2 { font-size:13pt; }
h3 { font-size:11.3pt; }
h4,h5,h6 { font-size:10.5pt; }
p { margin:0 0 2.3mm; }
ul,ol { padding-left:5.5mm; margin:0 0 2mm; }
li { margin:0.6mm 0; }
li>p:last-child { margin-bottom:0; }
blockquote { margin:2mm 0; padding:1mm 3mm; border-left:0.7mm solid #6f9eac; background:#f1f6f7; }
blockquote p { margin:0; }
a { color:#075b81; text-decoration:underline; overflow-wrap:anywhere; }
code { font-family:'DejaVu Sans Mono',monospace; font-size:8.7pt; overflow-wrap:anywhere; }
pre { white-space:pre-wrap; overflow-wrap:anywhere; margin:2mm 0; padding:2.5mm; border:0.2mm solid #c5d1d9; background:#f5f7f8; font-size:8.7pt; line-height:1.32; }
pre code { font-size:inherit; }
.table-row { border:0.2mm solid #c5d1d9; border-left:0.8mm solid #8ab0bc; padding:2.3mm 2.6mm; margin:0 0 2mm; }
.table-row p { margin:0 0 1.5mm; }
.table-row p:last-child { margin:0; }
.table-row .row-title { font-weight:bold; color:#173f56; }
.link-qr { display:inline-flex; vertical-align:middle; align-items:center; gap:2mm; max-width:100%; margin:1mm 0; padding:1mm; border:0.2mm solid #d5dfe3; background:white; }
.link-qr>a { min-width:0; }
.link-qr img { flex-shrink:0; image-rendering:pixelated; }
.bibliography-entry { padding:1mm 0 2mm; border-bottom:0.2mm solid #d5dfe3; }
.bibliography-entry::after { content:""; display:block; clear:both; }
.bibliography-entry .link-qr { display:contents; }
.bibliography-entry>img { float:right; margin:0 0 1mm 3mm; image-rendering:pixelated; }
.diagram { margin:2mm 0; text-align:center; }
.diagram svg { display:block; margin:0 auto; overflow:visible; max-width:none; }
svg p { margin:0!important; }
svg .label,svg .nodeLabel,svg .edgeLabel { line-height:1.15!important; }
figcaption { font:9pt/1.35 'DejaVu Sans',sans-serif; color:#38566a; margin-top:2mm; }
.math-block { margin:2mm 0; }
mjx-container { max-width:100%; }
mjx-container[display=true] { margin:2mm 0!important; }
mjx-assistive-mml { display:none!important; }
hr { border:0; border-top:0.2mm solid #c5d1d9; }
@media screen { body { background:#dfe5e9; } .page { margin:8mm auto; box-shadow:0 1mm 5mm #0003; } }
`;
const html = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="source-sha256" content="${sourceHash}"><title>Ariadne — девять операций</title><style>${css}</style>
<script>window.MathJax={tex:{inlineMath:[['$','$'],['\\\\(','\\\\)']],displayMath:[['$$','$$'],['\\\\[','\\\\]']],processEscapes:true},options:{skipHtmlTags:['script','noscript','style','textarea','pre','code']}};</script>
<script src="https://cdn.jsdelivr.net/npm/mathjax@3.2.2/es5/tex-mml-chtml.js"></script>
<script src="https://cdn.jsdelivr.net/npm/mermaid@11.12.2/dist/mermaid.min.js"></script>
</head><body><article id="source">${body}</article></body></html>`;
const server = createServer((_, response) => { response.writeHead(200, { "content-type": "text/html; charset=utf-8" }); response.end(html); });
await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
let browser;
try {
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width:1123, height:794 }, deviceScaleFactor:1 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("requestfailed", (r) => errors.push(`${r.url()}: ${r.failure()?.errorText}`));
  await page.goto(`http://127.0.0.1:${server.address().port}`, { waitUntil:"load", timeout:120000 });
  await page.waitForFunction(() => window.mermaid && window.MathJax?.startup?.promise, { timeout:60000 });
  await page.evaluate(async () => { await document.fonts.ready; await MathJax.startup.promise; });
  console.log(`Loaded source: ${diagrams.length} diagrams, ${externalUrls.length} external URLs`);

  const diagramStats = await page.evaluate(async ({ diagrams }) => {
    const result = [];
    const pxPerMm = 96 / 25.4;
    const config = { startOnLoad:false, securityLevel:"loose", theme:"base", fontFamily:"DejaVu Sans, sans-serif", themeVariables:{ fontSize:"14px", primaryColor:"#edf5f7", primaryTextColor:"#172635", primaryBorderColor:"#507f91", lineColor:"#476171", secondaryColor:"#f5f7f8", tertiaryColor:"#f5f7f8" }, flowchart:{ htmlLabels:true, useMaxWidth:false, nodeSpacing:12, rankSpacing:14, padding:5, wrappingWidth:180 }, state:{ useMaxWidth:false, padding:5, nodeSpacing:12, rankSpacing:14, fontSize:14 } };
    mermaid.initialize(config);
    for (let i=0;i<diagrams.length;i++) {
      const source=diagrams[i];
      const figure=document.querySelector(`figure[data-diagram="${i+1}"]`);
      const heading=[...document.querySelectorAll("#source h1,#source h2,#source h3")].filter(h=>h.compareDocumentPosition(figure)&Node.DOCUMENT_POSITION_FOLLOWING).at(-1)?.textContent ?? "Схема";
      const caption=document.createElement("figcaption");
      caption.textContent=`Рисунок ${i+1}. ${heading}`;
      const readingCaption=figure.nextElementSibling;
      if(readingCaption?.matches("p") && readingCaption.children.length===1 && readingCaption.firstElementChild.matches("em")) {
        caption.append(document.createElement("br"));
        while(readingCaption.firstChild)caption.append(readingCaption.firstChild);
        readingCaption.remove();
      }
      const probe=document.createElement("div");
      probe.style.cssText="position:absolute;left:-10000px;top:0";
      probe.append(caption);document.body.append(probe);
      const availableHeight=width=>{probe.style.width=`${width}px`;return 180*pxPerMm-caption.getBoundingClientRect().height-7*pxPerMm;};
      const column={w:130*pxPerMm,h:Math.min(164*pxPerMm,availableHeight(130*pxPerMm))};
      const spread={w:269*pxPerMm,h:Math.min(166*pxPerMm,availableHeight(269*pxPerMm))};
      caption.remove();probe.remove();
      await mermaid.parse(source, { suppressErrors:false });
      const directions=/^(?:flowchart|graph)\s+(?:TD|TB|LR|RL|BT)\b/m.test(source) ? [null,"TD","LR"] : [null];
      const candidates=[];
      for (let j=0;j<directions.length;j++) {
        const code=directions[j] ? source.replace(/^(flowchart|graph)\s+(TD|TB|LR|RL|BT)\b/m, `$1 ${directions[j]}`) : source;
        const rendered=await mermaid.render(`album-${i+1}-${j}`,code);
        const scratch=document.createElement("div");
        scratch.style.cssText="position:absolute;width:1100px;left:-10000px;top:0";
        scratch.innerHTML=rendered.svg;
        document.body.append(scratch);
        await MathJax.typesetPromise([scratch]);
        const svg=scratch.querySelector("svg");
        const vb=svg.viewBox.baseVal;
        const w=vb.width,h=vb.height;
        const labelFonts=[...svg.querySelectorAll("text, .nodeLabel, .edgeLabel, .label")].filter(el=>el.textContent.trim()).map(el=>parseFloat(getComputedStyle(el).fontSize)).filter(n=>n>0);
        const minFont=Math.min(...labelFonts,14);
        const scaleC=Math.min(column.w/w,column.h/h,1);
        const scaleS=Math.min(spread.w/w,spread.h/h,1);
        candidates.push({ direction:directions[j] ?? "source", w,h,minFont, columnPt:minFont*scaleC*0.75, spreadPt:minFont*scaleS*0.75, html:svg.outerHTML });
        scratch.remove();
      }
      const columnCandidates=candidates.filter(c=>c.columnPt>=9);
      const pool=columnCandidates.length ? columnCandidates : candidates;
      pool.sort((a,b)=>(columnCandidates.length ? b.columnPt-a.columnPt : b.spreadPt-a.spreadPt));
      const chosen=pool[0];
      const fullWidth=!columnCandidates.length;
      const area=fullWidth ? spread : column;
      const scale=Math.min(area.w/chosen.w,area.h/chosen.h,1);
      figure.innerHTML=chosen.html;
      figure.dataset.fullWidth=String(fullWidth);
      const svg=figure.querySelector("svg");
      svg.style.width=`${chosen.w*scale}px`;
      svg.style.height=`${chosen.h*scale}px`;
      svg.style.maxWidth="none";
      svg.removeAttribute("height");
      svg.removeAttribute("width");
      figure.append(caption);
      result.push({ id:i+1, parsed:true, direction:chosen.direction, fullWidth, widthPx:chosen.w*scale, heightPx:chosen.h*scale, minLabelPt:chosen.minFont*scale*0.75, candidates:candidates.map(({html,...c})=>c) });
    }
    return result;
  }, { diagrams });
  console.log("Diagram sizes:",JSON.stringify(diagramStats.map(({id,minLabelPt,fullWidth})=>({id,minLabelPt:+minLabelPt.toFixed(2),fullWidth}))));
  await writeFile(`${outputStem}.diagrams.json`, JSON.stringify(diagramStats,null,2)+"\n");
  if (process.argv.includes("--diagrams-only")) process.exitCode=0;
  else {
    assert.ok(diagramStats.every(d=>d.minLabelPt>=9), "Some diagram labels would be smaller than 9pt; revise the source diagrams before printing");
    const pagination=await page.evaluate(async ({qrData})=>{
      const source=document.getElementById("source");
      for(const block of [...source.children]) {
        if(block.matches("p") && block.children.length && [...block.childNodes].every(node=>node.nodeType===Node.TEXT_NODE ? !node.textContent.trim() : node.matches("a[id]") && !node.textContent.trim())) {
          block.replaceWith(...[...block.children]);
        }
      }
      for(const anchor of [...source.children].filter(el=>el.matches("a[id]"))) {
        let next=anchor.nextElementSibling;
        while(next?.matches("a[id]"))next=next.nextElementSibling;
        (next?.matches("ul,ol") ? next.firstElementChild : next)?.prepend(anchor);
      }
      for(const math of source.querySelectorAll('mjx-container[display="true"]')) {
        const width=math.querySelector("mjx-math")?.getBoundingClientRect().width ?? math.scrollWidth;
        const columnWidth=130*96/25.4;
        if(width>columnWidth) {
          const scale=columnWidth/width;
          if(scale>=9/10.5)math.style.fontSize=`${scale*100}%`;
          else {
            const block=math.closest("p,.math-block") ?? math;
            block.dataset.fullWidth="true";
            block.style.width="100%";
          }
        }
      }
      for(const a of source.querySelectorAll('a[href^="http"]')) {
        const qr=qrData[a.href];
        if(!qr) throw new Error(`QR missing: ${a.href}`);
        const wrapper=document.createElement("span");
        wrapper.className="link-qr";
        const image=document.createElement("img");
        image.src=qr.data; image.alt=`QR: ${a.href}`; image.dataset.url=a.href;
        image.style.width=image.style.height=`${qr.sizeMm}mm`;
        a.replaceWith(wrapper); wrapper.append(a,image);
      }
      let inBibliography=false;
      for(const child of source.children) {
        if(child.tagName==="H1")inBibliography=Boolean(child.querySelector("#appendix-d-selected-bibliography, #appendix-toolkit"));
        if(inBibliography && child.tagName==="OL")for(const li of child.children) {
          li.classList.add("bibliography-entry");
          const qr=li.querySelector(".link-qr img");
          if(qr)li.prepend(qr);
        }
      }
      // Row cards keep long comparison tables readable at the body font size.
      for(const table of source.querySelectorAll("table")) {
        const headers=[...table.querySelectorAll("thead th")].map(th=>th.textContent.trim());
        const fragment=document.createDocumentFragment();
        for(const row of table.querySelectorAll("tbody tr")) {
          const card=document.createElement("div"); card.className="table-row";
          [...row.children].forEach((cell,i)=>{
            const p=document.createElement("p");
            if(i===0) p.className="row-title";
            else if(headers[i]) { const label=document.createElement("strong"); label.textContent=`${headers[i]}: `; p.append(label); }
            while(cell.firstChild) p.append(cell.firstChild);
            card.append(p);
          });
          fragment.append(card);
        }
        table.replaceWith(fragment);
      }
      const blocks=[];
      for(const child of [...source.children]) {
        if(child.matches("ul,ol")) {
          [...child.children].forEach((li,i)=>{ const list=document.createElement(child.tagName); if(child.tagName==="OL") list.start=(Number(child.start)||1)+i; list.append(li); blocks.push(list); });
        } else if(child.matches("pre") && child.textContent.split("\n").length>26) {
          const lines=child.textContent.split("\n");
          for(let i=0;i<lines.length;i+=24) {const pre=document.createElement("pre");const code=document.createElement("code");code.textContent=lines.slice(i,i+24).join("\n");pre.append(code);blocks.push(pre);}
        } else blocks.push(child);
      }
      const originalText=blocks.map(block=>block.textContent).join("").replace(/\s+/g,"");
      let columns, column, currentPage, columnIndex=0;
      let runningTitle="Ariadne · Девять операций";
      const pages=[];
      const newPage=(fullWidth=false)=>{
        currentPage=document.createElement("section");currentPage.className=`page${fullWidth?" figure-page":""}`;
        const header=document.createElement("header");header.className="running-header";header.textContent=runningTitle;
        const footer=document.createElement("footer");footer.className="page-number";
        columns=document.createElement("div");columns.className="columns";
        currentPage.append(header,columns,footer);
        document.body.append(currentPage);pages.push(currentPage);columnIndex=0;
        for(let i=0;i<(fullWidth?1:2);i++){const c=document.createElement("div");c.className="column";columns.append(c);}
        column=columns.children[0];
      };
      const advance=()=>{if(columnIndex===0 && columns.children.length===2){columnIndex=1;column=columns.children[1];}else newPage();};
      const fits=()=>[...column.children].every(el=>el.getBoundingClientRect().bottom<=column.getBoundingClientRect().bottom+0.5);
      newPage();
      for(let i=0;i<blocks.length;i++) {
        const block=blocks[i];
        if(block.tagName==="H1") {
          runningTitle=block.textContent;
          if(column.children.length) newPage();
          currentPage.querySelector("header").textContent=runningTitle;
        }
        if(block.dataset.fullWidth==="true") {
          if(column.children.length || columns.children[0].children.length) newPage(true);
          else {currentPage.classList.add("figure-page");columns.children[1]?.remove();}
          column.append(block);
          if(!fits())throw new Error(`Full-page diagram overflow: ${block.dataset.diagram}`);
          if(i<blocks.length-1)newPage();
          continue;
        }
        column.append(block);
        let next;
        const keepWithNext=/^H[1-6]$/.test(block.tagName) || (block.tagName==="P" && block.textContent.trim().length<90 && /:\s*$/.test(block.textContent));
        if(keepWithNext && blocks[i+1] && blocks[i+1].dataset.fullWidth!=="true") {
          next=blocks[i+1];column.append(next);
        }
        const fit=fits();
        next?.remove();
        if(!fit) {
          block.remove();advance();column.append(block);
          if(!fits())throw new Error(`Block taller than a column: ${block.tagName} ${block.textContent.slice(0,130)}`);
        }
      }
      source.remove();
      if(!pages.at(-1).querySelector(".column").children.length){pages.pop().remove();}
      pages.forEach((p,i)=>p.querySelector("footer").textContent=`${i+1} / ${pages.length}`);
      const printedText=pages.map(p=>[...p.querySelectorAll(".column")].map(c=>c.textContent).join("")).join("").replace(/\s+/g,"");
      if(printedText!==originalText)throw new Error("Pagination changed or dropped source content");
      await Promise.all([...document.images].map(img=>img.decode()));
      const overflow=[];
      for(const [i,p] of pages.entries())for(const col of p.querySelectorAll(".column")) {
        const bounds=col.getBoundingClientRect();
        for(const el of col.querySelectorAll("p,pre,h1,h2,h3,svg,img,.table-row,mjx-container,mjx-math")) {
          const r=el.getBoundingClientRect();
          if(r.right>bounds.right+1 || r.left<bounds.left-1 || r.bottom>bounds.bottom+1)overflow.push({page:i+1,tag:el.tagName,text:el.textContent.slice(0,80),width:r.width});
        }
      }
      const links=[...document.querySelectorAll('.column a[href^="http"]')];
      const qrs=[...document.querySelectorAll('.column img[data-url]')];
      const missingAnchors=[...document.querySelectorAll('.column a[href^="#"]')].filter(a=>!document.getElementById(decodeURIComponent(a.hash.slice(1)))).map(a=>a.hash);
      const anchorPairs=links.map(a=>{
        const page=a.closest(".page");
        const qr=a.parentElement.querySelector("img") ?? a.closest("li")?.querySelector("img");
        const pageRect=page.getBoundingClientRect();
        const relative=el=>{const r=el.getBoundingClientRect();return [r.left-pageRect.left,r.top-pageRect.top,r.right-pageRect.left,r.bottom-pageRect.top].map(n=>n*0.75);};
        return {url:a.href,page:pages.indexOf(page)+1,qrSibling:qr?.dataset.url===a.href,qrRectPt:relative(qr),groupRectPt:relative(a.closest("li.bibliography-entry") ?? a.parentElement)};
      });
      return {pageCount:pages.length,overflow,externalLinkCount:links.length,qrCount:qrs.length,anchorPairs,missingAnchors,mathCount:document.querySelectorAll("mjx-container").length,mathErrors:[...document.querySelectorAll("mjx-merror")].map(el=>el.textContent),sourceTextChars:originalText.length,diagramPages:[...document.querySelectorAll("figure.diagram")].map(f=>({id:Number(f.dataset.diagram),page:pages.indexOf(f.closest(".page"))+1}))};
    },{qrData});
    await writeFile(`${outputStem}.layout.json`,JSON.stringify(pagination,null,2)+"\n");
    assert.deepEqual(pagination.overflow,[],"Print content overflows its column");
    assert.deepEqual(pagination.missingAnchors,[],"Internal links must point to existing anchors");
    assert.deepEqual(pagination.mathErrors,[],"TeX contains rendering errors");
    assert.equal(pagination.externalLinkCount,pagination.qrCount);
    assert.ok(pagination.anchorPairs.every(a=>a.qrSibling));
    assert.deepEqual(errors,[],"Browser errors");
    const standalone=await page.content();
    await writeFile(`${outputStem}.html`,standalone.replace(/<script\b[\s\S]*?<\/script>/g,""));
    await page.emulateMedia({media:"print"});
    await page.pdf({path:`${outputStem}.pdf`,format:"A4",landscape:true,printBackground:true,preferCSSPageSize:true,scale:1,margin:{top:0,bottom:0,left:0,right:0},tagged:true,outline:true});
    const report={source:sourcePath,sourceSha256:sourceHash,pdf:`${outputStem}.pdf`,format:"A4 landscape",textColumns:2,bodyPt:10.5,minDiagramLabelPt:Math.min(...diagramStats.map(d=>d.minLabelPt)),mermaidVersion:"11.12.2",verifiedReferences:references.length,diagrams:diagramStats,pagination,qr:{errorCorrection:"M",quietZoneModules:4,minModuleMm:0.4,uniqueUrls:externalUrls.length,entries:externalUrls.map(url=>({url,modules:qrData[url].modules,sizeMm:qrData[url].sizeMm}))},browserErrors:errors};
    await writeFile(`${outputStem}.validation.json`,JSON.stringify(report,null,2)+"\n");
    console.log(`Built ${outputStem}.pdf: ${pagination.pageCount} pages; ${diagramStats.length} diagrams; ${pagination.qrCount}/${pagination.externalLinkCount} link QR codes; ${pagination.mathCount} formulas`);
  }
} finally {await browser?.close();server.close();}
