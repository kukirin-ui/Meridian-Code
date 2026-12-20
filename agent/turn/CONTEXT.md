# Turn

a model's turn with tools (Chat's agent): turn.

- Kind: service · state: built · after: front/shell, phone/net-switch · web after: actions, rescue, engine/adapter-manager, engine/model-catalog, engine/stop-port, fetch/fetch-page, fixer/flow, front/chat-kit, kernel/clock, kernel/page, library/card, library/learn-export, media/diagram, media/stage, phone/files, voice/ears

The old Chat shell's agent, written in Java from its smali (agent/*): ToolCallXml, AgentQuality, AgentTurnPolicy,
AgentPlan, WorkLog, ContextCompactor, LocalPrompt, FetchAllowlist, AgentTools, ParallelWait, ArtifactBuilder and
AgentExecutor in src/main, tested with a scripted model; AgentPhone (memory, PDF, NullCloud with the owner's
confirmation, Parallel), AgentBridge (agentStart, agentCancel, the agent-status/token/done events) and
com.meridian.shell.agent.ParallelReply in src/android.

Not carried over: the in-app engine (llm/a, llm/b, LlamaNative, a/i's model loading). The old app shipped it without its
native library, so it never ran; a local turn here answers "Local engine is not part of this build." as the old code
did when the engine was missing, and the page sends local turns to Core (coreAnswer) whenever Core is there.
