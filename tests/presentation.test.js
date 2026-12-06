'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { test } = require('node:test');
const { pathToFileURL } = require('node:url');

const browser = process.env.MD2H_BROWSER || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const source = [
  '# ![](avatar.svg) Plan', '* Pilot with one team', '* Gather feedback', '* Expand to all teams',
  '', '/Source: project brief/', '', '````notes', '**Ask about timing.**', '', '- First point', '- Second point', '',
  '```html', '<b>Show the source</b>', '```', '````', '',
  '---', '|:---|:---:|', '| * One | Two |', '| * Three ||', '', '//Left/', '/Right//', '//Centered//',
  '', '```notes', 'Discuss both columns.', '```', '',
  '# Details', '|:---|---:|', '| A | B |', '| C |  |', '',
  '```html', '<b>Original HTML</b>', '```', '',
  '```text', 'x < y && "ok"', '```', '',
  '```mermaid', 'graph TD', 'A --> B', '```',
].join('\n');

function render(directory, args) {
  const input = path.join(directory, 'input.md');
  const output = path.join(directory, 'output.html');
  fs.writeFileSync(path.join(directory, 'avatar.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72"></svg>');
  fs.writeFileSync(input, source);
  execFileSync(process.execPath, [path.join(__dirname, '..', 'markdown-to-html.js'), input, output, ...args]);
  return fs.readFileSync(output, 'utf8');
}

test('columns, private notes, raw HTML and original copy sources', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'md2h-format-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const mode of [[], ['--slides'], ['--speaker-notes']]) {
    const html = render(dir, mode);
    assert.ok(html.includes('<b>Original HTML</b>'));
    assert.ok(html.includes('data-source="x &lt; y &amp;&amp; &quot;ok&quot;"'));
    assert.ok(html.includes('data-source="graph TD\nA --&gt; B"'));
    assert.equal(html.includes('Ask about timing.'), mode.includes('--speaker-notes'));
    if (mode.length) {
      assert.ok(html.includes('grid-row:1 / span 2;text-align:center'));
      assert.ok(html.includes('grid-row:2 / span 1;text-align:right"></div>'));
      for (const [alignment, text] of [['left', 'Left'], ['right', 'Right'], ['center', 'Centered']]) {
        assert.ok(html.includes('<div class="slide-footer-' + alignment + '">' + text + '</div>'));
      }
      assert.ok(html.includes('<footer class="slide-footer"><div class="slide-footer-left">Source: project brief</div></footer>'));
    }
  }
});

