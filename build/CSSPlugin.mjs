import * as sass from "sass";
import postcss from "postcss";
import cssnano from "cssnano";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "node:url";

const SCSS_RE = /\.(sass|scss)$/;

// Compile a single scss entry with the modern Sass API.
// `sourceMap: true` is always requested; the source map is returned in
// `result.sourceMap` (newer Sass versions) or `result.map` (older ones).
export function compileScss(id, loadPaths){
	const result = sass.compile(id, {
		sourceMap: true,
		style: "expanded",
		loadPaths: loadPaths || [path.dirname(id)],
	});

	const map = result.sourceMap ?? result.map ?? null;

	return {
		css: result.css,
		map,
		loadedUrls: result.loadedUrls || [],
	};
}

// Minify CSS with cssnano, preserving the Sass source map.
export async function minifyCss({ css, map, from, to }){
	const processed = await postcss([cssnano()]).process(css, {
		from: from,
		to: to,
		map: { prev: map, inline: false },
	});

	return {
		css: processed.css,
		map: processed.map ? (typeof processed.map === "string" ? JSON.parse(processed.map) : processed.map) : map,
	};
}

// Rollup plugin that replaces rollup-plugin-postcss + postcss-prettify.
//
// For every scss entry it:
//  - compiles the entry with the modern Sass API,
//  - registers the files pulled in via `@use`/`@import` as watch files,
//  - minifies with cssnano only when `options.minify` is true,
//  - and writes the resulting css + source map files (in `writeBundle`)
//    to the path given in `options.outputFile` / the rollup output path.
export function createCssPlugin(options){
	const results = new Map();

	return {
		name: "tabulator-css",
		load(id){
			if(!SCSS_RE.test(id)){
				return null;
			}

			const { css, map, loadedUrls } = compileScss(id);

			for(const url of loadedUrls){
				this.addWatchFile(typeof url === "string" ? url : fileURLToPath(url));
			}

			results.set(id, { css: css, map: map });

			// The scss entry itself is not a JS module; hand rollup a stub
			// module so the bundle can be written, then overwrite the output
			// file with the real CSS in `writeBundle`.
			return {
				code: "export default {};",
			};
		},
		async writeBundle(outputOptions){
			for(const [id, data] of results){
				let css = data.css,
					map = data.map;

				if(options.minify){
					const minified = await minifyCss({
						css: css,
						map: map,
						from: id,
						to: (outputOptions && outputOptions.file) || (options && options.outputFile),
					});
					css = minified.css;
					map = minified.map;
				}

				const outPath = (outputOptions && outputOptions.file) || (options && options.outputFile);
				if(!outPath){
					continue;
				}

				let mapPath = null;
				if(map){
					mapPath = outPath.replace(/\.css$/, ".css.map");
					fs.writeFileSync(mapPath, typeof map === "string" ? map : JSON.stringify(map));
				}

				// Append the sourceMappingURL comment, matching the outputs
				// the previous postcss-based pipeline produced.
				let cssOut = css.replace(/\s+$/, "");
				if(mapPath){
					cssOut += "\n/*# sourceMappingURL=" + path.basename(mapPath) + " */";
				}
				fs.writeFileSync(outPath, cssOut);
			}
		},
	};
}
