import { labOrdersService } from './lab-orders.service.ts';
import { labOutsourcedService } from './lab-outsourced.service.ts';
import { labPackagesService } from './lab-packages.service.ts';
import { labResultsService } from './lab-results.service.ts';
import { labTestsService } from './lab-tests.service.ts';

export { currentResults, judge, outsourceSummary } from './lab-helpers.ts';

// The public lab API, composed from one sub-service per area.
export const labService = {
  ...labTestsService,
  ...labOrdersService,
  ...labResultsService,
  ...labOutsourcedService,
  ...labPackagesService,
};
