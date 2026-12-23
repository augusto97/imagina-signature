/**
 * The small Markdown the pages of the help are written in.
 *
 *   ## Title {#id}        section            1. step / - item    lists; what belongs to an
 *   ### Title             smaller title                          item goes three spaces in
 *   > text                note               ? Question          its answer goes three spaces in
 *   ! text                warning            | a | b |           table, the first row is the header
 *   + text                result             ![team](alt text)   screenshot docs/assets/<lang>/team.webp;
 *   <tag …                HTML, untouched                        several in a line go side by side
 *
 *   **Save**              a label of the plugin, exactly as it is on screen (checked by docs:check)
 *   __Save__              a label of another program: Gmail, Outlook, WordPress…
 *   *text*  `code`  [text](page#id)  [[page]]  [text](https://…)
 */

/** Pixel size of a WebP file, whatever its flavour. */
export function webpSize(file) {
  const kind = file.toString('latin1', 12, 16);
  if (kind === 'VP8X') return [1 + file.readUIntLE(24, 3), 1 + file.readUIntLE(27, 3)];
  if (kind === 'VP8L') {
    const bits = file.readUInt32LE(21);
    return [1 + (bits & 0x3fff), 1 + ((bits >> 14) & 0x3fff)];
  }
  return [file.readUInt16LE(26) & 0x3fff, file.readUInt16LE(28) & 0x3fff];
}

const attr = (text) => text.replace(/&(?!\w+;)/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** @param page {{ title: (name: string) => string, text: object, image: (name: string) => { src: string, width: number, height: number } }} */
export function render(source, page) {
  const inline = (text) => {
    const code = [];
    return text
      .replace(/`([^`]+)`/g, (_, value) => `\u0000${code.push(value) - 1}\u0000`)
      .replace(/&(?!#?\w+;)/g, '&amp;')
      .replace(/\*\*(.+?)\*\*/g, '<b class="ui">$1</b>')
      .replace(/__(.+?)__/g, '<b>$1</b>')
      .replace(/\*([^*\s][^*]*)\*/g, '<strong>$1</strong>')
      .replace(/\[\[([\w-]+)\]\]/g, (_, name) => `<a href="${name}.html">${page.title(name)}</a>`)
      .replace(/\[([^\]]+)\]\((https:[^)]+)\)/g, '<a class="out" href="$2" target="_blank" rel="noopener">$1</a>')
      .replace(/\[([^\]]+)\]\(([\w-]*)(#[\w-]+)?\)/g, (_, label, name, id = '') => `<a href="${name ? `${name}.html` : ''}${id}">${label}</a>`)
      .replace(/ (→|·) /g, '&nbsp;$1 ')
      .replace(/\u0000(\d+)\u0000/g, (_, index) => `<code>${attr(code[index])}</code>`);
  };

  const shots = (line) => {
    const list = [...line.matchAll(/!\[([\w-]+)\]\(([^)]+)\)/g)].map(([, name, alt]) => {
      const { src, width, height } = page.image(name);
      const phone = name.endsWith('-phone') ? ' class="phone"' : ` data-zoom="${page.text.zoom}"`;
      return `<a${phone} href="${src}"><img src="${src}" width="${width}" height="${height}" alt="${attr(alt)}"></a>`;
    });
    return `<figure${list.length > 1 ? ' class="row"' : ''}>${list.join('')}</figure>`;
  };

  /** A list item: just its text, or blocks when there is more than a paragraph. */
  const item = (lines) => {
    const html = blocks(lines);
    const single = html.match(/^<p>((?:(?!<\/?p>).)*)<\/p>$/s);
    return single ? single[1] : html;
  };

  const box = (kind, lines) => `<div class="box ${kind}"><p><strong>${page.text[kind]}</strong> ${inline(lines.join(' '))}</p></div>`;

  const blocks = (lines) => {
    const out = [];
    let at = 0;
    const while_ = (test) => {
      const taken = [];
      while (at < lines.length && test(lines[at])) taken.push(lines[at++]);
      return taken;
    };
    const items = (marker) => {
      const list = [];
      while (at < lines.length && marker.test(lines[at])) {
        const first = lines[at++].replace(marker, '');
        const rest = while_((line) => line === '' || line.startsWith('   ')).map((line) => line.slice(3));
        list.push([first, ...rest]);
      }
      return list;
    };
    while (at < lines.length) {
      const line = lines[at];
      let found;
      if (line === '') at += 1;
      else if ((found = line.match(/^(##+) (.+?)(?: \{#([\w-]+)\})?$/))) {
        at += 1;
        out.push(`<h${found[1].length}${found[3] ? ` id="${found[3]}"` : ''}>${inline(found[2])}</h${found[1].length}>`);
      } else if (/^\d+\. /.test(line)) out.push(`<ol class="steps">${items(/^\d+\. /).map((lines_) => `<li>${item(lines_)}</li>`).join('\n')}</ol>`);
      else if (/^- /.test(line)) out.push(`<ul>${items(/^- /).map((lines_) => `<li>${item(lines_)}</li>`).join('\n')}</ul>`);
      else if (/^\? /.test(line)) {
        for (const [question, ...answer] of items(/^\? /)) out.push(`<details><summary>${inline(question)}</summary>\n${blocks(answer)}\n</details>`);
      } else if (/^> /.test(line)) out.push(box('note', while_((l) => /^> /.test(l)).map((l) => l.slice(2))));
      else if (/^! /.test(line)) out.push(box('warning', while_((l) => /^! /.test(l)).map((l) => l.slice(2))));
      else if (/^\+ /.test(line)) out.push(box('result', while_((l) => /^\+ /.test(l)).map((l) => l.slice(2))));
      else if (/^!\[/.test(line)) {
        at += 1;
        out.push(shots(line));
      } else if (/^\|/.test(line)) {
        const [head, ...rows] = while_((l) => /^\|/.test(l)).map((l) => l.slice(1, -1).split('|').map((cell) => inline(cell.trim())));
        const body = rows.map(([first, ...cells]) => `<tr><th scope="row">${first}</th>${cells.map((cell, i) => `<td data-label="${attr(head[i + 1].replace(/<[^>]+>/g, ''))}">${cell}</td>`).join('')}</tr>`);
        out.push(`<table><thead><tr>${head.map((cell) => (cell ? `<th scope="col">${cell}</th>` : '<td></td>')).join('')}</tr></thead>\n<tbody>${body.join('\n')}</tbody></table>`);
      } else if (line.startsWith('<')) out.push(while_((l) => l !== '').join('\n'));
      else out.push(`<p>${inline(while_((l) => l !== '' && !/^(\d+\. |- |\? |> |! |\+ |\||!\[|#)/.test(l)).join(' '))}</p>`);
    }
    return out.join('\n');
  };

  return blocks(source.replace(/\r/g, '').split('\n').map((line) => line.trimEnd()));
}

/** `key: value` lines between two `---`, and the rest. */
export function frontMatter(source) {
  const [, head, body] = source.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  return { ...Object.fromEntries(head.split('\n').map((line) => [line.slice(0, line.indexOf(':')), line.slice(line.indexOf(':') + 1).trim()])), body };
}
