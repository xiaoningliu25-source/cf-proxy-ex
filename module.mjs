import { appRoot } from '@prisma/composer';

import service from './service.mjs';

export default appRoot('cf-proxy-ex', ({ provision }) => {
  provision(service);
});
