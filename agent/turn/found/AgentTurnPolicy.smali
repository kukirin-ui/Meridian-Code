# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/agent/AgentTurnPolicy.smali, whole file (lines 1-684)
.class public final Lcom/meridian/shell/agent/AgentTurnPolicy;
.super Ljava/lang/Object;
.source "SourceFile"


# annotations
.annotation system Ldalvik/annotation/MemberClasses;
    value = {
        Lcom/meridian/shell/agent/AgentTurnPolicy$TurnProgress;,
        Lcom/meridian/shell/agent/AgentTurnPolicy$RoundPlan;,
        Lcom/meridian/shell/agent/AgentTurnPolicy$After;
    }
.end annotation


# static fields
.field public static final ARTIFACT_NUDGE_DIRECTIVE:Ljava/lang/String; = "The user asked for a file deliverable and none was created. Call create_artifact now with the complete content through the function-calling interface. Do not paste the document into the chat as text \u2014 return it via the tool."

.field public static final ASK_USER:Ljava/lang/String; = "ask_user"

.field public static final CALCULATE:Ljava/lang/String; = "calculate"

.field public static final COST_CAP_DIRECTIVE:Ljava/lang/String; = "The per-turn cost cap in Settings has been reached, so no more tools can run. Answer the user\'s original question now in full, using the results above. Where a part of the request still needed more lookups, say briefly what is missing. Do not call any tools."

.field public static final CREATE_ARTIFACT:Ljava/lang/String; = "create_artifact"

.field public static final DEFAULT_COST_CAP_CENTS:I = 0x19

.field public static final DEFAULT_STEP_BUDGET:I = 0x10

.field public static final FETCH_URL:Ljava/lang/String; = "fetch_url"

.field private static final FIRST_PERSON:Ljava/util/regex/Pattern;

.field public static final FREE_PLAN_ROUNDS:I = 0x3

.field public static final GET_CURRENT_TIME:Ljava/lang/String; = "get_current_time"

.field public static final MAX_STEP_BUDGET:I = 0x18

.field public static final MIN_STEP_BUDGET:I = 0x4

.field private static final NAMED:Ljava/util/regex/Pattern;

.field public static final NUDGE_DIRECTIVE:Ljava/lang/String; = "You described a tool call in prose but did not invoke it. Call the tool now through the function-calling interface. Do not say you will call it \u2014 call it."

.field public static final NULLCLOUD:Ljava/lang/String; = "nullcloud"

.field private static final PROGRESSIVE:Ljava/util/regex/Pattern;

.field public static final RECALL_MEMORIES:Ljava/lang/String; = "recall_memories"

.field public static final REMEMBER_FACT:Ljava/lang/String; = "remember_fact"

.field public static final RUN_ON_PARALLEL:Ljava/lang/String; = "run_on_parallel"

.field public static final TERMINAL_DIRECTIVE:Ljava/lang/String; = "You just ran tools and have the results above. Now answer the user\'s original question in full using those results. Do not call any more tools, do not say you cannot answer, and do not repeat the tool output verbatim \u2014 write a clear, complete reply."

.field public static final TOKENS_PER_USD_WITHOUT_COST:J = 0x1e8480L

.field public static final UPDATE_PLAN:Ljava/lang/String; = "update_plan"


# direct methods
.method static constructor <clinit>()V
    .locals 2

    const-string v0, "\\b(let me|i\'ll|i will|i\'m going to|i am going to|i need to)\\b.{0,48}\\b(search|look(?:\\s+\\w+){0,2}\\s+up|check\\s+(?:online|the\\s+web)|google|browse|fetch|call|run)\\b"

    const/4 v1, 0x2

    invoke-static {v0, v1}, Ljava/util/regex/Pattern;->compile(Ljava/lang/String;I)Ljava/util/regex/Pattern;

    move-result-object v0

    sput-object v0, Lcom/meridian/shell/agent/AgentTurnPolicy;->FIRST_PERSON:Ljava/util/regex/Pattern;

    const-string v0, "^\\W*(searching|checking online|looking (that|this|it) up|browsing the web|fetching)\\b"

    invoke-static {v0, v1}, Ljava/util/regex/Pattern;->compile(Ljava/lang/String;I)Ljava/util/regex/Pattern;

    move-result-object v0

    sput-object v0, Lcom/meridian/shell/agent/AgentTurnPolicy;->PROGRESSIVE:Ljava/util/regex/Pattern;

    const-string v0, "\\b(update_plan|calculate|get_current_time|fetch_url|create_artifact|remember_fact|recall_memories|ask_user|run_on_parallel|nullcloud)\\b"

    invoke-static {v0}, Ljava/util/regex/Pattern;->compile(Ljava/lang/String;)Ljava/util/regex/Pattern;

    move-result-object v0

    sput-object v0, Lcom/meridian/shell/agent/AgentTurnPolicy;->NAMED:Ljava/util/regex/Pattern;

    return-void
