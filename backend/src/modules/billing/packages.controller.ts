import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import { applyPackageBody, idParams, listPackagesQuery, packageBody, removePackageBody, updatePackageBody } from './billing.schemas.ts';
import { packagesService } from './packages.service.ts';

export const packagesController = {
  listPackages: validate({ query: listPackagesQuery }, async (req, res) => {
    res.json(await packagesService.listPackages(authed(req.ctx), req.valid.query));
  }),
  getPackage: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await packagesService.getPackage(authed(req.ctx), req.valid.params.id) });
  }),
  createPackage: validate({ body: packageBody }, async (req, res) => {
    res.status(201).json({ data: await packagesService.createPackage(authed(req.ctx), req.valid.body) });
  }),
  updatePackage: validate({ params: idParams, body: updatePackageBody }, async (req, res) => {
    res.json({ data: await packagesService.updatePackage(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
  applyPackage: validate({ params: idParams, body: applyPackageBody }, async (req, res) => {
    res.json({ data: await packagesService.applyPackage(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
  removePackage: validate({ params: idParams, body: removePackageBody }, async (req, res) => {
    res.json({ data: await packagesService.removePackage(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
};
