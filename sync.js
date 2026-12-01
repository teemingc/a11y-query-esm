#!/usr/bin/env node
// Regenerates `packages/*` from the upstream repositories pinned in `upstream.json`.
//
//   node sync.js            regenerate from the pinned commits
//   node sync.js --latest   move the pins to the upstream default branches first
//   node sync.js --accept   record upstream's current logic as the version the overlay was ported from
//
// Upstream code is only ever read as text. Nothing from upstream is executed until the
// generated data files have been checked to contain nothing but literals.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const root = path.dirname(fileURLToPath(import.meta.url));
const config_file = path.join(root, 'upstream.json');
const config = JSON.parse(fs.readFileSync(config_file, 'utf8'));

const flags = new Set(process.argv.slice(2));
const latest = flags.has('--latest');
const accept = flags.has('--accept');

/** @type {string[]} */
const problems = [];

/** @param {string} text */
const sha = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16);

/**
 * @param {string} cwd
 * @param {string[]} args
 */
const git = (cwd, ...args) =>
	execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();

/**
 * Checks out the pinned commit of an upstream repository into `.upstream/<name>`
 * @param {string} name
 * @param {{ repo: string, commit: string }} pkg
 */
function fetch_upstream(name, pkg) {
	const dir = path.join(root, '.upstream', name);

	if (!fs.existsSync(dir)) {
		fs.mkdirSync(dir, { recursive: true });
		git(dir, 'init', '-q');
		git(dir, 'remote', 'add', 'origin', pkg.repo);
	}

	git(dir, 'fetch', '-q', '--depth', '1', 'origin', latest ? 'HEAD' : pkg.commit);
	git(dir, 'checkout', '-q', '--detach', 'FETCH_HEAD');
	pkg.commit = git(dir, 'rev-parse', 'HEAD');

	return dir;
}

/**
 * Lists the `.js` files under a directory, relative to it, in a stable order
 * @param {string} dir
 */
function list(dir) {
	return /** @type {string[]} */ (fs.readdirSync(dir, { recursive: true }))
		.filter((file) => file.endsWith('.js'))
		.map((file) => file.split(path.sep).join('/'))
		.sort();
}

/** @param {string} text */
const strip_flow_header = (text) => text.replace(/^\s*\/\*\*\n \* @flow\n \*\/\n+/, '');

