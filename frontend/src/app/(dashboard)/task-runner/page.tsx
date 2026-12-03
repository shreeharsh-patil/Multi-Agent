"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Meter } from "@/components/flawik/meter";
import { StreamLog } from "@/components/flawik/stream-log";
import { Thinking } from "@/components/flawik/thinking";
import { MarkdownRenderer } from "@/components/markdown-renderer";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { getAccessToken } from "@/lib/auth-store";

interface TaskStep {
  index: number;
  title: string;
  status: "pending" | "running" | "completed";
  output?: string;
}

export default function TaskRunnerPage() {
  const [prompt, setPrompt] = useState("");
  const [isRunning, setIsRunning] = useState(false);
  const [steps, setSteps] = useState<TaskStep[]>([]);
  const [progress, setProgress] = useState(0);
  const [finalOutput, setFinalOutput] = useState("");
  const [error, setError] = useState("");

  const API_BASE = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:8000";

  const handleRun = async () => {
    if (!prompt.trim() || isRunning) return;

    setIsRunning(true);
    setSteps([]);
    setProgress(0);
    setFinalOutput("");
    setError("");

    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      const token = getAccessToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const response = await fetch(`${API_BASE}/api/task/run`, {
        method: "POST",
        headers,
        body: JSON.stringify({ prompt }),
      });

      if (!response.ok) {
        const text = await response.text().catch(() => '');
        let errMsg = `Task execution failed (${response.status})`;
        try {
          const parsed = JSON.parse(text);
          errMsg = parsed.detail || parsed.error || errMsg;
        } catch {
          if (text) errMsg = text.slice(0, 150);
        }
        throw new Error(errMsg);
      }

      if (!response.body) throw new Error("No response body");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split("\n\n");
        buffer = blocks.pop() || "";

        for (const block of blocks) {
          let event = "message";
          const dataLines: string[] = [];
          for (const line of block.split("\n")) {
            if (line.startsWith("event:")) event = line.slice(6).trim();
            if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart());
          }
          if (!dataLines.length) continue;

          try {
            const data = JSON.parse(dataLines.join("\n"));

            if (event === "task_start" && data.total_steps) {
              setSteps(
                Array.from({ length: data.total_steps }, (_, i) => ({
                  index: i + 1,
                  title: `Step ${i + 1}`,
                  status: "pending" as const,
                })),
              );
            } else if (event === "task_step") {
              setSteps((prev) =>
                prev.map((s) =>
                  s.index === data.step_index
                    ? {
                        ...s,
                        title: data.title || s.title,
                        status: data.status === "running" ? "running" : "completed",
                        output: data.output || s.output,
                      }
                    : s,
                ),
              );
            } else if (event === "task_progress") {
              setProgress(data.percent || 0);
            } else if (event === "task_complete") {
              setFinalOutput(data.output || "");
              setProgress(100);
              setSteps((prev) =>
                prev.map((s) => (s.status === "running" ? { ...s, status: "completed" } : s)),
              );
            }
          } catch (err) {
            console.error("SSE parse error", err, block);
          }
        }
      }
    } catch (err) {
      console.error("Task run error", err);
      setError(err instanceof TypeError ? "Could not reach the server. Check your connection and try again." : err instanceof Error ? err.message : "The task could not finish.");
    } finally {
      setIsRunning(false);
    }
  };

  const finished = steps.filter((step) => step.status === "completed").length;

  return (
    <div className="mx-auto w-full min-w-0 max-w-4xl space-y-5">
      <PageHeader title="Task runner" description="Describe a goal. The agent plans the steps, runs each one, and checks the result." />

      <form
        className="rounded-xl border border-border bg-card focus-within:border-primary/50"
        onSubmit={(e) => {
          e.preventDefault();
          void handleRun();
        }}
      >
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          aria-label="Goal"
          placeholder="What should be done? For example: compare three note-taking apps and recommend one for a small team"
          className="block h-28 w-full resize-none rounded-xl bg-transparent px-4 py-3 text-base text-foreground placeholder:text-muted-foreground focus:outline-none sm:text-[15px]"
          disabled={isRunning}
        />
        <div className="flex justify-end px-3 pb-3">
          <Button type="submit" disabled={!prompt.trim() || isRunning} className="gap-2">
            {isRunning && <Loader2 className="h-4 w-4 animate-spin" />}
            {isRunning ? "Running" : "Run task"}
          </Button>
        </div>
      </form>

      {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-2.5 text-sm text-destructive">{error}</p>}

      {isRunning && steps.length === 0 && <Thinking label="Planning the steps" />}

      {steps.length > 0 && (
        <section className="rounded-xl border border-border bg-card p-5">
          <div className="mb-2 flex items-center justify-between gap-3 text-sm">
            <h2 className="font-semibold text-foreground">Plan</h2>
            <span className="tabular-nums text-muted-foreground">{finished} of {steps.length} done</span>
          </div>
          <Meter value={progress} label="Task progress" className="mb-5" />
          <StreamLog
            steps={steps.map((step) => ({
              id: String(step.index),
              label: step.title,
              status: step.status === "completed" ? "done" : step.status,
              content: step.output ? (
                <details className="mt-1 text-[13px] text-muted-foreground">
                  <summary className="w-fit cursor-pointer hover:text-foreground">Show result</summary>
                  <div className="mt-2 max-h-60 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-background p-3 leading-6 text-foreground">{step.output}</div>
                </details>
              ) : undefined,
            }))}
          />
        </section>
      )}

      {finalOutput && (
        <section className="rounded-xl border border-border bg-card p-5 sm:p-6">
          <h2 className="mb-4 text-lg font-semibold text-foreground">Result</h2>
          <MarkdownRenderer content={finalOutput} />
        </section>
      )}
    </div>
  );
}
