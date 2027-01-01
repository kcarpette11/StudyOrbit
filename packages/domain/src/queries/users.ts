import { prisma } from "@project/db";
import type { CreateUserInput } from "../schemas/user";

export function getMe(userId: string) {
  return prisma.user.findUnique({ where: { id: userId } });
}


export function createMe(userId: string, input: CreateUserInput) {
  return prisma.user.create({ data: { id: userId, ...input } });
}