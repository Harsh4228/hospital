// Public API of the mis module for other modules. MIS owns no tables; it only reads other
// modules' aggregates. app.ts imports mis.routes.ts directly.
export { misService } from './mis.service.ts';
