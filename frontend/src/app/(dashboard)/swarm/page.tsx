"use client";

import { useState } from "react";
import { Combine, DraftingCompass, Loader2, Search, ShieldCheck } from "lucide-react";
import { AgentLanes, type AgentLane } from "@/components/flawik/agent-lanes";
import { MarkdownRenderer } from "@/components/markdown-renderer";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { getAccessToken } from "@/lib/auth-store";

const DEFAULT_AGENTS: AgentLane[] = [
  { id: "researcher", name: "Researcher", task: "Gathers facts, requirements and constraints", icon: Search, status: "idle" },
  { id: "architect", name: "Architect", task: "Proposes a solution from the research", icon: DraftingCompass, status: "idle" },
  { id: "critic", name: "Reviewer", task: "Looks for security gaps and missed cases", icon: ShieldCheck, status: "idle" },
  { id: "synthesizer", name: "Editor", task: "Combines everything into one answer", icon: Combine, status: "idle" },
];

export default function SwarmPage() {
  const [prompt, setPrompt] = useState("");
  const [isRunning, setIsRunning] = useState(false);
  const [agents, setAgents] = useState<AgentLane[]>(DEFAULT_AGENTS);
  const [consensus, setConsensus] = useState<string>("");
  const [error, setError] = useState("");

  const API_BASE = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:8000";

  const handleStartSwarm = async () => {
    if (!prompt.trim() || isRunning) return;

    setIsRunning(true);
    setConsensus("");
    setError("");
    setAgents(DEFAULT_AGENTS.map((a) => ({ ...a, status: "idle", output: "" })));

    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      const token = getAccessToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const response = await fetch(`${API_BASE}/api/swarm/stream`, {
        method: "POST",
        headers,
        body: JSON.stringify({ prompt }),
      });

      if (!response.ok) {
        const text = await response.text().catch(() => '');
        let errMsg = `Swarm failed (${response.status})`;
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
        const parts = buffer.split("\n\n");
        buffer = parts.pop() || "";

        for (const part of parts) {
          const trimmed = part.trim();
          if (trimmed.startsWith("data: ")) {
            try {
              const data = JSON.parse(trimmed.slice(6));
              
              if (data.type === "agent_start") {
                setAgents((prev) =>
                  prev.map((a) =>
                    a.id === data.agent_id ? { ...a, status: "running", output: "" } : a
                  )
                );
              } else if (data.type === "agent_token") {
                setAgents((prev) =>
                  prev.map((a) =>
                    a.id === data.agent_id ? { ...a, output: (a.output || "") + data.token } : a
                  )
                );
              } else if (data.type === "agent_complete") {
                setAgents((prev) =>
                  prev.map((a) =>
                    a.id === data.agent_id ? { ...a, status: "completed", output: data.output } : a
                  )
                );
              } else if (data.type === "swarm_complete") {
                setConsensus(data.consensus);
              }
            } catch (err) {
              console.error("SSE parse error", err, part);
            }
          }
        }
      }
    } catch (err) {
      setError(err instanceof TypeError ? "Could not reach the server. Check your connection and try again." : err instanceof Error ? err.message : "The agents could not finish.");
      setAgents((prev) => prev.map((a) => (a.status === "running" ? { ...a, status: "idle" } : a)));
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div className="mx-auto w-full min-w-0 max-w-4xl space-y-5">
      <PageHeader title="Agent swarm" description="Four agents work on one problem in turn. Each one builds on what the last one wrote." />

      <form
        className="rounded-xl border border-border bg-card focus-within:border-primary/50"
        onSubmit={(e) => {
          e.preventDefault();
          void handleStartSwarm();
        }}
      >
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          aria-label="Problem"
          placeholder="Describe the problem, for example: design a login system for a clinic with 40 staff"
          className="block h-28 w-full resize-none rounded-xl bg-transparent px-4 py-3 text-base text-foreground placeholder:text-muted-foreground focus:outline-none sm:text-[15px]"
          disabled={isRunning}
        />
        <div className="flex justify-end px-3 pb-3">
          <Button type="submit" disabled={!prompt.trim() || isRunning} className="gap-2">
            {isRunning && <Loader2 className="h-4 w-4 animate-spin" />}
            {isRunning ? "Working" : "Start"}
          </Button>
        </div>
      </form>

      {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-2.5 text-sm text-destructive">{error}</p>}

      <AgentLanes lanes={agents} />

      {consensus && (
        <section className="rounded-xl border border-border bg-card p-5 sm:p-6">
          <h2 className="mb-4 text-lg font-semibold text-foreground">Combined answer</h2>
          <MarkdownRenderer content={consensus} />
        </section>
      )}
    </div>
  );
}
