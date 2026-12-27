import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const ts = createRequire(import.meta.url)('typescript');
const read = path => readFileSync(join(root, path), 'utf8');

const sources = {
  'frameable-core/internal': 'packages/core/src/internal.ts',
  'frameable-core': 'packages/core/src/index.ts',
  'frameable-interactions/core': 'packages/interactions/src/core.ts',
  'frameable-interactions': 'packages/interactions/src/index.ts',
  'frameable/transformer.css': 'packages/react/src/transformer.css.d.ts',
  frameable: 'packages/react/src/index.ts',
  'frameable-vue/transformer.css': 'packages/react/src/transformer.css.d.ts',
  'frameable-vue': 'packages/vue/src/index.ts',
};

const books = [
  { package: 'frameable-core', folder: 'core', files: ['packages/core/README.md'] },
  {
    package: 'frameable',
    folder: 'react',
    files: ['docs/api.md', 'docs/migration.md', 'README.md', 'packages/react/README.md'],
  },
  { package: 'frameable-vue', folder: 'vue', files: ['packages/vue/README.md'] },
];

const FENCE = /^```(tsx?|vue)\n([\s\S]*?)^```/gm;
const SCRIPT = /<script setup lang="ts">\n([\s\S]*?)<\/script>/;

function snippetsOf(file) {
  const text = read(file);
  return [...text.matchAll(FENCE)].flatMap(({ 1: language, 2: body, index }) => {
    const code = language === 'vue' ? SCRIPT.exec(body)?.[1] : body;
    if (!code) return [];
    const skipped = text.slice(0, index).split('\n').length + (code === body ? 0 : 1);
    return [{ name: `${file.replaceAll('/', '_')}_${skipped}.tsx`, file, skipped, code }];
  });
}