.end method

.method private constructor <init>()V
    .locals 0

    invoke-direct {p0}, Ljava/lang/Object;-><init>()V

    return-void
.end method

.method public static afterModel(Lcom/meridian/shell/agent/AgentTurnPolicy$TurnProgress;Ljava/lang/String;IZZ)Lcom/meridian/shell/agent/AgentTurnPolicy$After;
    .locals 0

    if-lez p2, :cond_1

    iget-boolean p0, p0, Lcom/meridian/shell/agent/AgentTurnPolicy$TurnProgress;->terminalStarted:Z

    if-eqz p0, :cond_0

    sget-object p0, Lcom/meridian/shell/agent/AgentTurnPolicy$After;->FINISH:Lcom/meridian/shell/agent/AgentTurnPolicy$After;

    goto :goto_0

    :cond_0
    sget-object p0, Lcom/meridian/shell/agent/AgentTurnPolicy$After;->RUN_CALLS:Lcom/meridian/shell/agent/AgentTurnPolicy$After;

    :goto_0
    return-object p0

    :cond_1
    if-eqz p1, :cond_4

    invoke-virtual {p1}, Ljava/lang/String;->trim()Ljava/lang/String;

    move-result-object p2

    invoke-virtual {p2}, Ljava/lang/String;->isEmpty()Z

    move-result p2

    if-nez p2, :cond_4

    iget-boolean p2, p0, Lcom/meridian/shell/agent/AgentTurnPolicy$TurnProgress;->terminalStarted:Z

    if-nez p2, :cond_3

    iget-boolean p2, p0, Lcom/meridian/shell/agent/AgentTurnPolicy$TurnProgress;->nudged:Z

    if-nez p2, :cond_3

    iget p0, p0, Lcom/meridian/shell/agent/AgentTurnPolicy$TurnProgress;->toolRounds:I

    if-nez p0, :cond_3

    if-eqz p3, :cond_3

    if-nez p4, :cond_2

    invoke-static {p1}, Lcom/meridian/shell/agent/AgentTurnPolicy;->strictToolPromise(Ljava/lang/String;)Z

    move-result p0

    if-eqz p0, :cond_3

    :cond_2
    sget-object p0, Lcom/meridian/shell/agent/AgentTurnPolicy$After;->NUDGE_ONCE:Lcom/meridian/shell/agent/AgentTurnPolicy$After;

    return-object p0

    :cond_3
    sget-object p0, Lcom/meridian/shell/agent/AgentTurnPolicy$After;->FINISH:Lcom/meridian/shell/agent/AgentTurnPolicy$After;

    return-object p0

    :cond_4
    iget-boolean p0, p0, Lcom/meridian/shell/agent/AgentTurnPolicy$TurnProgress;->terminalStarted:Z

    if-eqz p0, :cond_5

    sget-object p0, Lcom/meridian/shell/agent/AgentTurnPolicy$After;->FINISH:Lcom/meridian/shell/agent/AgentTurnPolicy$After;

    goto :goto_1

    :cond_5
    sget-object p0, Lcom/meridian/shell/agent/AgentTurnPolicy$After;->START_TERMINAL:Lcom/meridian/shell/agent/AgentTurnPolicy$After;

    :goto_1
    return-object p0
.end method

