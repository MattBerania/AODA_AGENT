const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { scanAccessibility } = require('../dist/accessibility/scanner.js');
const { getRule } = require('../dist/accessibility/rules.js');
const { maskRazorDirectives } = require('../dist/accessibility/razor.js');
const uri = 'file:///demo/view.cshtml';
const scan = (source) => scanAccessibility(source, uri);

test('missing alternative produces one complete finding from catalog metadata', () => {
  const source = '<img src="logo.png">';
  const [issue] = scan(source);
  const rule = getRule('image-text-alternative');
  assert.equal(scan(source).length, 1);
  assert.deepEqual(issue, {
    id: JSON.stringify([uri, rule.id, 0, source.length]),
    ruleId: rule.id, title: rule.title,
    message: 'Image has no recognized text alternative. ' + rule.remediation,
    fileUri: uri,
    range: { startLine: 0, startCharacter: 0, endLine: 0, endCharacter: source.length },
    category: rule.category, severity: rule.severity, wcagCriteria: rule.wcagCriteria,
  });
});

for (const source of [
  '<img src="logo.png" alt="Ontario logo">',
  '<img src="divider.png" alt="">',
  '<img alt>',
  '<img src="logo.png" aria-label="Ontario logo">',
  '<span id="name">Logo</span><img aria-labelledby="name">',
  '<img aria-labelledby="runtime-reference">',
  '<img title="Ontario logo">',
  '<IMG ALT="Ontario logo" SRC="logo.png" />',
  '<img src="@Model.ImageUrl"\n     alt="@Model.ImageDescription">',
  "<img alt='@Model.ImageDescription'>",
  '<img aria-label="@Model.ImageDescription">',
]) {
  test(`recognizes alternative: ${source}`, () => assert.deepEqual(scan(source), []));
}

test('empty ARIA attributes do not supply a name', () => {
  assert.equal(scan('<img aria-label="  " aria-labelledby="">').length, 1);
});

test('a dynamic src alone does not provide alternative text', () => {
  assert.equal(scan('<img src="@Model.ImageUrl">').length, 1);
});

test('multiline tag ranges are zero-based and end-exclusive for LF, CRLF and CR', () => {
  for (const newline of ['\n', '\r\n', '\r']) {
    const [issue] = scan(`text${newline}  <img${newline} src="x">`);
    assert.deepEqual(issue.range, {
      startLine: 1, startCharacter: 2, endLine: 2, endCharacter: 9,
    });
  }
});

test('columns count UTF-16 code units, including emoji', () => {
  assert.deepEqual(scan('😀<img>')[0].range, {
    startLine: 0, startCharacter: 2, endLine: 0, endCharacter: 7,
  });
});

test('multiple findings are ordered, unique, deterministic and file-specific', () => {
  const source = '<img>\n<div><img src="b"></div><img alt="">';
  const findings = scan(source);
  assert.equal(findings.length, 2);
  assert.equal(new Set(findings.map((issue) => issue.id)).size, 2);
  assert.deepEqual(scan(source), findings);
  assert.notEqual(scanAccessibility(source, 'file:///other.html')[0].id, findings[0].id);
  assert.equal(findings[0].range.startLine, 0);
  assert.equal(findings[1].range.startLine, 1);
});

test('comments, scripts, styles and inert templates do not generate findings', () => {
  assert.deepEqual(scan(`<!-- <img> -->
    <script>const markup = '<img>';</script>
    <style>/* <img> */</style><template><img></template>`), []);
});

test('explicit hidden/decorative and server-processed elements are skipped', () => {
  for (const source of [
    '<img hidden>', '<div hidden><img></div>', '<img aria-hidden="true">',
    '<section aria-hidden="true"><img></section>',
    '<img role="presentation">', '<img role="none">',
    '<img asp-src-include="images/*">', '<img runat="server">',
    '<div runat="server"><img></div>',
  ]) assert.deepEqual(scan(source), [], source);
});

test('unsupported Razor skips the whole source instead of scanning C# as HTML', () => {
  for (const source of [
    '@Html.TextBoxFor(m => m.Name)',
    '@* <img> *@', '@{ var html = "<img>"; }',
    '<img @Model.Attributes>', '<img src="@(GetUrl())">',
    '<img src="@Url.Content("~/logo.png")">',
    '@if (Model.Show) { <img> }', '<img><img alt="@GetText()">',
    '<img src="prefix/@Model.ImageUrl">',
  ]) assert.deepEqual(scan(source), [], source);
});

test('malformed input is safe and does not report speculative findings', () => {
  for (const source of ['<img', '<img alt="', '<img src="x" src="y">', '<img <div>']) {
    assert.deepEqual(scan(source), [], source);
  }
  // Ordinary optional/missing container end tags can still be parsed safely.
  assert.equal(scan('<div><img>').length, 1);
});

test('empty source and pages without supported controls have no findings', () => {
  assert.deepEqual(scan(''), []);
  assert.deepEqual(scan('<p>Content</p>'), []);
});

for (const directive of [
  '@model ProductViewModel', '@model MyApp.Models.ProductViewModel',
  '@using MyApp.Models', '@using MyApp.Models;',
  '@inherits MyApp.BaseView', '@namespace MyApp.Views',
]) {
  test(`scans images after header directive: ${directive}`, () => {
    assert.equal(scan(`${directive}\n<img>`).length, 1);
    assert.deepEqual(scan(`${directive}\n<img alt="@Model.Description">`), []);
  });
}

test('masking preserves source length, line endings, image ranges and occurrence offsets', () => {
  for (const newline of ['\n', '\r\n', '\r']) {
    const lines = ['\uFEFF\t@model MyApp.Product', '', '  @using MyApp.Models', '  <img', ' src="@Model.ImageUrl">'];
    const source = lines.join(newline);
    const prepared = maskRazorDirectives(source);
    assert.equal(prepared.length, source.length);
    assert.equal(prepared, [
      ' '.repeat(lines[0].length), '', ' '.repeat(lines[2].length), lines[3], lines[4],
    ].join(newline));
    const [issue] = scan(source);
    assert.equal(scan(source).length, 1);
    assert.deepEqual(issue.range, {
      startLine: 3, startCharacter: 2, endLine: 4, endCharacter: lines[4].length,
    });
    assert.deepEqual(JSON.parse(issue.id), [uri, issue.ruleId, source.indexOf('<img'), source.length]);
  }
});