const options = folder => ({
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  lib: ['lib.es2022.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
  jsx: ts.JsxEmit.ReactJSX,
  strict: true,
  noUncheckedIndexedAccess: true,
  exactOptionalPropertyTypes: true,
  skipLibCheck: true,
  noEmit: true,
  types: [],
  baseUrl: root,
  ignoreDeprecations: '6.0',
  paths: Object.fromEntries(Object.entries(sources).map(([name, path]) => [name, [path]])),
  typeRoots: [join(root, 'packages', folder, 'node_modules/@types')],
});

function compile(folder, files) {
  const config = options(folder);
  const host = ts.createCompilerHost(config);
  const virtual = new Map(
    Object.entries(files).map(([name, text]) => [pathOf(folder, name), text])
  );
  const { fileExists, readFile, getSourceFile } = host;
  host.fileExists = path => virtual.has(path) || fileExists(path);
  host.readFile = path => virtual.get(path) ?? readFile(path);
  host.getSourceFile = (path, target, ...rest) =>
    virtual.has(path)
      ? ts.createSourceFile(path, virtual.get(path), target)
      : getSourceFile(path, target, ...rest);
  return ts.createProgram([...virtual.keys()], config, host);
}

const pathOf = (folder, name) => join(root, 'packages', folder, 'src', name);

function exportsOf(program, path) {
  const checker = program.getTypeChecker();
  const module = checker.getSymbolAtLocation(program.getSourceFile(join(root, path)));
  return checker.getExportsOfModule(module).map(symbol => {
    const target = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
    const isValue = Boolean(target.flags & ts.SymbolFlags.Value);
    const parameters = target.declarations?.[0]?.typeParameters?.length ?? 0;
    return { name: symbol.name, target, isValue, parameters };
  });
}

function globalsFor(packageName, exported) {
  const lines = exported.map(({ name, isValue, parameters }) => {
    if (isValue) return `declare const ${name}: typeof import('${packageName}').${name};`;
    const types = Array.from({ length: parameters }, (_, index) => `T${index}`);
    const accepted = parameters > 0 ? `<${types.map(type => `${type} = any`)}>` : '';
    const passed = parameters > 0 ? `<${types}>` : '';
    return `type ${name}${accepted} = import('${packageName}').${name}${passed};`;
  });
  return lines.join('\n');
}

function statementsOf(code) {
  const file = ts.createSourceFile('snippet.tsx', code, ts.ScriptTarget.ES2022, true);
  return [...file.statements];
}

function namesOf(statement) {
  const inPattern = name =>
    ts.isIdentifier(name)
      ? [name.text]
      : name.elements.flatMap(({ name: inner }) => inPattern(inner));
  if (ts.isVariableStatement(statement))
    return statement.declarationList.declarations.flatMap(({ name }) => inPattern(name));
  if (!ts.isImportDeclaration(statement)) return statement.name ? [statement.name.text] : [];
  const { name, namedBindings } = statement.importClause ?? {};
  const imported = [name, ...(namedBindings?.elements ?? []).map(element => element.name)];
  return imported.flatMap(identifier => identifier?.text ?? []);
}

function surroundingsFor(code, declarations) {
  const declared = new Set(statementsOf(code).flatMap(namesOf));
  const isMissing = ({ name }) => !declared.has(name) && new RegExp(`\\b${name}\\b`).test(code);
  return declarations
    .filter(isMissing)
    .map(({ text }) => text)
    .join(' ');
}

function declarationsIn(path) {
  return statementsOf(read(path)).map(statement => ({
    text: statement.getText().replaceAll('\n', ' '),
    name: namesOf(statement)[0],
  }));
}

const HOOK_TYPE = /^(Use\w+(Options|Result)|TransformerProps|GuidesProps)$/;
const FROM_REACT = new Set(['className', 'style', 'children', 'key']);

function membersOf(program, { target, name }) {
  if (!HOOK_TYPE.test(name)) return [];
  const checker = program.getTypeChecker();
  const type = checker.getDeclaredTypeOfSymbol(target);
  const parts = type.isUnion() ? type.types : [type];
  return parts
    .flatMap(part => checker.getPropertiesOfType(part))
    .filter(({ declarations }) => declarations?.some(isOurs))
    .map(member => member.name)
    .filter(member => !FROM_REACT.has(member));
}

const isOurs = declaration => !declaration.getSourceFile().fileName.includes('node_modules');

const CODE = /^```[\s\S]*?^```|``[^\n]+?``|`[^`\n]+`/gm;

function missingFrom(files, names) {
  const code = files.flatMap(file => read(file).match(CODE) ?? []).join('\n');
  return names.filter(name => !new RegExp(`\\b${name}\\b`).test(code));
}

function undocumented() {
  const program = compile('react', { 'docs-entry.ts': "import 'frameable';" });
  const exported = exportsOf(program, sources.frameable);
  const documents = ['docs/api.md', 'packages/core/README.md'];
  const values = exported.filter(({ isValue }) => isValue).map(({ name }) => name);
  return [
    ...missingFrom(documents, values).map(name => `${name} is not in ${documents.join(' or ')}`),
    ...exported.flatMap(symbol =>
      missingFrom(['docs/api.md'], membersOf(program, symbol)).map(
        member => `${symbol.name}.${member} is not in docs/api.md`
      )
    ),
  ];
}

function exportedBy(packageName, folder) {
  const program = compile(folder, { 'docs-entry.ts': `import '${packageName}';` });
  return exportsOf(program, sources[packageName]);
}

const fromCore = exportedBy('frameable-core', 'core');

function leftOut(packageName, exported) {
  const names = new Set(exported.map(({ name }) => name));
  return fromCore
    .filter(({ name }) => !names.has(name))
    .map(({ name }) => `${packageName} does not export ${name}, which frameable-core does`);
}

const problems = undocumented();
for (const { package: packageName, folder, files } of books) {
  const exported = exportedBy(packageName, folder);
  problems.push(...leftOut(packageName, exported));
  const snippets = files.flatMap(snippetsOf);
  const surroundings = declarationsIn(`scripts/docs/${folder}.d.ts`);
  const types = surroundings.filter(({ text }) => text.startsWith('type '));
  const program = compile(folder, {
    'docs-exports.d.ts': globalsFor(packageName, exported),
    'docs-types.d.ts': types.map(({ text }) => text).join('\n'),
    ...Object.fromEntries(
      snippets.map(({ name, code }) => [
        name,
        `export {}; ${surroundingsFor(code, surroundings)} ${code}`,
      ])
    ),
  });
  for (const diagnostic of ts.getPreEmitDiagnostics(program)) {
    const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ');
    const snippet = snippets.find(({ name }) => diagnostic.file?.fileName.endsWith(`/${name}`));
    const line = diagnostic.file?.getLineAndCharacterOfPosition(diagnostic.start).line ?? 0;
    const place = snippet
      ? `${snippet.file}:${snippet.skipped + line + 1}`
      : `${diagnostic.file?.fileName}:${line + 1}`;
    problems.push(`${place} ${message}`);
  }
}

for (const problem of problems) console.error(problem);
if (problems.length > 0) process.exitCode = 1;
