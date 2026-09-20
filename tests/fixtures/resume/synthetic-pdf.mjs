// Original synthetic PDF writer for tests only. No font files or third-party data.
import { createHash } from 'node:crypto';

const md5 = bytes => createHash('md5').update(bytes).digest();
const padding = Buffer.from('28bf4e5e4e758a4164004e56fffa01082e2e00b6d0683e802f0ca9fe6453697a', 'hex');
function padded(password) { return Buffer.concat([Buffer.from(password, 'ascii'), padding]).subarray(0, 32); }
function rc4(key, bytes) {
  const s = Array.from({ length: 256 }, (_, i) => i);
  let j = 0;
  for (let i = 0; i < 256; i++) { j = (j + s[i] + key[i % key.length]) & 255; [s[i], s[j]] = [s[j], s[i]]; }
  let i = 0; j = 0;
  return Buffer.from(bytes.map(byte => {
    i = (i + 1) & 255; j = (j + s[i]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
    return byte ^ s[(s[i] + s[j]) & 255];
  }));
}

export function syntheticPDF(pages = ['Synthetic embedded text'], { imageOnly = false, multilingual = false, password = false, brokenPage = false, actions = false, layout = false, unicodeText = 'Caf\u00e9 \u4e2d\u6587 \u03a9' } = {}) {
  const objects = [];
  const add = value => { objects.push(Buffer.from(value, 'latin1')); return objects.length; };
  const id = Buffer.alloc(16, 0x42);
  const owner = rc4(md5(padded('test-owner')).subarray(0, 5), padded('test-user'));
  const permissions = Buffer.from([0xfc, 0xff, 0xff, 0xff]);
  const key = md5(Buffer.concat([padded('test-user'), owner, permissions, id])).subarray(0, 5);
  function stream(content, dictionary = '') {
    let data = Buffer.from(content, 'latin1');
    const objectNumber = objects.length + 1;
    if (password) {
      const suffix = Buffer.from([objectNumber & 255, (objectNumber >> 8) & 255, (objectNumber >> 16) & 255, 0, 0]);
      data = rc4(md5(Buffer.concat([key, suffix])).subarray(0, 10), data);
    }
    return add(Buffer.concat([Buffer.from(`<< /Length ${data.length} ${dictionary} >>\nstream\n`), data, Buffer.from('\nendstream')]));
  }
  add(''); add('');
  let unicode;
  if (multilingual) {
    const text = unicodeText;
    const encoded = text.split('').map(c => c.charCodeAt(0).toString(16).padStart(4, '0')).join('');
    unicode = stream(`/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Test) /Ordering (Unicode) /Supplement 0 >> def\n/CMapName /Synthetic def\n/CMapType 2 def\n1 begincodespacerange\n<00> <FF>\nendcodespacerange\n1 beginbfchar\n<41> <${encoded}>\nendbfchar\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`);
  }
  const font = add(`<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica ${unicode ? `/ToUnicode ${unicode} 0 R` : ''} >>`);
  const picture = imageOnly ? stream('\xff\x00\x00', '/Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceRGB /BitsPerComponent 8') : null;
  const kids = [];
  for (const [index, text] of pages.entries()) {
    const escaped = text.replace(/([\\()])/g, '\\$1');
    const commands = layout ? 'BT /F1 12 Tf 1 0 0 1 20 700 Tm (ab) Tj /F1 13 Tf (cd) Tj 0 -20 Td (Second) Tj ET' : imageOnly ? 'q 10 0 0 10 0 0 cm /Im1 Do Q' : `BT /F1 ${text.length > 1000 ? '0.001' : '12'} Tf 1 0 0 1 20 700 Tm (${multilingual ? 'A'.repeat(text.length) : escaped}) Tj ET`;
    const content = stream(brokenPage && index === pages.length - 1 ? '/MissingState gs' : commands);
    kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${font} 0 R >> ${picture ? `/XObject << /Im1 ${picture} 0 R >>` : ''} >> /Contents ${content} 0 R >>`));
  }
  const encryption = password ? add(`<< /Filter /Standard /V 1 /R 2 /Length 40 /O <${owner.toString('hex')}> /U <${rc4(key, padding).toString('hex')}> /P -4 >>`) : null;
  objects[0] = Buffer.from(`<< /Type /Catalog /Pages 2 0 R ${actions ? '/OpenAction << /S /JavaScript /JS (throw new Error\\(\\)) >> /AA << /WC << /S /URI /URI (https://example.invalid/private) >> >>' : ''} >>`);
  objects[1] = Buffer.from(`<< /Type /Pages /Count ${kids.length} /Kids [${kids.map(n => `${n} 0 R`).join(' ')}] >>`);
  const chunks = [Buffer.from('%PDF-1.7\n')], offsets = [0];
  let length = chunks[0].length;
  for (const [index, object] of objects.entries()) {
    offsets.push(length);
    const chunk = Buffer.concat([Buffer.from(`${index + 1} 0 obj\n`), object, Buffer.from('\nendobj\n')]);
    chunks.push(chunk); length += chunk.length;
  }
  chunks.push(Buffer.from(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map(n => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R ${encryption ? `/Encrypt ${encryption} 0 R /ID [<${id.toString('hex')}> <${id.toString('hex')}>]` : ''} >>\nstartxref\n${length}\n%%EOF\n`));
  return new Uint8Array(Buffer.concat(chunks));
}
