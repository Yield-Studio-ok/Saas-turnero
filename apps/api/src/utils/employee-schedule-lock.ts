import { NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";

export async function lockEmployeeSchedule(
  tx: Prisma.TransactionClient,
  businessId: string,
  employeeId: string,
): Promise<void> {
  // Serialize schedule and appointment writes for this professional until the transaction ends.
  const employees = await tx.$queryRaw<{ id: string }[]>`
    SELECT id
    FROM employees
    WHERE id = ${employeeId} AND "businessId" = ${businessId}
    FOR NO KEY UPDATE
  `;
  if (!employees.length) throw new NotFoundException("Employee not found in this business");
}