test('directives at EOF and blank input are handled without creating findings', () => {
  assert.equal(maskRazorDirectives('@model Product'), ' '.repeat('@model Product'.length));
  assert.deepEqual(scan('@using MyApp.Models'), []);
  assert.equal(maskRazorDirectives(''), '');
  assert.equal(maskRazorDirectives(' \r\n\t'), ' \r\n\t');
});

test('unsupported or ambiguous headers remain unmasked and cause safe skips', () => {
  for (const header of [
    '@using (var resource = CreateResource()) {',
    '@using var resource = CreateResource();', '@using Alias = MyApp.Models;',
    '@using static MyApp.Helpers', '@model List<Product>', '@inherits Base<Product>',
    '@model', '@model Product extra', '@Model Product',
    '@model Product <img>', '@model Product // comment',
    '@addTagHelper *, MyApp', '@inject Service Service',
  ]) {
    const source = `${header}\n<img>`;
    assert.equal(maskRazorDirectives(source), source, header);
    assert.deepEqual(scan(source), [], header);
  }
});

test('masking stops after markup or unsupported Razor begins', () => {
  for (const source of [
    '<div>\n@model Product\n</div><img>',
    '<img src="\n@using MyApp.Models\n">',
    '<script>\n@namespace MyApp.Views\n</script><img>',
    '<!--\n@model Product\n--><img>',
    '@{\n@using MyApp.Models\n}<img>',
  ]) {
    assert.equal(maskRazorDirectives(source), source);
    assert.deepEqual(scan(source), []);
  }
  assert.deepEqual(scan('@model Product\n@if (true) { <img> }'), []);
  assert.deepEqual(scan('@using MyApp.Models\n@addTagHelper *, MyApp\n<img>'), []);
});

test('header masking applies only to Razor file URIs', () => {
  const source = '@model Product\n<img>';
  assert.equal(scanAccessibility(source, 'file:///demo/page.html').length, 1);
  assert.equal(scanAccessibility(source, 'file:///demo/PAGE.CSHTML?version=1').length, 1);
});

test('empty button produces complete catalog metadata and its opening-tag range', () => {
  const source = '<button></button>';
  const rule = getRule('button-name');
  assert.deepEqual(scan(source), [{
    id: JSON.stringify([uri, rule.id, 0, 8]),
    ruleId: rule.id, title: rule.title,
    message: 'Button has no recognized accessible name. ' + rule.remediation,
    fileUri: uri,
    range: { startLine: 0, startCharacter: 0, endLine: 0, endCharacter: 8 },
    category: rule.category, severity: rule.severity, wcagCriteria: rule.wcagCriteria,
  }]);
});

for (const source of [
  '<button>Save</button>', '<button><span><strong>Save</strong></span></button>',
  '<button aria-label="Close"></button>', '<button aria-labelledby="runtime-label"></button>',
  '<button title="Close"></button>', '<button><img alt="Search"></button>',
  '<button><span aria-label="Search"></span></button>',
  '<button><img aria-label="Search" alt=""></button>',
  '<button aria-label="Close"><img alt=""></button>',
  '<button aria-label=" ">Save</button>', '<BUTTON>Save</BUTTON>',
  '<button><span role="presentation">Save</span></button>',
  '<button><span role="none">Save</span></button>',
]) {
  test(`recognizes a button naming mechanism: ${source}`, () => assert.deepEqual(scan(source), []));
}

for (const source of [
  '<button> \n\t </button>', '<button>&nbsp;</button>',
  '<button aria-label=" " aria-labelledby="" title=""></button>',
  '<button><img alt=""></button>', '<button><img alt="  "></button>',
  '<button><span hidden>Save</span></button>',
  '<button><span aria-hidden="true">Save</span></button>',
  '<button><!-- Save --></button>',
  '<button><script>Save</script><style>/* Save */</style></button>',
  '<button><template>Save</template></button>',
]) {
  test(`reports an unnamed button: ${source}`, () => {
    assert.deepEqual(scan(source).map((issue) => issue.ruleId), ['button-name']);
  });
}

test('hidden, server-generated and ambiguous button cases are skipped conservatively', () => {
  for (const source of [
    '<button hidden></button>', '<div aria-hidden="true"><button></button></div>',
    '<button runat="server"></button>', '<button asp-action="Save"></button>',
    '<button><span runat="server"></span></button>',
    '<button><my-icon></my-icon></button>', '<button><svg></svg></button>',
    '<button role="switch"></button>', '<button>',
    '<button hidden="@Model.Hidden"></button>',
    '<button><span hidden="@Model.Hidden">Save</span></button>',
    '<button aria-label="@Model.Name"></button>', '<button>@Model.ButtonText</button>',
    '<label for="save">Save</label><button id="save"></button>',
    '<label>Save<button></button></label>',
  ]) assert.deepEqual(scan(source), [], source);
});

test('image and button rules remain distinct for image-only buttons', () => {
  assert.deepEqual(scan('<button><img src="search.png"></button>').map((issue) => issue.ruleId),
    ['image-text-alternative']);
  assert.deepEqual(scan('<button aria-label="Search"><img></button>').map((issue) => issue.ruleId),
    ['image-text-alternative']);
});

test('mixed findings are source ordered with deterministic distinct IDs', () => {
  const source = '@model Product\r\n<button></button><img><button><img alt=""></button>';
  const issues = scan(source);
  assert.deepEqual(issues.map((issue) => issue.ruleId),
    ['button-name', 'image-text-alternative', 'button-name']);
  assert.equal(new Set(issues.map((issue) => issue.id)).size, 3);
  assert.deepEqual(scan(source), issues);
  assert.deepEqual(issues[0].range, { startLine: 1, startCharacter: 0, endLine: 1, endCharacter: 8 });
});

