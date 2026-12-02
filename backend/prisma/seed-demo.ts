/**
 * Dữ liệu demo (master data + 1 user mỗi role) để thử Swagger / làm FE.
 * Chạy: npm run seed:demo   (cần SEED_DEMO_PASSWORD >= 8 ký tự trong .env)
 * Chạy lại an toàn: chỉ tạo cái chưa có, không đổi mật khẩu / dữ liệu đã có.
 * Chứng từ (PO, SO, ...) cố ý KHÔNG seed thẳng vào DB — hãy tạo qua API để sổ kho,
 * công nợ, status được tính đúng như thật.
 */
import 'dotenv/config';
import { PrismaClient, Role } from '@prisma/client';
import { hashPassword } from '../src/modules/auth/password';

const prisma = new PrismaClient();

const USERS: [string, string, Role[]][] = [
  ['kho@minierp.local', 'Thủ kho', [Role.STOCK]],
  ['banhang@minierp.local', 'Nhân viên bán hàng', [Role.SALES]],
  ['muahang@minierp.local', 'Nhân viên mua hàng', [Role.PURCHASE]],
  [
    'kho.muahang@minierp.local',
    'Thủ kho kiêm nhận hàng',
    [Role.STOCK, Role.PURCHASE],
  ],
];
const GROUPS = ['Văn phòng phẩm', 'Thiết bị điện tử', 'Dịch vụ'];
const UOMS = ['Cái', 'Hộp', 'Ram', 'Giờ'];
const WAREHOUSES = ['Kho chính', 'Kho cửa hàng'];
// [mã, tên, nhóm, đvt, hàng kho?, tồn tối thiểu, giá mua, giá bán]
const ITEMS: [
  string,
  string,
  string,
  string,
  boolean,
  number,
  number,
  number,
][] = [
  ['BUT-XANH', 'Bút bi xanh', 'Văn phòng phẩm', 'Hộp', true, 20, 45000, 60000],
  ['GIAY-A4', 'Giấy A4 70gsm', 'Văn phòng phẩm', 'Ram', true, 50, 62000, 80000],
  ['SO-TAY', 'Sổ tay bìa da', 'Văn phòng phẩm', 'Cái', true, 10, 35000, 55000],
  [
    'CHUOT-KD',
    'Chuột không dây',
    'Thiết bị điện tử',
    'Cái',
    true,
    5,
    150000,
    220000,
  ],
  [
    'BAN-PHIM',
    'Bàn phím cơ',
    'Thiết bị điện tử',
    'Cái',
    true,
    3,
    650000,
    890000,
  ],
  ['DV-LAPDAT', 'Lắp đặt tại chỗ', 'Dịch vụ', 'Giờ', false, 0, 0, 200000],
];
const CUSTOMERS: [string, string, string][] = [
  ['Công ty TNHH An Phát', '0901000001', 'muahang@anphat.vn'],
  ['Cửa hàng Minh Tâm', '0901000002', 'minhtam@gmail.com'],
  ['Trường THCS Hoà Bình', '0901000003', 'vanphong@thcshoabinh.edu.vn'],
];
const SUPPLIERS: [string, string, string][] = [
  ['Văn phòng phẩm Hồng Hà', '0281000001', 'sales@hongha.vn'],
  ['Phân phối điện tử Sao Việt', '0281000002', 'order@saoviet.vn'],
];

async function main(): Promise<void> {
  const password = process.env.SEED_DEMO_PASSWORD;
  if (!password || password.length < 8) {
    throw new Error('Cần SEED_DEMO_PASSWORD (>= 8 ký tự) trong .env');
  }
  const hash = await hashPassword(password);

  for (const [email, full_name, roles] of USERS) {
    const exists = await prisma.user.findUnique({ where: { email } });
    if (!exists) {
      await prisma.user.create({
        data: {
          email,
          full_name,
          password_hash: hash,
          roles: { create: roles.map((role) => ({ role })) },
        },
      });
    }
  }
  const upsertName =
    <T>(fn: (name: string) => Promise<T>) =>
    (names: string[]) =>
      Promise.all(names.map(fn));
  await upsertName((name) =>
    prisma.itemGroup.upsert({ where: { name }, create: { name }, update: {} }),
  )(GROUPS);
  await upsertName((name) =>
    prisma.uom.upsert({ where: { name }, create: { name }, update: {} }),
  )(UOMS);
  await upsertName((name) =>
    prisma.warehouse.upsert({ where: { name }, create: { name }, update: {} }),
  )(WAREHOUSES);
  for (const name of ['Cash', 'Bank Transfer']) {
    await prisma.modeOfPayment.upsert({
      where: { name },
      create: { name },
      update: {},
    });
  }

  const groupId = new Map(
    (await prisma.itemGroup.findMany()).map((g) => [g.name, g.id]),
  );
  const uomId = new Map(
    (await prisma.uom.findMany()).map((u) => [u.name, u.id]),
  );
  for (const [code, name, group, uom, isStock, minQty, buy, sell] of ITEMS) {
    await prisma.item.upsert({
      where: { item_code: code },
      update: {},
      create: {
        item_code: code,
        item_name: name,
        item_group_id: groupId.get(group)!,
        uom_id: uomId.get(uom)!,
        is_stock_item: isStock,
        min_qty: minQty,
        standard_buying_rate: buy,
        standard_selling_rate: sell,
      },
    });
  }
  for (const [customer_name, phone, email] of CUSTOMERS) {
    if (!(await prisma.customer.findFirst({ where: { customer_name } }))) {
      await prisma.customer.create({ data: { customer_name, phone, email } });
    }
  }
  for (const [supplier_name, phone, email] of SUPPLIERS) {
    if (!(await prisma.supplier.findFirst({ where: { supplier_name } }))) {
      await prisma.supplier.create({ data: { supplier_name, phone, email } });
    }
  }
  console.log(
    `Demo: ${USERS.length} user (mật khẩu = SEED_DEMO_PASSWORD), ${ITEMS.length} mặt hàng, ` +
      `${WAREHOUSES.length} kho, ${CUSTOMERS.length} khách, ${SUPPLIERS.length} NCC.`,
  );
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
