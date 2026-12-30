/** Read-only files that ship with the app: seeds, sample packages and prepared broker replies. */
export interface AssetReader {
  json<T>(path: string): Promise<T>;
  bytes(path: string): Promise<Uint8Array>;
}

export class AssetMissing extends Error {
  constructor(readonly path: string) {
    super(`Asset not found: ${path}`);
    this.name = 'AssetMissing';
  }
}

export function fetchedAssets(fetcher: { fetch(url: string): Promise<Response> }): AssetReader {
  const get = async (path: string): Promise<Response> => {
    // Only the path matters to the binding. The development server refuses host names it does not know.
    const response = await fetcher.fetch(new URL(path, 'http://localhost').href);
    // An unknown path answers 200 with the app's own page, because the site is a single-page app.
    if (!response.ok || response.headers.get('content-type')?.startsWith('text/html')) throw new AssetMissing(path);
    return response;
  };
  return {
    json: async <T>(path: string) => (await get(path)).json() as Promise<T>,
    bytes: async (path) => new Uint8Array(await (await get(path)).arrayBuffer()),
  };
}
