import type { components } from '@/shared/api/openapi';
import type {
  BedDetail,
  BedOccupantSummary,
  BedSummary,
  BedTariffSummary,
  CreateBedInput,
  CreateBedTariffInput,
  CreateRoomInput,
  CreateWardInput,
  RoomSummary,
  UpdateBedInput,
  UpdateBedStatusInput,
  UpdateWardInput,
  WardSummary,
} from './types';

// Compile-time checks: will fail tsc if frontend types deviate from openapi.d.ts
type ApiSchemas = components['schemas'];

type AssertSubtype<T extends Expected, Expected> = T;

export type _CheckBedSummary = AssertSubtype<BedSummary, ApiSchemas['BedSummary']>;
export type _CheckBedDetail = AssertSubtype<BedDetail, ApiSchemas['BedDetail']>;
export type _CheckBedOccupant = AssertSubtype<BedOccupantSummary, ApiSchemas['BedOccupantSummary']>;
export type _CheckWardSummary = AssertSubtype<WardSummary, ApiSchemas['WardSummary']>;
export type _CheckRoomSummary = AssertSubtype<RoomSummary, ApiSchemas['RoomSummary']>;
export type _CheckBedTariff = AssertSubtype<BedTariffSummary, ApiSchemas['BedTariffSummary']>;
export type _CheckUpdateBedStatus = AssertSubtype<UpdateBedStatusInput, ApiSchemas['UpdateBedStatusInput']>;
export type _CheckCreateWard = AssertSubtype<CreateWardInput, ApiSchemas['CreateWardInput']>;
export type _CheckUpdateWard = AssertSubtype<UpdateWardInput, ApiSchemas['UpdateWardInput']>;
export type _CheckCreateRoom = AssertSubtype<CreateRoomInput, ApiSchemas['CreateRoomInput']>;
export type _CheckCreateBed = AssertSubtype<CreateBedInput, ApiSchemas['CreateBedInput']>;
export type _CheckUpdateBed = AssertSubtype<UpdateBedInput, ApiSchemas['UpdateBedInput']>;
export type _CheckCreateTariff = AssertSubtype<CreateBedTariffInput, ApiSchemas['CreateBedTariffInput']>;

