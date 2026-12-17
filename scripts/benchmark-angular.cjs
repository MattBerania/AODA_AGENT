// Development-only benchmark for the Angular scanner. It times parsing and
// detector evaluation separately on four synthetic templates and prints the
// median of several runs. It is not part of `npm test` and asserts nothing;
// timings depend on the machine. Run with `npm run benchmark:angular`
// (builds first) or `node scripts/benchmark-angular.cjs [runs]` after a build.
const { pathToFileURL } = require("node:url");
const { join } = require("node:path");

const dist = join(__dirname, "..", "dist", "accessibility");
const { parseAngularTemplate } = require(join(dist, "angular.js"));
const { analyzeAngularTemplate } = require(join(dist, "angularDetectors.js"));

/** The stress test template in tests/angularDetectors.test.cjs. */
function stress() {
  const sections = [];
  for (let index = 0; index < 220; index++) {
    sections.push(`<section><h2>Section ${index}</h2>@if (show${index}) { <h3>Detail</h3> }` +
      `@for (row of rows${index}; track row.id) { <div id="row-${index}"><input id="field"><span [id]="dynamic${index}"></span>` +
      `<h4>Row</h4></div> } @empty { <p id="empty-${index}">None</p> }<label for="field">Field</label></section>`);
  }
  for (let index = 0; index < 120; index++) sections.push(`@if (flag${index}) { <h${2 + (index % 3)}>Conditional</h${2 + (index % 3)}> }`);
  return sections.join("\n");
}

const templates = [
  ["stress", stress()],
  ["form500 (unique labels)", Array.from({ length: 500 }, (_, index) =>
    `<div class="row"><label for="f${index}">Field ${index}</label><input id="f${index}" formControlName="f${index}"></div>`).join("\n")],
  ["shared220 (one shared id)", Array.from({ length: 220 }, (_, index) => `<label for="x">L${index}</label><input id="x">`).join("\n")],
  ["dynamic300 (dynamic for/id)", Array.from({ length: 300 }, (_, index) =>
    `<label [for]="ids[${index}]">L${index}</label><input [id]="ids[${index}]">`).join("\n")],
];

const median = (values) => [...values].sort((a, b) => a - b)[values.length >> 1];
const elapsed = (start) => Number(process.hrtime.bigint() - start) / 1e6;

(async () => {
  const runs = Number(process.argv[2]) || 7;
  const compiler = await import(pathToFileURL(require.resolve("@angular/compiler", { paths: [join(__dirname, "..")] })).href);
  const fileUri = "file:///benchmark/demo.component.html";
  for (const [name, source] of templates) {
    const parse = [];
    const evaluate = [];
    let result;
    for (let run = 0; run < runs; run++) {
      let start = process.hrtime.bigint();
      const parsed = parseAngularTemplate(compiler, source, fileUri);
      parse.push(elapsed(start));
      if (parsed.status !== "parsed") throw new Error(`${name} did not parse`);
      start = process.hrtime.bigint();
      result = analyzeAngularTemplate(source, fileUri, parsed.template);
      evaluate.push(elapsed(start));
    }
    console.log(`${name}: ${(source.length / 1024).toFixed(1)} KB; parse ${median(parse).toFixed(1)} ms; ` +
      `evaluate ${median(evaluate).toFixed(1)} ms (median of ${runs}); ${result.issues.length} findings, ${result.notices.length} notices`);
  }
})();