test('multiline button opening tags retain original ranges after Razor masking', () => {
  for (const newline of ['\n', '\r\n', '\r']) {
    const source = `@model Product${newline}  <button${newline} type="button"></button>`;
    assert.deepEqual(scan(source)[0].range,
      { startLine: 1, startCharacter: 2, endLine: 2, endCharacter: 15 });
  }
});

test('input buttons and non-native ARIA buttons remain outside this detector', () => {
  assert.deepEqual(scan('<input type="submit" value=""><div role="button"></div>'), []);
});

test('empty hyperlink returns complete link metadata and opening-tag range', () => {
  const source = '<a href="/help"></a>';
  const end = source.indexOf('>') + 1;
  const rule = getRule('link-name');
  assert.deepEqual(scan(source), [{
    id: JSON.stringify([uri, rule.id, 0, end]), ruleId: rule.id, title: rule.title,
    message: 'Link has no recognized accessible name. ' + rule.remediation,
    fileUri: uri,
    range: { startLine: 0, startCharacter: 0, endLine: 0, endCharacter: end },
    category: rule.category, severity: rule.severity, wcagCriteria: rule.wcagCriteria,
  }]);
});

for (const source of [
  '<a href="/help">Help</a>', '<a href="/help"><span><strong>Help</strong></span></a>',
  '<a href="/help" aria-label="Help"></a>', '<a href="/help" aria-labelledby="help-label"></a>',
  '<a href="/help" title="Help"></a>', '<a href="/help"><img alt="Help"></a>',
  '<a href="/help" aria-label="Help"><img alt=""></a>',
  '<a href="/help"><span role="presentation">Help</span></a>',
  '<a href="/help">Read more</a>', '<A HREF="/help">Help</A>',
  '<a href="@Model.HelpUrl">Help</a>',
]) {
  test(`recognizes hyperlink naming: ${source}`, () => assert.deepEqual(scan(source), []));
}

for (const source of [
  '<a href="/help"> \n\t </a>', '<a href="/help">&nbsp;</a>',
  '<a href="/help" aria-label=" " aria-labelledby="" title=""></a>',
  '<a href="/help"><img alt=""></a>',
  '<a href="/help"><span hidden>Help</span></a>',
  '<a href="/help"><span aria-hidden="true">Help</span></a>',
  '<a href="/help"><!-- Help --><script>Help</script><style>/* Help */</style><template>Help</template></a>',
  '<a href=""></a>', '<a href="#"></a>', '<a href></a>',
  '<a href="@Model.HelpUrl"></a>',
  '<label for="help">Help</label><a id="help" href="/help"></a>',
  '<label>Help<a href="/help"></a></label>',
]) {
  test(`reports unnamed hyperlink: ${source}`, () => {
    assert.deepEqual(scan(source).map((issue) => issue.ruleId), ['link-name']);
  });
}

test('anchors without href and non-native links are outside the hyperlink detector', () => {
  assert.deepEqual(scan('<a id="help"></a><a></a><div role="link"></div>'), []);
});

test('hidden, server-generated and ambiguous hyperlinks are skipped conservatively', () => {
  for (const source of [
    '<a href="/help" hidden></a>', '<div aria-hidden="true"><a href="/help"></a></div>',
    '<a href="/help" runat="server"></a>', '<a asp-action="Help"></a>',
    '<a href="/help" asp-action="Help"></a>',
    '<a href="/help"><span runat="server"></span></a>',
    '<a href="/help"><svg></svg></a>', '<a href="/help"><my-icon></my-icon></a>',
    '<a href="/help" role="button"></a>', '<a href="/help">',
    '<a href="/help" aria-label="@Model.Name"></a>', '<a href="/help">@Model.LinkText</a>',
    '<a href="@Url.Action("Help")"></a>',
  ]) assert.deepEqual(scan(source), [], source);
});

test('link and image findings remain independent for image-only hyperlinks', () => {
  assert.deepEqual(scan('<a href="/help" aria-label="Help"><img src="help.png"></a>')
    .map((issue) => issue.ruleId), ['image-text-alternative']);
  assert.deepEqual(scan('<a href="/help"><img src="help.png"></a>')
    .map((issue) => issue.ruleId), ['image-text-alternative']);
});

test('multiline hyperlink ranges and IDs retain original source positions after masking', () => {
  for (const newline of ['\n', '\r\n', '\r']) {
    const source = `@model Product${newline}  <a${newline} href="/help"></a>`;
    const [issue] = scan(source);
    assert.deepEqual(issue.range, { startLine: 1, startCharacter: 2, endLine: 2, endCharacter: 14 });
    assert.deepEqual(JSON.parse(issue.id), [uri, 'link-name', source.indexOf('<a'), source.indexOf('>') + 1]);
  }
});

test('all three detectors share stable finding generation and source ordering', () => {
  const source = '<a href="/help"></a><button></button><img><a href="#"></a>';
  const issues = scan(source);
  assert.deepEqual(issues.map((issue) => issue.ruleId),
    ['link-name', 'button-name', 'image-text-alternative', 'link-name']);
  assert.equal(new Set(issues.map((issue) => issue.id)).size, 4);
  assert.deepEqual(scan(source), issues);
  assert.notEqual(scanAccessibility(source, 'file:///other.html')[0].id, issues[0].id);
});

test('explicit html without lang returns complete language metadata and opening-tag range', () => {
  const rule = getRule('document-language');
  assert.deepEqual(scan('<html><body><main>Content</main></body></html>'), [{
    id: JSON.stringify([uri, rule.id, 0, 6]), ruleId: rule.id, title: rule.title,
    message: 'Explicit HTML element has no non-empty lang declaration. ' + rule.remediation,
    fileUri: uri,
    range: { startLine: 0, startCharacter: 0, endLine: 0, endCharacter: 6 },
    category: rule.category, severity: rule.severity, wcagCriteria: rule.wcagCriteria,
  }]);
});

