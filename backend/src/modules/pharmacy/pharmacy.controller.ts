import { authed } from '../../common/request-context.ts';
import { validate } from '../../common/validate.ts';
import {
  admissionIdParams,
  cancelIndentBody,
  createAdjustmentBody,
  createIndentBody,
  dispenseIndentBody,
  indentMedicinesQuery,
  listIndentsQuery,
  createMedicineBody,
  createPurchaseBody,
  createReturnBody,
  createSaleBody,
  createSupplierReturnBody,
  creditSupplierReturnBody,
  expiryReportQuery,
  listRegisterQuery,
  listSupplierReturnsQuery,
  sendSupplierReturnBody,
  witnessesQuery,
  dispensePrescriptionBody,
  idParams,
  listBatchesQuery,
  listMedicinesQuery,
  listPurchasesQuery,
  listSalesQuery,
  updateMedicineBody,
  visitIdParams,
} from './pharmacy.schemas.ts';
import { pharmacyService } from './pharmacy.service.ts';

export const pharmacyController = {
  getOverview: validate({}, async (req, res) => {
    res.json({ data: await pharmacyService.getOverview(authed(req.ctx)) });
  }),

  listMedicines: validate({ query: listMedicinesQuery }, async (req, res) => {
    res.json(await pharmacyService.listMedicines(authed(req.ctx), req.valid.query));
  }),

  getMedicine: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await pharmacyService.getMedicine(authed(req.ctx), req.valid.params.id) });
  }),

  createMedicine: validate({ body: createMedicineBody }, async (req, res) => {
    res.status(201).json({ data: await pharmacyService.createMedicine(authed(req.ctx), req.valid.body) });
  }),

  updateMedicine: validate({ params: idParams, body: updateMedicineBody }, async (req, res) => {
    res.json({ data: await pharmacyService.updateMedicine(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  listBatches: validate({ query: listBatchesQuery }, async (req, res) => {
    res.json(await pharmacyService.listBatches(authed(req.ctx), req.valid.query));
  }),

  listPurchases: validate({ query: listPurchasesQuery }, async (req, res) => {
    res.json(await pharmacyService.listPurchases(authed(req.ctx), req.valid.query));
  }),

  getPurchase: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await pharmacyService.getPurchase(authed(req.ctx), req.valid.params.id) });
  }),

  createPurchase: validate({ body: createPurchaseBody }, async (req, res) => {
    res.status(201).json({ data: await pharmacyService.createPurchase(authed(req.ctx), req.valid.body) });
  }),

  createAdjustment: validate({ body: createAdjustmentBody }, async (req, res) => {
    res.status(201).json({ data: await pharmacyService.createAdjustment(authed(req.ctx), req.valid.body) });
  }),

  listPrescriptions: validate({ query: listPurchasesQuery }, async (req, res) => {
    res.json(await pharmacyService.listPrescriptions(authed(req.ctx), req.valid.query as never));
  }),

  getPrescription: validate({ params: visitIdParams }, async (req, res) => {
    res.json({ data: await pharmacyService.getPrescription(authed(req.ctx), req.valid.params.visitId) });
  }),

  dispense: validate({ body: dispensePrescriptionBody }, async (req, res) => {
    res.status(201).json({ data: await pharmacyService.dispense(authed(req.ctx), req.valid.body) });
  }),

  listSales: validate({ query: listSalesQuery }, async (req, res) => {
    res.json(await pharmacyService.listSales(authed(req.ctx), req.valid.query));
  }),

  getSale: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await pharmacyService.getSale(authed(req.ctx), req.valid.params.id) });
  }),

  createSale: validate({ body: createSaleBody }, async (req, res) => {
    res.status(201).json({ data: await pharmacyService.createSale(authed(req.ctx), req.valid.body) });
  }),

  createReturn: validate({ body: createReturnBody }, async (req, res) => {
    res.status(201).json({ data: await pharmacyService.createReturn(authed(req.ctx), req.valid.body) });
  }),

  listIndentMedicines: validate({ query: indentMedicinesQuery }, async (req, res) => {
    res.json(await pharmacyService.listIndentMedicines(authed(req.ctx), req.valid.query));
  }),

  getIndentAdmission: validate({ params: admissionIdParams }, async (req, res) => {
    res.json({ data: await pharmacyService.indentAdmission(authed(req.ctx), req.valid.params.admissionId) });
  }),

  listIndents: validate({ query: listIndentsQuery }, async (req, res) => {
    res.json(await pharmacyService.listIndents(authed(req.ctx), req.valid.query));
  }),

  getIndent: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await pharmacyService.getIndent(authed(req.ctx), req.valid.params.id) });
  }),

  createIndent: validate({ body: createIndentBody }, async (req, res) => {
    res.status(201).json({ data: await pharmacyService.createIndent(authed(req.ctx), req.valid.body) });
  }),

  dispenseIndent: validate({ params: idParams, body: dispenseIndentBody }, async (req, res) => {
    res.json({ data: await pharmacyService.dispenseIndent(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  cancelIndent: validate({ params: idParams, body: cancelIndentBody }, async (req, res) => {
    res.json({ data: await pharmacyService.cancelIndent(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  listRegister: validate({ query: listRegisterQuery }, async (req, res) => {
    res.json(await pharmacyService.listRegister(authed(req.ctx), req.valid.query));
  }),

  expiryReport: validate({ query: expiryReportQuery }, async (req, res) => {
    res.json(await pharmacyService.expiryReport(authed(req.ctx), req.valid.query));
  }),

  substitutes: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await pharmacyService.substitutes(authed(req.ctx), req.valid.params.id) });
  }),

  listWitnesses: validate({ query: witnessesQuery }, async (req, res) => {
    res.json({ data: await pharmacyService.witnesses(authed(req.ctx), req.valid.query) });
  }),

  listSupplierReturns: validate({ query: listSupplierReturnsQuery }, async (req, res) => {
    res.json(await pharmacyService.listSupplierReturns(authed(req.ctx), req.valid.query));
  }),

  getSupplierReturn: validate({ params: idParams }, async (req, res) => {
    res.json({ data: await pharmacyService.getSupplierReturn(authed(req.ctx), req.valid.params.id) });
  }),

  createSupplierReturn: validate({ body: createSupplierReturnBody }, async (req, res) => {
    res.status(201).json({ data: await pharmacyService.createSupplierReturn(authed(req.ctx), req.valid.body) });
  }),

  sendSupplierReturn: validate({ params: idParams, body: sendSupplierReturnBody }, async (req, res) => {
    res.json({ data: await pharmacyService.sendSupplierReturn(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),

  creditSupplierReturn: validate({ params: idParams, body: creditSupplierReturnBody }, async (req, res) => {
    res.json({ data: await pharmacyService.creditSupplierReturn(authed(req.ctx), req.valid.params.id, req.valid.body) });
  }),
};