.method public static artifactExpected(Ljava/lang/String;)Z
    .locals 2

    const/4 v0, 0x0

    if-nez p0, :cond_0

    return v0

    :cond_0
    sget-object v1, Ljava/util/Locale;->US:Ljava/util/Locale;

    invoke-virtual {p0, v1}, Ljava/lang/String;->toLowerCase(Ljava/util/Locale;)Ljava/lang/String;

    move-result-object p0

    const-string v1, "docx"

    invoke-virtual {p0, v1}, Ljava/lang/String;->contains(Ljava/lang/CharSequence;)Z

    move-result v1

    if-nez v1, :cond_1

    const-string v1, "xlsx"

    invoke-virtual {p0, v1}, Ljava/lang/String;->contains(Ljava/lang/CharSequence;)Z

    move-result v1

    if-nez v1, :cond_1

    const-string v1, "pdf"

    invoke-virtual {p0, v1}, Ljava/lang/String;->contains(Ljava/lang/CharSequence;)Z

    move-result v1

    if-nez v1, :cond_1

    const-string v1, "spreadsheet"

    invoke-virtual {p0, v1}, Ljava/lang/String;->contains(Ljava/lang/CharSequence;)Z

    move-result v1

    if-nez v1, :cond_1

    const-string v1, "word document"

    invoke-virtual {p0, v1}, Ljava/lang/String;->contains(Ljava/lang/CharSequence;)Z

    move-result v1

    if-nez v1, :cond_1

    const-string v1, "make"

    invoke-virtual {p0, v1}, Ljava/lang/String;->contains(Ljava/lang/CharSequence;)Z

    move-result v1

    if-eqz v1, :cond_2

    const-string v1, "file"

    invoke-virtual {p0, v1}, Ljava/lang/String;->contains(Ljava/lang/CharSequence;)Z

    move-result v1

    if-nez v1, :cond_1

    const-string v1, "document"

    invoke-virtual {p0, v1}, Ljava/lang/String;->contains(Ljava/lang/CharSequence;)Z

    move-result v1

    if-nez v1, :cond_1

    const-string v1, "excel"

    invoke-virtual {p0, v1}, Ljava/lang/String;->contains(Ljava/lang/CharSequence;)Z

    move-result p0

    if-eqz p0, :cond_2

    :cond_1
    const/4 v0, 0x1

    :cond_2
    return v0
.end method