for (const opening of ['<html>', '<html lang>', '<html lang="">', "<html lang='  '>", '<HTML LANG="">']) {
  test(`reports missing or blank HTML language: ${opening}`, () => {
    assert.deepEqual(scan(`${opening}<body><main>Content</main></body></html>`).map((issue) => issue.ruleId),
      ['document-language']);
  });
}

for (const opening of [
  '<html lang="en">', '<html lang="fr">', '<HTML LANG="en-CA">',
  "<html lang='fr-CA'>", '<html lang=" en ">', '<html lang="@Model.Language">',
]) {
  test(`recognizes declared or dynamic HTML language: ${opening}`, () => {
    assert.deepEqual(scan(`${opening}<body><main>Content</main></body></html>`), []);
  });
}

test('fragments and implicit html elements never receive a document-language finding', () => {
  for (const source of [
    '', '<h1>Product details</h1>', '@model ProductViewModel\n<h1>Product details</h1>',
    '<!doctype html><head><title>Example</title></head><body><main>Content</main></body>',
    '<!-- <html> --><p>Content</p>', '<script>const markup = "<html>";</script>',
    '<template><html></html></template>',
  ]) assert.deepEqual(scan(source), [], source);
});

test('document-language ranges and IDs preserve original positions after directives and doctype', () => {
  for (const newline of ['\n', '\r\n', '\r']) {
    const source = `@model Product${newline}<!doctype html>${newline}<html${newline} class="page">${newline}<body><main>Content</main></body></html>`;
    const [issue] = scan(source);
    assert.equal(scan(source).length, 1);
    assert.deepEqual(issue.range, { startLine: 2, startCharacter: 0, endLine: 3, endCharacter: 14 });
    const start = source.indexOf('<html');
    assert.deepEqual(JSON.parse(issue.id), [uri, 'document-language', start, source.indexOf('>', start) + 1]);
  }
});

test('unsupported Razor and malformed language markup continue to skip safely', () => {
  for (const source of [
    '<html lang="@GetLanguage()"><body>Content</body></html>',
    '@{ var language = GetLanguage(); }\n<html></html>',
    '<html lang="en" lang="fr"></html>', '<html lang="',
    '<html runat="server"><body>Content</body></html>',
  ]) assert.deepEqual(scan(source), [], source);
});

test('language checks do not claim to validate nonblank language tags', () => {
  assert.deepEqual(scan('<html lang="not_a_valid_language_tag"><body><main>Content</main></body></html>'), []);
});

test('language and element findings combine in source order without duplicates', () => {
  const source = '<!doctype html><html><body><a href="#"></a><button></button><img></body></html>';
  const findings = scan(source);
  assert.deepEqual(findings.map((issue) => issue.ruleId),
    ['document-language', 'landmark-main','link-name', 'button-name', 'image-text-alternative']);
  assert.equal(new Set(findings.map((issue) => issue.id)).size, findings.length);
  assert.deepEqual(scan(source), findings);
});

test('unnamed iframe returns complete catalog metadata and its opening-tag range', () => {
  const source = '<iframe src="/map"></iframe>';
  const end = source.indexOf('>') + 1;
  const rule = getRule('iframe-name');
  assert.deepEqual(scan(source), [{
    id: JSON.stringify([uri, rule.id, 0, end]), ruleId: rule.id, title: rule.title,
    message: 'Iframe has no recognized accessible name. ' + rule.remediation,
    fileUri: uri,
    range: { startLine: 0, startCharacter: 0, endLine: 0, endCharacter: end },
    category: rule.category, severity: rule.severity, wcagCriteria: rule.wcagCriteria,
  }]);
});

for (const source of [
  '<iframe src="/map" title="Office location map"></iframe>',
  '<iframe aria-label="Training video"></iframe>',
  '<iframe aria-labelledby="runtime-frame-label"></iframe>',
  '<iframe title="" aria-label="Help"></iframe>',
  '<IFRAME TITLE="Help"></IFRAME>',
  '<iframe title="@Model.FrameTitle"></iframe>',
  '<iframe aria-label="@Model.FrameLabel"></iframe>',
  '<iframe aria-labelledby="@Model.FrameLabelId"></iframe>',
]) {
  test(`recognizes iframe naming: ${source}`, () => assert.deepEqual(scan(source), []));
}

for (const source of [
  '<iframe></iframe>', '<iframe title></iframe>', '<iframe title=""></iframe>',
  '<iframe title=" \t " aria-label="" aria-labelledby=" "></iframe>',
  '<iframe src="/help">Help content</iframe>',
  '<iframe name="help-frame" id="help"></iframe>',
  '<iframe src="@Model.FrameUrl"></iframe>',
  '<iframe srcdoc="<title>Help</title><img>"></iframe>',
]) {
  test(`reports unnamed iframe: ${source}`, () => {
    assert.deepEqual(scan(source).map((issue) => issue.ruleId), ['iframe-name']);
  });
}

test('hidden, server-generated and unsupported iframe cases are skipped safely', () => {
  for (const source of [
    '<iframe hidden></iframe>', '<iframe aria-hidden="true"></iframe>',
    '<div hidden><iframe></iframe></div>',
    '<div aria-hidden="true"><iframe></iframe></div>',
    '<iframe runat="server"></iframe>', '<iframe asp-frame="map"></iframe>',
    '<section runat="server"><iframe></iframe></section>',
    '<iframe role="none"></iframe>', '<iframe role="region"></iframe>',
    '<iframe aria-hidden="@Model.Hidden"></iframe>',
    '<iframe title="@GetTitle()"></iframe>', '<iframe src="@Url.Content("~/map")"></iframe>',
    '<iframe title="', '<iframe title="Map" title="Help"></iframe>', '<iframe>',
  ]) assert.deepEqual(scan(source).filter((issue) => issue.ruleId === 'iframe-name'), [], source);
});

