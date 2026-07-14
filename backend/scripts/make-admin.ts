import "dotenv/config";
import { prisma } from "../src/lib/prisma";

async function main() {
  const usernameOrEmail = process.argv[2];
  if (!usernameOrEmail) {
    console.error("Usage: npm run make-admin -- <username-or-email>");
    process.exit(1);
  }

  const user = await prisma.user.findFirst({
    where: { OR: [{ username: usernameOrEmail }, { email: usernameOrEmail }] },
  });
  if (!user) {
    console.error(`No user found matching "${usernameOrEmail}"`);
    process.exit(1);
  }

  await prisma.user.update({ where: { id: user.id }, data: { isAdmin: true } });
  console.log(`✓ ${user.username} (${user.email}) is now an admin.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
