// The search. The box and the results page are those of docusaurus-search-local, but what
// they find comes from here:
//
//   readPage.js   takes every finished page apart, for `npm run build`
//   engine.js     decides what fits, and what fits best
//   words.js      what counts as the same word
//   equations.js  what counts as the same equation
//   client.js, worker.js, results.js   between the box and the engine
//
// Nothing here needs upkeep: a new page can be found as soon as it's online. To have a
// page found by something that isn't in it, add a line like this at the top of its file:
//   keywords: [Conditional Probability, Bayes Theorem]
import fs from 'fs';
import path from 'path';
import {createRequire} from 'module';
import readPage from './readPage';

const require = createRequire(import.meta.url);
const PLUGIN = '@easyops-cn/docusaurus-search-local';
const OPTIONS = {
  explicitSearchResultPath: true, // where a result is: 'Stony Brook › MAT 307 › 9/24/2026'
  searchResultLimits: 8,
  searchResultContextMaxLength: 100, // letters. The engine takes care of the length
};

// Docusaurus adds a line to every script that needs webpack's own code to be there, and
// webpack leaves that out of a worker that doesn't need it. This always puts it in.
function completeWorker(compiler) {
  compiler.hooks.thisCompilation.tap('search', (compilation) => {
    compilation.hooks.additionalTreeRuntimeRequirements.tap('search', (chunk, needed) => {
      needed.add('__webpack_require__');
    });
  });
}

export default function search(context) {
  const {default: searchLocal, validateOptions} = require(PLUGIN);
  const {normalizePluginOptions} = createRequire(require.resolve(PLUGIN))(
    '@docusaurus/utils-validation',
  );
  const plugin = searchLocal(
    context,
    validateOptions({options: OPTIONS, validate: normalizePluginOptions}),
  );
  let docs = [];

  return {
    ...plugin,

    configureWebpack(...args) {
      const original = path.join(plugin.getThemePath(), 'searchByWorker.js');
      if (!fs.existsSync(original)) throw new Error(`${PLUGIN} has changed: no ${original}`);
      return {
        ...plugin.configureWebpack(...args),
        resolve: {alias: {[original]: path.join(__dirname, 'client.js')}},
        plugins: [{apply: completeWorker}],
      };
    },

    // All pages, in the order of the sidebars
    async allContentLoaded({allContent}) {
      const [version] = allContent['docusaurus-plugin-content-docs'].default.loadedVersions;
      const byId = new Map(version.docs.map((doc) => [doc.id, doc]));
      const idsIn = (items) =>
        items.flatMap(({type, id, link, items: inside}) => [
          ...(type === 'doc' ? [id] : link?.type === 'doc' ? [link.id] : []),
          ...(inside ? idsIn(inside) : []),
        ]);
      const inSidebars = Object.values(version.sidebars).flatMap(idsIn);
      docs = [...new Set([...inSidebars, ...byId.keys()])].map((id) => byId.get(id));
    },

    async postBuild({outDir, baseUrl}) {
      const pages = docs.flatMap(({permalink, frontMatter}) => {
        const place = path.join(outDir, decodeURI(permalink.slice(baseUrl.length)));
        const file = [path.join(place, 'index.html'), `${place}.html`].find(fs.existsSync);
        const page = file && readPage(fs.readFileSync(file, 'utf8'));
        if (!page) return [];
        const {description, keywords, topics} = frontMatter;
        const about = [description, keywords, topics].flat().filter(Boolean).join(', ');
        return [{url: permalink, ...page, ...(about && {about})}];
      });
      fs.writeFileSync(path.join(outDir, 'search.json'), JSON.stringify(pages));
    },
  };
}