test('comments, scripts and templates do not generate iframe findings', () => {
  assert.deepEqual(scan('<!-- <iframe></iframe> --><script>const frame = "<iframe></iframe>";</script>' +
    '<template><iframe></iframe></template>'), []);
});

test('iframe ranges and IDs retain original positions after directive masking', () => {
  for (const newline of ['\n', '\r\n', '\r']) {
    const lines = ['@model Product', '  <iframe', ' src="/map">Fallback</iframe>'];
    const source = lines.join(newline);
    const [issue] = scan(source);
    assert.equal(scan(source).length, 1);
    assert.deepEqual(issue.range, { startLine: 1, startCharacter: 2, endLine: 2, endCharacter: 12 });
    const start = source.indexOf('<iframe');
    assert.deepEqual(JSON.parse(issue.id), [uri, 'iframe-name', start, source.indexOf('>', start) + 1]);
  }
});

test('iframe findings combine with other rules in deterministic source order', () => {
  const source = '<!doctype html><html><body><iframe></iframe><button></button>' +
    '<a href="#"></a><img><iframe title="Map"></iframe><iframe></iframe></body></html>';
  const findings = scan(source);
  assert.deepEqual(findings.map((issue) => issue.ruleId), [
    'document-language', 'landmark-main', 'iframe-name', 'button-name', 'link-name',
    'image-text-alternative', 'iframe-name',
  ]);
  assert.equal(new Set(findings.map((issue) => issue.id)).size, findings.length);
  assert.deepEqual(scan(source), findings);
  assert.notEqual(scanAccessibility(source, 'file:///other.html')[1].id, findings[1].id);
});

test('unnamed field returns complete catalog metadata and opening-tag range', () => {
  const source = '<input id="name">';
  const rule = getRule('form-control-name');
  assert.deepEqual(scan(source), [{
    id: JSON.stringify([uri, rule.id, 0, source.length]), ruleId: rule.id, title: rule.title,
    message: 'Form control has no recognized label or naming attribute. ' + rule.remediation,
    fileUri: uri,
    range: { startLine: 0, startCharacter: 0, endLine: 0, endCharacter: source.length },
    category: rule.category, severity: rule.severity, wcagCriteria: rule.wcagCriteria,
  }]);
});

for (const source of [
  '<label for="name">Name</label><input id="name">',
  '<input id="name"><label for="name"><span>Name</span></label>',
  '<label>Name<input></label>', '<label><span>Name</span><textarea></textarea></label>',
  '<label>Province<select><option>Ontario</option></select></label>',
  '<label for="terms">Accept terms</label><input id="terms" type="checkbox">',
  '<INPUT ID="name"><LABEL FOR="name">Name</LABEL>',
  '<input aria-label="Name">', '<select aria-labelledby="runtime-label"></select>',
  '<textarea title="Notes"></textarea>',
  '<label for="name"></label><input id="name" aria-label="Name">',
  '<label for="name"></label><label for="name">Name</label><input id="name">',
  '<label for="name"><img alt="Name"></label><input id="name">',
]) {
  test(`recognizes form naming: ${source}`, () => assert.deepEqual(scan(source), []));
}

for (const source of [
  '<input>', '<input type="text">', '<input type="checkbox">', '<input type="radio">',
  '<input type="email">', '<input type="file">', '<input type="date">', '<input type="range">',
  '<select><option>Ontario</option></select>', '<textarea>Existing value</textarea>',
  '<input name="Name" value="Name">', '<input placeholder="Name">',
  '<input aria-label=" " aria-labelledby="" title="">',
  '<label for="other">Name</label><input id="name">',
  '<label for="Name">Name</label><input id="name">',
  '<label for="other">Name<input id="name"></label>',
  '<label for="name"></label><input id="name">', '<label><input></label>',
  '<label><textarea>Existing value</textarea></label>',
  '<label><select><option>Ontario</option></select></label>',
  '<label><span hidden>Name</span><input></label>',
  '<label for="name"><span aria-hidden="true">Name</span></label><input id="name">',
  '<label><!-- Name --><input></label>', '<input disabled>', '<input readonly>',
]) {
  test(`reports field lacking a recognized label: ${source}`, () => {
    assert.deepEqual(scan(source).map((issue) => issue.ruleId), ['form-control-name']);
  });
}

test('hidden, button, unknown and dynamic input types are outside the field detector', () => {
  for (const type of ['hidden', 'HIDDEN', 'submit', 'reset', 'button', 'image', 'unknown', '@Model.Type']) {
    assert.deepEqual(scan(`<input type="${type}">`), [], type);
  }
});

test('dynamic and ambiguous form associations are skipped conservatively', () => {
  for (const source of [
    '<input id="@Model.FieldId">', '<input aria-label="@Model.FieldName">',
    '<input id="name"><label for="@Model.FieldId">Name</label>',
    '<label for="@Model.FieldId">Name</label><input id="@Model.FieldId">',
    '<label>Name<input asp-for="Name"></label>', '<input asp-for="Name">',
    '<input runat="server">', '<section runat="server"><input></section>',
    '<input hidden>', '<section aria-hidden="true"><select></select></section>',
    '<section aria-hidden="@Model.Hidden"><input></section>',
    '<input role="combobox">', '<my-field><input></my-field>',
    '<label for="name" hidden>Name</label><input id="name">',
    '<input id="name"><input id="name">',
    '<label>Names<input><input></label>',
    '@Html.TextBoxFor(m => m.Name)', '<input aria-label="@GetName()">',
  ]) assert.deepEqual(scan(source).filter((issue) => issue.ruleId === 'form-control-name'), [], source);
});

test('an embedded field can receive its own finding while button naming remains uncertain', () => {
  assert.deepEqual(scan('<button><input value="Save"></button>').map((issue) => issue.ruleId),
    ['form-control-name']);
});