.method public static costCapNote(D)Ljava/lang/String;
    .locals 2

    new-instance v0, Ljava/lang/StringBuilder;

    const-string v1, "_Further tool use stopped at the per-turn cost cap of $"

    invoke-direct {v0, v1}, Ljava/lang/StringBuilder;-><init>(Ljava/lang/String;)V

    sget-object v1, Ljava/util/Locale;->US:Ljava/util/Locale;

    invoke-static {p0, p1}, Ljava/lang/Double;->valueOf(D)Ljava/lang/Double;

    move-result-object p0

    filled-new-array {p0}, [Ljava/lang/Object;

    move-result-object p0

    const-string p1, "%.2f"

    invoke-static {v1, p1, p0}, Ljava/lang/String;->format(Ljava/util/Locale;Ljava/lang/String;[Ljava/lang/Object;)Ljava/lang/String;

    move-result-object p0

    invoke-virtual {v0, p0}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    const-string p0, " (Settings)._"

    invoke-virtual {v0, p0}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {v0}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object p0

    return-object p0
.end method

.method public static costCapReached(Ljava/lang/Double;JD)Z
    .locals 4

    const-wide/16 v0, 0x0

    cmpg-double v0, p3, v0

    const/4 v1, 0x0

    if-gtz v0, :cond_0

    return v1

    :cond_0
    const/4 v0, 0x1

    if-eqz p0, :cond_2

    invoke-virtual {p0}, Ljava/lang/Double;->doubleValue()D

    move-result-wide p0

    cmpl-double p0, p0, p3

    if-ltz p0, :cond_1

    move v1, v0

    :cond_1
    return v1

    :cond_2
    const-wide v2, 0x413e848000000000L    # 2000000.0

    mul-double/2addr p3, v2

    double-to-long p3, p3

    cmp-long p0, p1, p3

    if-ltz p0, :cond_3

    move v1, v0

    :cond_3
    return v1
.end method

.method public static planRound(Lcom/meridian/shell/agent/AgentTurnPolicy$TurnProgress;ILjava/util/List;)Lcom/meridian/shell/agent/AgentTurnPolicy$RoundPlan;
    .locals 4
    .annotation system Ldalvik/annotation/Signature;
        value = {
            "(",
            "Lcom/meridian/shell/agent/AgentTurnPolicy$TurnProgress;",
            "I",
            "Ljava/util/List<",
            "Ljava/lang/String;",
            ">;)",
            "Lcom/meridian/shell/agent/AgentTurnPolicy$RoundPlan;"
        }
    .end annotation

    const/16 v0, 0x18

    invoke-static {v0, p1}, Ljava/lang/Math;->min(II)I

    move-result p1

    const/4 v0, 0x4

    invoke-static {v0, p1}, Ljava/lang/Math;->max(II)I

    move-result p1

    iget v0, p0, Lcom/meridian/shell/agent/AgentTurnPolicy$TurnProgress;->toolRounds:I

    const/4 v1, 0x0

    const/4 v2, 0x1

    if-ge v0, p1, :cond_0

    move p1, v2

    goto :goto_0

    :cond_0
    move p1, v1

    :goto_0
    iget-boolean v0, p0, Lcom/meridian/shell/agent/AgentTurnPolicy$TurnProgress;->terminalStarted:Z

    const/4 v3, 0x0

    if-nez v0, :cond_2

    if-eqz p1, :cond_2

    iget-boolean p1, p0, Lcom/meridian/shell/agent/AgentTurnPolicy$TurnProgress;->costCapped:Z

    if-eqz p1, :cond_1

    goto :goto_1

    :cond_1
    new-instance p0, Lcom/meridian/shell/agent/AgentTurnPolicy$RoundPlan;

    invoke-direct {p0, p2, v1, v3}, Lcom/meridian/shell/agent/AgentTurnPolicy$RoundPlan;-><init>(Ljava/util/List;ZLjava/lang/String;)V

    return-object p0

    :cond_2
    :goto_1
    if-nez v0, :cond_4

    iget-boolean p0, p0, Lcom/meridian/shell/agent/AgentTurnPolicy$TurnProgress;->costCapped:Z

    if-eqz p0, :cond_3

    const-string p0, "The per-turn cost cap in Settings has been reached, so no more tools can run. Answer the user\'s original question now in full, using the results above. Where a part of the request still needed more lookups, say briefly what is missing. Do not call any tools."

    :goto_2
    move-object v3, p0

    goto :goto_3

    :cond_3
    const-string p0, "You just ran tools and have the results above. Now answer the user\'s original question in full using those results. Do not call any more tools, do not say you cannot answer, and do not repeat the tool output verbatim \u2014 write a clear, complete reply."

    goto :goto_2

    :cond_4
    :goto_3
    new-instance p0, Lcom/meridian/shell/agent/AgentTurnPolicy$RoundPlan;

    invoke-direct {p0, p2, v2, v3}, Lcom/meridian/shell/agent/AgentTurnPolicy$RoundPlan;-><init>(Ljava/util/List;ZLjava/lang/String;)V

    return-object p0
.end method

.method public static roundCountsTowardBudget(Ljava/util/List;I)Z
    .locals 6
    .annotation system Ldalvik/annotation/Signature;
        value = {
            "(",
            "Ljava/util/List<",
            "Ljava/lang/String;",
            ">;I)Z"
        }
    .end annotation

    invoke-interface {p0}, Ljava/util/List;->isEmpty()Z

    move-result v0

    const/4 v1, 0x1

    xor-int/2addr v0, v1

    invoke-interface {p0}, Ljava/util/List;->iterator()Ljava/util/Iterator;

    move-result-object v2

    :cond_0
    invoke-interface {v2}, Ljava/util/Iterator;->hasNext()Z

    move-result v3

    const/4 v4, 0x0

    if-eqz v3, :cond_1

    invoke-interface {v2}, Ljava/util/Iterator;->next()Ljava/lang/Object;

    move-result-object v3

    check-cast v3, Ljava/lang/String;

    const-string v5, "update_plan"

    invoke-virtual {v5, v3}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result v3

    if-nez v3, :cond_0

    move v0, v4

    :cond_1
    invoke-interface {p0}, Ljava/util/List;->isEmpty()Z

    move-result p0

    if-eqz p0, :cond_2

    move v0, v4

    :cond_2
    if-eqz v0, :cond_4

    const/4 p0, 0x3

    if-lt p1, p0, :cond_3

    goto :goto_0

    :cond_3
    move v1, v4

    :cond_4
    :goto_0
    return v1
.end method

.method public static stableToolList(ZZ)Ljava/util/List;
    .locals 2
    .annotation system Ldalvik/annotation/Signature;
        value = {
            "(ZZ)",
            "Ljava/util/List<",
            "Ljava/lang/String;",
            ">;"
        }
    .end annotation

    new-instance v0, Ljava/util/ArrayList;

    invoke-direct {v0}, Ljava/util/ArrayList;-><init>()V

    const-string v1, "update_plan"

    invoke-virtual {v0, v1}, Ljava/util/ArrayList;->add(Ljava/lang/Object;)Z

    const-string v1, "get_current_time"

    invoke-virtual {v0, v1}, Ljava/util/ArrayList;->add(Ljava/lang/Object;)Z

    const-string v1, "calculate"

    invoke-virtual {v0, v1}, Ljava/util/ArrayList;->add(Ljava/lang/Object;)Z

    const-string v1, "remember_fact"

    invoke-virtual {v0, v1}, Ljava/util/ArrayList;->add(Ljava/lang/Object;)Z

    const-string v1, "recall_memories"

    invoke-virtual {v0, v1}, Ljava/util/ArrayList;->add(Ljava/lang/Object;)Z

    const-string v1, "create_artifact"

    invoke-virtual {v0, v1}, Ljava/util/ArrayList;->add(Ljava/lang/Object;)Z

    const-string v1, "ask_user"

    invoke-virtual {v0, v1}, Ljava/util/ArrayList;->add(Ljava/lang/Object;)Z

    if-eqz p0, :cond_0

    const-string p0, "fetch_url"

    invoke-virtual {v0, p0}, Ljava/util/ArrayList;->add(Ljava/lang/Object;)Z

    :cond_0
    if-eqz p1, :cond_1

    const-string p0, "run_on_parallel"

    invoke-virtual {v0, p0}, Ljava/util/ArrayList;->add(Ljava/lang/Object;)Z

    :cond_1
    return-object v0
.end method

.method public static strictToolPromise(Ljava/lang/String;)Z
    .locals 5

    const/4 v0, 0x0

    if-eqz p0, :cond_4

    invoke-virtual {p0}, Ljava/lang/String;->length()I

    move-result v1

    move v2, v0

    :goto_0
    if-ge v2, v1, :cond_4

    invoke-virtual {p0, v2}, Ljava/lang/String;->codePointAt(I)I

    move-result v3

    invoke-static {v3}, Ljava/lang/Character;->isWhitespace(I)Z

    move-result v4

    if-nez v4, :cond_3

    invoke-virtual {p0}, Ljava/lang/String;->length()I

    move-result v1

    const/16 v2, 0x258

    if-le v1, v2, :cond_0

    goto :goto_1

    :cond_0
    sget-object v1, Lcom/meridian/shell/agent/AgentTurnPolicy;->NAMED:Ljava/util/regex/Pattern;

    invoke-virtual {v1, p0}, Ljava/util/regex/Pattern;->matcher(Ljava/lang/CharSequence;)Ljava/util/regex/Matcher;

    move-result-object v1

    invoke-virtual {v1}, Ljava/util/regex/Matcher;->find()Z

    move-result v1

    if-nez v1, :cond_1

    sget-object v1, Lcom/meridian/shell/agent/AgentTurnPolicy;->FIRST_PERSON:Ljava/util/regex/Pattern;

    invoke-virtual {v1, p0}, Ljava/util/regex/Pattern;->matcher(Ljava/lang/CharSequence;)Ljava/util/regex/Matcher;

    move-result-object v1

    invoke-virtual {v1}, Ljava/util/regex/Matcher;->find()Z

    move-result v1

    if-nez v1, :cond_1

    sget-object v1, Lcom/meridian/shell/agent/AgentTurnPolicy;->PROGRESSIVE:Ljava/util/regex/Pattern;

    invoke-virtual {v1, p0}, Ljava/util/regex/Pattern;->matcher(Ljava/lang/CharSequence;)Ljava/util/regex/Matcher;

    move-result-object p0

    invoke-virtual {p0}, Ljava/util/regex/Matcher;->find()Z

    move-result p0

    if-eqz p0, :cond_2

    :cond_1
    const/4 v0, 0x1

    :cond_2
    return v0

    :cond_3
    invoke-static {v3}, Ljava/lang/Character;->charCount(I)I

    move-result v3

    add-int/2addr v2, v3

    goto :goto_0

    :cond_4
    :goto_1
    return v0
.end method
