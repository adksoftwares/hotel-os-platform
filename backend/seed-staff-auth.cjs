const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');
const prisma = new PrismaClient();

async function run() {
  const properties = await prisma.property.findMany();
  let property = properties[0];
  if (!property) {
    property = await prisma.property.create({
      data: { name: 'Grand ADK Hotel', propertyCode: 'ADK001' }
    });
  }

  const superHash = await bcrypt.hash('Super@123', 10);
  const superAdminCustomHash = await bcrypt.hash('Admin@123', 10);
  const hotel001Hash = await bcrypt.hash('hotel001', 10);

  // 1. superadmin@hotel.com
  await prisma.user.upsert({
    where: { email: 'superadmin@hotel.com' },
    update: { passwordHash: superHash, role: 'SUPER_ADMIN', username: 'superadmin', isActive: true },
    create: {
      email: 'superadmin@hotel.com',
      username: 'superadmin',
      firstName: 'Super',
      lastName: 'Admin',
      passwordHash: superHash,
      role: 'SUPER_ADMIN',
      isActive: true,
      propertyId: property.id
    }
  });

  // 2. super_admin@gmail.com
  await prisma.user.upsert({
    where: { email: 'super_admin@gmail.com' },
    update: { passwordHash: superAdminCustomHash, username: 'super_admin', role: 'SUPER_ADMIN', isActive: true },
    create: {
      email: 'super_admin@gmail.com',
      username: 'super_admin',
      firstName: 'Super',
      lastName: 'Admin',
      passwordHash: superAdminCustomHash,
      role: 'SUPER_ADMIN',
      isActive: true,
      propertyId: property.id
    }
  });

  // 3. Purge fake demo admin@hotel.com from database
  await prisma.user.deleteMany({
    where: {
      OR: [
        { email: 'admin@hotel.com' },
        { username: 'admin' }
      ]
    }
  });

  // 4. hotel001 (Hotel Admin created by Super Admin)
  await prisma.user.upsert({
    where: { email: 'hotel001@hotel.com' },
    update: { passwordHash: hotel001Hash, role: 'ADMIN', username: 'hotel001', isActive: true },
    create: {
      email: 'hotel001@hotel.com',
      username: 'hotel001',
      firstName: 'Hotel',
      lastName: 'Admin 001',
      passwordHash: hotel001Hash,
      role: 'ADMIN',
      isActive: true,
      propertyId: property.id
    }
  });

  console.log('SUCCESS_PURGED_AND_SEEDED');
  const all = await prisma.user.findMany({ select: { id: true, email: true, username: true, role: true, isActive: true } });
  console.log(JSON.stringify(all, null, 2));
}

run().catch(console.error).finally(() => prisma.$disconnect());