test('form control ranges and IDs retain original positions after directive masking', () => {
  for (const newline of ['\n', '\r\n', '\r']) {
    const source = `@model Product${newline}  <input${newline} id="name">`;
    const [issue] = scan(source);
    assert.deepEqual(issue.range, { startLine: 1, startCharacter: 2, endLine: 2, endCharacter: 11 });
    assert.deepEqual(JSON.parse(issue.id), [uri, 'form-control-name', source.indexOf('<input'), source.length]);
  }
});

test('all six detectors share stable IDs and source ordering', () => {
  const source = '<!doctype html><html><body><input><button></button><a href="#"></a>' +
    '<img><iframe></iframe><select></select><textarea></textarea></body></html>';
  const findings = scan(source);
  assert.deepEqual(findings.map((issue) => issue.ruleId), [
    'document-language', 'landmark-main','form-control-name', 'button-name', 'link-name',
    'image-text-alternative', 'iframe-name', 'form-control-name', 'form-control-name',
  ]);
  assert.equal(new Set(findings.map((issue) => issue.id)).size, findings.length);
  assert.deepEqual(scan(source), findings);
});

test('full HTML fixture reports exactly one occurrence of each approved rule with exact source text', () => {
  const fixture = join(__dirname, 'fixtures', 'missing-names.html');
  const source = readFileSync(fixture, 'utf8');
  const fileUri = pathToFileURL(fixture).href;
  const findings = scanAccessibility(source, fileUri);
  const expected = [
    ['document-language', '<html>'],
    ['image-text-alternative', '<img src="logo.png">'],
    ['form-control-name', '<input id="request-name" type="text">'],
    ['button-name', '<button type="submit">'],
    ['link-name', '<a href="/help">'],
    ['iframe-name', '<iframe src="/map">'],
  ];
  assert.deepEqual(findings.map((issue) => issue.ruleId), expected.map(([ruleId]) => ruleId));

  // Convert reported line/character positions back into offsets independently.
  const lineStarts = [0];
  for (const match of source.matchAll(/\r\n|\r|\n/g)) {
    lineStarts.push(match.index + match[0].length);
  }
  for (let index = 0; index < findings.length; index++) {
    const issue = findings[index];
    const start = lineStarts[issue.range.startLine] + issue.range.startCharacter;
    const end = lineStarts[issue.range.endLine] + issue.range.endCharacter;
    assert.equal(source.slice(start, end), expected[index][1]);
    assert.equal(issue.fileUri, fileUri);
    assert.deepEqual(JSON.parse(issue.id), [fileUri, issue.ruleId, start, end]);
  }
});

test('complete HTML fixture with recognized naming mechanisms has no findings', () => {
  const fixture = join(__dirname, 'fixtures', 'recognized-names.html');
  assert.deepEqual(scanAccessibility(readFileSync(fixture, 'utf8'), pathToFileURL(fixture).href), []);
});

test('Razor fixture combines directives, dynamic attributes and static findings', () => {
  const fixture = join(__dirname, 'fixtures', 'product-view.cshtml');
  const source = readFileSync(fixture, 'utf8');
  const findings = scanAccessibility(source, pathToFileURL(fixture).href);
  assert.deepEqual(findings.map((issue) => issue.ruleId), ['form-control-name', 'link-name']);
  for (const issue of findings) {
    const [, , start, end] = JSON.parse(issue.id);
    const tag = issue.ruleId === 'form-control-name'
      ? '<textarea id="notes">'
      : '<a href="@Model.HelpUrl">';
    assert.equal(start, source.indexOf(tag));
    assert.equal(source.slice(start, end), tag);
  }
});

test('scanning changed source clears resolved findings without retaining previous state', () => {
  const fixture = join(__dirname, 'fixtures', 'missing-names.html');
  const source = readFileSync(fixture, 'utf8');
  const fileUri = pathToFileURL(fixture).href;
  const before = scanAccessibility(source, fileUri);
  const updated = source
    .replace('<html>', '<html lang="en">')
    .replace('<img src="logo.png">', '<img src="logo.png" alt="Service logo">')
    .replace('<input id="request-name"', '<input aria-label="Name" id="request-name"')
    .replace('<button type="submit">', '<button aria-label="Send" type="submit">')
    .replace('<a href="/help">', '<a aria-label="Help" href="/help">')
    .replace('<iframe src="/map">', '<iframe title="Office map" src="/map">');
  assert.equal(before.length, 6);
  assert.deepEqual(scanAccessibility(updated, fileUri), []);
  assert.deepEqual(scanAccessibility(source, fileUri), before);
});

const { scanAccessibilityOutcome } = require('../dist/accessibility/scanner.js');
for (const extension of ['html', 'cshtml']) {
  for (const content of [
    '<p>Contact support@example.com</p>',
    'Contact first.last+support@example.co.uk',
    '<a href="mailto:support@example.com">Email</a>',
    "<p title='Email support@example.com or help@example.org'>Contact</p>",
  ]) {
    test(`email literal preserves other findings in ${extension}: ${content}`, () => {
      const result = scanAccessibilityOutcome(content + '<img>', `file:///demo/email.${extension}`);
      assert.equal(result.status, 'analyzed');
      assert.deepEqual(result.issues.map(issue => issue.ruleId), ['image-text-alternative']);
      assert.equal(JSON.parse(result.issues[0].id)[2], content.length);
    });
  }
}

for (const content of [
  '<p>@Model.EmployeeName</p>',
  '<p>Hello @Model.Employee.Name!</p>',
  '<button>@Model.ButtonText</button>',
  '<a href="@Model.HelpUrl">@Model.HelpText</a>',
  '<label for="name">@Model.FieldName</label><input id="name">',
  '<label>@Model.FieldName<input></label>',
  '<button><span>@Model.ButtonText</span></button>',
  '<label asp-for="EmployeeName"></label><input asp-for="EmployeeName" />',
  '<img src="@Model.ImageUrl" alt="@Model.ImageDescription">',
]) {
  test(`supported dynamic markup leaves unrelated findings visible: ${content}`, () => {
    const result = scanAccessibilityOutcome(content + '<img>', uri);
    assert.equal(result.status, 'analyzed');
    assert.deepEqual(result.issues.map(issue => issue.ruleId), ['image-text-alternative']);
  });
}

