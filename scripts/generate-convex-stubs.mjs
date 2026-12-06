import fs from "node:fs";
import path from "node:path";

const rootDir = process.cwd();
const convexDir = path.join(rootDir, "convex");
const generatedDir = path.join(convexDir, "_generated");

if (!fs.existsSync(convexDir)) {
  console.error("Missing convex/ directory; skipping stub generation.");
  process.exit(0);
}

fs.mkdirSync(generatedDir, { recursive: true });

// Discover top-level Convex modules (excluding _generated, lib, schema, auth.config, http)
const excludedFiles = new Set([
  "schema.ts",
  "auth.config.ts",
  "http.ts",
]);

const moduleNames = fs
  .readdirSync(convexDir, { withFileTypes: true })
  .filter(
    (entry) =>
      entry.isFile() &&
      entry.name.endsWith(".ts") &&
      !entry.name.endsWith(".d.ts") &&
      !excludedFiles.has(entry.name),
  )
  .map((entry) => entry.name.replace(/\.ts$/, ""))
  .sort();

const dataModelDts = `/* eslint-disable */
/**
 * Generated offline Convex data model types.
 * Run \`npx convex dev\` to regenerate from your live Convex deployment.
 */
import type {
  DataModelFromSchemaDefinition,
  DocumentByName,
  SystemTableNames,
  TableNamesInDataModel,
} from "convex/server";
import type { GenericId } from "convex/values";
import schema from "../schema.js";

export type TableNames = TableNamesInDataModel<DataModel>;
export type Doc<TableName extends TableNames> = DocumentByName<
  DataModel,
  TableName
>;
export type Id<TableName extends TableNames | SystemTableNames> =
  GenericId<TableName>;
export type DataModel = DataModelFromSchemaDefinition<typeof schema>;
`;

const serverDts = `/* eslint-disable */
/**
 * Generated offline Convex server utilities.
 * Run \`npx convex dev\` to regenerate from your live Convex deployment.
 */
import {
  ActionBuilder,
  GenericActionCtx,
  GenericDatabaseReader,
  GenericDatabaseWriter,
  GenericMutationCtx,
  GenericQueryCtx,
  HttpActionBuilder,
  MutationBuilder,
  QueryBuilder,
} from "convex/server";
import type { DataModel } from "./dataModel.js";

export declare const query: QueryBuilder<DataModel, "public">;
export declare const internalQuery: QueryBuilder<DataModel, "internal">;
export declare const mutation: MutationBuilder<DataModel, "public">;
export declare const internalMutation: MutationBuilder<DataModel, "internal">;
export declare const action: ActionBuilder<DataModel, "public">;
export declare const internalAction: ActionBuilder<DataModel, "internal">;
export declare const httpAction: HttpActionBuilder;

export type QueryCtx = GenericQueryCtx<DataModel>;
export type MutationCtx = GenericMutationCtx<DataModel>;
export type ActionCtx = GenericActionCtx<DataModel>;
export type DatabaseReader = GenericDatabaseReader<DataModel>;
export type DatabaseWriter = GenericDatabaseWriter<DataModel>;
`;

const serverJs = `/* eslint-disable */
/**
 * Generated offline Convex server utilities.
 * Run \`npx convex dev\` to regenerate from your live Convex deployment.
 */
import {
  actionGeneric,
  httpActionGeneric,
  internalActionGeneric,
  internalMutationGeneric,
  internalQueryGeneric,
  mutationGeneric,
  queryGeneric,
} from "convex/server";

export const query = queryGeneric;
export const internalQuery = internalQueryGeneric;
export const mutation = mutationGeneric;
export const internalMutation = internalMutationGeneric;
export const action = actionGeneric;
export const internalAction = internalActionGeneric;
export const httpAction = httpActionGeneric;
`;

const apiImports = moduleNames
  .map((name) => `import type * as ${name} from "../${name}.js";`)
  .join("\n");
const apiEntries = moduleNames
  .map((name) => `  "${name}": typeof ${name};`)
  .join("\n");

const apiDts = `/* eslint-disable */
/**
 * Generated offline Convex \`api\` utility.
 * Run \`npx convex dev\` to regenerate from your live Convex deployment.
 */
import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";
${apiImports}

declare const fullApi: ApiFromModules<{
${apiEntries}
}>;
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;
`;

const apiJs = `/* eslint-disable */
/**
 * Generated offline Convex \`api\` utility.
 * Run \`npx convex dev\` to regenerate from your live Convex deployment.
 */
import { anyApi } from "convex/server";

export const api = anyApi;
export const internal = anyApi;
`;

fs.writeFileSync(path.join(generatedDir, "dataModel.d.ts"), dataModelDts);
fs.writeFileSync(path.join(generatedDir, "server.d.ts"), serverDts);
fs.writeFileSync(path.join(generatedDir, "server.js"), serverJs);
fs.writeFileSync(path.join(generatedDir, "api.d.ts"), apiDts);
fs.writeFileSync(path.join(generatedDir, "api.js"), apiJs);

console.log(
  `Generated convex/_generated stubs for modules: ${moduleNames.join(", ")}`,
);