/** @param {string} text */
const add_extensions = (text) => text.replace(/from (['"])(\.[^'"]+?)(\.js)?\1/g, "from '$2.js'");

/**
 * Turns the single `const name: Type = ...` in a data file into a JSDoc-typed declaration
 * @param {string} text
 * @param {string} file path relative to `src`, used to locate `types.d.ts`
 */
function annotate(text, file) {
	const types = path.posix.join(path.posix.relative(path.posix.dirname(file), '.') || '.', 'types.js');
	const specifier = types.startsWith('.') ? types : `./${types}`;
	let count = 0;

	const result = text.replace(/^const (\w+): (\w+) = /gm, (_, name, type) => {
		count += 1;
		return `/** @type {import('${specifier}').${type}} */\nconst ${name} = `;
	});

	if (count !== 1) {
		problems.push(`${file}: expected exactly one typed declaration, found ${count}`);
	}

	return result;
}

/**
 * Converts a file that only holds data
 * @param {string} text
 * @param {string} file
 */
function convert_data(text, file) {
	return annotate(add_extensions(strip_flow_header(text)), file).trimEnd() + '\n';
}

/**
 * Converts a file that holds a data array followed by a hand-rolled map object. The array is
 * kept, and everything else is replaced with a `create_map` call. Returns the replaced logic
 * so that it can be guarded against upstream changes.
 * @param {string} text
 * @param {string} file
 */
function convert_array(text, file) {
	text = strip_flow_header(text);

	const start = text.search(/^const \w+: \w+ = \[$/m);
	const end = text.indexOf('\n];\n', start) + '\n];\n'.length;

	if (start === -1 || end < start) {
		problems.push(`${file}: could not find the data array`);
		return { code: '', logic: '' };
	}

	const array = text.slice(start, end);
	const name = /** @type {RegExpExecArray} */ (/^const (\w+)/.exec(array))[1];
	const is_data_import = (/** @type {string} */ line) => /^import \w+ from '\.\/etc\//.test(line);
	const rest = (text.slice(0, start) + text.slice(end)).split('\n');

	const code = [
		"import { create_map } from './util/create_map.js';",
		...rest.filter(is_data_import).map(add_extensions),
		'',
		annotate(array, file).trimEnd(),
		'',
		`export default create_map(${name});`,
		''
	].join('\n');

	// new data imports are not a logic change, so they are left out of the guarded text
	return { code, logic: rest.filter((line) => !is_data_import(line)).join('\n') };
}

/**
 * Converts the Flow type declarations to TypeScript. Upstream's own map type is dropped in
 * favour of `QueryMap` from the overlay, and returned so that it can be guarded.
 * @param {string[]} sources
 * @param {string} extra
 */
function convert_types(sources, extra) {
	let map_type = '';

	const text = sources
		.map(strip_flow_header)
		.join('\n')
		.replace(/\/\* eslint-disable[^\n]*\*\/\n/g, '')
		.replace(/^ *type T\w*QueryMap<[\s\S]*?^\};\n?/m, (match) => ((map_type = match), ''))
		.replace(/^ *type /gm, 'export type ')
		.replace(/\{\|/g, '{')
		.replace(/\|\}/g, '}')
		.replace(/\bmixed\b/g, 'unknown')
		.replace(/\$Keys<(\w+)>\[\]/g, 'Array<keyof $1>')
		.replace(/\$Keys<(\w+)>/g, '(keyof $1)')
		.replace(/: \?(\w+)/g, ': $1 | null | undefined');

	return { code: text.trim() + '\n\n' + extra, map_type };
}

/**
 * Fails unless a generated data file contains nothing but imports of other data, one
 * declaration made of literals, and a default export. This is what makes it safe to import.
 * @param {string} file
 * @param {string} text
 */
function assert_data_only(file, text) {
	const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
	const imported = new Set();
	let declared = '';

	/** @param {string} reason */
	const reject = (reason) => problems.push(`${file}: not a pure data file (${reason})`);

	/**
	 * @param {ts.Node} node
	 * @returns {boolean}
	 */
	const is_data = (node) => {
		if (ts.isStringLiteralLike(node) || ts.isNumericLiteral(node)) return true;
		if (
			node.kind === ts.SyntaxKind.TrueKeyword ||
			node.kind === ts.SyntaxKind.FalseKeyword ||
			node.kind === ts.SyntaxKind.NullKeyword
		) {
			return true;
		}
		if (ts.isIdentifier(node)) return imported.has(node.text);
		if (ts.isArrayLiteralExpression(node)) return node.elements.every(is_data);
		if (ts.isObjectLiteralExpression(node)) {
			return node.properties.every(
				(property) =>
					ts.isPropertyAssignment(property) &&
					(ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)) &&
					is_data(property.initializer)
			);
		}
		return false;
	};

	for (const statement of source.statements) {
		if (ts.isImportDeclaration(statement)) {
			const specifier = /** @type {ts.StringLiteral} */ (statement.moduleSpecifier).text;
			const clause = statement.importClause;
			const bindings = clause?.namedBindings;

			if (!specifier.startsWith('.') || !clause) {
				reject(`import of ${specifier}`);
			} else if (clause.name && !bindings) {
				imported.add(clause.name.text);
			} else if (
				!clause.name &&
				bindings &&
				ts.isNamedImports(bindings) &&
				bindings.elements.length === 1 &&
				bindings.elements[0].name.text === 'create_map' &&
				specifier === './util/create_map.js'
			) {
				// allowed, but only as the callee of the default export below
			} else {
				reject(`import of ${specifier}`);
			}
		} else if (ts.isVariableStatement(statement)) {
			const [declaration, ...others] = statement.declarationList.declarations;
			const is_const = (statement.declarationList.flags & ts.NodeFlags.Const) !== 0;

			if (declared || others.length > 0 || !is_const || !ts.isIdentifier(declaration.name)) {
				reject('unexpected declaration');
			} else if (!declaration.initializer || !is_data(declaration.initializer)) {
				reject(`${declaration.name.text} is not made of literals`);
			} else {
				declared = declaration.name.text;
			}
		} else if (ts.isExportAssignment(statement) && !statement.isExportEquals) {
			const value = statement.expression;
			const exports_declared = ts.isIdentifier(value) && value.text === declared;
			const exports_map =
				ts.isCallExpression(value) &&
				ts.isIdentifier(value.expression) &&
				value.expression.text === 'create_map' &&
				value.arguments.length === 1 &&
				ts.isIdentifier(value.arguments[0]) &&
				value.arguments[0].text === declared;

			if (!declared || !(exports_declared || exports_map)) reject('unexpected default export');
		} else {
			reject(`unexpected ${ts.SyntaxKind[statement.kind]}`);
		}
	}
}

/**
 * Copies a directory tree
 * @param {string} from
 * @param {string} to
 * @param {(file: string) => boolean} [filter]
 */
function copy(from, to, filter = () => true) {
	for (const file of /** @type {string[]} */ (fs.readdirSync(from, { recursive: true }))) {
		const source = path.join(from, file);
		if (fs.statSync(source).isFile() && filter(file)) {
			fs.mkdirSync(path.dirname(path.join(to, file)), { recursive: true });
			fs.copyFileSync(source, path.join(to, file));
		}
	}
}

/**
 * @param {string} file
 * @param {string} text
 */
function write(file, text) {
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, text);
}

/** @type {Array<{ name: string, files: Map<string, string>, upstream: string, version: string }>} */
const generated = [];

for (const [name, pkg] of Object.entries(config)) {
	const upstream = fetch_upstream(name, pkg);
	const overlay = path.join(root, 'overlay', name);
	const read = (/** @type {string} */ file) => fs.readFileSync(path.join(upstream, file), 'utf8');

	/** @type {Map<string, string>} generated files, relative to the package */
	const files = new Map();

	/** @type {Record<string, string>} upstream logic that the overlay replaces, by hash */
	const replaced = {};

	for (const file of list(path.join(upstream, 'src'))) {
		const text = read(`src/${file}`);

		if (file.startsWith(pkg.data)) {
			files.set(`src/${file}`, convert_data(text, file));
		} else if (pkg.arrays.includes(file)) {
			const { code, logic } = convert_array(text, file);
			files.set(`src/${file}`, code);
			replaced[`src/${file}#logic`] = sha(logic);
		} else {
			// hand-ported (or dropped) in the overlay
			replaced[`src/${file}`] = sha(text);
		}
	}

	const types = convert_types(
		pkg.types.map(read),
		fs.readFileSync(path.join(overlay, 'types.extra.d.ts'), 'utf8')
	);
	files.set('src/types.d.ts', types.code);
	replaced['types#map'] = sha(types.map_type);

	const flow_files = list(path.join(upstream, 'flow')).map((file) => `flow/${file}`);
	if (flow_files.join() !== [...pkg.types].sort().join()) {
		problems.push(`${name}: the type declarations upstream are now ${flow_files.join(', ')}`);
	}

	// the guard: every piece of upstream logic must be exactly what the overlay was ported from
	if (accept) {
		pkg.replaced = replaced;
	} else {
		for (const key of new Set([...Object.keys(replaced), ...Object.keys(pkg.replaced)])) {
			if (!(key in pkg.replaced)) {
				problems.push(`${name}: upstream added ${key}, which is neither data nor in the overlay`);
			} else if (!(key in replaced)) {
				problems.push(`${name}: upstream removed ${key}, which the overlay replaces`);
			} else if (replaced[key] !== pkg.replaced[key]) {
				problems.push(`${name}: upstream changed ${key} since the overlay was ported from it`);
			}
		}
	}

	for (const [file, text] of files) {
		if (file.endsWith('.js')) assert_data_only(`${name}/${file}`, text);
	}

	const version = JSON.parse(read('package.json')).version;
	generated.push({ name, files, upstream, version });
}

if (problems.length > 0) {
	console.error(`Nothing was written, because of ${problems.length} problem(s):\n`);
	for (const problem of problems) console.error(`  - ${problem}`);
	console.error(
		'\nIf upstream changed logic that the overlay replaces, port the change to `overlay/`,\n' +
			'then run `node sync.js --accept` to record the new upstream version.'
	);
	process.exit(1);
}

for (const { name, files, upstream, version } of generated) {
	const out = path.join(root, 'packages', name);
	const overlay = path.join(root, 'overlay', name);

	fs.rmSync(out, { recursive: true, force: true });
	for (const [file, text] of files) write(path.join(out, file), text);
	copy(overlay, out, (file) => file !== 'types.extra.d.ts');
	fs.copyFileSync(path.join(upstream, 'LICENSE'), path.join(out, 'LICENSE'));

	const manifest = JSON.parse(fs.readFileSync(path.join(overlay, 'package.json'), 'utf8'));
	manifest.version = version;
	write(path.join(out, 'package.json'), JSON.stringify(manifest, null, 2) + '\n');

	write(
		path.join(out, 'README.md'),
		`# ${name}\n\n` +
			`An ESM build of [${name}](${config[name].repo.replace(/\.git$/, '')}) with JSDoc types, ` +
			`generated from upstream commit \`${config[name].commit.slice(0, 7)}\` by \`sync.js\`. ` +
			`Do not edit these files by hand.\n\n` +
			`The data and the public API are the same as upstream ${version}. ` +
			`The Flow source was converted to plain JavaScript, the map logic was ported by hand, ` +
			`and the package declares \`"sideEffects": false\`.\n`
	);
}

write(config_file, JSON.stringify(config, null, '\t') + '\n');

// only now is anything executed: type-check the packages, then load them
const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');

for (const { name, files, version } of generated) {
	const out = path.join(root, 'packages', name);

	try {
		execFileSync(process.execPath, [tsc, '-p', out], { stdio: 'pipe' });
	} catch (error) {
		console.error(/** @type {any} */ (error).stdout.toString());
		console.error(`${name} does not type-check`);
		process.exit(1);
	}

	const module = await import(pathToFileURL(path.join(out, 'src/index.js')).href);
	const sizes = [];

	for (const [key, map] of Object.entries(module)) {
		const entries = map.entries();
		const consistent =
			entries.length > 0 &&
			map.keys().length === entries.length &&
			map.values().length === entries.length &&
			[...map].length === entries.length &&
			map.has(entries[0][0]) &&
			map.get(entries[0][0]) === entries[0][1];

		if (!consistent) {
			console.error(`${name}: the ${key} map is empty or inconsistent`);
			process.exit(1);
		}

		sizes.push(`${key} ${entries.length}`);
	}

	console.log(`${name}@${version} (${config[name].commit.slice(0, 7)}): ${files.size} files`);
	console.log(`  ${sizes.join(', ')}`);
}
