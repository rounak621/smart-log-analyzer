import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const filter = searchParams.get("filter") || "all"; // all | flagged | invalid | normal
    const search = searchParams.get("search")?.trim() || "";
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const pageSize = Math.min(100, Math.max(5, parseInt(searchParams.get("pageSize") || "25", 10)));
    const sortBy = searchParams.get("sortBy") || "timestamp"; // timestamp | id | createdAt
    const sortOrder = searchParams.get("sortOrder") === "asc" ? "asc" : "desc";

    const where: Prisma.LogEntryWhereInput = {};

    // 1. Apply category filter
    if (filter === "flagged") {
      where.flaggedEntry = { isNot: null };
    } else if (filter === "invalid") {
      where.isValid = false;
    } else if (filter === "normal") {
      where.isValid = true;
      where.flaggedEntry = null;
    }

    // 2. Apply search filter (source, eventType, rawMessage, or validationIssue)
    if (search) {
      where.OR = [
        { source: { contains: search } },
        { eventType: { contains: search } },
        { rawMessage: { contains: search } },
        { validationIssue: { contains: search } },
      ];
    }

    // 3. Count total matching rows for pagination
    const totalCount = await prisma.logEntry.count({ where });

    // 4. Fetch paginated entries with joined flagged record
    const logs = await prisma.logEntry.findMany({
      where,
      include: {
        flaggedEntry: true,
      },
      orderBy: sortBy === "timestamp"
        ? [{ timestamp: sortOrder }, { id: sortOrder }]
        : [{ [sortBy]: sortOrder }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    });

    const totalPages = Math.ceil(totalCount / pageSize);

    return NextResponse.json({
      logs,
      pagination: {
        page,
        pageSize,
        totalCount,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
    });
  } catch (error: unknown) {
    const err = error instanceof Error ? error.message : String(error);
    console.error("[API/logs] Error listing logs:", err);
    return NextResponse.json({ error: "Failed to query logs" }, { status: 500 });
  }
}
