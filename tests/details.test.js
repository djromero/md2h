'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');

const browser = process.env.MD2H_BROWSER || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

for (const mode of [[], ['--slides']]) {
  test(`GitHub details render collapsed in ${mode.length ? 'slides' : 'documents'}`, () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'md2h-details-'));
    try {
      const input = path.join(directory, 'input.md');
      const output = path.join(directory, 'output.html');
      fs.writeFileSync(input, [
        '# Example',
        'Before the section.',
        '<details open>',
        '<summary>',
        'More **information**',
        '</summary>',
        '',
        'Some **formatted** text and a literal `</details>`.',
        '',
        '- A list item',
        '',
        '```html',
        '</details>',
        '<details>',
        '```',
        '',
        '<details><summary>Nested</summary>Nested body.</details>',
        '',
        '```mermaid',
        'graph TD',
        'A --> B',
        '```',
        '</details>After the section.',
        '',
        '<details>Default title.</details>',
        '',
        '<details><summary>Unclosed</summary>',
        'Still visible.',
      ].join('\n'));

      const result = spawnSync(process.execPath, [path.join(__dirname, '..', 'markdown-to-html.js'), input, output, ...mode], { encoding: 'utf8' });
      assert.equal(result.status, 0, result.stderr);
      const html = fs.readFileSync(output, 'utf8');
      const body = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)[1];
      assert.equal((body.match(/<details class="expand-block">/g) || []).length, 3);
      assert.ok(!/<details\b[^>]*\bopen\b/.test(body), 'All sections start collapsed');
      for (const expected of [
        '<p>Before the section.</p>',
        '<span>More <strong>information</strong></span></summary>',
        '<p>Some <strong>formatted</strong> text and a literal <code>&lt;/details&gt;</code>.</p>',
        '<li>A list item</li>',
        '<pre><code class="language-html">&lt;/details&gt;\n&lt;details&gt;</code></pre>',
        '<span>Nested</span></summary>',
        '<div class="expand-content"><p>Nested body.</p></div>',
        '<p>After the section.</p>',
        '<span>Details</span></summary>',
        '<p>Default title.</p>',
        '&lt;details&gt;&lt;summary&gt;Unclosed&lt;/summary&gt;',
        'Still visible.',
      ]) assert.ok(body.includes(expected), `Missing ${expected}`);
      assert.ok(html.includes('import mermaid'), 'Diagrams inside details enable Mermaid');
      assert.ok(body.indexOf('<span>Nested</span>') < body.indexOf('graph TD'));
      assert.ok(body.indexOf('graph TD') < body.indexOf('</details>\n<p>After the section.</p>'));
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });
}

test('clicking a summary opens and closes its content', { skip: !fs.existsSync(browser) }, () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'md2h-details-browser-'));
  try {
    const input = path.join(directory, 'input.md');
    const output = path.join(directory, 'output.html');
    fs.writeFileSync(input, '<details>\n<summary>Toggle</summary>\n\nHidden content.\n</details>');
    const render = spawnSync(process.execPath, [path.join(__dirname, '..', 'markdown-to-html.js'), input, output], { encoding: 'utf8' });
    assert.equal(render.status, 0, render.stderr);
    const html = fs.readFileSync(output, 'utf8')
      .replace(/<link\b[^>]*>/g, '')
      .replace(/<script\b[^>]*src=[^>]*><\/script>/g, '');
    fs.writeFileSync(output, html.replace('</body>', `<script>
      const details = document.querySelector('.expand-block');
      const summary = details.querySelector('summary');
      const content = details.querySelector('.expand-content p');
      const states = [];
      function recordState() {
        states.push({ open: details.open, visible: content.checkVisibility() });
      }
      recordState();
      summary.click();
      recordState();
      summary.click();
      recordState();
      const result = document.createElement('pre');
      result.id = 'details-test-results';
      result.textContent = JSON.stringify(states);
      document.body.append(result);
    </script></body>`));
    const run = spawnSync(browser, ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
      '--user-data-dir=' + path.join(directory, 'profile'), '--dump-dom', 'file://' + output],
    { encoding: 'utf8', timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
    assert.equal(run.status, 0, run.stderr);
    const match = run.stdout.match(/<pre id="details-test-results">([^<]+)<\/pre>/);
    assert.ok(match, 'Browser did not report toggle results');
    assert.deepEqual(JSON.parse(match[1]), [
      { open: false, visible: false },
      { open: true, visible: true },
      { open: false, visible: false },
    ]);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
