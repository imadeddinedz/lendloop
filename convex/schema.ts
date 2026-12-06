import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  users: defineTable({
    clerkId: v.string(),
    displayName: v.string(),
    role: v.union(v.literal("user"), v.literal("admin")),
    trustedLender: v.boolean(),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_clerkId", ["clerkId"]),

  tools: defineTable({
    name: v.string(),
    category: v.union(
      v.literal("power-tools"),
      v.literal("garden"),
      v.literal("kitchen"),
      v.literal("camping"),
      v.literal("electronics"),
      v.literal("other"),
    ),
    condition: v.union(v.literal("new"), v.literal("good"), v.literal("fair")),
    description: v.string(),
    status: v.union(v.literal("available"), v.literal("borrowed")),
    ownerId: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_ownerId", ["ownerId"])
    .index("by_category", ["category"])
    .index("by_status", ["status"]),

  loans: defineTable({
    toolId: v.id("tools"),
    toolNameSnapshot: v.optional(v.string()),
    ownerId: v.id("users"),
    borrowerId: v.id("users"),
    startDate: v.string(),
    endDate: v.string(),
    status: v.union(
      v.literal("pending"),
      v.literal("approved"),
      v.literal("declined"),
      v.literal("returned"),
    ),
    note: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
    approvedAt: v.optional(v.number()),
    returnedAt: v.optional(v.number()),
  })
    .index("by_toolId", ["toolId"])
    .index("by_ownerId", ["ownerId"])
    .index("by_borrowerId", ["borrowerId"])
    .index("by_status", ["status"]),

  automationEvents: defineTable({
    loanId: v.id("loans"),
    eventType: v.union(
      v.literal("loan_requested"),
      v.literal("loan_approved"),
      v.literal("loan_declined"),
      v.literal("loan_returned"),
      v.literal("notification_sent"),
      v.literal("overdue_reminder_sent"),
      v.literal("notification_failed"),
    ),
    idempotencyKey: v.string(),
    reminderDate: v.optional(v.string()),
    status: v.union(
      v.literal("queued"),
      v.literal("delivered"),
      v.literal("failed"),
    ),
    summary: v.string(),
    channel: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_loanId", ["loanId"])
    .index("by_idempotencyKey", ["idempotencyKey"]),
});
