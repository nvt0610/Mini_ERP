import { Module } from '@nestjs/common';
import { ItemController } from './item/item.controller';
import { ItemService } from './item/item.service';
import {
  ItemGroupController,
  ModeOfPaymentController,
  UomController,
  WarehouseController,
} from './named/named-master';
import {
  CustomerController,
  SupplierController,
} from './party/party.controllers';

/** Master data (Overview 5.3). Quyền: docs/MiniERP_Roles.md mục 4. */
@Module({
  controllers: [
    ItemGroupController,
    UomController,
    WarehouseController,
    ItemController,
    CustomerController,
    SupplierController,
    ModeOfPaymentController,
  ],
  providers: [ItemService],
  exports: [ItemService],
})
export class MasterModule {}
