// Runs next to the page: loads the notes once, and answers what client.js asks
import {createSearch} from './engine';
import {forSearchBox, forResultsPage} from './results';

const IN_THE_BOX = 8; // more than that is asked for by the results page

let search;

async function load(baseUrl) {
  const response = await fetch(`${baseUrl}search.json`);
  if (!response.ok) throw new Error(`No search.json: ${response.status}`);
  return createSearch(await response.json());
}

onmessage = async ({data: {id, baseUrl, typed, limit}}) => {
  let results = [];
  try {
    search ??= load(baseUrl);
    const find = await search;
    if (typed) {
      results =
        limit > IN_THE_BOX
          ? find(typed, {limit, length: 96}).map(forResultsPage)
          : find(typed, {limit, length: 70, perPage: 3}).map(forSearchBox);
    }
  } catch (error) {
    search = undefined; // no connection, for example: try again next time
    console.error(error);
  }
  postMessage({id, results});
};