for (const content of [
  '@if (Model.IsActive)\n{\n<img>\n}',
  '@foreach (var employee in Model.Employees)\n{\n<button></button>\n}',
  '<button>@Model.GetName()</button>',
  '<button>@Model.Names[0]</button>',
  '<button>@Model.Name?.Text</button>',
  '<button>@Model.Name.Other()</button>',
  '<button>@(Model.Name)</button>',
  '<button>@Model</button>',
  '<button>@Html.Raw</button>',
  '<p>@Model.Name@Other.Name</p>',
  '<p>support@example.com @Html.Raw("<img>")</p>',
  '<div>@{ var email = "support@example.com"; }</div>',
  '<img src="/images/@Model.ImageUrl">',
  '<img @Model.Attributes>',
  '<img @attribute="@Model.ImageUrl">',
  '<p title="support@example.com @GetName()">Contact</p>',
  '<p title=support@example.com>Contact</p>',
  '<!-- support@example.com -->',
  '<script>const email = "support@example.com";</script>',
  '<style>/* support@example.com */</style>',
  '<template><p>@Model.Name</p></template>',
  '<svg><text>@Model.Name</text></svg>',
  '@Model.Name',
  '@addTagHelper *, Microsoft.AspNetCore.Mvc.TagHelpers\n<input asp-for="Name">',
]) {
  test(`unsupported or ambiguous Razor remains explicitly skipped: ${content}`, () => {
    const result = scanAccessibilityOutcome(content + '<img>', uri);
    assert.equal(result.status, 'skipped');
    assert.match(result.reason, /Unsupported Razor|Malformed HTML/);
    assert.deepEqual(result.issues, []);
  });
}

test('HTML emails are supported without enabling Razor text expressions in HTML files', () => {
  const result = scanAccessibilityOutcome('<button>@Model.Name</button><img>', 'file:///demo/page.html');
  assert.equal(result.status, 'analyzed');
  assert.deepEqual(result.issues.map(issue => issue.ruleId), ['image-text-alternative']);
});

test('dynamic label text does not name an unrelated control', () => {
  const result = scanAccessibilityOutcome('<label for="other">@Model.Label</label><input id="name">', uri);
  assert.equal(result.status, 'analyzed');
  assert.deepEqual(result.issues.map(issue => issue.ruleId), ['form-control-name']);
});

test('raw iframe text remains outside the supported expression contexts', () => {
  assert.equal(scanAccessibilityOutcome('<iframe>@Model.FrameName</iframe><img>', uri).status, 'skipped');
});

test('email and expression support retains original UTF-16 ranges, newline forms and IDs', () => {
  for (const newline of ['\n', '\r\n', '\r']) {
    const lines = ['@model Product', '<p>support@example.com @Model.Name</p>', '\uD83D\uDE00  <img', ' src="@Model.ImageUrl">'];
    const source = lines.join(newline);
    const result = scanAccessibilityOutcome(source, uri);
    assert.equal(result.status, 'analyzed');
    assert.equal(result.issues.length, 1);
    const issue = result.issues[0];
    assert.deepEqual(issue.range, { startLine: 2, startCharacter: 4, endLine: 3, endCharacter: lines[3].length });
    assert.deepEqual(JSON.parse(issue.id), [uri, 'image-text-alternative', source.indexOf('<img'), source.length]);
  }
});

test('combined Razor fixture reports only definite static problems', () => {
  const fixture = join(__dirname, 'fixtures', 'simple-expressions.cshtml');
  const result = scanAccessibilityOutcome(readFileSync(fixture, 'utf8'), pathToFileURL(fixture).href);
  assert.equal(result.status, 'analyzed');
  assert.deepEqual(result.issues.map(issue => issue.ruleId), ['image-text-alternative', 'button-name']);
});

test('structured outcomes distinguish findings, clean analysis, and deliberate skips', () => {
  assert.equal(scanAccessibilityOutcome('<img>', uri).issues.length, 1);
  assert.deepEqual(scanAccessibilityOutcome('<img alt="">', uri), { status: 'analyzed', issues: [] });
  for (const source of ['<img', '@if (true) { <img> }']) {
    const result = scanAccessibilityOutcome(source, uri);
    assert.equal(result.status, 'skipped');
    assert.ok(result.reason.length > 0);
    assert.deepEqual(result.issues, []);
  }
});
test('unexpected detector errors produce failed outcomes and legacy API throws', () => {
  const rules = require('../dist/accessibility/rules.js');
  const original = rules.getRule;
  rules.getRule = () => { throw new Error('metadata unavailable'); };
  try {
    assert.deepEqual(scanAccessibilityOutcome('<img>', uri), { status: 'failed', issues: [], reason: 'metadata unavailable' });
    assert.throws(() => scanAccessibility('<img>', uri), /metadata unavailable/);
  } finally { rules.getRule = original; }
});

const serviceRequestSetup = '@{\n    ViewData["Title"] = "Service Request";\n}';

