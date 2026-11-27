import { DUMMY_PASSWORD_HASH, hashPassword, verifyPassword } from './password';

describe('password', () => {
  it('hash rồi verify đúng mật khẩu', async () => {
    const stored = await hashPassword('mat-khau-dung');
    expect(stored.startsWith('scrypt$')).toBe(true);
    await expect(verifyPassword('mat-khau-dung', stored)).resolves.toBe(true);
  });

  it('sai mật khẩu → false', async () => {
    const stored = await hashPassword('mat-khau-dung');
    await expect(verifyPassword('mat-khau-sai', stored)).resolves.toBe(false);
  });

  it('cùng mật khẩu băm 2 lần ra 2 chuỗi khác nhau (salt ngẫu nhiên)', async () => {
    expect(await hashPassword('x'.repeat(10))).not.toBe(
      await hashPassword('x'.repeat(10)),
    );
  });

  it('hash hỏng hoặc hash giả → false, không throw', async () => {
    await expect(verifyPassword('abc', 'không-phải-hash')).resolves.toBe(false);
    await expect(verifyPassword('abc', DUMMY_PASSWORD_HASH)).resolves.toBe(
      false,
    );
  });
});
