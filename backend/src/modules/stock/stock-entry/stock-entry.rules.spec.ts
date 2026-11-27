import { StockEntryType } from '../../../common/erp-enums';
import { checkWarehouses } from './stock-entry.rules';

const { MATERIAL_RECEIPT, MATERIAL_ISSUE, MATERIAL_TRANSFER } = StockEntryType;

describe('checkWarehouses', () => {
  it.each([
    [MATERIAL_RECEIPT, { t_warehouse_id: 'B' }, true],
    [MATERIAL_RECEIPT, { s_warehouse_id: 'A' }, false],
    [MATERIAL_RECEIPT, { s_warehouse_id: 'A', t_warehouse_id: 'B' }, false],
    [MATERIAL_ISSUE, { s_warehouse_id: 'A' }, true],
    [MATERIAL_ISSUE, { t_warehouse_id: 'B' }, false],
    [MATERIAL_ISSUE, { s_warehouse_id: 'A', t_warehouse_id: 'B' }, false],
    [MATERIAL_TRANSFER, { s_warehouse_id: 'A', t_warehouse_id: 'B' }, true],
    [MATERIAL_TRANSFER, { s_warehouse_id: 'A' }, false],
    [MATERIAL_TRANSFER, { s_warehouse_id: 'A', t_warehouse_id: 'A' }, false],
  ])('%s %j → hợp lệ: %s', (type, line, ok) => {
    expect(checkWarehouses(type, line) === null).toBe(ok);
  });
});
