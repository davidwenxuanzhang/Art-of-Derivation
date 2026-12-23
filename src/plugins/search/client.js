// Takes the place of the search plugin's own searchByWorker.js: the search box and the
// results page ask here. The work is done in worker.js, so that typing never stutters.
let worker;
let count = 0;
const waiting = new Map();

function ask(question) {
  // The notes are only collected by `npm run build`, so there is nothing to ask before
  if (process.env.NODE_ENV !== 'production') return Promise.resolve([]);
  if (!worker) {
    worker = new Worker(new URL('./worker.js', import.meta.url));
    worker.onmessage = ({data: {id, results}}) => {
      waiting.get(id)(results);
      waiting.delete(id);
    };
  }
  count += 1;
  worker.postMessage({id: count, ...question});
  return new Promise((resolve) => waiting.set(count, resolve));
}

export function fetchIndexesByWorker(baseUrl) {
  return ask({baseUrl});
}

export function searchByWorker(baseUrl, context, typed, limit) {
  return ask({baseUrl, typed, limit});
}
