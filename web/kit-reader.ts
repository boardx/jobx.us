// Render only the formatting used in the closed exercise catalogue. No active Markdown, URLs, embeds or raw HTML.
import { escapeHtml as esc } from '../src/types'
const inline = (s: string) =>
  esc(s)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
export function paper(body: string) {
  const lines = body.split('\n')
  const handout = body.startsWith('## Candidate handout')
  const result: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim()
    if (!line) continue
    if (line.startsWith('```')) {
      const code = []
      while (++i < lines.length && !lines[i].startsWith('```')) code.push(lines[i])
      result.push('<pre><code>' + esc(code.join('\n')) + '</code></pre>')
    } else if (line.startsWith('|')) {
      const rows = [line]
      if (handout) result.push('<h2 class="kp-next">Case file</h2>')
      while (lines[i + 1]?.startsWith('|')) rows.push(lines[++i])
      const cells = (line: string, tag: string) =>
        '<tr>' +
        line
          .slice(1, -1)
          .split('|')
          .map((v) => '<' + tag + '>' + inline(v.trim()) + '</' + tag + '>')
          .join('') +
        '</tr>'
      result.push(
        '<div class="kp-scroll"><table><thead>' +
          cells(rows[0], 'th') +
          '</thead><tbody>' +
          rows
            .slice(2)
            .map((r) => cells(r, 'td'))
            .join('') +
          '</tbody></table></div>',
      )
    } else if (line.startsWith('## ')) result.push('<h1>' + inline(line.slice(3)) + '</h1>')
    else if (line.startsWith('### ')) {
      const br = /^### (Worked example for |Human review rubric|Offline verification)/.test(line)
      result.push((br ? '<h2 class="kp-next">' : '<h2>') + inline(line.slice(4)) + '</h2>')
    } else if (line.startsWith('- ')) {
      const items = [line]
      while (lines[i + 1]?.startsWith('- ')) items.push(lines[++i])
      result.push('<ul>' + items.map((v) => '<li>' + inline(v.slice(2)) + '</li>').join('') + '</ul>')
    } else if (/^\d+\. /.test(line)) {
      const items = [line]
      while (/^\d+\. /.test(lines[i + 1] || '')) items.push(lines[++i])
      result.push(
        '<ol>' + items.map((v) => '<li>' + inline(v.replace(/^\d+\. /, '')) + '</li>').join('') + '</ol>',
      )
    } else {
      result.push('<p>' + inline(line) + '</p>')
      if (line.startsWith('**Review note to copy')) result.push('<div class="kp-notes"></div>')
    }
  }
  if (handout)
    result.push(
      '<section class="kp-log"><h2>Decision log</h2><table><thead><tr><th>Case</th><th>Old outcome</th><th>Your decision</th><th>Supporting rule or evidence</th></tr></thead><tbody>' +
        Array.from(
          { length: 12 },
          (_, i) =>
            '<tr><th scope="row">' + String(i + 1).padStart(2, '0') + '</th><td></td><td></td><td></td></tr>',
        ).join('') +
        '</tbody></table></section>',
    )
  return result.join('')
}
export function openPaper(content: string, privateCopy: boolean) {
  // Only one document goes into a fresh window. A printed page must not carry a private URL in its header.
  const previous = location.href
  const state = history.state
  let viewer: Window | null
  // An initial blank document can inherit the opener's complete base URL, including its fragment.
  history.replaceState(state, '', '/kit')
  try {
    viewer = window.open('', '_blank')
  } finally {
    history.replaceState(state, '', previous)
  }
  if (!viewer) throw Error('Allow pop-ups for JobX, or use the Markdown download.')
  viewer.opener = null
  const doc = viewer.document
  doc.title = privateCopy ? 'JobX – Interviewer guide (private)' : 'JobX – Candidate handout'
  doc.documentElement.lang = 'en'
  const css = doc.createElement('link')
  css.rel = 'stylesheet'
  css.href = location.origin + '/style.css'
  const meta = doc.createElement('meta')
  meta.name = 'viewport'
  meta.content = 'width=device-width,initial-scale=1'
  doc.head.append(meta)
  // In Chromium the initial blank window can drop an external stylesheet request.
  // Reuse the loaded, same-origin rules synchronously, in the reader's own realm.
  const source = Array.from(document.styleSheets).find((s) => s.href === css.href)
  if (source && 'adoptedStyleSheets' in doc && 'replaceSync' in CSSStyleSheet.prototype) {
    const Sheet = (viewer as Window & typeof globalThis).CSSStyleSheet
    const sheet = new Sheet()
    // Printed copies must work offline. A blank window cannot reliably fetch web fonts.
    const rules = Array.from(source.cssRules).filter((rule) => rule.type !== CSSRule.FONT_FACE_RULE)
    const label = privateCopy ? 'PRIVATE   /   INTERVIEW TEAM' : 'CANDIDATE COPY'
    const margin =
      '@page { margin: 15mm 16mm; @bottom-left { content: "JobX   /   ' +
      label +
      '"; font: 8pt system-ui; color: #425675 } @bottom-right { content: counter(page) "   /   " counter(pages); font: 8pt system-ui; color: #425675 } }'
    sheet.replaceSync(rules.map((rule) => rule.cssText).join('\n') + '\n' + margin)
    doc.adoptedStyleSheets = [sheet]
  } else doc.head.append(css)
  doc.body.className = 'kp-window'
  doc.body.innerHTML =
    '<div class="kp-tools"><span>JobX &nbsp; / &nbsp; Interview kit</span><button class="btn" id="kit-print">Print or save PDF</button></div><article class="kit-paper"><div class="kp-head"><strong>JobX</strong><span>' +
    (privateCopy ? 'PRIVATE · INTERVIEW TEAM ONLY' : 'CANDIDATE COPY · 45 MIN') +
    '</span></div>' +
    paper(content) +
    '<div class="kp-foot">JobX &nbsp; / &nbsp; Synthetic interview exercise &nbsp; · &nbsp; ' +
    (privateCopy ? 'Keep private' : 'Candidate handout') +
    '</div></article>'
  doc.getElementById('kit-print')!.onclick = () => viewer.print()
}
