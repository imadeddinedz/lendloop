/* eslint-disable */
/**
 * Generated offline Convex `api` utility.
 * Run `npx convex dev` to regenerate from your live Convex deployment.
 */
import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";
import type * as admin from "../admin.js";
import type * as loans from "../loans.js";
import type * as notifications from "../notifications.js";
import type * as tools from "../tools.js";
import type * as users from "../users.js";

declare const fullApi: ApiFromModules<{
  "admin": typeof admin;
  "loans": typeof loans;
  "notifications": typeof notifications;
  "tools": typeof tools;
  "users": typeof users;
}>;
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;
