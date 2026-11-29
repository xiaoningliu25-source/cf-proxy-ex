import { compute } from '@prisma/composer-prisma-cloud';
import nodeBuild from '@prisma/composer/node';

// The proxy is a plain Node HTTP server: the build inlines this declaration,
// _worker.js and the Composer runtime into dist/server.mjs.
export default compute({
  name: 'proxy',
  deps: {},
  build: nodeBuild({ module: import.meta.url, entry: './dist/server.mjs' }),
});