test('presentation fits text and footer, updates notes, and copies original source', { skip: !fs.existsSync(browser) }, t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'md2h-present-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const html = render(dir, ['--speaker-notes'])
    .replace(/<link\b[^>]*>/g, '')
    .replace(/<script\b[^>]*src=[^>]*><\/script>/g, '')
    .replace(/<script type="module">[\s\S]*?<\/script>/g, '');
  const file = path.join(dir, 'offline.html');
  fs.writeFileSync(file, html.replace('<head>', `<head><script>
    window.onerror = message => { document.body.dataset.testError = message; };
    let notesDoc;
    let openAttempts = 0;
    let closed = false;
    Object.defineProperty(window, 'documentPictureInPicture', { value: undefined });
    window.open = () => {
      if (++openAttempts === 1) return null;
      const frame = document.createElement('iframe');
      frame.style.width = '850px';
      document.body.append(frame);
      notesDoc = frame.contentDocument;
      return { document: notesDoc, focus() {}, get closed() { return closed; }, addEventListener() {} };
    };
  </script>`).replace('</body>', `<script>
    const first = slideElements[0];
    const list = first.querySelector('ul');
    const footer = first.querySelector('footer');
    const bodyFont = parseFloat(getComputedStyle(list).fontSize);
    const footerFont = parseFloat(getComputedStyle(footer).fontSize);
    const content = first.querySelector('.slide-content');
    const paddedBottom = content.clientHeight - parseFloat(getComputedStyle(content).paddingBottom);
    const autoAttempted = openAttempts === 1 && !document.getElementById('show-notes');
    document.body.click();
    const mainCue = first.querySelector('.slide-subslide-cue-main');
    mainCue.style.transition = 'none';
    deck.classList.add('is-navigation-idle');
    const mainCueFades = getComputedStyle(mainCue).opacity === '0';
    deck.classList.remove('is-navigation-idle');
    const controls = notesDoc.querySelector('.notes-controls');
    const below = notesDoc.querySelector('.notes-below');
    const next = notesDoc.querySelector('.notes-next');
    const opened = notesDoc.querySelector('.notes-content strong').textContent === 'Ask about timing.'
      && notesDoc.querySelectorAll('.notes-content li').length === 2
      && notesDoc.querySelector('.notes-content code').textContent === '<b>Show the source</b>'
      && !notesDoc.querySelector('.notes-content b');
    const previewOrder = below.querySelector('.slide-columns') && next.querySelector('h1').textContent === 'Details';
    const pressEscape = () => notesDoc.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    const startsHidden = controls.hidden;
    pressEscape();
    const escapeShows = !controls.hidden;
    pressEscape();
    const escapeHides = controls.hidden;
    goToSlide(0, 1);
    const navigationShows = !controls.hidden;
    const updated = notesDoc.querySelector('.notes-content').textContent.includes('Discuss both columns.');
    const emptyBelow = !below.hidden && !below.firstElementChild && below.clientWidth === next.clientWidth;
    const splitWidth = next.clientWidth;
    const belowToggle = controls.querySelector('[name=below]');
    belowToggle.click();
    const nextExpands = below.hidden && next.clientWidth > splitWidth;
    belowToggle.click();
    controls.querySelector('[name=next]').click();
    const belowExpands = next.hidden && below.clientWidth > splitWidth;
    const alignments = Array.from(slideElements[1].querySelectorAll('footer div'), item => getComputedStyle(item).textAlign);
    closed = true;
    document.body.click();
    const stayedClosed = openAttempts === 2;
    let copied;
    document.execCommand = command => {
      if (command !== 'copy') return false;
      const clipboardData = new DataTransfer();
      const event = new ClipboardEvent('copy', {clipboardData, cancelable: true});
      document.dispatchEvent(event);
      copied = clipboardData.getData('text/plain');
      return event.defaultPrevented;
    };
    const toast = document.querySelector('.copy-toast');
    const codeButton = document.querySelector('.code-block .copy-code');
    codeButton.click();
    const codeToast = toast.textContent;
    const codeSource = copied;
    document.querySelector('.diagram-container .copy-code svg').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const diagramToast = toast.textContent;
    document.execCommand = () => { throw Error('Copy denied'); };
    codeButton.click();
    const failureToast = toast.textContent;
    const laterCopy = new ClipboardEvent('copy', {clipboardData: new DataTransfer(), cancelable: true});
    document.dispatchEvent(laterCopy);
    const copyReleased = !laterCopy.defaultPrevented && getComputedStyle(toast).pointerEvents === 'none';
    const report = {
      codeToast, diagramToast, failureToast, codeSource, copyReleased,
      bodyFont, footerFont, paddedBottom, footerBottom: footer.offsetTop + footer.offsetHeight,
      fits: list.offsetTop + list.offsetHeight <= footer.offsetTop,
      opened, updated, copied, previewOrder: Boolean(previewOrder), startsHidden, escapeShows, escapeHides,
      navigationShows, emptyBelow, nextExpands, belowExpands, stayedClosed, autoAttempted, mainCueFades, alignments
    };
    const result = document.createElement('pre');
    result.id = 'presentation-result';
    result.textContent = JSON.stringify(report);
    document.body.append(result);
  </script></body>`));
  const dom = execFileSync(browser, ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--window-size=1280,800', '--user-data-dir=' + path.join(dir, 'profile'), '--dump-dom', pathToFileURL(file).href],
  { encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'] });
  const match = dom.match(/<pre id="presentation-result">([^<]+)<\/pre>/);
  assert.ok(match, dom.match(/data-test-error="[^"]+"/)?.[0] || 'Browser did not report presentation results');
  const result = JSON.parse(match[1].replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&'));
  assert.ok(result.bodyFont >= 36, JSON.stringify(result));
  assert.ok(Math.abs(result.footerFont / result.bodyFont - 0.5) < 0.05);
  assert.ok(Math.abs(result.footerBottom - result.paddedBottom) < 2);
  for (const check of ['fits', 'opened', 'updated', 'previewOrder', 'startsHidden', 'escapeShows', 'escapeHides',
    'navigationShows', 'emptyBelow', 'nextExpands', 'belowExpands', 'stayedClosed', 'autoAttempted', 'mainCueFades']) {
    assert.equal(result[check], true, check);
  }
  assert.deepEqual(result.alignments, ['left', 'right', 'center']);
  assert.equal(result.codeToast, 'Code Block Copied!');
  assert.equal(result.diagramToast, 'Diagram Copied!');
  assert.equal(result.failureToast, 'Copy failed.');
  assert.equal(result.copyReleased, true);
  assert.equal(result.codeSource, 'x < y && "ok"');
  assert.equal(result.copied, 'graph TD\nA --> B');
});
