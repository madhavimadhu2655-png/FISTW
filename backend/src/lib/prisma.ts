import { PrismaClient } from "@prisma/client";

// Single shared Prisma instance to avoid exhausting DB connections
// during hot-reload in development.
export const prisma = new PrismaClient();
