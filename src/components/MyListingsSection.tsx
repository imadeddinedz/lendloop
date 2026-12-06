"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import type { Id } from "../../convex/_generated/dataModel";
import { api } from "../../convex/_generated/api";
import {
  CATEGORY_LABELS,
  TOOL_CATEGORIES,
  TOOL_CONDITIONS,
  type ToolCategory,
  type ToolCondition,
} from "@/lib/domain";
import {
  extractConvexErrorMessage,
  ToolCategoryBadge,
  ToolConditionBadge,
  ToolStatusBadge,
} from "./StatusBadges";

export function MyListingsSection() {
  const listings = useQuery(api.tools.listMyListings, {});
  const createTool = useMutation(api.tools.createTool);
  const updateTool = useMutation(api.tools.updateTool);
  const toggleAvailability = useMutation(api.tools.toggleToolAvailability);
  const deleteTool = useMutation(api.tools.deleteTool);

  const [name, setName] = useState("");
  const [category, setCategory] = useState<ToolCategory>("power-tools");
  const [condition, setCondition] = useState<ToolCondition>("good");
  const [description, setDescription] = useState("");
  const [editingId, setEditingId] = useState<Id<"tools"> | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: "error" | "success";
    text: string;
  } | null>(null);

  function resetForm() {
    setName("");
    setCategory("power-tools");
    setCondition("good");
    setDescription("");
    setEditingId(null);
  }

  async function handleSaveTool(e: React.FormEvent) {
    e.preventDefault();
    setBusyKey("save-form");
    setFeedback(null);
    try {
      if (editingId) {
        await updateTool({
          toolId: editingId,
          name,
          category,
          condition,
          description,
        });
        setFeedback({ kind: "success", text: "Tool listing updated." });
      } else {
        await createTool({ name, category, condition, description });
        setFeedback({ kind: "success", text: "New tool added to catalog." });
      }
      resetForm();
    } catch (err) {
      setFeedback({ kind: "error", text: extractConvexErrorMessage(err) });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleToggle(toolId: Id<"tools">) {
    setBusyKey(`toggle:${toolId}`);
    setFeedback(null);
    try {
      await toggleAvailability({ toolId });
    } catch (err) {
      setFeedback({ kind: "error", text: extractConvexErrorMessage(err) });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDelete(toolId: Id<"tools">) {
    setBusyKey(`delete:${toolId}`);
    setFeedback(null);
    try {
      await deleteTool({ toolId });
      if (editingId === toolId) {
        resetForm();
      }
      setFeedback({ kind: "success", text: "Listing deleted." });
    } catch (err) {
      setFeedback({ kind: "error", text: extractConvexErrorMessage(err) });
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <section aria-labelledby="my-listings-heading" className="space-y-6">
      <div>
        <h2
          id="my-listings-heading"
          className="text-lg font-semibold text-slate-900"
        >
          {editingId ? "Edit Tool Listing" : "Add a Tool to LendLoop"}
        </h2>
        <p className="text-xs text-slate-600">
          List tools you own, adjust availability, or manage details anytime.
        </p>
      </div>

      {feedback && (
        <div
          role="alert"
          className={`rounded-lg border px-4 py-2.5 text-sm ${
            feedback.kind === "error"
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          {feedback.text}
        </div>
      )}

      <form
        onSubmit={(e) => void handleSaveTool(e)}
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="text-xs font-medium text-slate-700 sm:col-span-1">
            Tool name
            <input
              type="text"
              required
              minLength={2}
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="DeWalt 20V Cordless Drill"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </label>
          <label className="text-xs font-medium text-slate-700">
            Category
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ToolCategory)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              {TOOL_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-700">
            Condition
            <select
              value={condition}
              onChange={(e) => setCondition(e.target.value as ToolCondition)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm capitalize text-slate-900"
            >
              {TOOL_CONDITIONS.map((cond) => (
                <option key={cond} value={cond}>
                  {cond}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="block text-xs font-medium text-slate-700">
          Description &amp; included accessories
          <textarea
            required
            minLength={5}
            maxLength={1000}
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Includes two charged batteries, charger, and masonry bit kit."
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
          />
        </label>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={busyKey === "save-form"}
            className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            {busyKey === "save-form"
              ? "Saving..."
              : editingId
                ? "Save Changes"
                : "Publish Tool"}
          </button>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel Edit
            </button>
          )}
        </div>
      </form>

      <div className="space-y-3">
        <h3 className="text-base font-semibold text-slate-900">
          Your Listed Tools
        </h3>
        {listings === undefined ? (
          <p className="text-sm text-slate-500">Loading your tools...</p>
        ) : listings.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600">
            You have not listed any tools yet.
          </p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {listings.map((tool) => (
              <article
                key={tool._id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="font-semibold text-slate-900">{tool.name}</h4>
                    <ToolStatusBadge status={tool.status} />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <ToolCategoryBadge category={tool.category} />
                    <ToolConditionBadge condition={tool.condition} />
                  </div>
                  <p className="text-sm text-slate-600">{tool.description}</p>
                  <p className="text-xs text-slate-500">
                    Pending requests: {tool.pendingLoansCount} &middot; Active
                    loans: {tool.activeLoansCount}
                  </p>
                </div>

                <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(tool._id);
                      setName(tool.name);
                      setCategory(tool.category);
                      setCondition(tool.condition);
                      setDescription(tool.description);
                      setFeedback(null);
                    }}
                    className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={busyKey === `toggle:${tool._id}`}
                    onClick={() => void handleToggle(tool._id)}
                    className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    {tool.status === "available"
                      ? "Mark Unavailable"
                      : "Mark Available"}
                  </button>
                  <button
                    type="button"
                    disabled={busyKey === `delete:${tool._id}`}
                    onClick={() => void handleDelete(tool._id)}
                    className="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                  >
                    Delete
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
