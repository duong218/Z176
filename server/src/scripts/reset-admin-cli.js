/**
 * Script CLI Đặt lại mật khẩu Quản trị viên (Reset Admin CLI).
 * 
 * Cách dùng:
 *   1. Dùng mật khẩu ngẫu nhiên hoặc lấy từ .env:
 *      npm run reset-admin
 *   2. Tự đặt mật khẩu mong muốn:
 *      npm run reset-admin -- "MatKhauMoiCuaBan"
 *   3. Chỉ định cả username lẫn mật khẩu:
 *      npm run reset-admin -- "admin@z176.vn" "MatKhauMoiCuaBan"
 */

import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { assertRuntimeEnv, env } from '../config/env.js';
import { User, Role } from '../models/index.js';

function generateRandomPassword(length = 10) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%';
  let password = '';
  for (let i = 0; i < length; i++) {
    password += chars[crypto.randomInt(0, chars.length)];
  }
  return password;
}

async function main() {
  assertRuntimeEnv();
  await connectDatabase();

  const args = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));

  // Xác định username Admin mục tiêu
  let targetUsername = env.adminSeedEmail?.trim().toLowerCase();
  let targetPassword = null;

  if (args.length === 1) {
    // Nếu truyền 1 tham số:
    // Nếu có dạng email hoặc trùng admin username thì coi là username, ngược lại coi là password
    if (args[0].includes('@')) {
      targetUsername = args[0].trim().toLowerCase();
    } else {
      targetPassword = args[0];
    }
  } else if (args.length >= 2) {
    targetUsername = args[0].trim().toLowerCase();
    targetPassword = args[1];
  }

  // Tìm role admin
  const adminRole = await Role.findOne({ code: 'admin' }).lean();
  if (!adminRole) {
    throw new Error('Không tìm thấy vai trò "admin" trong CSDL. Hãy chạy "npm run seed" trước.');
  }

  // Tìm tài khoản Admin
  let adminUser = null;
  if (targetUsername) {
    adminUser = await User.findOne({ username: targetUsername });
  }

  // Nếu không tìm thấy theo username từ .env, tìm bất kỳ tài khoản nào mang vai trò admin
  if (!adminUser) {
    adminUser = await User.findOne({ roleId: adminRole._id });
    if (adminUser) {
      targetUsername = adminUser.username;
    }
  }

  if (!adminUser) {
    throw new Error(
      `Không tìm thấy tài khoản Quản trị viên nào trong hệ thống${
        targetUsername ? ` (đã tìm username: "${targetUsername}")` : ''
      }. Hãy kiểm tra CSDL hoặc chạy "npm run seed".`,
    );
  }

  // Nếu chưa có mật khẩu truyền vào, dùng ADMIN_SEED_PASSWORD hoặc sinh ngẫu nhiên an toàn
  const finalPassword = targetPassword || env.adminSeedPassword || generateRandomPassword(10);
  const passwordHash = await bcrypt.hash(finalPassword, env.bcryptSaltRounds);

  // Cập nhật tài khoản Admin
  adminUser.passwordHash = passwordHash;
  adminUser.isActive = true;
  adminUser.mustChangePassword = true;
  adminUser.failedLoginAttempts = 0;
  adminUser.lockUntil = null;
  adminUser.lockedAt = null;
  adminUser.tokenVersion = (adminUser.tokenVersion || 0) + 1; // Thu hồi mọi phiên đăng nhập cũ

  await adminUser.save();

  // In thông tin phản hồi ra console
  // eslint-disable-next-line no-console
  console.info('\n======================================================');
  // eslint-disable-next-line no-console
  console.info('   KHÔI PHỤC MẬT KHẨU QUẢN TRỊ VIÊN (ADMIN) THÀNH CÔNG');
  // eslint-disable-next-line no-console
  console.info('======================================================');
  // eslint-disable-next-line no-console
  console.info(`👤 Tên đăng nhập : ${adminUser.username}`);
  // eslint-disable-next-line no-console
  console.info(`🔑 Mật khẩu mới   : ${finalPassword}`);
  // eslint-disable-next-line no-console
  console.info(`⚡ Trạng thái     : Đã mở khóa, xóa đếm đăng nhập sai`);
  // eslint-disable-next-line no-console
  console.info(`🔒 Bắt buộc đổi MK: Có (mustChangePassword = true)`);
  // eslint-disable-next-line no-console
  console.info('======================================================\n');

  await disconnectDatabase();
}

main().catch(async (err) => {
  // eslint-disable-next-line no-console
  console.error('\n❌ [reset-admin] Lỗi:', err.message);
  try {
    await disconnectDatabase();
  } catch {
    // ignore
  }
  process.exit(1);
});