test('exact Service Request setup preserves all six findings and original UTF-16 positions', () => {
  const html = readFileSync(join(__dirname, 'fixtures', 'missing-names.html'), 'utf8')
    .replace('    <img src="logo.png">', '    \uD83D\uDE00<img\n src="logo.png">');
  const expected = ['document-language', 'image-text-alternative', 'form-control-name',
    'button-name', 'link-name', 'iframe-name'];
  for (const newline of ['\n', '\r\n', '\r']) {
    const source = (serviceRequestSetup + '\n' + html).replace(/\r\n|\r|\n/g, newline);
    const prepared = maskRazorDirectives(source);
    const prefix = serviceRequestSetup.replace(/\n/g, newline);
    assert.equal(prepared.length, source.length);
    assert.equal(prepared, prefix.replace(/[^\r\n]/g, ' ') + source.slice(prefix.length));
    const result = scanAccessibilityOutcome(source, uri);
    assert.equal(result.status, 'analyzed');
    assert.deepEqual(result.issues.map(issue => issue.ruleId), expected);
    const lineStarts = [0];
    for (const match of source.matchAll(/\r\n|\r|\n/g)) lineStarts.push(match.index + match[0].length);
    const tags = ['<html>', '<img' + newline + ' src="logo.png">',
      '<input id="request-name" type="text">', '<button type="submit">',
      '<a href="/help">', '<iframe src="/map">'];
    result.issues.forEach((issue, index) => {
      const start = lineStarts[issue.range.startLine] + issue.range.startCharacter;
      const end = lineStarts[issue.range.endLine] + issue.range.endCharacter;
      assert.equal(start, source.indexOf(tags[index]));
      assert.equal(source.slice(start, end), tags[index]);
      assert.deepEqual(JSON.parse(issue.id), [uri, expected[index], start, end]);
    });
    assert.deepEqual(scanAccessibility(source, uri), result.issues);
    assert.equal(scanAccessibilityOutcome(source, 'file:///demo/view.html').status, 'analyzed');
  }
});

test('actual service request fixture exposes its four static findings after setup masking', () => {
  const fixture = join(__dirname, 'aoda_test_pack', '03_service_request.cshtml');
  const result = scanAccessibilityOutcome(readFileSync(fixture, 'utf8'), pathToFileURL(fixture).href);
  assert.equal(result.status, 'analyzed');
  assert.deepEqual(result.issues.map(issue => issue.ruleId),
    ['image-text-alternative', 'form-control-name', 'button-name', 'iframe-name']);
});

test('setup masking composes with leading directives, blank lines, BOM and repeated blocks', () => {
  const source = '\uFEFF @model Product\n\n  ' + serviceRequestSetup +
    '\n@using MyApp.Models\n' + serviceRequestSetup + '\n  <img>';
  const result = scanAccessibilityOutcome(source, uri);
  assert.equal(result.status, 'analyzed');
  assert.equal(result.issues.length, 1);
  assert.deepEqual(JSON.parse(result.issues[0].id),
    [uri, 'image-text-alternative', source.indexOf('<img>'), source.length]);
  assert.deepEqual(scanAccessibilityOutcome(serviceRequestSetup, uri), { status: 'analyzed', issues: [] });
});

test('literal setup strings handle braces, markup, escapes and UTF-16 without generating findings', () => {
  const block = String.raw`@{ ViewData["Title"] = "} <img> @name \"quoted\" \\ \u0041 😀"; ViewData["Other"] = "{"; }`;
  const source = block + '\n<img>';
  assert.equal(maskRazorDirectives(source), ' '.repeat(block.length) + '\n<img>');
  assert.equal(scanAccessibilityOutcome(source, uri).issues.length, 1);
});

test('unsupported setup and blocks inside markup remain conservative whole-file skips', () => {
  for (const prefix of [
    '@{\n    ViewData["Title"] = "Service Request";\n',
    '@{ ViewData["Title"] = "unterminated; }',
    '@{ ViewData["Title"] = GetTitle(); }',
    '@{ ViewData["Title"] = $"Title {Model.Name}"; }',
    '@{ ViewData["Title"] = @"Title"; }',
    '@{ ViewData["Title"] = """Title"""; }',
    '@{ ViewData["Title"] = "Title"; /* } */ }',
    '@{ ViewData["Title"] = "Title"; if (true) { } }',
    '@{ ViewData["Title"] = "Title"; <img> }',
    '@{ var html = "<img>"; }',
    '<div>\n' + serviceRequestSetup + '\n</div>',
    '<!--\n' + serviceRequestSetup + '\n-->',
    '<script>\n' + serviceRequestSetup + '\n</script>',
    '@if (true) { <img> }\n' + serviceRequestSetup,
  ]) {
    const source = prefix + '\n<img>';
    assert.equal(maskRazorDirectives(source), source);
    assert.equal(scanAccessibilityOutcome(source, uri).status, 'skipped');
  }
  for (const suffix of ['\n@if (true) { <img> }', '\n<img', '\n<button>@GetName()</button>']) {
    assert.equal(scanAccessibilityOutcome(serviceRequestSetup + suffix, uri).status, 'skipped');
  }
});


test('original OPS demo page retains the input finding and located coverage notices', () => {
  const source = readFileSync(join(__dirname, 'fixtures/demo-index.cshtml'), 'utf8');
  const result = scanAccessibilityOutcome(source, uri);
  assert.equal(result.status, 'partial');
  assert.deepEqual(result.issues.map(issue => issue.ruleId), ['form-control-name']);
  assert.equal(result.issues[0].range.startLine, 369);
  assert.equal(result.notices.length, 2);
  const fixed = source.replace('id="userInput"', 'id="userInput" aria-label="Ask eAgency AI"');
  const after = scanAccessibilityOutcome(fixed, uri);
  assert.equal(after.status, 'partial');
  assert.equal(after.issues.length, 0);
});

test('recoverable attribute errors retain unrelated findings and original ranges', () => {
  const result = scanAccessibilityOutcome('<meta charset="utf-8"; />\n<button></button>', uri);
  assert.equal(result.status, 'partial');
  assert.equal(result.issues[0].ruleId, 'button-name');
  assert.equal(result.issues[0].range.startLine, 1);
});

test('HTML scripts, comments and styles containing at signs allow structural checks', () => {
  const result = scanAccessibilityOutcome('<script>const email="a@b.ca";</script><!-- @x --><style>@media print {}</style><img>', 'file:///demo.html');
  assert.equal(result.status, 'analyzed');
  assert.equal(result.issues[0].ruleId, 'image-text-alternative');
});

test('supported demo expressions preserve offsets and dynamic names', () => {
  const result = scanAccessibilityOutcome('@page\n@{ Layout = null; }\n<title>@ViewData["Title"]</title><button>@Model.Name</button><img>', uri);
  assert.equal(result.status, 'analyzed');
  assert.deepEqual(result.issues.map(issue => issue.ruleId), ['image-text-alternative']);
});
