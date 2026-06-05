import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import "dotenv/config";

const prisma = new PrismaClient();

const SEEDS = {
  INTERN_ROLL: 16112005n,
  EMPLOYEE_ID: 18032005n,
  CERTIFICATE_INT: 1n,
  CERTIFICATE_APP: 1n,
  CERTIFICATE_EMP: 1n,
  CERTIFICATE_EXP: 1n,
  OFFER_LETTER: 1n,
} as const;

async function main() {
  // 1. Identity sequences
  for (const [key, value] of Object.entries(SEEDS)) {
    await prisma.identitySequence.upsert({
      where: { key: key as any },
      update: {},
      create: { key: key as any, nextValue: value },
    });
  }

  // 2. Leadership / admin bootstrap users.
  //
  // These five seeded accounts are the only ones created automatically. Every
  // other user (Supervisors, Employees, Interns, Applicants) is provisioned
  // by HR / Admin from the running portal.
  //
  // All seeded users share a temporary password and must change it on first
  // login (`mustChangePassword: true`).
  const TEMP_PASSWORD = process.env.SEED_TEMP_PASSWORD ?? "Allied@2026";
  const passwordHash = await bcrypt.hash(TEMP_PASSWORD, 12);

  const leaders: Array<{ email: string; fullName: string; role: "CEO" | "DIRECTOR" | "ADMIN_HR" | "AUTOMATION" }> = [
    {
      email: "ahsanalialliedsoftwareengineers01@gmail.com",
      fullName: "Muhammad Ahsan Ali",
      role: "CEO",
    },
    {
      email: "khadijaalliedsoftwareengineers02@gmail.com",
      fullName: "Khadija Ahsan",
      role: "CEO",
    },
    {
      email: "directoralliedsoftwareengineers07@gmail.com",
      fullName: "Director",
      role: "DIRECTOR",
    },
    {
      email: "hralliedsoftwareengineers16@gmail.com",
      fullName: "HR Department",
      role: "ADMIN_HR",
    },
    {
      email: "automationalliedsoftwareengineers18@gmail.com",
      fullName: "Automation Department",
      role: "AUTOMATION",
    },
  ];

  // Remove the legacy demo CEO account if it exists (was created by an
  // earlier version of this seed).
  await prisma.user.deleteMany({ where: { email: "ceo@allied.example" } });

  for (const u of leaders) {
    const email = u.email.toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      // Keep the password the user has already set; just refresh metadata so
      // re-running seed never overwrites a real password.
      await prisma.user.update({
        where: { email },
        data: { fullName: u.fullName, role: u.role, isActive: true },
      });
      console.log(`Updated existing ${u.role}: ${email}`);
    } else {
      await prisma.user.create({
        data: {
          email,
          fullName: u.fullName,
          passwordHash,
          role: u.role,
          isActive: true,
          mustChangePassword: true,
        },
      });
      console.log(`Seeded ${u.role}: ${email}  (${u.fullName})`);
    }
  }

  console.log("---");
  console.log(`Temporary password for newly-seeded users: ${TEMP_PASSWORD}`);
  console.log("All seeded users must change their password on first login.");
  console.log("Seed complete.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
