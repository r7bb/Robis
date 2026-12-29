import { PROOF_KEYS_PATH } from '@robis/shared';
import { escapeHtml as e, page } from './html.ts';
import { YEARBOOK_CHECK_FUNCTIONS } from './verify.ts';

/**
 * verify.html (X4): opened from the yearbook's folder with no network, it
 * checks the folder the reader chooses (or drops) with the very functions
 * in verify.ts, written into its script. Browsers do not let a page opened
 * from a file read the files beside it, so the reader hands them over.
 * Everything it shows is set as text, never as HTML.
 */

/** What the page does with the report: plain DOM, no libraries. */
const WIRING = `
(function () {
  if (typeof document === 'undefined') return;
  var out = document.getElementById('result');
  var drop = document.getElementById('drop');
  function say(text, kind) {
    var p = document.createElement('p');
    p.textContent = text;
    if (kind) p.className = kind;
    out.appendChild(p);
  }
  function list(title, paths) {
    if (!paths.length) return;
    say(title);
    var ul = document.createElement('ul');
    paths.forEach(function (path) {
      var li = document.createElement('li');
      li.textContent = path;
      ul.appendChild(li);
    });
    out.appendChild(ul);
  }
  var SIGNATURE = {
    valid: 'The signature over the list holds for key ',
    invalid: 'The signature does not hold: the list was changed, or signed with another key than the one named.',
    unsupported: 'This browser cannot check Ed25519 signatures, so the signature was not checked. A recent Chrome, Edge, Firefox or Safari can, or check it by hand as README.txt says.',
    unsigned: 'This yearbook carries no signature: it was made while no signing key was set, so nothing here shows where it came from.',
    unreadable: 'signature.json is missing or cannot be read.'
  };
  function show(report) {
    out.textContent = '';
    if (report.problem === 'no-manifest') {
      say('Failed. There is no manifest.json in what you chose. Choose the yearbook’s own folder.', 'bad');
      return;
    }
    if (report.problem === 'bad-manifest') {
      say('Failed. manifest.json is not a yearbook’s list of files.', 'bad');
      return;
    }
    if (report.outcome === 'passed') say('Passed. Every file matches the signed list.', 'good');
    else if (report.outcome === 'files-only') say('The files match their list, but the signature was not checked.', 'good');
    else say('Failed. This is not the yearbook as it was made.', 'bad');
    say(report.matched + ' files match their SHA-256.');
    say(report.signature === 'valid' ? SIGNATURE.valid + report.keyId + '.' : SIGNATURE[report.signature]);
    list('Changed since it was made:', report.changed);
    list('Listed but missing:', report.missing);
    list('Not on the list:', report.extra);
  }
  function readEntry(entry, prefix) {
    if (entry.isFile) {
      return new Promise(function (resolve, reject) {
        entry.file(function (file) { resolve([{ path: prefix + entry.name, file: file }]); }, reject);
      });
    }
    var reader = entry.createReader();
    var found = [];
    return new Promise(function (resolve, reject) {
      function more() {
        reader.readEntries(function (batch) {
          if (!batch.length) {
            Promise.all(found).then(function (lists) { resolve([].concat.apply([], lists)); }, reject);
            return;
          }
          batch.forEach(function (child) { found.push(readEntry(child, prefix + entry.name + '/')); });
          more();
        }, reject);
      }
      more();
    });
  }
  function check(picked) {
    out.textContent = '';
    if (!window.crypto || !window.crypto.subtle) {
      say('This browser gives pages opened from a file no way to work out hashes, so nothing could be checked.', 'bad');
      return;
    }
    say('Checking…');
    Promise.all(picked.map(function (item) {
      return item.file.arrayBuffer().then(function (buffer) {
        return { path: item.path, bytes: new Uint8Array(buffer) };
      });
    }))
      .then(function (files) { return verifyYearbook(files, window.crypto.subtle); })
      .then(show, function () { out.textContent = ''; say('Failed. The files could not be read.', 'bad'); });
  }
  function fromInput(input) {
    return Array.prototype.map.call(input.files, function (file) {
      return { path: file.webkitRelativePath || file.name, file: file };
    });
  }
  ['folder', 'files'].forEach(function (id) {
    var input = document.getElementById(id);
    input.addEventListener('change', function () { check(fromInput(input)); });
  });
  drop.addEventListener('dragover', function (event) { event.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', function () { drop.classList.remove('over'); });
  drop.addEventListener('drop', function (event) {
    event.preventDefault();
    drop.classList.remove('over');
    var entries = Array.prototype.map.call(event.dataTransfer.items, function (item) {
      return item.webkitGetAsEntry && item.webkitGetAsEntry();
    }).filter(Boolean);
    Promise.all(entries.map(function (entry) { return readEntry(entry, ''); }))
      .then(function (lists) { check([].concat.apply([], lists)); });
  });
})();
`;

/** The page's one script: the check itself, then the wiring. */
function verifyScript(): string {
  return `\n${YEARBOOK_CHECK_FUNCTIONS.map(String).join('\n\n')}\n${WIRING}`;
}

/** verify.html for a yearbook made for `workspace` by the site at `issuer`. */
export function verifyPage(workspace: string, issuer: string): string {
  const keys = `${issuer}${PROOF_KEYS_PATH}`;
  const body = `<label for="folder">Choose the yearbook’s folder</label>
<input id="folder" type="file" webkitdirectory multiple>
<label for="files">Or choose every file in it</label>
<input id="files" type="file" multiple>
<div id="drop" class="drop">Or drop the folder here</div>
<div id="result" role="status" aria-live="polite"></div>
<h2>What is checked</h2>
<ul>
<li>Each file’s SHA-256 against the list in manifest.json, so a changed, missing or added file fails.</li>
<li>The Ed25519 signature in signature.json over manifest.json’s exact bytes, where this browser can check Ed25519.</li>
<li>That the key id signature.json names is the one its public key gives.</li>
</ul>
<h2>What is not</h2>
<p>A yearbook carries its own public key, so this page shows the files are as they were signed, not who signed them. To know the key is the site’s, compare the key id shown above with the list at <code>${e(keys)}</code>, from any computer. Nothing here is sent anywhere: the files are read in this browser.</p>`;
  return page({
    workspace,
    title: 'Check this yearbook',
    lead: 'Choose this yearbook’s folder. Every file is checked on this computer, with no network.',
    body,
    script: verifyScript(),
  });
}
