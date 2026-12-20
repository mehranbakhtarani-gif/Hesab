import type {
  ChequeItem,
  DyeLotRecord,
  FifoCostLayer,
  ImportDossier,
  InstallmentPlanRecord,
  InventoryItem,
  InvoiceRecord,
  JournalEntry,
  PettyCashFund,
  WarehouseMovement,
  WarehouseSlipRecord,
} from '../types';
import { STORAGE_KEYS } from './storage';

/** A snapshot contains only the canonical slices changed by one user action. */
export interface UndoPayload {
  label: string;
  journals?: JournalEntry[];
  invoices?: InvoiceRecord[];
  cheques?: ChequeItem[];
  inventory?: InventoryItem[];
  movements?: WarehouseMovement[];
  fifoLayers?: FifoCostLayer[];
  pettyCash?: PettyCashFund[];
  importDossiers?: ImportDossier[];
  dyeLots?: DyeLotRecord[];
  warehouseSlips?: WarehouseSlipRecord[];
  installments?: InstallmentPlanRecord[];
}

/** Build an atomic restore batch without touching unrelated or newer peer data. */
export function buildUndoRestoreValues(snapshot: UndoPayload): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  if (snapshot.journals !== undefined) values[STORAGE_KEYS.journals] = snapshot.journals;
  if (snapshot.invoices !== undefined) values[STORAGE_KEYS.invoices] = snapshot.invoices;
  if (snapshot.cheques !== undefined) values[STORAGE_KEYS.cheques] = snapshot.cheques;
  if (snapshot.inventory !== undefined) values[STORAGE_KEYS.inventory] = snapshot.inventory;
  if (snapshot.movements !== undefined) values[STORAGE_KEYS.movements] = snapshot.movements;
  if (snapshot.fifoLayers !== undefined) values[STORAGE_KEYS.fifoLayers] = snapshot.fifoLayers;
  if (snapshot.pettyCash !== undefined) values[STORAGE_KEYS.pettyCash] = snapshot.pettyCash;
  if (snapshot.importDossiers !== undefined) values[STORAGE_KEYS.importDossiers] = snapshot.importDossiers;
  if (snapshot.dyeLots !== undefined) values[STORAGE_KEYS.dyeLots] = snapshot.dyeLots;
  if (snapshot.warehouseSlips !== undefined) values[STORAGE_KEYS.warehouseSlips] = snapshot.warehouseSlips;
  if (snapshot.installments !== undefined) values[STORAGE_KEYS.installments] = snapshot.installments;
  return values;
}
