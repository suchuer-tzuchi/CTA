(() => {
  'use strict';

  // ==================== 輕量零相依標準 OOXML (.xlsx) 匯出器 ====================
  const crcTable = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      t[i] = c >>> 0;
    }
    return t;
  })();

  const crc32 = (u8) => {
    let crc = 0xffffffff;
    for (let i = 0; i < u8.length; i++) {
      crc = crcTable[(crc ^ u8[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  };

  const strToU8 = (str) => new TextEncoder().encode(String(str));

  const xmlEsc = (val) => String(val == null ? '' : val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

  const colLetter = (idx) => {
    let s = '';
    let n = idx + 1;
    while (n > 0) {
      const rem = (n - 1) % 26;
      s = String.fromCharCode(65 + rem) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  };

  const buildZip = (files) => {
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    const now = new Date();
    const dosTime = ((now.getHours() & 0x1f) << 11) | ((now.getMinutes() & 0x3f) << 5) | ((Math.floor(now.getSeconds() / 2)) & 0x1f);
    const dosDate = (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) | (((now.getMonth() + 1) & 0x0f) << 5) | (now.getDate() & 0x1f);

    files.forEach(({ name, data }) => {
      const nameU8 = strToU8(name);
      const bodyU8 = data instanceof Uint8Array ? data : strToU8(data);
      const crc = crc32(bodyU8);
      const size = bodyU8.length;

      const lh = new Uint8Array(30 + nameU8.length);
      const lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
      lv.setUint16(8, 0, true); // STORE (no compression)
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameU8.length, true);
      lv.setUint16(28, 0, true);
      lh.set(nameU8, 30);

      localParts.push(lh, bodyU8);

      const ch = new Uint8Array(46 + nameU8.length);
      const cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameU8.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      ch.set(nameU8, 46);

      centralParts.push(ch);
      offset += lh.length + bodyU8.length;
    });

    const centralOffset = offset;
    let centralSize = 0;
    centralParts.forEach(p => { centralSize += p.length; });

    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, centralOffset, true);
    ev.setUint16(20, 0, true);

    const totalLen = offset + centralSize + eocd.length;
    const out = new Uint8Array(totalLen);
    let pos = 0;
    localParts.forEach(p => { out.set(p, pos); pos += p.length; });
    centralParts.forEach(p => { out.set(p, pos); pos += p.length; });
    out.set(eocd, pos);
    return out;
  };

  // Style indices in xl/styles.xml:
  // 0: default
  // 1: Title banner (bold 13pt #14264b, fill #f4f8fd, center/middle, thin border)
  // 2: Table Header (bold 11pt #122a55, fill #eaf1fa, center/middle, thin border, wrapText)
  // 3: Data text/general (11pt #000000, center/middle, thin border)
  // 4: Data integer `#,##0` (11pt #000000, center/middle, thin border)
  // 5: Data percent `0.00%` (11pt #000000, center/middle, thin border)
  // 6: Subtotal text (bold 11pt #1e3a6d, fill #f8fafd, center/middle, thin border)
  // 7: Subtotal integer `#,##0` (bold 11pt #1e3a6d, fill #f8fafd, center/middle, thin border)
  // 8: Subtotal percent `0.00%` (bold 11pt #1e3a6d, fill #f8fafd, center/middle, thin border)
  // 9: Grand total text (bold 11pt #14264b, fill #eaf1fa, center/middle, thin border)
  // 10: Grand total integer `#,##0` (bold 11pt #14264b, fill #eaf1fa, center/middle, thin border)
  // 11: Grand total percent `0.00%` (bold 11pt #14264b, fill #eaf1fa, center/middle, thin border)
  // 12: Grand total blue CTA amount `#,##0` (bold 11pt #0869ed, fill #eaf1fa, center/middle, thin border)
  // 13: Title banner right summary (10pt #3d5176, fill #f4f8fd, right/middle, thin border)

  const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="2">
    <numFmt numFmtId="164" formatCode="#,##0"/>
    <numFmt numFmtId="165" formatCode="0.00%"/>
  </numFmts>
  <fonts count="6">
    <font><sz val="11"/><color rgb="FF000000"/><name val="Microsoft JhengHei"/></font>
    <font><b/><sz val="13"/><color rgb="FF14264B"/><name val="Microsoft JhengHei"/></font>
    <font><b/><sz val="11"/><color rgb="FF122A55"/><name val="Microsoft JhengHei"/></font>
    <font><b/><sz val="11"/><color rgb="FF1E3A6D"/><name val="Microsoft JhengHei"/></font>
    <font><b/><sz val="11"/><color rgb="FF14264B"/><name val="Microsoft JhengHei"/></font>
    <font><b/><sz val="11"/><color rgb="FF0869ED"/><name val="Microsoft JhengHei"/></font>
  </fonts>
  <fills count="5">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF4F8FD"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEAF1FA"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF8FAFD"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FF333333"/></left>
      <right style="thin"><color rgb="FF333333"/></right>
      <top style="thin"><color rgb="FF333333"/></top>
      <bottom style="thin"><color rgb="FF333333"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="15">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="3" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="164" fontId="3" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="165" fontId="3" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="164" fontId="4" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="165" fontId="4" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="164" fontId="5" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
  </cellXfs>
</styleSheet>`;

  const exportStyledXlsx = ({
    filename = '報表.xlsx',
    sheetName = '彙總表',
    titleText = '',
    headers = [],
    rows = [],
    colWidths = [],
    footerNote = ''
  }) => {
    const colCount = Math.max(headers.length, 1);
    const lastCol = colLetter(colCount - 1);

    const colsXml = colCount > 0
      ? `<cols>${Array.from({ length: colCount }, (_, idx) => {
          const w = Number(colWidths[idx]) || 18;
          return `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`;
        }).join('')}</cols>`
      : '';

    const sheetRowsXml = [];
    let rowNum = 1;

    // Row 1: Merged Title Banner (supports multi-line segments)
    if (titleText) {
      const lineCount = String(titleText).split('\n').length;
      const bannerHeight = Math.max(30, lineCount * 20 + 10);
      const cells = [];
      for (let c = 0; c < colCount; c++) {
        const ref = `${colLetter(c)}${rowNum}`;
        if (c === 0) {
          cells.push(`<c r="${ref}" s="1" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(titleText)}</t></is></c>`);
        } else {
          cells.push(`<c r="${ref}" s="1"/>`);
        }
      }
      sheetRowsXml.push(`<row r="${rowNum}" ht="${bannerHeight}" customHeight="1">${cells.join('')}</row>`);
      rowNum++;
    }

    // Row 2: Table Header Row
    if (headers.length > 0) {
      const cells = headers.map((h, c) => {
        const ref = `${colLetter(c)}${rowNum}`;
        return `<c r="${ref}" s="2" t="inlineStr"><is><t>${xmlEsc(h)}</t></is></c>`;
      });
      sheetRowsXml.push(`<row r="${rowNum}" ht="28" customHeight="1">${cells.join('')}</row>`);
      rowNum++;
    }

    // Data / Subtotal / Grand Total Rows
    rows.forEach(rObj => {
      const rowType = rObj.type || 'data'; // 'data' | 'subtotal' | 'grand'
      const cellsData = Array.isArray(rObj.cells) ? rObj.cells : [];
      const cells = cellsData.map((cell, c) => {
        const ref = `${colLetter(c)}${rowNum}`;
        const val = (cell && typeof cell === 'object' && 'v' in cell) ? cell.v : cell;
        const fmt = (cell && typeof cell === 'object' && cell.fmt) ? cell.fmt : 'text';

        let styleIdx = 3;
        if (rowType === 'subtotal') {
          styleIdx = fmt === 'int' ? 7 : (fmt === 'pct' ? 8 : 6);
        } else if (rowType === 'grand') {
          if (fmt === 'cta') styleIdx = 12;
          else styleIdx = fmt === 'int' ? 10 : (fmt === 'pct' ? 11 : 9);
        } else {
          styleIdx = fmt === 'int' ? 4 : (fmt === 'pct' ? 5 : 3);
        }

        if (typeof val === 'number' && Number.isFinite(val)) {
          return `<c r="${ref}" s="${styleIdx}"><v>${val}</v></c>`;
        }
        return `<c r="${ref}" s="${styleIdx}" t="inlineStr"><is><t>${xmlEsc(val)}</t></is></c>`;
      });
      sheetRowsXml.push(`<row r="${rowNum}" ht="24" customHeight="1">${cells.join('')}</row>`);
      rowNum++;
    });

    const merges = [];
    if (titleText && colCount > 1) {
      merges.push(`A1:${lastCol}1`);
    }
    if (footerNote) {
      const fRow = rowNum;
      const cells = [];
      for (let c = 0; c < colCount; c++) {
        const ref = `${colLetter(c)}${fRow}`;
        if (c === 0) {
          cells.push(`<c r="${ref}" s="14" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(footerNote)}</t></is></c>`);
        } else {
          cells.push(`<c r="${ref}" s="14"/>`);
        }
      }
      sheetRowsXml.push(`<row r="${fRow}" ht="24" customHeight="1">${cells.join('')}</row>`);
      if (colCount > 1) merges.push(`A${fRow}:${lastCol}${fRow}`);
      rowNum++;
    }
    const mergeXml = merges.length > 0
      ? `<mergeCells count="${merges.length}">${merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>`
      : '';

    const worksheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews><sheetView workbookViewId="0"/></sheetViews>
  <sheetFormatPr defaultRowHeight="22"/>
  ${colsXml}
  <sheetData>${sheetRowsXml.join('')}</sheetData>
  ${mergeXml}
  <pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.2" footer="0.2"/>
  <pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;

    const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

    const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

    const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="${xmlEsc(sheetName)}" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`;

    const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

    const zipBytes = buildZip([
      { name: '[Content_Types].xml', data: contentTypesXml },
      { name: '_rels/.rels', data: relsXml },
      { name: 'xl/workbook.xml', data: workbookXml },
      { name: 'xl/_rels/workbook.xml.rels', data: workbookRelsXml },
      { name: 'xl/styles.xml', data: STYLES_XML },
      { name: 'xl/worksheets/sheet1.xml', data: worksheetXml }
    ]);

    const blob = new Blob([zipBytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  window.CTA = Object.assign(window.CTA || {}, {
    exportStyledXlsx
  });
})();
